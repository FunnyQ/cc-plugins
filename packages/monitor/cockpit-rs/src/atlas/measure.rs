use crate::server::opencode::js_truthy;
use std::io::Read;
use std::path::Path;
use std::process::{Child, Command, ExitCode, Stdio};
use std::time::Duration;
use std::time::UNIX_EPOCH;

use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};

use super::model::iso_ms;
use super::paths;

const ROLLUP_NUDGE_THROTTLE_MS: i64 = 5 * 60 * 1000;
const PUSH_NUDGE_THROTTLE_MS: i64 = 2 * 60 * 1000;
const MARK_TS_WINDOW_MS: i64 = 60 * 1000;
const MARK_BUSY_TIMEOUT: Duration = Duration::from_secs(2);

pub fn run_measure(_args: &[String]) -> ExitCode {
    let mut payload = Vec::new();
    let _ = std::io::stdin().read_to_end(&mut payload);
    ingest(&payload);
    ExitCode::SUCCESS
}

fn ingest(payload: &[u8]) {
    cache_rate_limits(payload);
    record_origin_mark(payload, real_now_ms());
    let _ = nudge_rollup();

    let cache_dir = paths::token_atlas_cache_dir();
    if std::env::var("LLM_QUOTA_INGEST_URL").is_ok_and(|url| !url.trim().is_empty()) {
        nudge(
            &cache_dir.join(".push-nudge"),
            PUSH_NUDGE_THROTTLE_MS,
            "push-usage",
        );
    }
}

pub(crate) fn nudge_rollup() -> Option<Child> {
    nudge(
        &paths::token_atlas_cache_dir().join(".rollup-nudge"),
        ROLLUP_NUDGE_THROTTLE_MS,
        "rollup-update",
    )
}

fn parse(payload: &[u8]) -> Option<Value> {
    serde_json::from_slice(payload).ok()
}

fn session_id_of(payload: &[u8]) -> Option<String> {
    let id = parse(payload)?.get("sessionId")?.as_str()?.to_owned();
    (!id.is_empty()).then_some(id)
}

fn mark_ts(payload: &[u8], now_ms: i64) -> i64 {
    parse(payload)
        .and_then(|p| p.get("ts")?.as_i64())
        .filter(|ts| (ts - now_ms).abs() <= MARK_TS_WINDOW_MS)
        .unwrap_or(now_ms)
}

fn record_origin_mark(payload: &[u8], now_ms: i64) {
    if session_id_of(payload).is_none() {
        return;
    }
    let Ok(host_id) = super::host::host_id() else {
        return;
    };
    record_origin_mark_at(&paths::rollup_db_path(), &host_id, payload, now_ms);
}

fn record_origin_mark_at(db: &Path, host_id: &str, payload: &[u8], now_ms: i64) {
    let Some(session_id) = session_id_of(payload) else {
        return;
    };
    let Some(conn) = open_v6_for_marks(db) else {
        return;
    };
    let _ =
        super::rollup_db::insert_origin_mark(&conn, &session_id, host_id, mark_ts(payload, now_ms));
}

// No CREATE and no open_rollup_db: a turn-time hook must never create rollup.db or run a migration.
fn open_v6_for_marks(db: &Path) -> Option<Connection> {
    let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_WRITE).ok()?;
    conn.busy_timeout(MARK_BUSY_TIMEOUT).ok()?;
    let version = super::rollup_db::get_meta(&conn, "schema_version").ok()??;
    (version == super::rollup_db::SCHEMA_VERSION.to_string()).then_some(conn)
}

fn real_now_ms() -> i64 {
    jiff::Timestamp::now().as_millisecond()
}

fn build_rate_limits_record(payload: &[u8], now_ms: i64, account: Option<String>) -> Option<Value> {
    let parsed: Value = serde_json::from_slice(payload).ok()?;
    let rate_limits = parsed.get("rate_limits")?;
    if !js_truthy(rate_limits) {
        return None;
    }
    let mut record = json!({
        "capturedAt": iso_ms(now_ms).unwrap_or_default(),
        "capturedAtEpochMs": now_ms,
        "rate_limits": rate_limits,
    });
    if let Some(account) = account {
        record["account"] = account.into();
    }
    Some(record)
}

fn cache_rate_limits(payload: &[u8]) {
    let Some(record) =
        build_rate_limits_record(payload, real_now_ms(), super::claude::current_account())
    else {
        return;
    };
    let Ok(text) = serde_json::to_string_pretty(&record) else {
        return;
    };
    let _ = std::fs::create_dir_all(paths::token_atlas_cache_dir())
        .and_then(|()| std::fs::write(paths::rate_limits_cache(), text));
}

fn should_nudge(last_mtime_ms: Option<i64>, now_ms: i64, throttle_ms: i64) -> bool {
    now_ms - last_mtime_ms.unwrap_or(0) >= throttle_ms
}

fn marker_mtime_ms(marker: &Path) -> Option<i64> {
    let modified = std::fs::metadata(marker).ok()?.modified().ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64)
}

fn nudge(marker: &Path, throttle_ms: i64, sub: &str) -> Option<Child> {
    if !should_nudge(marker_mtime_ms(marker), real_now_ms(), throttle_ms) {
        return None;
    }
    std::fs::create_dir_all(paths::token_atlas_cache_dir()).ok()?;
    std::fs::write(marker, "").ok()?;
    let exe = std::env::current_exe().ok()?;
    let mut command = Command::new(exe);
    command
        .args(["atlas", sub])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    crate::process_alive::detach(&mut command);
    // run_measure drops the child unreaped: it exits within ms, so init adopts and reaps it.
    command.spawn().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_779_667_200_000;

    fn record(payload: &str) -> Option<String> {
        build_rate_limits_record(payload.as_bytes(), NOW, None).map(|v| v.to_string())
    }

    #[test]
    fn a_known_account_is_stamped_on_the_record() {
        let payload = br#"{"rate_limits":{"five_hour":{"used_percentage":1}}}"#;
        let record = build_rate_limits_record(payload, NOW, Some("a:o".into())).unwrap();
        assert_eq!(record["account"], "a:o");
    }

    #[test]
    fn falsy_or_missing_rate_limits_write_nothing() {
        for p in [
            "not json",
            r#"{"model":"x"}"#,
            r#"{"rate_limits":null}"#,
            r#"{"rate_limits":0}"#,
            r#"{"rate_limits":0.0}"#,
            r#"{"rate_limits":-0}"#,
            r#"{"rate_limits":false}"#,
            r#"{"rate_limits":""}"#,
        ] {
            assert_eq!(record(p), None, "{p}");
        }
    }

    #[test]
    fn truthy_rate_limits_are_cached_in_key_order() {
        let head = r#"{"capturedAt":"2026-05-25T00:00:00.000Z","capturedAtEpochMs":1779667200000,"rate_limits":"#;
        for (input, cached) in [
            (
                r#"{"primary":{"used_percent":12}}"#,
                r#"{"primary":{"used_percent":12}}"#,
            ),
            ("[]", "[]"),
            ("{}", "{}"),
            (r#"{"z":1,"a":2}"#, r#"{"z":1,"a":2}"#),
        ] {
            let payload = format!(r#"{{"rate_limits":{input}}}"#);
            assert_eq!(record(&payload), Some(format!("{head}{cached}}}")));
        }
    }

    #[test]
    fn session_measure_mod_payload_is_cached() {
        let payload = r#"{"rate_limits":{"five_hour":{"used_percentage":42.5,"resets_at":1779670800},"seven_day":{"used_percentage":10}}}"#;
        let cached: Value = serde_json::from_str(&record(payload).unwrap()).unwrap();
        assert_eq!(
            cached["rate_limits"]["five_hour"],
            json!({"used_percentage": 42.5, "resets_at": 1779670800})
        );
        assert_eq!(
            cached["rate_limits"]["seven_day"],
            json!({"used_percentage": 10})
        );
        assert_eq!(cached["capturedAtEpochMs"], NOW);
    }

    #[test]
    fn empty_mod_payload_writes_nothing() {
        assert_eq!(record("{}"), None);
    }

    #[test]
    fn iso_string_keeps_milliseconds() {
        let ms = 1_779_712_496_000 + 7;
        assert_eq!(iso_ms(ms).unwrap(), "2026-05-25T12:34:56.007Z");
    }

    #[test]
    fn mark_ts_keeps_only_a_near_integer_ts() {
        let at = |p: String| mark_ts(p.as_bytes(), NOW);
        assert_eq!(at(format!(r#"{{"ts":{}}}"#, NOW - 30_000)), NOW - 30_000);
        assert_eq!(at(format!(r#"{{"ts":{}}}"#, NOW - 61_000)), NOW);
        assert_eq!(at(format!(r#"{{"ts":{}}}"#, NOW + 61_000)), NOW);
        assert_eq!(at("{}".into()), NOW);
        assert_eq!(at(format!(r#"{{"ts":"{NOW}"}}"#)), NOW);
        assert_eq!(at(format!(r#"{{"ts":{}.5}}"#, NOW - 1000)), NOW);
    }

    fn v6_db(dir: &Path) -> std::path::PathBuf {
        let db = dir.join("rollup.db");
        drop(super::super::rollup_db::open_rollup_db(&db).unwrap());
        db
    }

    fn marks(db: &Path) -> Vec<(String, String, i64)> {
        let conn = Connection::open(db).unwrap();
        super::super::rollup_db::origin_marks(&conn).unwrap()
    }

    #[test]
    fn session_payload_marks_a_v6_db_once() {
        let dir = tempfile::tempdir().unwrap();
        let db = v6_db(dir.path());
        record_origin_mark_at(&db, "h1", br#"{"sessionId":"s1"}"#, NOW);
        assert_eq!(marks(&db), vec![("s1".into(), "h1".into(), NOW)]);
    }

    #[test]
    fn payload_without_session_id_marks_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let db = v6_db(dir.path());
        for p in [
            "{}",
            r#"{"rate_limits":{"five_hour":{"used_percentage":1}}}"#,
            r#"{"sessionId":""}"#,
            "not json",
        ] {
            record_origin_mark_at(&db, "h1", p.as_bytes(), NOW);
        }
        assert!(marks(&db).is_empty());
        assert!(record(r#"{"rate_limits":{"five_hour":{"used_percentage":1}}}"#).is_some());
    }

    #[test]
    fn turn_start_payload_writes_no_rate_limits() {
        assert_eq!(record(r#"{"sessionId":"s1"}"#), None);
        assert_eq!(record(&format!(r#"{{"sessionId":"s1","ts":{NOW}}}"#)), None);
    }

    #[test]
    fn v5_db_is_left_byte_identical() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("rollup.db");
        {
            let conn = Connection::open(&db).unwrap();
            conn.execute_batch(
                "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT); INSERT INTO meta VALUES ('schema_version', '5');",
            )
            .unwrap();
        }
        let before = std::fs::read(&db).unwrap();
        record_origin_mark_at(&db, "h1", br#"{"sessionId":"s1"}"#, NOW);
        assert_eq!(std::fs::read(&db).unwrap(), before);
        let names: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert_eq!(names, vec![std::ffi::OsString::from("rollup.db")]);
    }

    #[test]
    fn missing_db_is_not_created() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("rollup.db");
        record_origin_mark_at(&db, "h1", br#"{"sessionId":"s1"}"#, NOW);
        assert!(!db.exists());
    }

    #[test]
    fn nudge_throttle_boundary() {
        assert!(should_nudge(None, NOW, 300_000));
        assert!(!should_nudge(Some(NOW - 299_999), NOW, 300_000));
        assert!(should_nudge(Some(NOW - 300_000), NOW, 300_000));
    }
}

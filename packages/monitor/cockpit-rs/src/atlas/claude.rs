use super::model::{
    Ctx, FIVE_HOUR_MS, InternalLedgerRow, LedgerCostBasis, ModelUsage, Provider, ProviderUsage,
    RATE_LIMITS_STALE_AFTER_MS, SEVEN_DAY_MS, UsageLimits, add_hourly_usage, add_model_usage,
    add_nested_model_usage, build_usage_limit_window, display_path, empty_model_usage, fmt_date,
    model_key, model_usage_total, now_ms, project_name,
};
use super::{dedup, host, jsonl, paths, rollup_db, rollup_update};
use crate::server::opencode::js_truthy;
use indexmap::IndexMap;
use jiff::{Timestamp, tz::TimeZone};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsCacheDailyActivity {
    pub date: String,
    pub message_count: i64,
    pub session_count: i64,
    pub tool_call_count: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsCacheDailyModelTokens {
    pub date: String,
    pub tokens_by_model: IndexMap<String, i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsCacheLongestSession {
    pub session_id: String,
    pub duration: i64,
    pub message_count: i64,
    pub timestamp: String,
}

#[derive(Clone, Default, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsCache {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_computed_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_activity: Option<Vec<StatsCacheDailyActivity>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_model_tokens: Option<Vec<StatsCacheDailyModelTokens>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_usage: Option<IndexMap<String, ModelUsage>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hour_counts: Option<IndexMap<String, i64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total_sessions: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total_messages: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub longest_session: Option<StatsCacheLongestSession>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_session_date: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryProject {
    pub message_count: i64,
    pub first_seen: i64,
    pub last_seen: i64,
    pub path: String,
}

#[derive(Clone, Default, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryDay {
    pub message_count: i64,
    pub session_ids: BTreeSet<String>,
}

#[derive(Clone, Default, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct History {
    pub by_project: IndexMap<String, HistoryProject>,
    pub week_hour_matrix: [[i64; 24]; 7],
    pub daily_history: IndexMap<String, HistoryDay>,
    pub daily_hour_counts: IndexMap<String, [i64; 24]>,
}

pub struct ClaudeSource {
    pub usage: ProviderUsage,
    pub ledger: Vec<InternalLedgerRow>,
    pub transcript_file_count: usize,
    pub stats_cache: StatsCache,
    pub history: History,
    pub rollup_schema_newer: Option<NewerRollupSchema>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct NewerRollupSchema {
    pub database: i64,
    pub build: i64,
}

fn parse_stats_cache() -> anyhow::Result<StatsCache> {
    let path = paths::stats_cache();
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .ok_or_else(|| anyhow::anyhow!("Missing or unreadable: {}", path.display()))
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Prompt {
    pub session: String,
    pub ts_ms: i64,
    pub project: String,
}

pub(super) fn read_prompts() -> Vec<Prompt> {
    let path = paths::history();
    if !path.exists() {
        return Vec::new();
    }
    jsonl::read_jsonl_lines(&path, Default::default())
        .into_iter()
        .filter_map(|line| serde_json::from_str::<Value>(&line).ok())
        .map(|entry| {
            let text = |key: &str| {
                entry
                    .get(key)
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_owned()
            };
            Prompt {
                session: text("sessionId"),
                ts_ms: entry
                    .get("timestamp")
                    .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)))
                    .unwrap_or(0),
                project: text("project"),
            }
        })
        .collect()
}

pub(super) fn read_daily_activity() -> Vec<StatsCacheDailyActivity> {
    parse_stats_cache()
        .ok()
        .and_then(|cache| cache.daily_activity)
        .unwrap_or_default()
}

fn parse_history(now: i64) -> History {
    history_from(&read_prompts(), now)
}

pub(crate) fn history_from(prompts: &[Prompt], now: i64) -> History {
    let mut history = History::default();
    let tz = TimeZone::system();
    for prompt in prompts {
        let ts = prompt.ts_ms;
        if ts != 0
            && let Ok(stamp) = Timestamp::from_millisecond(ts)
        {
            let local = stamp.to_zoned(tz.clone());
            let weekday = local.weekday().to_sunday_zero_offset() as usize;
            let hour = local.hour() as usize;
            history.week_hour_matrix[weekday][hour] += 1;
            let date = fmt_date(ts);
            let daily = history.daily_history.entry(date.clone()).or_default();
            daily.message_count += 1;
            if !prompt.session.is_empty() {
                daily.session_ids.insert(prompt.session.clone());
            }
            history.daily_hour_counts.entry(date).or_insert([0; 24])[hour] += 1;
        }
        let project = &prompt.project;
        if project.is_empty() {
            continue;
        }
        match history.by_project.get_mut(project) {
            Some(cur) => {
                cur.message_count += 1;
                if ts != 0 && ts < cur.first_seen {
                    cur.first_seen = ts;
                }
                if ts != 0 && ts > cur.last_seen {
                    cur.last_seen = ts;
                }
            }
            None => {
                history.by_project.insert(
                    project.to_owned(),
                    HistoryProject {
                        message_count: 1,
                        first_seen: if ts != 0 { ts } else { now },
                        last_seen: ts,
                        path: project.to_owned(),
                    },
                );
            }
        }
    }
    history
}

fn read_rollup_aggregates(db: &Connection) -> rusqlite::Result<ProviderUsage> {
    Ok(aggregate_hourly_rows(&rollup_db::all_hourly_rows(db)?))
}

pub(crate) fn aggregate_hourly_rows<'a>(
    rows: impl IntoIterator<Item = &'a rollup_db::HourlyRow>,
) -> ProviderUsage {
    let mut out = ProviderUsage::default();
    for r in rows {
        let usage = ModelUsage {
            input_tokens: r.input_tokens,
            output_tokens: r.output_tokens,
            cache_read_input_tokens: r.cache_read,
            cache_creation_input_tokens: r.cache_creation,
            reasoning_output_tokens: Some(r.reasoning),
            ..Default::default()
        };
        add_model_usage(
            out.model_usage
                .entry(r.model.clone())
                .or_insert_with(empty_model_usage),
            &usage,
        );
        if !r.project.is_empty() {
            add_nested_model_usage(&mut out.project_model_usage, &r.project, &r.model, &usage);
            *out.project_tokens.entry(r.project.clone()).or_insert(0) += model_usage_total(&usage);
        }
        if r.hour_ms != 0 {
            add_hourly_usage(
                &mut out.hourly_usage,
                r.hour_ms,
                &model_key(Provider::Claude, &r.model),
                &usage,
            );
            add_nested_model_usage(
                &mut out.daily_model_usage,
                &fmt_date(r.hour_ms),
                &r.model,
                &usage,
            );
        }
    }
    out
}

pub(crate) fn ledger_model(usage_by_model: &IndexMap<String, ModelUsage>) -> Option<String> {
    match usage_by_model.len() {
        0 => None,
        1 => usage_by_model.keys().next().cloned(),
        _ => Some("mixed".into()),
    }
}

pub(super) fn read_rollup_ledger(db: &Connection) -> rusqlite::Result<Vec<InternalLedgerRow>> {
    let mut by_session: IndexMap<String, InternalLedgerRow> = IndexMap::new();
    for r in rollup_db::all_ledger_rows(db)? {
        let row = by_session
            .entry(r.session_key.clone())
            .or_insert_with(|| InternalLedgerRow {
                id: format!("claude:{}", r.session_key),
                provider: Provider::Claude,
                timestamp_ms: 0,
                date: String::new(),
                project_path: String::new(),
                project_name: "n/a".into(),
                model: "n/a".into(),
                interactions: 0,
                tool_calls: 0,
                tokens: 0,
                cost_basis: LedgerCostBasis::Unavailable,
                usage_by_model: IndexMap::new(),
            });
        if r.last_ts_ms > row.timestamp_ms {
            row.timestamp_ms = r.last_ts_ms;
            row.date = fmt_date(r.last_ts_ms);
        }
        if row.project_path.is_empty() && !r.project.is_empty() {
            row.project_name = project_name(&r.project);
            row.project_path = r.project;
        }
        row.interactions += r.interactions;
        row.tool_calls += r.tool_calls;
    }

    for m in rollup_db::all_ledger_model_rows(db)? {
        let Some(row) = by_session.get_mut(&m.session_key) else {
            continue;
        };
        let usage = row
            .usage_by_model
            .entry(model_key(Provider::Claude, &m.model))
            .or_insert_with(empty_model_usage);
        usage.input_tokens += m.input_tokens;
        usage.output_tokens += m.output_tokens;
        usage.cache_read_input_tokens += m.cache_read;
        usage.cache_creation_input_tokens += m.cache_creation;
        row.tokens += m.input_tokens + m.output_tokens + m.cache_read + m.cache_creation;
        row.cost_basis = LedgerCostBasis::Usage;
    }

    Ok(by_session
        .into_values()
        .map(|mut row| {
            if let Some(model) = ledger_model(&row.usage_by_model) {
                row.model = model;
            }
            row
        })
        .filter(|row| {
            row.timestamp_ms > 0 && (row.interactions > 0 || row.tokens > 0 || row.tool_calls > 0)
        })
        .collect())
}

struct RollupRead {
    usage: ProviderUsage,
    ledger: Vec<InternalLedgerRow>,
    transcript_file_count: usize,
}

fn read_rollup(projects_dir: &Path) -> anyhow::Result<RollupRead> {
    let mut db = rollup_db::open_rollup_db(&paths::rollup_db_path())?;
    let update = rollup_update::update_rollup(
        &mut db,
        projects_dir,
        rollup_update::UpdateOptions { rebuild: false },
    )?;
    Ok(RollupRead {
        usage: read_rollup_aggregates(&db)?,
        ledger: read_rollup_ledger(&db)?,
        transcript_file_count: update.files_scanned,
    })
}

pub fn load(ctx: &Ctx) -> anyhow::Result<ClaudeSource> {
    let projects_dir = paths::projects_dir();
    let (rollup, rollup_schema_newer) = match read_rollup(&projects_dir) {
        Ok(rollup) => (rollup, None),
        Err(_) => {
            let mut files: Vec<PathBuf> = Vec::new();
            dedup::walk_files(&projects_dir, ".jsonl", &mut files);
            let fallback = RollupRead {
                usage: ProviderUsage::default(),
                ledger: Vec::new(),
                transcript_file_count: files.len(),
            };
            (fallback, newer_rollup_schema(&paths::rollup_db_path()))
        }
    };
    Ok(ClaudeSource {
        usage: rollup.usage,
        ledger: rollup.ledger,
        transcript_file_count: rollup.transcript_file_count,
        stats_cache: parse_stats_cache()?,
        history: parse_history(ctx.now_ms),
        rollup_schema_newer,
    })
}

fn newer_rollup_schema(path: &Path) -> Option<NewerRollupSchema> {
    let db = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
    let stored: String = db
        .query_row(
            "SELECT value FROM meta WHERE key = 'schema_version'",
            [],
            |row| row.get(0),
        )
        .ok()?;
    let database = stored.parse::<i64>().ok()?;
    (database > rollup_db::SCHEMA_VERSION).then_some(NewerRollupSchema {
        database,
        build: rollup_db::SCHEMA_VERSION,
    })
}

pub(super) fn current_account() -> Option<String> {
    let text = std::fs::read_to_string(paths::claude_json()).ok()?;
    let config: Value = serde_json::from_str(&text).ok()?;
    let oauth = config.get("oauthAccount")?;
    let field = |key: &str| oauth.get(key)?.as_str().filter(|s| !s.is_empty());
    Some(format!(
        "{}:{}",
        field("accountUuid")?,
        field("organizationUuid")?
    ))
}

pub(super) fn exportable_rate_limits() -> Option<Value> {
    let text = std::fs::read_to_string(paths::rate_limits_cache()).ok()?;
    let record: Value = serde_json::from_str(&text).ok()?;
    record.get("account")?.as_str()?;
    Some(record)
}

pub fn read_usage_limits(_ctx: &Ctx) -> UsageLimits {
    let now = now_ms();
    let (local, local_ms) = read_local_usage_limits(now);
    let Some(account) = current_account() else {
        return local;
    };
    let newest = host::known_host_ids()
        .iter()
        .filter_map(|id| imported_usage_limits(id, &account, now))
        .max_by(|(_, a), (_, b)| a.total_cmp(b));
    match newest {
        Some((imported, ms)) if local.error.is_some() || local_ms.is_nan() || ms > local_ms => {
            imported
        }
        _ => local,
    }
}

fn imported_usage_limits(id: &str, account: &str, now: i64) -> Option<(UsageLimits, f64)> {
    let path = paths::host_db_path(id);
    let db = Connection::open_with_flags(&path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
    let text = rollup_db::get_meta(&db, "rate_limits").ok()??;
    let record: Value = serde_json::from_str(&text).ok()?;
    if record.get("account")?.as_str()? != account {
        return None;
    }
    let (limits, captured_ms) = usage_limits_from_record(&record, &path, now);
    // A remote clock running ahead must not outrank fresher local captures.
    (limits.error.is_none() && captured_ms <= now as f64).then_some((limits, captured_ms))
}

fn empty_usage_limits(path: &Path) -> UsageLimits {
    UsageLimits {
        source: "statusline-cache".into(),
        path: display_path(path),
        captured_at: None,
        stale: true,
        error: None,
        plan: None,
        five_hour: None,
        weekly: None,
    }
}

fn read_local_usage_limits(now: i64) -> (UsageLimits, f64) {
    let path = paths::rate_limits_cache();
    let failed = |error: String| {
        let limits = UsageLimits {
            error: Some(error),
            ..empty_usage_limits(&path)
        };
        (limits, f64::NAN)
    };
    if !path.exists() {
        return failed("missing".into());
    }
    match std::fs::read_to_string(&path)
        .map_err(|e| e.to_string())
        .and_then(|text| serde_json::from_str::<Value>(&text).map_err(|e| e.to_string()))
    {
        Ok(Value::Null) => failed("unreadable".into()),
        Ok(data) => usage_limits_from_record(&data, &path, now),
        Err(message) => failed(message),
    }
}

fn usage_limits_from_record(data: &Value, path: &Path, now: i64) -> (UsageLimits, f64) {
    let mut limits = empty_usage_limits(path);
    let captured_at = data.get("capturedAt").and_then(Value::as_str);
    let captured_at_ms = match data.get("capturedAtEpochMs").filter(|v| !v.is_null()) {
        Some(epoch) => epoch.as_f64().unwrap_or(f64::NAN),
        // jiff accepts RFC 3339 only; Date.parse also takes looser forms the collector never writes.
        None => captured_at
            .filter(|s| !s.is_empty())
            .and_then(|s| s.parse::<Timestamp>().ok())
            .map_or(f64::NAN, |ts| ts.as_millisecond() as f64),
    };
    limits.stale =
        !captured_at_ms.is_finite() || now as f64 - captured_at_ms > RATE_LIMITS_STALE_AFTER_MS;
    limits.captured_at = captured_at.map(str::to_owned);

    let Some(rate_limits) = data.get("rate_limits").filter(|v| js_truthy(v)) else {
        limits.error = Some("missing-rate-limits".into());
        return (limits, captured_at_ms);
    };
    limits.five_hour = build_usage_limit_window(rate_limits.get("five_hour"), FIVE_HOUR_MS, now);
    limits.weekly = build_usage_limit_window(rate_limits.get("seven_day"), SEVEN_DAY_MS, now);
    (limits, captured_at_ms)
}

pub fn source_json(ctx: &Ctx, src: &ClaudeSource) -> serde_json::Value {
    json!({
        "usage": {
            "modelUsage": src.usage.model_usage,
            "dailyModelUsage": src.usage.daily_model_usage,
            "hourlyUsage": src.usage.hourly_usage,
            "projectTokens": src.usage.project_tokens,
            "projectModelUsage": src.usage.project_model_usage,
        },
        "ledger": src.ledger,
        "transcriptFileCount": src.transcript_file_count,
        "statsCache": src.stats_cache,
        "history": src.history,
        "usageLimits": read_usage_limits(ctx),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::tests::TestEnv;
    use rollup_db::{HourlyRow, LedgerFileRow, LedgerModelRow};

    const NOW: i64 = 1_790_870_400_000;

    fn ctx() -> Ctx {
        Ctx {
            now_ms: NOW,
            plugin_root: PathBuf::new(),
        }
    }

    fn write(path: &Path, text: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }

    fn temp_db() -> (tempfile::TempDir, Connection) {
        let dir = tempfile::tempdir().unwrap();
        let db = rollup_db::open_rollup_db(&dir.path().join("rollup.db")).unwrap();
        (dir, db)
    }

    #[test]
    fn timeless_rows_count_in_raw_model_totals_only() {
        let (_dir, db) = temp_db();
        let base = HourlyRow {
            project: "/p".into(),
            model: "claude-opus-4-7".into(),
            input_tokens: 10,
            output_tokens: 5,
            reasoning: 1,
            ..Default::default()
        };
        rollup_db::add_hourly_row(&db, &base).unwrap();
        let hour = dedup::hour_start_ms(NOW);
        rollup_db::add_hourly_row(
            &db,
            &HourlyRow {
                hour_ms: hour,
                project: String::new(),
                ..base.clone()
            },
        )
        .unwrap();
        let usage = read_rollup_aggregates(&db).unwrap();
        assert_eq!(usage.model_usage["claude-opus-4-7"].input_tokens, 20);
        assert_eq!(usage.project_tokens["/p"], 16);
        assert_eq!(
            usage.project_model_usage["/p"]["claude-opus-4-7"].input_tokens,
            10
        );
        assert_eq!(usage.hourly_usage.len(), 1);
        assert_eq!(
            usage.hourly_usage[&hour].usage_by_model["claude:claude-opus-4-7"].input_tokens,
            10
        );
        assert_eq!(
            usage.daily_model_usage.keys().collect::<Vec<_>>(),
            [&fmt_date(hour)]
        );
    }

    #[test]
    fn multi_file_session_sums_into_one_row_with_earliest_project_as_origin_cwd() {
        let (_dir, db) = temp_db();
        let ledger = |path: &str, key: &str, project: &str, project_ts_ms: i64, last_ts_ms: i64| {
            LedgerFileRow {
                path: path.into(),
                session_key: key.into(),
                project: project.into(),
                project_ts_ms,
                last_ts_ms,
                interactions: 2,
                tool_calls: 3,
            }
        };
        rollup_db::add_ledger_row(&db, &ledger("/a.jsonl", "s1", "/repo/sub", 200, NOW)).unwrap();
        rollup_db::add_ledger_row(&db, &ledger("/b.jsonl", "s1", "/repo", 100, NOW - 5)).unwrap();
        rollup_db::add_ledger_row(&db, &ledger("/c.jsonl", "bare", "", 0, NOW)).unwrap();
        rollup_db::add_ledger_row(
            &db,
            &LedgerFileRow {
                interactions: 0,
                tool_calls: 0,
                ..ledger("/d.jsonl", "idle", "", 0, NOW)
            },
        )
        .unwrap();
        for path in ["/a.jsonl", "/b.jsonl"] {
            rollup_db::add_ledger_model_row(
                &db,
                &LedgerModelRow {
                    path: path.into(),
                    session_key: "s1".into(),
                    model: "m1".into(),
                    input_tokens: 1,
                    output_tokens: 2,
                    cache_read: 3,
                    cache_creation: 4,
                },
            )
            .unwrap();
        }
        let rows = read_rollup_ledger(&db).unwrap();
        assert_eq!(rows.len(), 2, "the idle session is filtered out");
        let s1 = rows.iter().find(|r| r.id == "claude:s1").unwrap();
        assert_eq!(s1.project_path, "/repo");
        assert_eq!(s1.project_name, "repo");
        assert_eq!(s1.timestamp_ms, NOW);
        assert_eq!(s1.date, fmt_date(NOW));
        assert_eq!((s1.interactions, s1.tool_calls, s1.tokens), (4, 6, 20));
        assert_eq!(s1.model, "claude:m1");
        assert_eq!(s1.cost_basis, LedgerCostBasis::Usage);
        let bare = rows.iter().find(|r| r.id == "claude:bare").unwrap();
        assert_eq!(
            (bare.model.as_str(), bare.project_name.as_str()),
            ("n/a", "n/a")
        );
        assert_eq!(bare.cost_basis, LedgerCostBasis::Unavailable);
    }

    #[test]
    fn history_skips_blank_and_malformed_lines_and_sorts_session_ids() {
        let env = TestEnv::new();
        let ts = 1_790_858_096_789_i64;
        let lines = [
            String::new(),
            "{not json".into(),
            format!(r#"{{"timestamp":{ts},"project":"/p","sessionId":"b"}}"#),
            "   ".into(),
            format!(
                r#"{{"timestamp":{},"project":"/p","sessionId":"a"}}"#,
                ts - 1000
            ),
            r#"{"project":"/q"}"#.into(),
            format!(r#"{{"timestamp":{ts},"project":""}}"#),
        ];
        write(
            &env.dir.path().join(".claude/history.jsonl"),
            &(lines.join("\n") + "\n"),
        );
        let history = parse_history(NOW);
        let date = fmt_date(ts);
        assert_eq!(history.daily_history[&date].message_count, 3);
        assert_eq!(history.daily_hour_counts[&date].iter().sum::<i64>(), 3);
        assert_eq!(history.week_hour_matrix.iter().flatten().sum::<i64>(), 3);
        assert_eq!(
            history.by_project["/p"],
            HistoryProject {
                message_count: 2,
                first_seen: ts - 1000,
                last_seen: ts,
                path: "/p".into()
            }
        );
        assert_eq!(
            (
                history.by_project["/q"].first_seen,
                history.by_project["/q"].last_seen
            ),
            (NOW, 0)
        );
        assert_eq!(history.by_project.len(), 2);
        let json = serde_json::to_value(&history).unwrap();
        assert_eq!(json["dailyHistory"][&date]["sessionIds"], json!(["a", "b"]));
    }

    #[test]
    fn missing_history_is_empty() {
        let _env = TestEnv::new();
        assert_eq!(parse_history(NOW), History::default());
    }

    #[test]
    fn usage_limits_branches() {
        let env = TestEnv::new();
        env.set("TOKEN_ATLAS_NOW_MS", NOW.to_string());
        let file = env.dir.path().join(".cache/token-atlas/rate-limits.json");

        let missing = read_usage_limits(&ctx());
        assert_eq!(missing.error.as_deref(), Some("missing"));
        assert_eq!(missing.path, "~/.cache/token-atlas/rate-limits.json");
        assert!(missing.stale);

        write(&file, "{nope");
        let bad = read_usage_limits(&ctx());
        assert!(bad.error.is_some_and(|e| e != "missing"));

        write(&file, "null");
        assert_eq!(
            read_usage_limits(&ctx()).error.as_deref(),
            Some("unreadable")
        );

        write(
            &file,
            &format!(r#"{{"capturedAt":"x","capturedAtEpochMs":{}}}"#, NOW - 1000),
        );
        let no_limits = read_usage_limits(&ctx());
        assert_eq!(no_limits.error.as_deref(), Some("missing-rate-limits"));
        assert_eq!(no_limits.captured_at.as_deref(), Some("x"));
        assert!(!no_limits.stale);

        let old = Timestamp::from_millisecond(NOW - 300_001).unwrap();
        write(
            &file,
            &format!(
                r#"{{"capturedAt":"{old}","rate_limits":{{"five_hour":{{"used_percentage":40,"resets_at":{}}}}}}}"#,
                NOW / 1000 + 3600
            ),
        );
        let stale = read_usage_limits(&ctx());
        assert!(stale.stale);
        assert_eq!(stale.error, None);
        let five = stale.five_hour.clone().unwrap();
        assert_eq!(five.used_percent, Some(40.0));
        assert_eq!(five.duration_ms, FIVE_HOUR_MS);
        assert_eq!(five.remaining_ms, Some(3_600_000.0));
        assert_eq!(stale.weekly, None);
        assert!(serde_json::to_value(&stale).unwrap().get("plan").is_none());

        write(
            &file,
            &format!(r#"{{"capturedAtEpochMs":{}}}"#, NOW - 300_000),
        );
        assert!(!read_usage_limits(&ctx()).stale);
        write(&file, "{}");
        assert!(read_usage_limits(&ctx()).stale);
    }

    fn limits_record(account: &str, captured_ms: i64, used: i64) -> String {
        json!({"capturedAt": format!("at-{captured_ms}"), "capturedAtEpochMs": captured_ms,
               "rate_limits": {"five_hour": {"used_percentage": used}}, "account": account})
        .to_string()
    }

    fn import_limits(id: &str, record: &str) {
        std::fs::create_dir_all(paths::hosts_dir()).unwrap();
        let db = Connection::open(paths::host_db_path(id)).unwrap();
        db.execute_batch("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)")
            .unwrap();
        db.execute(
            "INSERT OR REPLACE INTO meta VALUES ('rate_limits', ?1)",
            [record],
        )
        .unwrap();
    }

    #[test]
    fn the_newest_capture_of_the_same_account_wins_across_hosts() {
        const X: &str = "11111111-1111-4111-8111-111111111111";
        const Y: &str = "22222222-2222-4222-8222-222222222222";
        let env = TestEnv::new();
        env.set("TOKEN_ATLAS_NOW_MS", NOW.to_string());
        let used = || {
            read_usage_limits(&ctx())
                .five_hour
                .and_then(|window| window.used_percent)
        };
        import_limits(X, &limits_record("a:o", NOW - 1000, 30));
        assert_eq!(used(), None, "no local account");

        write(
            &paths::claude_json(),
            r#"{"oauthAccount":{"accountUuid":"a","organizationUuid":"o"}}"#,
        );
        assert_eq!(used(), Some(30.0), "no local capture");

        write(
            &paths::rate_limits_cache(),
            &limits_record("a:o", NOW - 2000, 20),
        );
        assert_eq!(used(), Some(30.0), "imported is newer");
        assert!(!read_usage_limits(&ctx()).stale);

        import_limits(Y, &limits_record("a:other", NOW - 10, 90));
        assert_eq!(used(), Some(30.0), "another organization");

        import_limits(Y, &limits_record("a:o", NOW + 60_000, 91));
        assert_eq!(used(), Some(30.0), "a clock ahead of ours");

        import_limits(Y, &limits_record("a:o", NOW - 500, 40));
        assert_eq!(used(), Some(40.0), "newest of two hosts");

        write(
            &paths::rate_limits_cache(),
            &limits_record("a:o", NOW - 100, 50),
        );
        assert_eq!(used(), Some(50.0), "local is newest");
        assert_eq!(
            exportable_rate_limits().unwrap()["capturedAtEpochMs"],
            NOW - 100
        );
    }

    #[test]
    fn load_errors_and_fallbacks() {
        let env = TestEnv::new();
        let home = env.dir.path();
        write(&home.join(".claude/projects/p/a.jsonl"), "");
        write(&home.join(".claude/projects/p/b.jsonl"), "");
        let err = load(&ctx()).err().unwrap().to_string();
        assert!(err.starts_with("Missing or unreadable: "), "{err}");

        write(
            &home.join(".claude/stats-cache.json"),
            r#"{"version":2,"extra":1}"#,
        );
        write(&home.join("not-a-dir"), "");
        env.set("TOKEN_ATLAS_ROLLUP_DB", home.join("not-a-dir/rollup.db"));
        let src = load(&ctx()).unwrap();
        assert_eq!(src.transcript_file_count, 2);
        assert!(src.usage.model_usage.is_empty());
        assert!(src.ledger.is_empty());
        let json = source_json(&ctx(), &src);
        assert_eq!(json["statsCache"], json!({"version": 2, "extra": 1}));
        assert_eq!(json["transcriptFileCount"], json!(2));
        assert_eq!(json["usageLimits"]["error"], json!("missing"));
        assert_eq!(src.rollup_schema_newer, None);
    }

    fn stamp_schema(path: &Path, version: &str) {
        let db = Connection::open(path).unwrap();
        db.execute_batch("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)")
            .unwrap();
        db.execute(
            "INSERT INTO meta (key, value) VALUES ('schema_version', ?)",
            [version],
        )
        .unwrap();
    }

    #[test]
    fn load_names_a_rollup_newer_than_this_build() {
        let env = TestEnv::new();
        let home = env.dir.path();
        write(&home.join(".claude/stats-cache.json"), r#"{"version":2}"#);
        write(&home.join(".claude/projects/p/a.jsonl"), "");
        let db = home.join("rollup.db");
        env.set("TOKEN_ATLAS_ROLLUP_DB", &db);
        let newer = rollup_db::SCHEMA_VERSION + 1;
        stamp_schema(&db, &newer.to_string());

        let src = load(&ctx()).unwrap();
        assert_eq!(
            src.rollup_schema_newer,
            Some(NewerRollupSchema {
                database: newer,
                build: rollup_db::SCHEMA_VERSION,
            })
        );
        assert_eq!(src.transcript_file_count, 1);
        assert!(src.usage.model_usage.is_empty());
    }

    #[test]
    fn load_keeps_the_plain_fallback_for_a_schema_that_is_not_newer() {
        let env = TestEnv::new();
        let home = env.dir.path();
        write(&home.join(".claude/stats-cache.json"), r#"{"version":2}"#);
        let db = home.join("rollup.db");
        env.set("TOKEN_ATLAS_ROLLUP_DB", &db);
        stamp_schema(&db, "garbage");

        let src = load(&ctx()).unwrap();
        assert_eq!(src.rollup_schema_newer, None);
    }

    #[test]
    fn load_reads_no_transcript_bytes_once_the_rollup_is_current() {
        let env = TestEnv::new();
        let home = env.dir.path();
        write(&home.join(".claude/stats-cache.json"), r#"{"version":2}"#);
        let transcript = home.join(".claude/projects/p/a.jsonl");
        let line = r#"{"type":"assistant","sessionId":"s","requestId":"r","uuid":"u1","timestamp":"2026-09-28T15:00:00.000Z","cwd":"/w","message":{"id":"m","model":"claude-opus-4-7","usage":{"input_tokens":7,"output_tokens":2},"content":[{"type":"text","text":"x"}]}}"#;
        write(&transcript, &format!("{line}\n"));
        let first = load(&ctx()).unwrap();
        dbg!(
            first.usage.model_usage.keys().collect::<Vec<_>>(),
            first.transcript_file_count
        );
        let tokens = first.usage.model_usage["claude-opus-4-7"].input_tokens;
        assert_eq!(tokens, 7);

        let rewritten = line
            .replace(r#""sessionId":"s""#, r#""sessionId":"t""#)
            .replace(r#""requestId":"r""#, r#""requestId":"q""#)
            .replace(r#""uuid":"u1""#, r#""uuid":"u2""#)
            .replace(r#""input_tokens":7"#, r#""input_tokens":9"#);
        assert_eq!(rewritten.len(), line.len());
        write(&transcript, &format!("{rewritten}\n"));
        let second = load(&ctx()).unwrap();
        assert_eq!(second.transcript_file_count, 1);
        assert_eq!(
            second.usage.model_usage["claude-opus-4-7"].input_tokens,
            tokens
        );
        assert_eq!(second.ledger.len(), first.ledger.len());
        assert_eq!(second.ledger[0].tokens, first.ledger[0].tokens);
    }

    #[test]
    fn stats_cache_passes_unknown_top_level_keys_through() {
        let src = json!({"version": 2, "dailyModelTokensVersion": 1, "future": {"a": [1]}});
        let cache: StatsCache = serde_json::from_value(src.clone()).unwrap();
        assert_eq!(serde_json::to_value(&cache).unwrap(), src);
    }
}

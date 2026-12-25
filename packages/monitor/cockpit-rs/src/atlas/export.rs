use super::claude::StatsCacheDailyActivity;
use super::codex::{self, CodexTokenUsage, Thread};
use super::host::{self, Config};
use super::model::{Ctx, InternalLedgerRow, ProviderUsage, ledger_project_name, now_ms};
use super::rollup_db::{self, HourlyRow, REQUESTS_BACKFILL_PENDING, get_meta, open_rollup_db};
use super::{claude, opencode, paths};
use crate::process_alive;
use crate::server::{json_error, static_files};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use indexmap::IndexMap;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::process::Child;

pub(super) const EXPORT_PATH: &str = "/api/export";

#[derive(Debug, Default, PartialEq)]
pub(super) struct ExportQuery {
    since: Option<i64>,
    generation: Option<String>,
}

impl ExportQuery {
    pub(super) fn parse(query: Option<&str>) -> Self {
        let mut parsed = Self::default();
        for pair in query.unwrap_or_default().split('&') {
            match pair.split_once('=') {
                Some(("since", value)) => {
                    parsed.since = value.parse::<i64>().ok().filter(|since| *since >= 0)
                }
                Some(("generation", value)) if !value.is_empty() => {
                    parsed.generation = Some(value.to_owned())
                }
                _ => {}
            }
        }
        parsed
    }
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ExportRequest {
    pub(super) key: String,
    pub(super) session: String,
    pub(super) ts: i64,
    pub(super) hour: i64,
    pub(super) project: String,
    pub(super) model: String,
    pub(super) input: i64,
    pub(super) output: i64,
    pub(super) cache_read: i64,
    pub(super) cache_creation: i64,
    pub(super) reasoning: i64,
    pub(super) seq: i64,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub(super) struct ExportMark {
    pub(super) session: String,
    pub(super) ts: i64,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ExportLegacy {
    pub(super) hour: i64,
    pub(super) project: String,
    pub(super) model: String,
    pub(super) input: i64,
    pub(super) output: i64,
    pub(super) cache_read: i64,
    pub(super) cache_creation: i64,
    pub(super) reasoning: i64,
    pub(super) messages: i64,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ExportOpenCodeHour {
    pub(super) hour: i64,
    pub(super) model: String,
    pub(super) input: i64,
    pub(super) output: i64,
    pub(super) cache_read: i64,
    pub(super) cache_creation: i64,
    pub(super) reasoning: i64,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ExportOpenCodeProject {
    pub(super) project: String,
    pub(super) model: String,
    pub(super) input: i64,
    pub(super) output: i64,
    pub(super) cache_read: i64,
    pub(super) cache_creation: i64,
    pub(super) reasoning: i64,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub(super) struct ExportPrompts {
    pub(super) session: String,
    pub(super) project: String,
    pub(super) ts: Vec<i64>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct EventRecord<'a> {
    timestamp_ms: i64,
    usage: &'a CodexTokenUsage,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct SummaryRecord<'a> {
    timestamp_ms: i64,
    cwd: String,
    model: Option<&'a str>,
    token_usage: Option<&'a CodexTokenUsage>,
    token_events: Vec<EventRecord<'a>>,
    user_messages: i64,
    tool_calls: i64,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct ThreadRecord<'a> {
    created_ms: i64,
    updated_ms: i64,
    cwd: Option<String>,
    model: Option<&'a str>,
    tokens_used: Option<i64>,
    summary: Option<SummaryRecord<'a>>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportThread<'a> {
    id: &'a str,
    record: ThreadRecord<'a>,
    input: i64,
    cached_input: i64,
    output: i64,
    reasoning_output: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportPayload<'a> {
    version: i64,
    host: &'a str,
    name: &'a str,
    home: &'static str,
    generation: String,
    cursor: i64,
    full: bool,
    requests: Vec<ExportRequest>,
    marks: Vec<ExportMark>,
    codex_threads: Vec<ExportThread<'a>>,
    opencode_hourly: Vec<ExportOpenCodeHour>,
    opencode_projects: Vec<ExportOpenCodeProject>,
    legacy: Vec<ExportLegacy>,
    rate_limits: Option<serde_json::Value>,
    ledger: Vec<InternalLedgerRow>,
    prompts: Vec<ExportPrompts>,
    daily_activity: Vec<StatsCacheDailyActivity>,
}

struct RollupPart {
    generation: String,
    cursor: i64,
    full: bool,
    requests: Vec<ExportRequest>,
    marks: Vec<ExportMark>,
    legacy: Vec<ExportLegacy>,
}

fn tokens_equal(given: &[u8], expected: &[u8]) -> bool {
    if given.len() != expected.len() {
        return false;
    }
    given
        .iter()
        .zip(expected)
        .fold(0u8, |acc, (a, b)| acc | (a ^ b))
        == 0
}

pub(super) fn authorized(headers: &HeaderMap, config: &Config) -> bool {
    let Some(listen) = config.listen.as_ref() else {
        return false;
    };
    if !host::listen_token_valid(&listen.token) {
        return false;
    }
    headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.as_bytes().strip_prefix(b"Bearer "))
        .is_some_and(|given| tokens_equal(given, listen.token.as_bytes()))
}

fn rollup_part(
    conn: &Connection,
    query: &ExportQuery,
    host_id: &str,
    home: &str,
) -> rusqlite::Result<RollupPart> {
    let tx = conn.unchecked_transaction()?;
    let generation = rollup_db::generation(&tx)?.unwrap_or_default();
    let cursor = get_meta(&tx, "request_seq")?
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    let delta_from = match (query.since, query.generation.as_deref()) {
        (Some(since), Some(asked)) if asked == generation && since <= cursor => Some(since),
        _ => None,
    };
    let requests = tx
        .prepare(
            "SELECT request_key, session_key, ts_ms, hour_ms, project, model, input_tokens,
                    output_tokens, cache_read, cache_creation, reasoning, seq
               FROM usage_requests WHERE seq > ? ORDER BY seq",
        )?
        .query_map([delta_from.unwrap_or(i64::MIN)], |row| {
            Ok(ExportRequest {
                key: host::home_relative(&row.get::<_, String>(0)?, home),
                session: row.get(1)?,
                ts: row.get(2)?,
                hour: row.get(3)?,
                project: host::home_relative(&row.get::<_, String>(4)?, home),
                model: row.get(5)?,
                input: row.get(6)?,
                output: row.get(7)?,
                cache_read: row.get(8)?,
                cache_creation: row.get(9)?,
                reasoning: row.get(10)?,
                seq: row.get(11)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let marks = rollup_db::origin_marks(&tx)?
        .into_iter()
        .filter(|(_, host, _)| host == host_id)
        .map(|(session, _, ts)| ExportMark { session, ts })
        .collect();
    let legacy = rollup_db::legacy_residual(&tx)?
        .into_iter()
        .map(|row: HourlyRow| ExportLegacy {
            hour: row.hour_ms,
            project: host::home_relative(&row.project, home),
            model: row.model,
            input: row.input_tokens,
            output: row.output_tokens,
            cache_read: row.cache_read,
            cache_creation: row.cache_creation,
            reasoning: row.reasoning,
            messages: row.message_count,
        })
        .collect();
    tx.commit()?;
    Ok(RollupPart {
        generation,
        cursor,
        full: delta_from.is_none(),
        requests,
        marks,
        legacy,
    })
}

fn thread_record<'a>(thread: &'a Thread, home: &str) -> ThreadRecord<'a> {
    let index = thread.index.as_ref();
    let session = thread.session.as_ref();
    let (created_ms, updated_ms) = codex::thread_times(index, session);
    ThreadRecord {
        created_ms,
        updated_ms,
        cwd: index
            .and_then(|row| row.cwd.as_deref())
            .map(|cwd| host::home_relative(cwd, home)),
        model: index.and_then(|row| row.model.as_deref()),
        tokens_used: index.and_then(|row| row.tokens_used),
        summary: session.map(|summary| SummaryRecord {
            timestamp_ms: summary.timestamp_ms,
            cwd: host::home_relative(&summary.cwd, home),
            model: summary.model.as_deref(),
            token_usage: summary.token_usage.as_ref(),
            token_events: summary
                .token_events
                .iter()
                .map(|event| EventRecord {
                    timestamp_ms: event.timestamp_ms,
                    usage: &event.usage,
                })
                .collect(),
            user_messages: summary.user_messages,
            tool_calls: summary.tool_calls,
        }),
    }
}

fn export_threads<'a>(threads: &'a IndexMap<String, Thread>, home: &str) -> Vec<ExportThread<'a>> {
    threads
        .iter()
        .filter(|(id, _)| !id.contains(['/', '\\']))
        .map(|(id, thread)| {
            let usage = thread
                .session
                .as_ref()
                .and_then(|summary| summary.token_usage.as_ref());
            let total =
                |field: fn(&CodexTokenUsage) -> Option<i64>| usage.and_then(field).unwrap_or(0);
            ExportThread {
                id,
                record: thread_record(thread, home),
                input: total(|u| u.input_tokens),
                cached_input: total(|u| u.cached_input_tokens),
                output: total(|u| u.output_tokens),
                reasoning_output: total(|u| u.reasoning_output_tokens),
            }
        })
        .collect()
}

fn opencode_rows(
    usage: &ProviderUsage,
    home: &str,
) -> (Vec<ExportOpenCodeHour>, Vec<ExportOpenCodeProject>) {
    let hourly = usage
        .hourly_usage
        .values()
        .flat_map(|bucket| {
            bucket
                .usage_by_model
                .iter()
                .map(|(model, u)| ExportOpenCodeHour {
                    hour: bucket.timestamp_ms,
                    model: model.clone(),
                    input: u.input_tokens,
                    output: u.output_tokens,
                    cache_read: u.cache_read_input_tokens,
                    cache_creation: u.cache_creation_input_tokens,
                    reasoning: u.reasoning_output_tokens.unwrap_or(0),
                })
        })
        .collect();
    let projects = usage
        .project_model_usage
        .iter()
        .flat_map(|(project, models)| {
            models.iter().map(|(model, u)| ExportOpenCodeProject {
                project: host::home_relative(project, home),
                model: model.clone(),
                input: u.input_tokens,
                output: u.output_tokens,
                cache_read: u.cache_read_input_tokens,
                cache_creation: u.cache_creation_input_tokens,
                reasoning: u.reasoning_output_tokens.unwrap_or(0),
            })
        })
        .collect();
    (hourly, projects)
}

fn export_ledger(
    rows: impl IntoIterator<Item = InternalLedgerRow>,
    home: &str,
) -> Vec<InternalLedgerRow> {
    rows.into_iter()
        .map(|mut row| {
            row.project_path = host::home_relative(&row.project_path, home);
            row.project_name = ledger_project_name(&row.project_path);
            row
        })
        .collect()
}

fn export_prompts(prompts: Vec<claude::Prompt>, home: &str) -> Vec<ExportPrompts> {
    let mut grouped: IndexMap<(String, String), Vec<i64>> = IndexMap::new();
    for prompt in prompts {
        let project = host::home_relative(&prompt.project, home);
        grouped
            .entry((prompt.session, project))
            .or_default()
            .push(prompt.ts_ms);
    }
    grouped
        .into_iter()
        .map(|((session, project), ts)| ExportPrompts {
            session,
            project,
            ts,
        })
        .collect()
}

enum Built {
    BackfillPending,
    Body(Vec<u8>),
}

fn build_body(ctx: &Ctx, query: &ExportQuery, gzip: bool) -> anyhow::Result<Built> {
    let mut conn = open_rollup_db(&paths::rollup_db_path())?;
    if get_meta(&conn, REQUESTS_BACKFILL_PENDING)?.as_deref() == Some("1") {
        return Ok(Built::BackfillPending);
    }
    let host_id = host::host_id()?;
    let name = host::display_name(&host::load_config());
    let home = super::merge::local_home();
    let rollup = rollup_part(&conn, query, &host_id, &home)?;
    let (_, threads, _) = codex::load_threads(Some(&mut conn), now_ms());
    let (opencode_usage, opencode_ledger) = opencode::load(ctx)
        .map(|source| (source.usage, source.ledger))
        .unwrap_or_default();
    let (opencode_hourly, opencode_projects) = opencode_rows(&opencode_usage, &home);
    let ledger = claude::read_rollup_ledger(&conn)?
        .into_iter()
        .chain(opencode_ledger);
    let payload = ExportPayload {
        version: 1,
        host: &host_id,
        name: &name,
        home: "~",
        generation: rollup.generation,
        cursor: rollup.cursor,
        full: rollup.full,
        requests: rollup.requests,
        marks: rollup.marks,
        codex_threads: export_threads(&threads, &home),
        opencode_hourly,
        opencode_projects,
        legacy: rollup.legacy,
        rate_limits: claude::exportable_rate_limits(),
        ledger: export_ledger(ledger, &home),
        prompts: export_prompts(claude::read_prompts(), &home),
        daily_activity: claude::read_daily_activity(),
    };
    let json = serde_json::to_vec(&payload)?;
    Ok(Built::Body(if gzip {
        static_files::gzip6(&json)?
    } else {
        json
    }))
}

pub(super) async fn handle(
    ctx: Ctx,
    headers: &HeaderMap,
    query: Option<&str>,
    nudge: fn() -> Option<Child>,
) -> Response {
    if !authorized(headers, &host::load_config()) {
        return json_error(StatusCode::UNAUTHORIZED, "unauthorized");
    }
    // serve is long-running, so an unreaped nudge child would stay a zombie.
    if let Some(child) = nudge() {
        process_alive::reap_in_background(child);
    }
    let query = ExportQuery::parse(query);
    let gzip = static_files::accepts_gzip(headers);
    // serve runs a current-thread runtime: opening (and maybe migrating) rollup.db there would stall every route.
    let built = tokio::task::spawn_blocking(move || build_body(&ctx, &query, gzip)).await;
    match built {
        Ok(Ok(Built::BackfillPending)) => {
            json_error(StatusCode::SERVICE_UNAVAILABLE, "backfill pending")
        }
        Ok(Ok(Built::Body(body))) => {
            let mut response_headers = HeaderMap::new();
            response_headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/json"),
            );
            if gzip {
                response_headers.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
            }
            (StatusCode::OK, response_headers, body).into_response()
        }
        Ok(Err(error)) => json_error(StatusCode::INTERNAL_SERVER_ERROR, &error.to_string()),
        Err(error) => json_error(StatusCode::INTERNAL_SERVER_ERROR, &error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atlas::codex::{CodexSessionSummary, CodexTokenEvent, IndexRow};
    use crate::atlas::dedup::BilledTokens;
    use crate::atlas::host::Listen;
    use crate::atlas::rollup_db::{RequestRow, add_hourly_row, insert_origin_mark, upsert_request};
    use crate::paths::tests::TestEnv;
    use serde_json::{Value, json};
    use std::path::Path;

    const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const HOST: &str = "11111111-1111-4111-8111-111111111111";

    fn no_nudge() -> Option<Child> {
        None
    }

    fn config(token: &str) -> Config {
        Config {
            listen: Some(Listen {
                addr: "127.0.0.1:1".into(),
                token: token.into(),
            }),
            ..Config::default()
        }
    }

    fn bearer(value: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(header::AUTHORIZATION, HeaderValue::from_str(value).unwrap());
        headers
    }

    #[test]
    fn only_the_configured_64_hex_token_authorizes() {
        let right = bearer(&format!("Bearer {TOKEN}"));
        assert!(authorized(&right, &config(TOKEN)));
        let wrong = format!("Bearer {}", TOKEN.replace('0', "1"));
        assert!(!authorized(&bearer(&wrong), &config(TOKEN)));
        assert!(!authorized(&bearer("Bearer "), &config(TOKEN)));
        assert!(!authorized(&bearer("Bearer 0123"), &config(TOKEN)));
        assert!(!authorized(&HeaderMap::new(), &config(TOKEN)));
        assert!(!authorized(
            &bearer(&format!("Basic {TOKEN}")),
            &config(TOKEN)
        ));
        assert!(!authorized(&right, &Config::default()));
        assert!(!authorized(&bearer("Bearer abc"), &config("abc")));
        let non_hex = "g".repeat(64);
        assert!(!authorized(
            &bearer(&format!("Bearer {non_hex}")),
            &config(&non_hex)
        ));
        assert!(!tokens_equal(b"abc", b"abcd"));
        assert!(tokens_equal(b"abcd", b"abcd"));
    }

    fn db() -> Connection {
        open_rollup_db(Path::new(":memory:")).unwrap()
    }

    fn insert(conn: &mut Connection, key: &str, hour_ms: i64, project: &str, output: i64) {
        let tx = conn.transaction().unwrap();
        upsert_request(
            &tx,
            &RequestRow {
                request_key: key.into(),
                session_key: "s1".into(),
                ts_ms: hour_ms + 1,
                hour_ms,
                project: project.into(),
                model: "claude:m".into(),
                tokens: BilledTokens {
                    output_tokens: output,
                    ..BilledTokens::default()
                },
            },
        )
        .unwrap();
        tx.commit().unwrap();
    }

    fn query(since: Option<&str>, generation: Option<&str>) -> ExportQuery {
        let mut parts = Vec::new();
        if let Some(since) = since {
            parts.push(format!("since={since}"));
        }
        if let Some(generation) = generation {
            parts.push(format!("generation={generation}"));
        }
        ExportQuery::parse(Some(&parts.join("&")))
    }

    fn keys(part: &RollupPart) -> Vec<&str> {
        part.requests.iter().map(|r| r.key.as_str()).collect()
    }

    #[test]
    fn full_is_sent_unless_since_and_generation_both_match() {
        let mut conn = db();
        insert(&mut conn, "a", 3_600_000, "/p", 1);
        insert(&mut conn, "b", 3_600_000, "/p", 1);
        let generation = rollup_db::generation(&conn).unwrap().unwrap();
        let part = |q: ExportQuery| rollup_part(&conn, &q, HOST, "/home/u").unwrap();

        let all = part(query(None, None));
        assert!(all.full);
        assert_eq!(keys(&all), ["a", "b"]);
        assert_eq!(all.cursor, 2);
        assert_eq!(all.generation, generation);

        let delta = part(query(Some("1"), Some(&generation)));
        assert!(!delta.full);
        assert_eq!(keys(&delta), ["b"]);
        let empty = part(query(Some("2"), Some(&generation)));
        assert!(!empty.full);
        assert!(empty.requests.is_empty());

        for q in [
            query(Some("1"), None),
            query(Some("1"), Some("other")),
            query(Some("3"), Some(&generation)),
            query(Some("x"), Some(&generation)),
            query(Some("-1"), Some(&generation)),
        ] {
            let got = part(q);
            assert!(got.full);
            assert_eq!(keys(&got), ["a", "b"]);
        }
    }

    #[test]
    fn cursor_is_zero_on_an_empty_db() {
        let part = rollup_part(&db(), &ExportQuery::default(), HOST, "").unwrap();
        assert_eq!(part.cursor, 0);
        assert!(part.full);
    }

    #[test]
    fn an_old_hour_ingested_late_rides_the_delta() {
        let mut conn = db();
        insert(&mut conn, "new", 100 * 3_600_000, "/p", 1);
        let generation = rollup_db::generation(&conn).unwrap().unwrap();
        insert(&mut conn, "old", 3_600_000, "/p", 1);
        let part = rollup_part(&conn, &query(Some("1"), Some(&generation)), HOST, "").unwrap();
        assert_eq!(keys(&part), ["old"]);
        assert_eq!(part.requests[0].hour, 3_600_000);
        assert_eq!(part.requests[0].seq, 2);
    }

    #[test]
    fn marks_are_only_the_local_hosts() {
        let conn = db();
        insert_origin_mark(&conn, "s1", HOST, 5).unwrap();
        insert_origin_mark(&conn, "s2", "22222222-2222-4222-8222-222222222222", 6).unwrap();
        let part = rollup_part(&conn, &ExportQuery::default(), HOST, "").unwrap();
        assert_eq!(
            part.marks,
            [ExportMark {
                session: "s1".into(),
                ts: 5
            }]
        );
    }

    #[test]
    fn legacy_exports_only_uncovered_residuals() {
        let mut conn = db();
        let bucket = |hour_ms: i64, output: i64| HourlyRow {
            hour_ms,
            project: "/home/u/x".into(),
            model: "claude:m".into(),
            output_tokens: output,
            message_count: 1,
            ..HourlyRow::default()
        };
        add_hourly_row(&conn, &bucket(3_600_000, 10)).unwrap();
        add_hourly_row(&conn, &bucket(7_200_000, 5)).unwrap();
        insert(&mut conn, "covered", 7_200_000, "/home/u/x", 5);
        let part = rollup_part(&conn, &ExportQuery::default(), HOST, "/home/u").unwrap();
        assert_eq!(
            part.legacy,
            [ExportLegacy {
                hour: 3_600_000,
                project: "~/x".into(),
                model: "claude:m".into(),
                input: 0,
                output: 10,
                cache_read: 0,
                cache_creation: 0,
                reasoning: 0,
                messages: 1,
            }]
        );
    }

    #[test]
    fn projects_are_home_relative() {
        let mut conn = db();
        insert(&mut conn, "a", 3_600_000, "/home/u/x", 1);
        insert(&mut conn, "b", 3_600_000, "/opt/x", 1);
        let part = rollup_part(&conn, &ExportQuery::default(), HOST, "/home/u").unwrap();
        let projects: Vec<&str> = part.requests.iter().map(|r| r.project.as_str()).collect();
        assert_eq!(projects, ["~/x", "/opt/x"]);
    }

    #[test]
    fn fallback_request_keys_are_home_relative() {
        let mut conn = db();
        insert(
            &mut conn,
            "/home/u/.claude/projects/p/s.jsonl:42",
            3_600_000,
            "/home/u/x",
            1,
        );
        insert(&mut conn, "req_1:msg_1", 3_600_000, "/home/u/x", 1);
        let part = rollup_part(&conn, &ExportQuery::default(), HOST, "/home/u").unwrap();
        assert_eq!(
            keys(&part),
            ["~/.claude/projects/p/s.jsonl:42", "req_1:msg_1"]
        );
    }

    fn usage(input: i64, cached: i64, output: i64, reasoning: i64) -> CodexTokenUsage {
        let mut usage = CodexTokenUsage::default();
        usage.input_tokens = Some(input);
        usage.cached_input_tokens = Some(cached);
        usage.output_tokens = Some(output);
        usage.reasoning_output_tokens = Some(reasoning);
        usage
    }

    fn thread(id: &str, session: bool) -> Thread {
        Thread {
            id: id.into(),
            row_id: Some(id.into()),
            index: Some(IndexRow {
                created_at: Some(1_700_000_000),
                updated_at: Some(1_700_000_600),
                cwd: Some("/home/u/proj".into()),
                model: Some("gpt-5".into()),
                tokens_used: Some(900),
            }),
            session: session.then(|| CodexSessionSummary {
                id: Some(id.into()),
                timestamp_ms: 1_700_000_000_123,
                cwd: "/home/u/proj".into(),
                model: Some("gpt-5".into()),
                token_usage: Some(usage(500, 100, 300, 50)),
                token_events: vec![CodexTokenEvent {
                    timestamp_ms: 1_700_000_100_000,
                    usage: usage(500, 100, 300, 50),
                }],
                user_messages: 3,
                tool_calls: 4,
            }),
            source: Some("/home/u/.codex/sessions/rollout-secret.jsonl".into()),
            files: vec!["/home/u/.codex/sessions/rollout-secret.jsonl".into()],
        }
    }

    fn exported(threads: &IndexMap<String, Thread>) -> Value {
        serde_json::to_value(export_threads(threads, "/home/u")).unwrap()
    }

    #[test]
    fn codex_record_carries_exactly_six_keys_and_no_rollout() {
        let threads = IndexMap::from([("t1".to_owned(), thread("t1", true))]);
        let value = exported(&threads);
        let record = &value[0]["record"];
        let mut keys: Vec<&str> = record
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        keys.sort();
        assert_eq!(
            keys,
            [
                "createdMs",
                "cwd",
                "model",
                "summary",
                "tokensUsed",
                "updatedMs"
            ]
        );
        assert_eq!(record["cwd"], "~/proj");
        assert_eq!(record["summary"]["cwd"], "~/proj");
        assert_eq!(record["createdMs"], 1_700_000_000_000i64);
        let text = value.to_string();
        assert!(!text.contains("rollout"), "{text}");
        assert!(!text.contains("title"), "{text}");
        assert!(!text.contains("/home/u"), "{text}");
        assert_eq!(value[0]["input"], 500);
        assert_eq!(value[0]["cachedInput"], 100);
        assert_eq!(value[0]["output"], 300);
        assert_eq!(value[0]["reasoningOutput"], 50);
    }

    #[test]
    fn index_only_thread_has_a_null_summary_and_zero_tokens() {
        let threads = IndexMap::from([("t1".to_owned(), thread("t1", false))]);
        let value = exported(&threads);
        assert_eq!(value[0]["record"]["summary"], Value::Null);
        for field in ["input", "cachedInput", "output", "reasoningOutput"] {
            assert_eq!(value[0][field], 0, "{field}");
        }
    }

    #[test]
    fn threads_keyed_by_a_path_are_left_out() {
        let threads: IndexMap<String, Thread> = [
            "/home/u/.codex/sessions/x.jsonl",
            "C:\\Users\\u\\.codex\\x.jsonl",
            "plain-id",
        ]
        .into_iter()
        .map(|id| (id.to_owned(), thread(id, true)))
        .collect();
        let ids: Vec<Value> = exported(&threads)
            .as_array()
            .unwrap()
            .iter()
            .map(|entry| entry["id"].clone())
            .collect();
        assert_eq!(ids, [json!("plain-id")]);
    }

    #[test]
    fn thread_from_record_round_trips_the_record() {
        for with_session in [true, false] {
            let original = thread("t1", with_session);
            let record = serde_json::to_value(thread_record(&original, "")).unwrap();
            let (row, rebuilt) = codex::thread_from_record("t1", &record);
            assert_eq!(row.id.as_deref(), Some("t1"));
            assert_eq!(row.rollout_path, None);
            assert!(rebuilt.files.is_empty() && rebuilt.source.is_none());
            let again = serde_json::to_value(thread_record(&rebuilt, "")).unwrap();
            assert_eq!(again, record);
        }
    }

    #[test]
    fn thread_from_record_reads_garbage_as_absent() {
        let record = json!({"createdMs": "x", "summary": {"tokenEvents": [1, {"usage": 2}]}});
        let (_, thread) = codex::thread_from_record("t", &record);
        let index = thread.index.unwrap();
        assert_eq!(index.created_at, None);
        assert_eq!(index.cwd, None);
        let session = thread.session.unwrap();
        assert!(session.token_events.is_empty());
        assert_eq!(session.token_usage, None);
        assert!(
            codex::thread_from_record("t", &json!(null))
                .1
                .session
                .is_none()
        );
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
    }

    fn write_config(token: &str) {
        let path = paths::atlas_config_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let config = json!({"listen": {"addr": "127.0.0.1:1", "token": token}});
        std::fs::write(path, config.to_string()).unwrap();
    }

    fn status(headers: &HeaderMap, query: Option<&str>) -> (StatusCode, Value) {
        runtime().block_on(async {
            let ctx = Ctx {
                now_ms: 0,
                plugin_root: "/x".into(),
            };
            let response = handle(ctx, headers, query, no_nudge).await;
            let status = response.status();
            let body = axum::body::to_bytes(response.into_body(), usize::MAX)
                .await
                .unwrap();
            (status, serde_json::from_slice(&body).unwrap())
        })
    }

    #[test]
    fn auth_runs_before_the_backfill_gate() {
        let env = TestEnv::new();
        env.set("TOKEN_ATLAS_ROLLUP_DB", env.dir.path().join("rollup.db"));
        let conn = open_rollup_db(&paths::rollup_db_path()).unwrap();
        rollup_db::set_meta(&conn, REQUESTS_BACKFILL_PENDING, "1").unwrap();
        let right = bearer(&format!("Bearer {TOKEN}"));
        assert_eq!(
            status(&right, None),
            (StatusCode::UNAUTHORIZED, json!({"error": "unauthorized"}))
        );
        write_config(TOKEN);
        assert_eq!(
            status(&HeaderMap::new(), None),
            (StatusCode::UNAUTHORIZED, json!({"error": "unauthorized"}))
        );
        assert_eq!(
            status(&right, None),
            (
                StatusCode::SERVICE_UNAVAILABLE,
                json!({"error": "backfill pending"})
            )
        );
        rollup_db::set_meta(&conn, REQUESTS_BACKFILL_PENDING, "0").unwrap();
        let (code, body) = status(&right, Some("since=0"));
        assert_eq!(code, StatusCode::OK);
        assert_eq!(body["version"], 1);
        assert_eq!(body["full"], true);
        assert_eq!(body["home"], "~");
        assert_eq!(body["host"], host::host_id().unwrap());
        assert_eq!(body["rateLimits"], serde_json::Value::Null);

        let cache = paths::rate_limits_cache();
        std::fs::create_dir_all(cache.parent().unwrap()).unwrap();
        let mut record = json!({"capturedAtEpochMs": 1, "rate_limits": {"five_hour": {}}});
        std::fs::write(&cache, record.to_string()).unwrap();
        let unstamped = status(&right, Some("since=0")).1;
        assert_eq!(unstamped["rateLimits"], serde_json::Value::Null);
        record["account"] = json!("a:o");
        std::fs::write(&cache, record.to_string()).unwrap();
        assert_eq!(status(&right, Some("since=0")).1["rateLimits"], record);
    }
}

use std::collections::BTreeMap;
use std::fs;
use std::future::Future;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use axum::body::Bytes;
use rusqlite::{Connection, OpenFlags, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use serde_json::value::RawValue;

use super::claude::StatsCacheDailyActivity;
use super::codex;
use super::export::{
    ExportLegacy, ExportMark, ExportOpenCodeHour, ExportOpenCodeProject, ExportPrompts,
    ExportRequest,
};
use super::host::{self, Config, Remote};
use super::model::{Ctx, InternalLedgerRow};
use super::paths::{host_db_path, hosts_dir};
use super::rollup_db::open_sqlite_file;

const PULL_INTERVAL_MS: i64 = 5 * 60 * 1000;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const TOTAL_TIMEOUT: Duration = Duration::from_secs(60);
const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

const TABLES: [&str; 10] = [
    "usage_requests",
    "session_origin",
    "codex_threads",
    "opencode_hourly",
    "opencode_projects",
    "legacy",
    "ledger",
    "prompts",
    "daily_activity",
    "meta",
];

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS usage_requests (
  request_key TEXT PRIMARY KEY, session_key TEXT NOT NULL, ts_ms INTEGER NOT NULL,
  hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0, cache_creation INTEGER NOT NULL DEFAULT 0,
  reasoning INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS session_origin (session_id TEXT NOT NULL, host_id TEXT NOT NULL, ts_ms INTEGER NOT NULL,
  PRIMARY KEY (session_id, host_id, ts_ms));
CREATE TABLE IF NOT EXISTS codex_threads (thread_id TEXT PRIMARY KEY, record TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, cached_input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL, reasoning_output_tokens INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS opencode_hourly (hour_ms INTEGER NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (hour_ms, model));
CREATE TABLE IF NOT EXISTS opencode_projects (project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (project, model));
CREATE TABLE IF NOT EXISTS legacy (hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, message_count INTEGER NOT NULL,
  PRIMARY KEY (hour_ms, project, model));
CREATE TABLE IF NOT EXISTS ledger (id TEXT PRIMARY KEY, record TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prompts (session_id TEXT NOT NULL, project TEXT NOT NULL, ts_ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS daily_activity (date TEXT PRIMARY KEY, message_count INTEGER NOT NULL,
  session_count INTEGER NOT NULL, tool_call_count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
";

static IN_FLIGHT: AtomicBool = AtomicBool::new(false);

pub type State = BTreeMap<String, HostState>;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HostState {
    pub name: Option<String>,
    pub url: String,
    pub last_attempt_ms: i64,
    pub last_success_ms: Option<i64>,
    pub last_error: Option<String>,
}

#[derive(Debug, Default)]
pub struct RefreshReport {
    pub outcomes: Vec<(String, Outcome)>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Outcome {
    Imported { id: String, name: String },
    StaleDelta,
    RemovedFromConfig,
    Failed(String),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Export<'a> {
    host: String,
    name: String,
    generation: String,
    cursor: i64,
    full: bool,
    requests: Vec<ExportRequest>,
    marks: Vec<ExportMark>,
    #[serde(borrow)]
    codex_threads: Vec<ExportThread<'a>>,
    opencode_hourly: Vec<ExportOpenCodeHour>,
    opencode_projects: Vec<ExportOpenCodeProject>,
    legacy: Vec<ExportLegacy>,
    rate_limits: Option<Value>,
    ledger: Option<Vec<InternalLedgerRow>>,
    #[serde(default)]
    prompts: Vec<ExportPrompts>,
    #[serde(default)]
    daily_activity: Vec<StatsCacheDailyActivity>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportThread<'a> {
    id: String,
    #[serde(borrow)]
    record: &'a RawValue,
    input: i64,
    cached_input: i64,
    output: i64,
    reasoning_output: i64,
}

#[derive(Clone, Debug, PartialEq)]
struct Cursor {
    since: i64,
    generation: String,
}

struct InFlight;

impl Drop for InFlight {
    fn drop(&mut self) {
        IN_FLIGHT.store(false, Ordering::Release);
    }
}

fn start<F>(work: F) -> Option<tokio::task::JoinHandle<()>>
where
    F: Future<Output = ()> + Send + 'static,
{
    if IN_FLIGHT
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return None;
    }
    let guard = InFlight;
    Some(tokio::spawn(async move {
        let _guard = guard;
        work.await;
    }))
}

pub fn refresh(ctx: &Ctx) {
    let ctx = ctx.clone();
    start(async move {
        refresh_now(&ctx).await;
    });
}

pub async fn refresh_now(ctx: &Ctx) -> RefreshReport {
    let now = ctx.now_ms;
    let (config, mut state) = tokio::task::spawn_blocking(|| (host::load_config(), read_state()))
        .await
        .unwrap_or_default();
    let due: Vec<Remote> = config
        .remotes
        .iter()
        .filter(|remote| is_due(&state, &remote.url, now))
        .cloned()
        .collect();
    if due.is_empty() && state.values().all(|entry| in_config(&config, &entry.url)) {
        return RefreshReport::default();
    }
    let pulls = spawn_pulls(&state, &due);
    let mut report = RefreshReport::default();
    for (remote, pull) in due.into_iter().zip(pulls) {
        let outcome = match pull.await {
            Ok((sent, Ok(body))) => {
                let (url, known) = (remote.url.clone(), state.clone());
                tokio::task::spawn_blocking(move || import(&url, &body, sent.as_ref(), &known, now))
                    .await
                    .unwrap_or_else(|_| {
                        Outcome::Failed(format!("import from {} failed", remote.url))
                    })
            }
            Ok((_, Err(error))) => Outcome::Failed(error),
            Err(_) => Outcome::Failed(format!("pull from {} failed", remote.url)),
        };
        record(&mut state, &remote.url, &outcome, now);
        report.outcomes.push((remote.url, outcome));
    }
    if let Ok(Err(error)) = tokio::task::spawn_blocking(move || write_state(state)).await {
        eprintln!("token atlas: cannot write hosts/state.json: {error}");
    }
    report
}

type Pull = tokio::task::JoinHandle<(Option<Cursor>, Result<Bytes, String>)>;

fn spawn_pulls(state: &State, due: &[Remote]) -> Vec<Pull> {
    if due.is_empty() {
        return Vec::new();
    }
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(TOTAL_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string());
    due.iter()
        .map(|remote| {
            let (client, remote) = (client.clone(), remote.clone());
            let id = mapped_id(state, &remote.url);
            tokio::spawn(async move {
                let sent = match id {
                    Some(id) => tokio::task::spawn_blocking(move || read_cursor(&id))
                        .await
                        .ok()
                        .flatten(),
                    None => None,
                };
                let body = match client {
                    Ok(client) => fetch(&client, &remote, sent.as_ref()).await,
                    Err(error) => Err(format!("cannot pull {}: {error}", remote.url)),
                };
                (sent, body)
            })
        })
        .collect()
}

fn with_causes(error: &dyn std::error::Error) -> String {
    std::iter::successors(Some(error), |error| error.source())
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(": ")
}

async fn fetch(
    client: &reqwest::Client,
    remote: &Remote,
    sent: Option<&Cursor>,
) -> Result<Bytes, String> {
    let url = &remote.url;
    let mut request = client
        .get(format!("{url}/api/export"))
        .bearer_auth(&remote.token);
    if let Some(sent) = sent {
        request = request.query(&[
            ("since", sent.since.to_string()),
            ("generation", sent.generation.clone()),
        ]);
    }
    let response = request
        .send()
        .await
        .map_err(|error| format!("cannot reach {url}: {}", with_causes(&error.without_url())))?;
    let status = response.status();
    if status.is_redirection() {
        return Err(format!(
            "{url} answered {status}; redirects are not followed"
        ));
    }
    if status != reqwest::StatusCode::OK {
        return Err(format!("{url} answered {status}"));
    }
    response
        .bytes()
        .await
        .map_err(|error| format!("cannot read the export from {url}: {}", error.without_url()))
}

fn import(url: &str, body: &[u8], sent: Option<&Cursor>, state: &State, now: i64) -> Outcome {
    let Some(export) = serde_json::from_slice::<Export>(body)
        .ok()
        .filter(|export| export.codex_threads.iter().all(record_matches_columns))
    else {
        return Outcome::Failed(format!("malformed export from {url}"));
    };
    let config = host::load_config();
    if !in_config(&config, url) {
        return Outcome::RemovedFromConfig;
    }
    if let Err(error) = validate(&export.host, url, state, &config) {
        return Outcome::Failed(error);
    }
    let replaced = mapped_id(state, url).filter(|old| *old != export.host);
    match write_host_db(url, &export, sent, replaced.as_deref(), now) {
        Ok(true) => Outcome::Imported {
            id: export.host,
            name: export.name,
        },
        Ok(false) => Outcome::StaleDelta,
        Err(error) => Outcome::Failed(format!("cannot import from {url}: {error}")),
    }
}

fn record_matches_columns(thread: &ExportThread) -> bool {
    let Ok(record) = serde_json::from_str::<Value>(thread.record.get()) else {
        return false;
    };
    let usage = codex::thread_from_record(&thread.id, &record)
        .1
        .session
        .and_then(|summary| summary.token_usage)
        .unwrap_or_default();
    record.is_object()
        && [
            usage.input_tokens,
            usage.cached_input_tokens,
            usage.output_tokens,
            usage.reasoning_output_tokens,
        ]
        .map(|field| field.unwrap_or(0))
            == [
                thread.input,
                thread.cached_input,
                thread.output,
                thread.reasoning_output,
            ]
}

fn validate(id: &str, url: &str, state: &State, config: &Config) -> Result<(), String> {
    if !host::is_canonical_uuid(id) {
        return Err(format!("invalid host id from {url}"));
    }
    let local = host::host_id().map_err(|error| error.to_string())?;
    if id == local {
        return Err(format!(
            "host id collision: {url} reports this machine's id {id}"
        ));
    }
    let owners = [state.get(id).map(|entry| entry.url.clone()), stored_url(id)];
    match owners
        .into_iter()
        .flatten()
        .find(|other| other != url && in_config(config, other))
    {
        Some(other) => Err(format!(
            "host id collision: {url} and {other} both report {id}"
        )),
        None => Ok(()),
    }
}

fn write_host_db(
    url: &str,
    export: &Export,
    sent: Option<&Cursor>,
    replaced: Option<&str>,
    now: i64,
) -> anyhow::Result<bool> {
    let path = host_db_path(&export.host);
    let mut conn = if export.full {
        open_sqlite_file(&path)?
    } else {
        if sent.is_none() || !path.is_file() {
            return Ok(false);
        }
        let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        conn.busy_timeout(BUSY_TIMEOUT)?;
        conn
    };
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    if export.full {
        tx.execute_batch(SCHEMA)?;
        for table in TABLES {
            tx.execute(&format!("DELETE FROM {table}"), [])?;
        }
    } else if stored_cursor(&tx).as_ref() != sent
        || sent
            .is_none_or(|sent| export.generation != sent.generation || export.cursor < sent.since)
    {
        return Ok(false);
    }
    // An older version's host DB lacks the newer tables, and a delta never recreates the file.
    tx.execute_batch(SCHEMA)?;
    insert_rows(&tx, export)?;
    for (key, value) in [
        ("host_id", export.host.clone()),
        ("name", export.name.clone()),
        ("url", url.to_owned()),
        ("cursor", export.cursor.to_string()),
        ("generation", export.generation.clone()),
    ] {
        tx.execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES (?1, ?2)",
            params![key, value],
        )?;
    }
    match &export.rate_limits {
        Some(record) => tx.execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES ('rate_limits', ?1)",
            [record.to_string()],
        )?,
        None => tx.execute("DELETE FROM meta WHERE key = 'rate_limits'", [])?,
    };
    if export.ledger.is_some() {
        tx.execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES ('shares_ledger', '1')",
            [],
        )?;
    } else {
        tx.execute("DELETE FROM meta WHERE key = 'shares_ledger'", [])?;
    }
    tx.commit()?;
    if let Some(old) = replaced {
        retire(old, now)?;
    }
    Ok(true)
}

fn insert_rows(tx: &rusqlite::Transaction, export: &Export) -> rusqlite::Result<()> {
    let mut upsert = tx.prepare(
        "INSERT INTO usage_requests (request_key, session_key, ts_ms, hour_ms, project, model,
                input_tokens, output_tokens, cache_read, cache_creation, reasoning, seq)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(request_key) DO UPDATE SET
           input_tokens = max(input_tokens, excluded.input_tokens),
           output_tokens = max(output_tokens, excluded.output_tokens),
           cache_read = max(cache_read, excluded.cache_read),
           cache_creation = max(cache_creation, excluded.cache_creation),
           reasoning = max(reasoning, excluded.reasoning),
           seq = excluded.seq",
    )?;
    for r in &export.requests {
        upsert.execute(params![
            r.key,
            r.session,
            r.ts,
            r.hour,
            r.project,
            r.model,
            r.input,
            r.output,
            r.cache_read,
            r.cache_creation,
            r.reasoning,
            r.seq
        ])?;
    }
    for table in [
        "session_origin",
        "codex_threads",
        "opencode_hourly",
        "opencode_projects",
        "legacy",
        "ledger",
        "prompts",
        "daily_activity",
    ] {
        tx.execute(&format!("DELETE FROM {table}"), [])?;
    }
    let mut mark =
        tx.prepare("INSERT INTO session_origin (session_id, host_id, ts_ms) VALUES (?1, ?2, ?3)")?;
    for m in &export.marks {
        mark.execute(params![m.session, export.host, m.ts])?;
    }
    let mut thread = tx.prepare(
        "INSERT INTO codex_threads (thread_id, record, input_tokens, cached_input_tokens,
                output_tokens, reasoning_output_tokens) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?;
    for t in &export.codex_threads {
        thread.execute(params![
            t.id,
            t.record.get(),
            t.input,
            t.cached_input,
            t.output,
            t.reasoning_output
        ])?;
    }
    let mut hourly = tx.prepare(
        "INSERT INTO opencode_hourly (hour_ms, model, input_tokens, output_tokens, cache_read,
                cache_creation, reasoning) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )?;
    for h in &export.opencode_hourly {
        hourly.execute(params![
            h.hour,
            h.model,
            h.input,
            h.output,
            h.cache_read,
            h.cache_creation,
            h.reasoning
        ])?;
    }
    let mut project = tx.prepare(
        "INSERT INTO opencode_projects (project, model, input_tokens, output_tokens, cache_read,
                cache_creation, reasoning) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )?;
    for p in &export.opencode_projects {
        project.execute(params![
            p.project,
            p.model,
            p.input,
            p.output,
            p.cache_read,
            p.cache_creation,
            p.reasoning
        ])?;
    }
    let mut legacy = tx.prepare(
        "INSERT INTO legacy (hour_ms, project, model, input_tokens, output_tokens, cache_read,
                cache_creation, reasoning, message_count) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )?;
    for l in &export.legacy {
        legacy.execute(params![
            l.hour,
            l.project,
            l.model,
            l.input,
            l.output,
            l.cache_read,
            l.cache_creation,
            l.reasoning,
            l.messages
        ])?;
    }
    let mut ledger = tx.prepare("INSERT OR REPLACE INTO ledger (id, record) VALUES (?1, ?2)")?;
    for row in export.ledger.iter().flatten() {
        ledger.execute(params![row.id, serde_json::json!(row).to_string()])?;
    }
    let mut prompt =
        tx.prepare("INSERT INTO prompts (session_id, project, ts_ms) VALUES (?1, ?2, ?3)")?;
    for p in &export.prompts {
        for ts in &p.ts {
            prompt.execute(params![p.session, p.project, ts])?;
        }
    }
    let mut day = tx.prepare(
        "INSERT OR REPLACE INTO daily_activity (date, message_count, session_count, tool_call_count)
         VALUES (?1, ?2, ?3, ?4)",
    )?;
    for d in &export.daily_activity {
        day.execute(params![
            d.date,
            d.message_count,
            d.session_count,
            d.tool_call_count
        ])?;
    }
    Ok(())
}

fn retire(id: &str, now: i64) -> anyhow::Result<()> {
    let db = host_db_path(id);
    if !db.is_file() {
        return Ok(());
    }
    host::retire_db(&db, "replaced", now)
}

fn stored_cursor(conn: &Connection) -> Option<Cursor> {
    let get = |key: &str| super::rollup_db::get_meta(conn, key).ok().flatten();
    Some(Cursor {
        since: get("cursor")?.parse().ok()?,
        generation: get("generation")?,
    })
}

fn read_cursor(id: &str) -> Option<Cursor> {
    let conn =
        Connection::open_with_flags(host_db_path(id), OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
    conn.busy_timeout(BUSY_TIMEOUT).ok()?;
    stored_cursor(&conn)
}

fn stored_url(id: &str) -> Option<String> {
    let conn =
        Connection::open_with_flags(host_db_path(id), OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
    conn.busy_timeout(BUSY_TIMEOUT).ok()?;
    super::rollup_db::get_meta(&conn, "url").ok().flatten()
}

fn in_config(config: &Config, url: &str) -> bool {
    config.remotes.iter().any(|remote| remote.url == url)
}

fn state_key(state: &State, url: &str) -> Option<String> {
    mapped_id(state, url).or_else(|| state.contains_key(url).then(|| url.to_owned()))
}

fn mapped_id(state: &State, url: &str) -> Option<String> {
    state
        .iter()
        .find(|(key, entry)| host::is_canonical_uuid(key) && entry.url == url)
        .map(|(key, _)| key.clone())
}

fn is_due(state: &State, url: &str, now: i64) -> bool {
    state_key(state, url)
        .and_then(|key| state.get(&key))
        .is_none_or(|entry| now - entry.last_attempt_ms >= PULL_INTERVAL_MS)
}

fn record(state: &mut State, url: &str, outcome: &Outcome, now: i64) {
    let key = state_key(state, url);
    let entry = match outcome {
        Outcome::RemovedFromConfig => return,
        Outcome::Imported { id, name } => {
            if let Some(key) = key {
                state.remove(&key);
            }
            state.insert(
                id.clone(),
                HostState {
                    name: Some(name.clone()),
                    url: url.to_owned(),
                    last_attempt_ms: now,
                    last_success_ms: Some(now),
                    last_error: None,
                },
            );
            return;
        }
        Outcome::StaleDelta | Outcome::Failed(_) => state
            .entry(key.unwrap_or_else(|| url.to_owned()))
            .or_insert_with(|| HostState {
                name: None,
                url: url.to_owned(),
                last_attempt_ms: now,
                last_success_ms: None,
                last_error: None,
            }),
    };
    entry.last_attempt_ms = now;
    entry.last_error = Some(match outcome {
        Outcome::Failed(error) => error.clone(),
        _ => format!("dropped a partial export from {url} that does not match its host db"),
    });
}

fn state_path() -> PathBuf {
    hosts_dir().join("state.json")
}

pub fn read_state() -> State {
    fs::read_to_string(state_path())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_state(mut state: State) -> anyhow::Result<()> {
    let config = host::load_config();
    state.retain(|_, entry| in_config(&config, &entry.url));
    let path = state_path();
    let on_disk = fs::read_to_string(&path).ok();
    if state.is_empty() && on_disk.is_none() {
        return Ok(());
    }
    let text = format!("{}\n", serde_json::to_string_pretty(&state)?);
    if on_disk.as_deref() == Some(text.as_str()) {
        return Ok(());
    }
    fs::create_dir_all(hosts_dir())?;
    let tmp = hosts_dir().join(format!("state.json.tmp-{}", std::process::id()));
    fs::write(&tmp, text)?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::atlas::host::save_config;
    use crate::atlas::paths::atlas_data_dir;
    use crate::paths::tests::TestEnv;
    use axum::extract::RawQuery;
    use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
    use axum::response::{IntoResponse, Response};
    use serde_json::{Value, json};
    use std::io::Write as _;
    use std::path::Path;
    use std::sync::{Arc, Mutex};

    const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const X: &str = "11111111-1111-4111-8111-111111111111";
    const Y: &str = "22222222-2222-4222-8222-222222222222";
    const GEN: &str = "33333333-3333-4333-8333-333333333333";
    const T0: i64 = 1_700_000_000_000;

    struct Hit {
        path: String,
        query: Option<String>,
        headers: HeaderMap,
    }

    struct Reply {
        status: u16,
        body: Vec<u8>,
        gzip: bool,
        location: Option<String>,
        before: Option<Box<dyn FnOnce() + Send>>,
    }

    #[derive(Clone)]
    struct Server {
        url: String,
        reply: Arc<Mutex<Reply>>,
        hits: Arc<Mutex<Vec<Hit>>>,
    }

    impl Server {
        fn answer(&self, status: u16, body: Vec<u8>) {
            let mut reply = self.reply.lock().unwrap();
            (reply.status, reply.body, reply.gzip, reply.location) = (status, body, false, None);
        }
        fn export(&self, payload: &Value) {
            self.answer(200, payload.to_string().into_bytes());
        }
        fn gzip(&self, payload: &Value) {
            self.export(payload);
            self.reply.lock().unwrap().gzip = true;
        }
        fn redirect(&self, location: String) {
            self.answer(302, Vec::new());
            self.reply.lock().unwrap().location = Some(location);
        }
        fn before(&self, hook: impl FnOnce() + Send + 'static) {
            self.reply.lock().unwrap().before = Some(Box::new(hook));
        }
        fn hit_count(&self) -> usize {
            self.hits.lock().unwrap().len()
        }
        fn last_query(&self) -> Option<String> {
            self.hits.lock().unwrap().last().unwrap().query.clone()
        }
    }

    async fn serve() -> Server {
        let reply = Arc::new(Mutex::new(Reply {
            status: 404,
            body: Vec::new(),
            gzip: false,
            location: None,
            before: None,
        }));
        let hits = Arc::new(Mutex::new(Vec::new()));
        let (r, h) = (reply.clone(), hits.clone());
        let app = axum::Router::new().fallback(
            move |uri: Uri, RawQuery(query): RawQuery, headers: HeaderMap| {
                let (reply, hits) = (r.clone(), h.clone());
                async move {
                    hits.lock().unwrap().push(Hit {
                        path: uri.path().to_owned(),
                        query,
                        headers,
                    });
                    let mut reply = reply.lock().unwrap();
                    if let Some(hook) = reply.before.take() {
                        hook();
                    }
                    let mut headers = HeaderMap::new();
                    let mut body = reply.body.clone();
                    if reply.gzip {
                        let mut encoder =
                            flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
                        encoder.write_all(&body).unwrap();
                        body = encoder.finish().unwrap();
                        headers.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
                    }
                    if let Some(location) = &reply.location {
                        headers.insert(header::LOCATION, HeaderValue::from_str(location).unwrap());
                    }
                    let response: Response =
                        (StatusCode::from_u16(reply.status).unwrap(), headers, body)
                            .into_response();
                    response
                }
            },
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        Server { url, reply, hits }
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
    }

    fn ctx(now_ms: i64) -> Ctx {
        Ctx {
            now_ms,
            plugin_root: "/x".into(),
        }
    }

    fn pull(rt: &tokio::runtime::Runtime, now: i64) -> RefreshReport {
        rt.block_on(refresh_now(&ctx(now)))
    }

    fn configure(urls: &[&str]) {
        save_config(&Config {
            remotes: urls
                .iter()
                .map(|url| Remote {
                    url: (*url).to_owned(),
                    token: TOKEN.to_owned(),
                })
                .collect(),
            ..Config::default()
        })
        .unwrap();
    }

    fn request(
        key: &str,
        session: &str,
        hour: i64,
        project: &str,
        input: i64,
        output: i64,
        seq: i64,
    ) -> Value {
        json!({"key": key, "session": session, "ts": hour + 1, "hour": hour, "project": project,
               "model": "claude:m", "input": input, "output": output, "cacheRead": 3,
               "cacheCreation": 4, "reasoning": 5, "seq": seq})
    }

    fn export(host: &str, full: bool, cursor: i64, requests: Vec<Value>) -> Value {
        json!({
            "version": 1, "host": host, "name": "box", "home": "~", "generation": GEN,
            "cursor": cursor, "full": full, "requests": requests,
            "marks": [{"session": "s1", "ts": 10}],
            "codexThreads": [{"id": "t1", "record": {"createdMs": 1, "summary": {"tokenUsage": {
                                  "input_tokens": 1, "cached_input_tokens": 2, "output_tokens": 3,
                                  "reasoning_output_tokens": 4}}},
                              "input": 1, "cachedInput": 2, "output": 3, "reasoningOutput": 4}],
            "opencodeHourly": [{"hour": 3600000, "model": "opencode:m", "input": 1, "output": 2,
                                "cacheRead": 3, "cacheCreation": 4, "reasoning": 5}],
            "opencodeProjects": [{"project": "~/oc", "model": "opencode:m", "input": 1, "output": 2,
                                  "cacheRead": 3, "cacheCreation": 4, "reasoning": 5}],
            "legacy": [{"hour": 3600000, "project": "~/old", "model": "claude:m", "input": 1,
                        "output": 2, "cacheRead": 3, "cacheCreation": 4, "reasoning": 5, "messages": 6}],
            "ledger": [{"id": "claude:s1", "provider": "claude", "timestampMs": 9, "date": "1970-01-01",
                        "projectPath": "~/p", "projectName": "p", "model": "claude:m", "interactions": 2,
                        "toolCalls": 3, "tokens": 4, "costBasis": "usage", "usageByModel": {}}],
            "prompts": [{"session": "s1", "project": "~/p", "ts": [7, 8]}],
            "dailyActivity": [{"date": "1970-01-01", "messageCount": 1, "sessionCount": 2, "toolCallCount": 3}]
        })
    }

    fn first_export(host: &str) -> Value {
        export(
            host,
            true,
            2,
            vec![
                request("a", "s1", 3_600_000, "~/p", 10, 20, 1),
                request("b", "s1", 3_600_000, "~/p", 1, 1, 2),
            ],
        )
    }

    fn dump(id: &str) -> Vec<(String, Vec<String>)> {
        let conn = Connection::open_with_flags(host_db_path(id), OpenFlags::SQLITE_OPEN_READ_ONLY)
            .unwrap();
        TABLES
            .iter()
            .map(|table| {
                let mut stmt = conn.prepare(&format!("SELECT * FROM {table}")).unwrap();
                let n = stmt.column_count();
                let mut rows: Vec<String> = stmt
                    .query_map([], |row| {
                        Ok((0..n)
                            .map(|i| {
                                format!("{:?}", row.get::<_, rusqlite::types::Value>(i).unwrap())
                            })
                            .collect::<Vec<_>>()
                            .join("|"))
                    })
                    .unwrap()
                    .map(Result::unwrap)
                    .collect();
                rows.sort();
                ((*table).to_owned(), rows)
            })
            .collect()
    }

    fn rows(id: &str, table: &str) -> Vec<String> {
        dump(id).into_iter().find(|(t, _)| t == table).unwrap().1
    }

    fn meta(id: &str, key: &str) -> String {
        let conn = Connection::open_with_flags(host_db_path(id), OpenFlags::SQLITE_OPEN_READ_ONLY)
            .unwrap();
        conn.query_row("SELECT value FROM meta WHERE key = ?1", [key], |row| {
            row.get(0)
        })
        .unwrap()
    }

    fn files(dir: &Path) -> Vec<String> {
        let mut found = Vec::new();
        let mut stack = vec![dir.to_path_buf()];
        while let Some(next) = stack.pop() {
            for entry in fs::read_dir(&next).into_iter().flatten().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                } else {
                    found.push(path.strip_prefix(dir).unwrap().display().to_string());
                }
            }
        }
        found.sort();
        found
    }

    fn seed_state(url: &str) {
        fs::create_dir_all(hosts_dir()).unwrap();
        let state = json!({ url: {"name": null, "url": url, "lastAttemptMs": 0,
                                  "lastSuccessMs": null, "lastError": null} });
        fs::write(state_path(), state.to_string()).unwrap();
    }

    fn entry(key: &str) -> HostState {
        read_state().remove(key).unwrap()
    }

    fn setup() -> (TestEnv, tokio::runtime::Runtime, Server) {
        let env = TestEnv::new();
        let rt = runtime();
        let server = rt.block_on(serve());
        configure(&[&server.url]);
        (env, rt, server)
    }

    #[test]
    fn rate_limits_follow_every_pull_and_an_older_remote_may_omit_them() {
        let (_env, rt, server) = setup();
        let stored = || {
            let conn = Connection::open(host_db_path(X)).unwrap();
            super::super::rollup_db::get_meta(&conn, "rate_limits").unwrap()
        };
        let record = |at: i64| json!({"account": "a:o", "capturedAtEpochMs": at});

        let mut payload = first_export(X);
        payload["rateLimits"] = record(1);
        server.export(&payload);
        pull(&rt, T0);
        assert_eq!(stored(), Some(record(1).to_string()));

        let mut delta = export(X, false, 2, vec![]);
        delta["rateLimits"] = record(2);
        server.export(&delta);
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(stored(), Some(record(2).to_string()));

        server.export(&export(X, false, 2, vec![]));
        let report = pull(&rt, T0 + 2 * PULL_INTERVAL_MS);
        assert!(matches!(report.outcomes[0].1, Outcome::Imported { .. }));
        assert_eq!(stored(), None);
    }

    #[test]
    fn first_pull_creates_every_table_and_meta() {
        let (_env, rt, server) = setup();
        server.gzip(&first_export(X));
        let report = pull(&rt, T0);
        assert_eq!(
            report.outcomes,
            [(
                server.url.clone(),
                Outcome::Imported {
                    id: X.into(),
                    name: "box".into()
                }
            )]
        );
        let hits = server.hits.lock().unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].path, "/api/export");
        assert_eq!(hits[0].query, None);
        assert_eq!(
            hits[0].headers[header::AUTHORIZATION],
            format!("Bearer {TOKEN}").as_str()
        );
        assert!(
            hits[0].headers[header::ACCEPT_ENCODING]
                .to_str()
                .unwrap()
                .contains("gzip")
        );
        for (table, rows) in dump(X) {
            assert!(!rows.is_empty(), "{table} is empty");
        }
        assert_eq!(rows(X, "usage_requests").len(), 2);
        assert_eq!(
            rows(X, "session_origin"),
            [format!("Text(\"s1\")|Text(\"{X}\")|Integer(10)")]
        );
        assert_eq!(
            rows(X, "codex_threads"),
            [
                "Text(\"t1\")|Text(\"{\\\"createdMs\\\":1,\\\"summary\\\":{\\\"tokenUsage\\\":{\\\"input_tokens\\\":1,\\\"cached_input_tokens\\\":2,\\\"output_tokens\\\":3,\\\"reasoning_output_tokens\\\":4}}}\")|Integer(1)|Integer(2)|Integer(3)|Integer(4)"
            ]
        );
        for (key, value) in [
            ("host_id", X),
            ("name", "box"),
            ("url", server.url.as_str()),
            ("cursor", "2"),
            ("generation", GEN),
        ] {
            assert_eq!(meta(X, key), value, "{key}");
        }
        assert_eq!(
            entry(X),
            HostState {
                name: Some("box".into()),
                url: server.url.clone(),
                last_attempt_ms: T0,
                last_success_ms: Some(T0),
                last_error: None,
            }
        );
    }

    #[test]
    fn a_delta_adds_the_activity_tables_an_older_version_never_wrote() {
        let (_env, rt, server) = setup();
        let strip = |mut payload: Value| {
            for key in ["ledger", "prompts", "dailyActivity"] {
                payload.as_object_mut().unwrap().remove(key);
            }
            payload
        };
        let shares = || {
            let conn = Connection::open(host_db_path(X)).unwrap();
            super::super::rollup_db::get_meta(&conn, "shares_ledger").unwrap()
        };
        server.export(&strip(first_export(X)));
        pull(&rt, T0);
        assert_eq!(shares(), None);
        Connection::open(host_db_path(X))
            .unwrap()
            .execute_batch("DROP TABLE ledger; DROP TABLE prompts; DROP TABLE daily_activity;")
            .unwrap();

        server.export(&export(X, false, 3, vec![]));
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(shares().as_deref(), Some("1"));
        assert_eq!(rows(X, "ledger").len(), 1);
        assert_eq!(
            rows(X, "prompts"),
            [
                "Text(\"s1\")|Text(\"~/p\")|Integer(7)",
                "Text(\"s1\")|Text(\"~/p\")|Integer(8)"
            ]
        );

        server.export(&strip(export(X, false, 4, vec![])));
        pull(&rt, T0 + 2 * PULL_INTERVAL_MS);
        assert_eq!(shares(), None);
        assert!(rows(X, "ledger").is_empty());
    }

    #[test]
    fn second_pull_sends_the_cursor_and_upserts_a_delta() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let mut delta = export(
            X,
            false,
            4,
            vec![
                request("a", "s9", 7_200_000, "~/moved", 5, 99, 3),
                request("c", "s2", 7_200_000, "~/q", 1, 1, 4),
            ],
        );
        delta["marks"] = json!([{"session": "s2", "ts": 20}]);
        delta["codexThreads"] = json!([{"id": "t2", "record": {}, "input": 0, "cachedInput": 0, "output": 0, "reasoningOutput": 0}]);
        delta["opencodeHourly"] = json!([]);
        delta["opencodeProjects"] = json!([{"project": "~/oc2", "model": "opencode:m", "input": 7, "output": 0, "cacheRead": 0, "cacheCreation": 0, "reasoning": 0}]);
        delta["legacy"] = json!([]);
        server.export(&delta);
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(
            server.last_query().as_deref(),
            Some(format!("since=2&generation={GEN}").as_str())
        );
        assert_eq!(
            rows(X, "usage_requests"),
            [
                "Text(\"a\")|Text(\"s1\")|Integer(3600001)|Integer(3600000)|Text(\"~/p\")|Text(\"claude:m\")|Integer(10)|Integer(99)|Integer(3)|Integer(4)|Integer(5)|Integer(3)",
                "Text(\"b\")|Text(\"s1\")|Integer(3600001)|Integer(3600000)|Text(\"~/p\")|Text(\"claude:m\")|Integer(1)|Integer(1)|Integer(3)|Integer(4)|Integer(5)|Integer(2)",
                "Text(\"c\")|Text(\"s2\")|Integer(7200001)|Integer(7200000)|Text(\"~/q\")|Text(\"claude:m\")|Integer(1)|Integer(1)|Integer(3)|Integer(4)|Integer(5)|Integer(4)",
            ]
        );
        assert_eq!(
            rows(X, "session_origin"),
            [format!("Text(\"s2\")|Text(\"{X}\")|Integer(20)")]
        );
        assert_eq!(
            rows(X, "codex_threads"),
            ["Text(\"t2\")|Text(\"{}\")|Integer(0)|Integer(0)|Integer(0)|Integer(0)"]
        );
        assert!(rows(X, "opencode_hourly").is_empty());
        assert_eq!(rows(X, "opencode_projects").len(), 1);
        assert!(rows(X, "legacy").is_empty());
        assert_eq!(meta(X, "cursor"), "4");
    }

    #[test]
    fn a_full_response_clears_every_table_first() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let mut full = export(
            X,
            true,
            1,
            vec![request("a", "s1", 3_600_000, "~/p", 1, 1, 1)],
        );
        full["marks"] = json!([]);
        full["codexThreads"] = json!([]);
        full["opencodeHourly"] = json!([]);
        full["opencodeProjects"] = json!([]);
        full["legacy"] = json!([]);
        full["generation"] = json!("44444444-4444-4444-8444-444444444444");
        server.export(&full);
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(
            rows(X, "usage_requests"),
            [
                "Text(\"a\")|Text(\"s1\")|Integer(3600001)|Integer(3600000)|Text(\"~/p\")|Text(\"claude:m\")|Integer(1)|Integer(1)|Integer(3)|Integer(4)|Integer(5)|Integer(1)"
            ]
        );
        for table in [
            "session_origin",
            "codex_threads",
            "opencode_hourly",
            "opencode_projects",
            "legacy",
        ] {
            assert!(rows(X, table).is_empty(), "{table}");
        }
        assert_eq!(
            meta(X, "generation"),
            "44444444-4444-4444-8444-444444444444"
        );
        assert_eq!(meta(X, "cursor"), "1");
    }

    #[test]
    fn a_delta_with_no_db_or_a_moved_cursor_writes_nothing() {
        let (_env, rt, server) = setup();
        seed_state(&server.url);
        host::host_id().unwrap();
        let listing = files(&atlas_data_dir());
        server.export(&export(
            X,
            false,
            2,
            vec![request("a", "s1", 0, "~/p", 1, 1, 1)],
        ));
        assert_eq!(pull(&rt, T0).outcomes[0].1, Outcome::StaleDelta);
        assert_eq!(files(&atlas_data_dir()), listing);
        let state = entry(&server.url);
        assert_eq!(state.last_attempt_ms, T0);
        assert_eq!(
            state.last_error.unwrap(),
            format!(
                "dropped a partial export from {} that does not match its host db",
                server.url
            )
        );

        server.export(&first_export(X));
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(server.last_query(), None);
        server.export(&export(
            X,
            false,
            9,
            vec![request("z", "s1", 0, "~/p", 1, 1, 9)],
        ));
        server.before(|| {
            let conn = Connection::open(host_db_path(X)).unwrap();
            conn.execute("UPDATE meta SET value = '7' WHERE key = 'cursor'", [])
                .unwrap();
        });
        let report = pull(&rt, T0 + 2 * PULL_INTERVAL_MS);
        assert_eq!(report.outcomes[0].1, Outcome::StaleDelta);
        assert_eq!(
            server.last_query().as_deref(),
            Some(format!("since=2&generation={GEN}").as_str())
        );
        assert_eq!(meta(X, "cursor"), "7");
        assert_eq!(rows(X, "usage_requests").len(), 2);
    }

    #[test]
    fn a_delta_that_changes_generation_or_regresses_the_cursor_writes_nothing() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let before = dump(X);
        let mut other = export(X, false, 9, vec![request("z", "s1", 0, "~/p", 1, 1, 9)]);
        other["generation"] = json!("44444444-4444-4444-8444-444444444444");
        server.export(&other);
        let report = pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(report.outcomes[0].1, Outcome::StaleDelta);
        assert_eq!(dump(X), before);
        server.export(&export(
            X,
            false,
            1,
            vec![request("z", "s1", 0, "~/p", 1, 1, 1)],
        ));
        let report = pull(&rt, T0 + 2 * PULL_INTERVAL_MS);
        assert_eq!(report.outcomes[0].1, Outcome::StaleDelta);
        assert_eq!(dump(X), before);
    }

    #[test]
    fn a_codex_record_that_disagrees_with_its_token_columns_writes_nothing() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let before = fs::read(host_db_path(X)).unwrap();
        let mut bad = first_export(X);
        bad["codexThreads"] = json!([{"id": "t1", "record": null, "input": 5, "cachedInput": 0,
                                      "output": 7, "reasoningOutput": 0}]);
        server.export(&bad);
        let report = pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(
            report.outcomes[0].1,
            Outcome::Failed(format!("malformed export from {}", server.url))
        );
        assert_eq!(fs::read(host_db_path(X)).unwrap(), before);
    }

    #[test]
    fn a_redirect_is_a_failed_pull_and_is_not_followed() {
        let (_env, rt, server) = setup();
        let elsewhere = rt.block_on(serve());
        server.export(&first_export(X));
        pull(&rt, T0);
        let before = fs::read(host_db_path(X)).unwrap();
        server.redirect(format!("{}/api/export", elsewhere.url));
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(elsewhere.hit_count(), 0);
        assert_eq!(fs::read(host_db_path(X)).unwrap(), before);
        let state = entry(X);
        assert_eq!(state.last_success_ms, Some(T0));
        assert!(state.last_error.unwrap().contains("302"));
    }

    #[test]
    fn failures_keep_the_cached_db_and_last_success() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let before = fs::read(host_db_path(X)).unwrap();
        let mut now = T0;
        for (status, body) in [
            (401, br#"{"error":"unauthorized"}"#.to_vec()),
            (503, br#"{"error":"backfill pending"}"#.to_vec()),
            (200, b"{nope".to_vec()),
        ] {
            now += PULL_INTERVAL_MS;
            server.answer(status, body);
            pull(&rt, now);
            assert_eq!(fs::read(host_db_path(X)).unwrap(), before, "{status}");
            let state = entry(X);
            assert_eq!(state.last_success_ms, Some(T0));
            assert_eq!(state.last_attempt_ms, now);
            let error = state.last_error.unwrap();
            assert!(!error.contains(TOKEN));
            if status == 200 {
                assert_eq!(error, format!("malformed export from {}", server.url));
            } else {
                assert!(error.contains(&status.to_string()), "{error}");
            }
        }

        let dead = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let dead_url = format!("http://{}", dead.local_addr().unwrap());
        drop(dead);
        configure(&[&dead_url]);
        let mut state = read_state();
        state.get_mut(X).unwrap().url = dead_url.clone();
        fs::write(state_path(), serde_json::to_string(&state).unwrap()).unwrap();
        now += PULL_INTERVAL_MS;
        pull(&rt, now);
        assert_eq!(fs::read(host_db_path(X)).unwrap(), before);
        let state = entry(X);
        assert_eq!(state.last_success_ms, Some(T0));
        let error = state.last_error.unwrap();
        assert!(error.starts_with(&format!("cannot reach {dead_url}")));
        assert!(error.contains("os error"), "{error}");
    }

    #[test]
    fn non_canonical_host_ids_are_refused_without_any_file() {
        let (_env, rt, server) = setup();
        seed_state(&server.url);
        let listing = files(&atlas_data_dir());
        let mut now = T0;
        for bad in [
            "../rollup",
            "11111111-1111-4111-8111-11111111111A",
            "{11111111-1111-4111-8111-111111111111}",
            "11111111111141118111111111111111",
        ] {
            server.export(&first_export(bad));
            pull(&rt, now);
            assert_eq!(files(&atlas_data_dir()), listing, "{bad}");
            assert_eq!(
                entry(&server.url).last_error.unwrap(),
                format!("invalid host id from {}", server.url)
            );
            now += PULL_INTERVAL_MS;
        }
    }

    #[test]
    fn the_local_host_id_is_a_collision() {
        let (_env, rt, server) = setup();
        let local = host::host_id().unwrap();
        server.export(&first_export(&local));
        pull(&rt, T0);
        assert!(!host_db_path(&local).exists());
        assert_eq!(
            entry(&server.url).last_error.unwrap(),
            format!(
                "host id collision: {} reports this machine's id {local}",
                server.url
            )
        );
    }

    #[test]
    fn an_id_held_by_another_configured_url_is_a_collision() {
        let (_env, rt, first) = setup();
        let second = rt.block_on(serve());
        first.export(&first_export(X));
        second.export(&export(
            X,
            true,
            1,
            vec![request("z", "s9", 0, "~/z", 1, 1, 1)],
        ));
        pull(&rt, T0);
        let before = fs::read(host_db_path(X)).unwrap();
        configure(&[&first.url, &second.url]);
        pull(&rt, T0 + 1);
        assert_eq!(first.hit_count(), 1);
        assert_eq!(second.hit_count(), 1);
        assert_eq!(fs::read(host_db_path(X)).unwrap(), before);
        assert_eq!(entry(X).url, first.url);
        assert_eq!(
            entry(&second.url).last_error.unwrap(),
            format!(
                "host id collision: {} and {} both report {X}",
                second.url, first.url
            )
        );

        configure(&[&second.url]);
        pull(&rt, T0 + 2 * PULL_INTERVAL_MS);
        assert_eq!(entry(X).url, second.url);
        assert_eq!(read_state().len(), 1);
        assert_eq!(rows(X, "usage_requests").len(), 1);
    }

    #[test]
    fn an_id_whose_db_belongs_to_another_configured_url_is_a_collision_without_state() {
        let (_env, rt, first) = setup();
        let second = rt.block_on(serve());
        first.export(&first_export(X));
        pull(&rt, T0);
        let before = fs::read(host_db_path(X)).unwrap();
        fs::remove_file(state_path()).unwrap();
        configure(&[&first.url, &second.url]);
        first.answer(503, Vec::new());
        second.export(&export(
            X,
            true,
            1,
            vec![request("z", "s9", 0, "~/z", 1, 1, 1)],
        ));
        let report = pull(&rt, T0 + 1);
        assert_eq!(
            report.outcomes[1].1,
            Outcome::Failed(format!(
                "host id collision: {} and {} both report {X}",
                second.url, first.url
            ))
        );
        assert_eq!(fs::read(host_db_path(X)).unwrap(), before);
        assert_eq!(meta(X, "url"), first.url);
    }

    #[test]
    fn two_urls_reporting_one_id_in_one_refresh_import_only_the_first() {
        let (_env, rt, first) = setup();
        let second = rt.block_on(serve());
        configure(&[&first.url, &second.url]);
        first.export(&first_export(X));
        second.export(&export(
            X,
            true,
            1,
            vec![request("z", "s9", 0, "~/z", 1, 1, 1)],
        ));
        let report = pull(&rt, T0);
        assert_eq!(second.hit_count(), 1);
        assert_eq!(
            report.outcomes[1].1,
            Outcome::Failed(format!(
                "host id collision: {} and {} both report {X}",
                second.url, first.url
            ))
        );
        assert_eq!(entry(X).url, first.url);
        assert_eq!(meta(X, "url"), first.url);
        assert_eq!(rows(X, "usage_requests").len(), 2);
    }

    #[test]
    fn a_new_id_from_a_configured_url_retires_the_old_db() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let holder = Connection::open(host_db_path(X)).unwrap();
        holder
            .query_row("SELECT count(*) FROM usage_requests", [], |_| Ok(()))
            .unwrap();
        let old = host_db_path(X).display().to_string();
        assert!(Path::new(&format!("{old}-wal")).exists());
        assert!(Path::new(&format!("{old}-shm")).exists());
        server.export(&first_export(Y));
        let now = T0 + PULL_INTERVAL_MS;
        pull(&rt, now);
        drop(holder);
        let retired = format!("{old}.replaced-{now}");
        for path in [
            retired.clone(),
            format!("{retired}-wal"),
            format!("{retired}-shm"),
        ] {
            assert!(Path::new(&path).exists(), "{path}");
        }
        assert!(!host_db_path(X).exists());
        assert_eq!(rows(Y, "usage_requests").len(), 2);
        let state = read_state();
        assert_eq!(state.keys().collect::<Vec<_>>(), [Y]);
        let conn = Connection::open_with_flags(&retired, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        let kept: i64 = conn
            .query_row("SELECT count(*) FROM usage_requests", [], |row| row.get(0))
            .unwrap();
        assert_eq!(kept, 2);
    }

    #[test]
    fn a_failed_commit_keeps_the_old_db_in_place() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let old = host_db_path(X).display().to_string();
        Connection::open(host_db_path(Y))
            .unwrap()
            .execute_batch(
                "CREATE TABLE parent (v TEXT PRIMARY KEY);
                 CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL
                   REFERENCES parent(v) DEFERRABLE INITIALLY DEFERRED);",
            )
            .unwrap();
        server.export(&first_export(Y));
        let now = T0 + PULL_INTERVAL_MS;
        let report = pull(&rt, now);
        assert!(
            matches!(&report.outcomes[0].1, Outcome::Failed(_)),
            "{:?}",
            report.outcomes
        );
        assert!(Path::new(&old).exists(), "{old} was retired");
        assert!(!Path::new(&format!("{old}.replaced-{now}")).exists());
        assert_eq!(rows(X, "usage_requests").len(), 2);
    }

    #[test]
    fn a_url_removed_while_its_pull_is_in_flight_writes_nothing() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let before = fs::read(host_db_path(X)).unwrap();
        server.export(&export(X, true, 9, vec![]));
        server.before(|| configure(&[]));
        let report = pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(report.outcomes[0].1, Outcome::RemovedFromConfig);
        assert_eq!(fs::read(host_db_path(X)).unwrap(), before);
        assert!(read_state().is_empty());
    }

    #[test]
    fn a_remote_is_pulled_again_only_after_five_minutes() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        assert!(pull(&rt, T0 + PULL_INTERVAL_MS - 1).outcomes.is_empty());
        assert_eq!(server.hit_count(), 1);
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert_eq!(server.hit_count(), 2);
    }

    async fn idle() {
        while IN_FLIGHT.load(Ordering::Acquire) {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }

    #[test]
    fn one_refresh_runs_at_a_time_and_a_panic_clears_the_flag() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        rt.block_on(async {
            refresh(&ctx(T0));
            refresh(&ctx(T0));
            idle().await;
        });
        assert_eq!(server.hit_count(), 1);
        rt.block_on(async {
            let panicked = start(async { panic!("refresh task panicked") }).unwrap();
            assert!(panicked.await.is_err());
            assert!(!IN_FLIGHT.load(Ordering::Acquire));
            refresh(&ctx(T0 + PULL_INTERVAL_MS));
            idle().await;
        });
        assert_eq!(server.hit_count(), 2);
    }

    #[test]
    fn state_json_has_the_contract_shape_and_no_secret() {
        let (_env, rt, server) = setup();
        let failing = rt.block_on(serve());
        failing.answer(401, br#"{"error":"unauthorized"}"#.to_vec());
        configure(&[&server.url, &failing.url]);
        server.export(&first_export(X));
        pull(&rt, T0);
        let text = fs::read_to_string(state_path()).unwrap();
        assert!(!text.contains(TOKEN));
        assert!(!text.contains("cursor") && !text.contains("generation"));
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(
            value,
            json!({
                X: {"name": "box", "url": server.url, "lastAttemptMs": T0,
                    "lastSuccessMs": T0, "lastError": null},
                failing.url.clone(): {"name": null, "url": failing.url, "lastAttemptMs": T0,
                    "lastSuccessMs": null,
                    "lastError": format!("{} answered 401 Unauthorized", failing.url)},
            })
        );
    }

    #[test]
    fn idle_refreshes_never_rewrite_or_create_state_json() {
        let (_env, rt, server) = setup();
        server.export(&first_export(X));
        pull(&rt, T0);
        let old = std::time::SystemTime::UNIX_EPOCH + Duration::from_secs(1_000_000);
        fs::File::options()
            .write(true)
            .open(state_path())
            .unwrap()
            .set_modified(old)
            .unwrap();
        pull(&rt, T0 + 1);
        pull(&rt, T0 + 2);
        assert_eq!(fs::metadata(state_path()).unwrap().modified().unwrap(), old);

        drop(_env);
        let env = TestEnv::new();
        pull(&rt, T0);
        assert!(!hosts_dir().exists());
        drop(env);
    }

    #[test]
    fn repeated_pulls_of_an_unchanged_remote_do_not_accumulate() {
        let (_env, rt, server) = setup();
        let payload = first_export(X);
        server.export(&payload);
        pull(&rt, T0);
        let first = dump(X);
        let mut delta = payload.clone();
        delta["full"] = json!(false);
        server.export(&delta);
        for round in 1..=2 {
            pull(&rt, T0 + round * PULL_INTERVAL_MS);
            assert_eq!(
                server.last_query().as_deref(),
                Some(format!("since=2&generation={GEN}").as_str())
            );
            assert_eq!(dump(X), first, "round {round}");
        }
    }

    #[test]
    fn rollup_db_is_never_touched() {
        let (_env, rt, server) = setup();
        let data = atlas_data_dir();
        fs::create_dir_all(&data).unwrap();
        let seeded: Vec<(PathBuf, Vec<u8>)> = ["rollup.db", "rollup.db-wal", "rollup.db-shm"]
            .iter()
            .map(|name| (data.join(name), format!("seed {name}").into_bytes()))
            .collect();
        for (path, bytes) in &seeded {
            fs::write(path, bytes).unwrap();
        }
        server.export(&first_export(X));
        pull(&rt, T0);
        server.answer(401, Vec::new());
        pull(&rt, T0 + PULL_INTERVAL_MS);
        for (path, bytes) in &seeded {
            assert_eq!(&fs::read(path).unwrap(), bytes);
        }
        drop(_env);

        let _env = TestEnv::new();
        configure(&[&server.url]);
        server.export(&first_export(X));
        pull(&rt, T0);
        server.answer(401, Vec::new());
        pull(&rt, T0 + PULL_INTERVAL_MS);
        assert!(
            files(&atlas_data_dir())
                .iter()
                .all(|f| !f.starts_with("rollup"))
        );
        assert!(host_db_path(X).exists());
    }
}

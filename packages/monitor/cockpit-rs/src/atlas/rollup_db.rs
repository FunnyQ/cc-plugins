// Port of rollup-db.ts: the rollup outlives transcript deletion, so every write here guards
// history that nothing else can rebuild.

use super::dedup::BilledTokens;
use anyhow::{Context, anyhow};
use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};
use std::ffi::OsString;
use std::path::{Path, PathBuf};

pub const SCHEMA_VERSION: i64 = 6;

pub const LEDGER_REBUILD_PENDING: &str = "ledger_rebuild_pending";

pub const BILLING_CORRECTION_PENDING: &str = "billing_correction_pending";

pub(crate) const REQUESTS_BACKFILL_PENDING: &str = "requests_backfill_pending";

pub(crate) const REPLAY_EPOCH: &str = "replay_epoch";

const REQUEST_SEQ: &str = "request_seq";

const GENERATION: &str = "generation";

// Added by ALTER rather than in SCHEMA_DDL, so a fresh and a migrated DB carry the same schema.
const BILLED_COLUMNS: [(&str, &str); 7] = [
    ("input_tokens", "INTEGER"),
    ("output_tokens", "INTEGER"),
    ("cache_read", "INTEGER"),
    ("cache_creation", "INTEGER"),
    ("hour_ms", "INTEGER"),
    ("project", "TEXT"),
    ("model", "TEXT"),
];

#[derive(Clone, Debug, Default, PartialEq)]
pub struct BilledRequest {
    pub tokens: BilledTokens,
    pub hour_ms: i64,
    pub project: String,
    pub model: String,
}

#[derive(Debug, PartialEq)]
pub enum Seen {
    Unseen,
    // Billed before v4 recorded amounts: what it billed is unknown, so it stays blocked.
    Legacy,
    Billed(BilledRequest),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct HourlyRow {
    pub hour_ms: i64,
    pub project: String,
    pub model: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read: i64,
    pub cache_creation: i64,
    pub reasoning: i64,
    pub message_count: i64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct RequestRow {
    pub request_key: String,
    pub session_key: String,
    pub ts_ms: i64,
    pub hour_ms: i64,
    pub project: String,
    pub model: String,
    pub tokens: BilledTokens,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct StoredRequest {
    pub request_key: String,
    pub session_key: String,
    pub ts_ms: i64,
    pub hour_ms: i64,
    pub project: String,
    pub model: String,
    pub tokens: BilledTokens,
    pub seq: i64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct IngestedFile {
    pub path: String,
    pub bytes_parsed: i64,
    pub mtime_ms: i64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct LedgerFileRow {
    pub path: String,
    pub session_key: String,
    pub project: String,
    pub project_ts_ms: i64,
    pub last_ts_ms: i64,
    pub interactions: i64,
    pub tool_calls: i64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct LedgerModelRow {
    pub path: String,
    pub session_key: String,
    pub model: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read: i64,
    pub cache_creation: i64,
}

// Whitespace matches rollup-db.ts: sqlite_master stores each statement's text as written.
const SCHEMA_DDL: &str = "
    CREATE TABLE IF NOT EXISTS ingested_files (
      path         TEXT PRIMARY KEY,
      bytes_parsed INTEGER NOT NULL,
      mtime_ms     INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seen_requests (
      request_key TEXT PRIMARY KEY,
      path        TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_seen_requests_path ON seen_requests (path);
    CREATE TABLE IF NOT EXISTS usage_hourly (
      hour_ms        INTEGER NOT NULL,
      project        TEXT    NOT NULL,
      model          TEXT    NOT NULL,
      input_tokens   INTEGER NOT NULL DEFAULT 0,
      output_tokens  INTEGER NOT NULL DEFAULT 0,
      cache_read     INTEGER NOT NULL DEFAULT 0,
      cache_creation INTEGER NOT NULL DEFAULT 0,
      reasoning      INTEGER NOT NULL DEFAULT 0,
      message_count  INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (hour_ms, project, model)
    );
    CREATE TABLE IF NOT EXISTS seen_tool_calls (
      session_key TEXT NOT NULL,
      tool_key    TEXT NOT NULL,
      PRIMARY KEY (session_key, tool_key)
    );
    CREATE TABLE IF NOT EXISTS session_ledger (
      path          TEXT    NOT NULL,
      session_key   TEXT    NOT NULL,
      project       TEXT    NOT NULL DEFAULT '',
      project_ts_ms INTEGER NOT NULL DEFAULT 0,
      last_ts_ms    INTEGER NOT NULL DEFAULT 0,
      interactions  INTEGER NOT NULL DEFAULT 0,
      tool_calls    INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (path, session_key)
    );
    CREATE TABLE IF NOT EXISTS session_model_usage (
      path           TEXT    NOT NULL,
      session_key    TEXT    NOT NULL,
      model          TEXT    NOT NULL,
      input_tokens   INTEGER NOT NULL DEFAULT 0,
      output_tokens  INTEGER NOT NULL DEFAULT 0,
      cache_read     INTEGER NOT NULL DEFAULT 0,
      cache_creation INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (path, session_key, model)
    );
    CREATE TABLE IF NOT EXISTS codex_thread_archive (
      thread_id               TEXT    PRIMARY KEY,
      record                  TEXT    NOT NULL,
      input_tokens            INTEGER NOT NULL,
      cached_input_tokens     INTEGER NOT NULL,
      output_tokens           INTEGER NOT NULL,
      reasoning_output_tokens INTEGER NOT NULL,
      source_path             TEXT    NOT NULL,
      source_size             INTEGER NOT NULL,
      source_mtime_ms         INTEGER NOT NULL,
      captured_at_ms          INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS usage_requests (
      request_key    TEXT PRIMARY KEY,
      session_key    TEXT    NOT NULL,
      ts_ms          INTEGER NOT NULL,
      hour_ms        INTEGER NOT NULL,
      project        TEXT    NOT NULL,
      model          TEXT    NOT NULL,
      input_tokens   INTEGER NOT NULL DEFAULT 0,
      output_tokens  INTEGER NOT NULL DEFAULT 0,
      cache_read     INTEGER NOT NULL DEFAULT 0,
      cache_creation INTEGER NOT NULL DEFAULT 0,
      reasoning      INTEGER NOT NULL DEFAULT 0,
      seq            INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_usage_requests_seq ON usage_requests (seq);
    CREATE TABLE IF NOT EXISTS session_origin (
      session_id TEXT    NOT NULL,
      host_id    TEXT    NOT NULL,
      ts_ms      INTEGER NOT NULL,
      PRIMARY KEY (session_id, host_id, ts_ms)
    );
  ";

pub fn open_sqlite_file(path: &Path) -> anyhow::Result<Connection> {
    if path != Path::new(":memory:")
        && let Some(dir) = path.parent().filter(|dir| !dir.as_os_str().is_empty())
    {
        std::fs::create_dir_all(dir).with_context(|| format!("creating {}", dir.display()))?;
    }
    let conn = Connection::open(path)?;
    conn.execute_batch("PRAGMA journal_mode = WAL")?;
    conn.execute_batch("PRAGMA busy_timeout = 5000")?;
    Ok(conn)
}

pub fn open_rollup_db(path: &Path) -> anyhow::Result<Connection> {
    let mut conn = open_sqlite_file(path)?;
    if get_meta(&conn, "schema_version").ok().flatten() == Some(SCHEMA_VERSION.to_string())
        && get_meta(&conn, "writer").ok().flatten().as_deref() == Some("rust")
    {
        return Ok(conn);
    }
    let in_memory = path == Path::new(":memory:");
    if !in_memory {
        backup_before_rust(&conn, path)?;
        backup_before_upgrade(&conn, path);
    }
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    migrate(&tx)?;
    tx.commit()?;
    Ok(conn)
}

fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = OsString::from(path.as_os_str());
    name.push(suffix);
    PathBuf::from(name)
}

fn backup_before_rust(conn: &Connection, path: &Path) -> anyhow::Result<()> {
    let Ok(writer) = get_meta(conn, "writer") else {
        return Ok(());
    };
    let dest = sibling(path, ".pre-rust.bak");
    if writer.as_deref() == Some("rust") || dest.exists() {
        return Ok(());
    }
    let tmp = sibling(path, &format!(".pre-rust.bak.tmp-{}", std::process::id()));
    let _ = std::fs::remove_file(&tmp);
    let published = vacuum_into(conn, &tmp).and_then(|()| match std::fs::hard_link(&tmp, &dest) {
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && dest.exists() => Ok(()),
        other => Ok(other?),
    });
    let _ = std::fs::remove_file(&tmp);
    published.map_err(|cause| anyhow!("pre-rust backup failed: {cause}"))
}

fn backup_before_upgrade(conn: &Connection, path: &Path) {
    let Ok(stored) = get_meta(conn, "schema_version") else {
        return;
    };
    let Some(stored) = stored.filter(|v| *v != SCHEMA_VERSION.to_string()) else {
        return;
    };
    let dest = sibling(path, &format!(".v{stored}.bak"));
    if dest.exists() {
        return;
    }
    let _ = vacuum_into(conn, &dest);
}

// VACUUM INTO folds the WAL into one consistent file; a plain copy can read back short.
fn vacuum_into(conn: &Connection, dest: &Path) -> anyhow::Result<()> {
    let dest = dest
        .to_str()
        .ok_or_else(|| anyhow!("non-UTF-8 path {}", dest.display()))?;
    conn.execute("VACUUM INTO ?", [dest])?;
    Ok(())
}

fn migrate(conn: &Connection) -> anyhow::Result<()> {
    conn.execute_batch("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)")?;

    let stored = get_meta(conn, "schema_version")?;
    let upgradable = matches!(stored.as_deref(), Some("1" | "2" | "3" | "4" | "5"));
    let rewinds = matches!(stored.as_deref(), Some("1" | "2" | "3"));
    if let Some(version) = &stored
        && !upgradable
        && *version != SCHEMA_VERSION.to_string()
    {
        return Err(anyhow!("Unsupported rollup schema version: {version}"));
    }
    if stored.as_deref() == Some("1") && !has_column(conn, "seen_requests", "path") {
        conn.execute_batch("ALTER TABLE seen_requests ADD COLUMN path TEXT NOT NULL DEFAULT ''")?;
    }

    conn.execute_batch(SCHEMA_DDL)?;
    for (column, kind) in BILLED_COLUMNS {
        if !has_column(conn, "seen_requests", column) {
            conn.execute_batch(&format!(
                "ALTER TABLE seen_requests ADD COLUMN {column} {kind}"
            ))?;
        }
    }
    if rewinds {
        // The flag is what tells the ingest this is a rebuild; a zeroed cursor alone looks
        // like a file it has never seen. seen_requests still blocks re-billing usage_hourly,
        // and seen_tool_calls must go or the replayed ledger counts no tool call at all.
        rewind_rollup(conn)?;
        set_meta(conn, BILLING_CORRECTION_PENDING, "1")?;
    }
    if stored.is_none() {
        renew_generation(conn)?;
        set_meta(conn, LEDGER_REBUILD_PENDING, "0")?;
    } else if upgradable {
        renew_generation(conn)?;
        set_meta(conn, REQUESTS_BACKFILL_PENDING, "1")?;
    }

    set_meta(conn, "schema_version", &SCHEMA_VERSION.to_string())?;
    set_meta(conn, "writer", "rust")?;
    Ok(())
}

fn has_column(conn: &Connection, table: &str, column: &str) -> bool {
    let names = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .and_then(|mut stmt| {
            stmt.query_map([], |row| row.get::<_, String>("name"))?
                .collect::<rusqlite::Result<Vec<String>>>()
        });
    names.is_ok_and(|names| names.iter().any(|name| name == column))
}

pub(crate) fn get_meta(conn: &Connection, key: &str) -> rusqlite::Result<Option<String>> {
    Ok(conn
        .prepare_cached("SELECT value FROM meta WHERE key = ?")?
        .query_row([key], |row| row.get::<_, Option<String>>(0))
        .optional()?
        .flatten())
}

pub(crate) fn set_meta(conn: &Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )?
    .execute([key, value])?;
    Ok(())
}

pub(crate) fn get_ingested_file(
    conn: &Connection,
    path: &str,
) -> rusqlite::Result<Option<IngestedFile>> {
    conn.prepare_cached("SELECT path, bytes_parsed, mtime_ms FROM ingested_files WHERE path = ?")?
        .query_row([path], |row| {
            Ok(IngestedFile {
                path: row.get(0)?,
                bytes_parsed: row.get(1)?,
                mtime_ms: row.get(2)?,
            })
        })
        .optional()
}

pub(crate) fn upsert_ingested_file(
    conn: &Connection,
    file: &IngestedFile,
    updated_at: i64,
) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT INTO ingested_files (path, bytes_parsed, mtime_ms, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(path) DO UPDATE SET
       bytes_parsed = excluded.bytes_parsed,
       mtime_ms = excluded.mtime_ms,
       updated_at = excluded.updated_at",
    )?
    .execute(params![
        file.path,
        file.bytes_parsed,
        file.mtime_ms,
        updated_at
    ])?;
    Ok(())
}

pub(crate) fn seen_request(conn: &Connection, key: &str) -> rusqlite::Result<Seen> {
    let row = conn
        .prepare_cached(
            "SELECT input_tokens, output_tokens, cache_read, cache_creation, hour_ms, project, model
               FROM seen_requests WHERE request_key = ?",
        )?
        .query_row([key], |row| {
            let Some(input_tokens) = row.get::<_, Option<i64>>(0)? else {
                return Ok(Seen::Legacy);
            };
            Ok(Seen::Billed(BilledRequest {
                tokens: BilledTokens {
                    input_tokens,
                    output_tokens: row.get(1)?,
                    cache_read: row.get(2)?,
                    cache_creation: row.get(3)?,
                },
                hour_ms: row.get(4)?,
                project: row.get(5)?,
                model: row.get(6)?,
            }))
        })
        .optional()?;
    Ok(row.unwrap_or(Seen::Unseen))
}

pub(crate) fn retained_request(
    conn: &Connection,
    key: &str,
) -> rusqlite::Result<Option<BilledRequest>> {
    conn.prepare_cached(
        "SELECT input_tokens, output_tokens, cache_read, cache_creation, hour_ms, project, model
           FROM usage_requests WHERE request_key = ?",
    )?
    .query_row([key], |row| {
        Ok(BilledRequest {
            tokens: BilledTokens {
                input_tokens: row.get(0)?,
                output_tokens: row.get(1)?,
                cache_read: row.get(2)?,
                cache_creation: row.get(3)?,
            },
            hour_ms: row.get(4)?,
            project: row.get(5)?,
            model: row.get(6)?,
        })
    })
    .optional()
}

pub(crate) fn legacy_requests(conn: &Connection) -> rusqlite::Result<Vec<(String, String)>> {
    conn.prepare("SELECT request_key, path FROM seen_requests WHERE input_tokens IS NULL")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect()
}

// The path stays the file that first billed the key: deletion pruning keys on it.
pub(crate) fn record_billed(
    conn: &Connection,
    key: &str,
    path: &str,
    billed: &BilledRequest,
) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT INTO seen_requests
       (request_key, path, input_tokens, output_tokens, cache_read, cache_creation, hour_ms, project, model)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(request_key) DO UPDATE SET
       input_tokens   = excluded.input_tokens,
       output_tokens  = excluded.output_tokens,
       cache_read     = excluded.cache_read,
       cache_creation = excluded.cache_creation,
       hour_ms        = excluded.hour_ms,
       project        = excluded.project,
       model          = excluded.model",
    )?
    .execute(params![
        key,
        path,
        billed.tokens.input_tokens,
        billed.tokens.output_tokens,
        billed.tokens.cache_read,
        billed.tokens.cache_creation,
        billed.hour_ms,
        billed.project,
        billed.model,
    ])?;
    Ok(())
}

pub(crate) fn clear_seen_requests_for_file(conn: &Connection, path: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM seen_requests WHERE path = ?", [path])?;
    Ok(())
}

// Per session: per file double-counts a subagent's repeat of its parent's lines, and global
// swallows a resumed session's legitimate replay of another session's message ids.
pub(crate) fn has_seen_tool_call(
    conn: &Connection,
    session_key: &str,
    key: &str,
) -> rusqlite::Result<bool> {
    conn.prepare_cached("SELECT 1 FROM seen_tool_calls WHERE session_key = ? AND tool_key = ?")?
        .query_row([session_key, key], |_| Ok(()))
        .optional()
        .map(|row| row.is_some())
}

pub(crate) fn mark_seen_tool_call(
    conn: &Connection,
    session_key: &str,
    key: &str,
) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT OR IGNORE INTO seen_tool_calls (session_key, tool_key) VALUES (?, ?)",
    )?
    .execute([session_key, key])?;
    Ok(())
}

pub(crate) fn prune_seen_tool_calls(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "DELETE FROM seen_tool_calls
     WHERE session_key NOT IN (SELECT session_key FROM session_ledger)",
    )
}

pub(crate) fn add_hourly_row(conn: &Connection, row: &HourlyRow) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT INTO usage_hourly
       (hour_ms, project, model, input_tokens, output_tokens, cache_read, cache_creation, reasoning, message_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(hour_ms, project, model) DO UPDATE SET
       input_tokens   = input_tokens   + excluded.input_tokens,
       output_tokens  = output_tokens  + excluded.output_tokens,
       cache_read     = cache_read     + excluded.cache_read,
       cache_creation = cache_creation + excluded.cache_creation,
       reasoning      = reasoning      + excluded.reasoning,
       message_count  = message_count  + excluded.message_count",
    )?
    .execute(params![
            row.hour_ms,
            row.project,
            row.model,
            row.input_tokens,
            row.output_tokens,
            row.cache_read,
            row.cache_creation,
            row.reasoning,
            row.message_count,
        ])?;
    Ok(())
}

pub(crate) fn all_hourly_rows(conn: &Connection) -> rusqlite::Result<Vec<HourlyRow>> {
    let mut stmt = conn.prepare(
        "SELECT hour_ms, project, model, input_tokens, output_tokens,
              cache_read, cache_creation, reasoning, message_count
       FROM usage_hourly",
    )?;
    stmt.query_map([], |row| {
        Ok(HourlyRow {
            hour_ms: row.get(0)?,
            project: row.get(1)?,
            model: row.get(2)?,
            input_tokens: row.get(3)?,
            output_tokens: row.get(4)?,
            cache_read: row.get(5)?,
            cache_creation: row.get(6)?,
            reasoning: row.get(7)?,
            message_count: row.get(8)?,
        })
    })?
    .collect()
}

// Raises the replay flag in the caller's transaction, so a run that dies mid-replay leaves the
// next one a flag to restart from, not cursors that read as already ingested.
pub(crate) fn rewind_rollup(conn: &Connection) -> rusqlite::Result<i64> {
    conn.execute_batch("UPDATE ingested_files SET bytes_parsed = 0")?;
    conn.execute_batch("DELETE FROM seen_tool_calls")?;
    raise_ledger_rebuild(conn)
}

// Every raise moves the epoch with it, so a run can tell that another process rewound since it
// last looked. Returns the epoch this raise wrote.
pub(crate) fn raise_ledger_rebuild(conn: &Connection) -> rusqlite::Result<i64> {
    let epoch = replay_epoch(conn)? + 1;
    set_meta(conn, REPLAY_EPOCH, &epoch.to_string())?;
    set_meta(conn, LEDGER_REBUILD_PENDING, "1")?;
    Ok(epoch)
}

pub(crate) fn replay_epoch(conn: &Connection) -> rusqlite::Result<i64> {
    meta_int(conn, REPLAY_EPOCH)
}

fn meta_int(conn: &Connection, key: &str) -> rusqlite::Result<i64> {
    Ok(get_meta(conn, key)?
        .and_then(|v| v.parse().ok())
        .unwrap_or(0))
}

pub(crate) fn renew_generation(conn: &Connection) -> rusqlite::Result<()> {
    set_meta(conn, GENERATION, &uuid::Uuid::new_v4().to_string())
}

/// meta.generation; None for a DB that has not been opened by a v6 build.
pub(crate) fn generation(conn: &Connection) -> rusqlite::Result<Option<String>> {
    get_meta(conn, GENERATION)
}

// The bucket, timestamp and session stay the first writer's: a forked session replays old message
// ids under a new sessionId, and the original is the one that holds them.
/// Inserts a new row or raises fields; returns true when it wrote.
pub(crate) fn upsert_request(tx: &Transaction, row: &RequestRow) -> rusqlite::Result<bool> {
    let seq = meta_int(tx, REQUEST_SEQ)? + 1;
    let written =
        tx.prepare_cached(
            "INSERT INTO usage_requests
           (request_key, session_key, ts_ms, hour_ms, project, model,
            input_tokens, output_tokens, cache_read, cache_creation, seq)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(request_key) DO UPDATE SET
           input_tokens   = MAX(input_tokens,   excluded.input_tokens),
           output_tokens  = MAX(output_tokens,  excluded.output_tokens),
           cache_read     = MAX(cache_read,     excluded.cache_read),
           cache_creation = MAX(cache_creation, excluded.cache_creation),
           seq            = excluded.seq
         WHERE excluded.input_tokens   > input_tokens
            OR excluded.output_tokens  > output_tokens
            OR excluded.cache_read     > cache_read
            OR excluded.cache_creation > cache_creation",
        )?
        .execute(params![
            row.request_key,
            row.session_key,
            row.ts_ms,
            row.hour_ms,
            row.project,
            row.model,
            row.tokens.input_tokens,
            row.tokens.output_tokens,
            row.tokens.cache_read,
            row.tokens.cache_creation,
            seq,
        ])? > 0;
    if written {
        set_meta(tx, REQUEST_SEQ, &seq.to_string())?;
    }
    Ok(written)
}

/// Rows with seq > cursor, ordered by seq, plus the current request_seq (0 when unset).
/// Read both in one read transaction so the cursor matches the rows.
pub(crate) fn requests_since(
    conn: &Connection,
    cursor: i64,
) -> rusqlite::Result<(Vec<StoredRequest>, i64)> {
    let tx = conn.unchecked_transaction()?;
    let rows = tx
        .prepare(
            "SELECT request_key, session_key, ts_ms, hour_ms, project, model,
                    input_tokens, output_tokens, cache_read, cache_creation, seq
               FROM usage_requests WHERE seq > ? ORDER BY seq",
        )?
        .query_map([cursor], |row| {
            Ok(StoredRequest {
                request_key: row.get(0)?,
                session_key: row.get(1)?,
                ts_ms: row.get(2)?,
                hour_ms: row.get(3)?,
                project: row.get(4)?,
                model: row.get(5)?,
                tokens: BilledTokens {
                    input_tokens: row.get(6)?,
                    output_tokens: row.get(7)?,
                    cache_read: row.get(8)?,
                    cache_creation: row.get(9)?,
                },
                seq: row.get(10)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let seq = meta_int(&tx, REQUEST_SEQ)?;
    tx.commit()?;
    Ok((rows, seq))
}

/// Per (hour_ms, project, model): usage_hourly − Σ usage_requests per token field, each clamped at 0;
/// message_count residual = usage_hourly.message_count − count(usage_requests rows), clamped at 0.
/// Returns only buckets with at least one non-zero field.
pub(crate) fn legacy_residual(conn: &Connection) -> rusqlite::Result<Vec<HourlyRow>> {
    conn.prepare(
        "SELECT * FROM (
           SELECT h.hour_ms, h.project, h.model,
                  MAX(h.input_tokens   - COALESCE(r.input_tokens, 0), 0)   AS input_tokens,
                  MAX(h.output_tokens  - COALESCE(r.output_tokens, 0), 0)  AS output_tokens,
                  MAX(h.cache_read     - COALESCE(r.cache_read, 0), 0)     AS cache_read,
                  MAX(h.cache_creation - COALESCE(r.cache_creation, 0), 0) AS cache_creation,
                  MAX(h.reasoning      - COALESCE(r.reasoning, 0), 0)      AS reasoning,
                  MAX(h.message_count  - COALESCE(r.requests, 0), 0)       AS message_count
             FROM usage_hourly h
             LEFT JOIN (
               SELECT hour_ms, project, model,
                      SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens,
                      SUM(cache_read) AS cache_read, SUM(cache_creation) AS cache_creation,
                      SUM(reasoning) AS reasoning, COUNT(*) AS requests
                 FROM usage_requests GROUP BY hour_ms, project, model
             ) r USING (hour_ms, project, model)
         ) residual
         WHERE input_tokens + output_tokens + cache_read + cache_creation + reasoning
               + message_count > 0
         ORDER BY hour_ms, project, model",
    )?
    .query_map([], |row| {
        Ok(HourlyRow {
            hour_ms: row.get(0)?,
            project: row.get(1)?,
            model: row.get(2)?,
            input_tokens: row.get(3)?,
            output_tokens: row.get(4)?,
            cache_read: row.get(5)?,
            cache_creation: row.get(6)?,
            reasoning: row.get(7)?,
            message_count: row.get(8)?,
        })
    })?
    .collect()
}

/// INSERT OR IGNORE into session_origin.
pub(crate) fn insert_origin_mark(
    conn: &Connection,
    session_id: &str,
    host_id: &str,
    ts_ms: i64,
) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO session_origin (session_id, host_id, ts_ms) VALUES (?, ?, ?)",
        params![session_id, host_id, ts_ms],
    )?;
    Ok(())
}

/// Every session_origin row as (session_id, host_id, ts_ms), ordered by session_id, ts_ms.
pub(crate) fn origin_marks(conn: &Connection) -> rusqlite::Result<Vec<(String, String, i64)>> {
    conn.prepare(
        "SELECT session_id, host_id, ts_ms FROM session_origin ORDER BY session_id, ts_ms, host_id",
    )?
    .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
    .collect()
}

pub(crate) fn clear_ingested_file(conn: &Connection, path: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM ingested_files WHERE path = ?", [path])?;
    Ok(())
}

pub(crate) fn clear_ledger_for_file(conn: &Connection, path: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM session_ledger WHERE path = ?", [path])?;
    conn.execute("DELETE FROM session_model_usage WHERE path = ?", [path])?;
    Ok(())
}

pub(crate) fn add_ledger_row(conn: &Connection, row: &LedgerFileRow) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT INTO session_ledger
       (path, session_key, project, project_ts_ms, last_ts_ms, interactions, tool_calls)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(path, session_key) DO UPDATE SET
       -- Earliest non-zero project_ts_ms wins; 0 means \"no timestamp yet\".
       project = CASE WHEN excluded.project != ''
              AND (project = '' OR project_ts_ms = 0
                   OR (excluded.project_ts_ms > 0
                       AND excluded.project_ts_ms < project_ts_ms)) THEN excluded.project ELSE project END,
       project_ts_ms = CASE
         WHEN excluded.project != ''
              AND (project = '' OR project_ts_ms = 0
                   OR (excluded.project_ts_ms > 0
                       AND excluded.project_ts_ms < project_ts_ms)) THEN excluded.project_ts_ms ELSE project_ts_ms END,
       last_ts_ms   = MAX(last_ts_ms, excluded.last_ts_ms),
       interactions = interactions + excluded.interactions,
       tool_calls   = tool_calls   + excluded.tool_calls",
    )?
    .execute(params![
            row.path,
            row.session_key,
            row.project,
            row.project_ts_ms,
            row.last_ts_ms,
            row.interactions,
            row.tool_calls,
        ])?;
    Ok(())
}

pub(crate) fn add_ledger_model_row(
    conn: &Connection,
    row: &LedgerModelRow,
) -> rusqlite::Result<()> {
    conn.prepare_cached(
        "INSERT INTO session_model_usage
       (path, session_key, model, input_tokens, output_tokens, cache_read, cache_creation)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(path, session_key, model) DO UPDATE SET
       input_tokens   = input_tokens   + excluded.input_tokens,
       output_tokens  = output_tokens  + excluded.output_tokens,
       cache_read     = cache_read     + excluded.cache_read,
       cache_creation = cache_creation + excluded.cache_creation",
    )?
    .execute(params![
        row.path,
        row.session_key,
        row.model,
        row.input_tokens,
        row.output_tokens,
        row.cache_read,
        row.cache_creation,
    ])?;
    Ok(())
}

pub(crate) fn all_ledger_rows(conn: &Connection) -> rusqlite::Result<Vec<LedgerFileRow>> {
    let mut stmt = conn.prepare(
        "SELECT path, session_key, project, project_ts_ms, last_ts_ms,
              interactions, tool_calls
       FROM session_ledger
       ORDER BY project_ts_ms, path",
    )?;
    stmt.query_map([], |row| {
        Ok(LedgerFileRow {
            path: row.get(0)?,
            session_key: row.get(1)?,
            project: row.get(2)?,
            project_ts_ms: row.get(3)?,
            last_ts_ms: row.get(4)?,
            interactions: row.get(5)?,
            tool_calls: row.get(6)?,
        })
    })?
    .collect()
}

pub(crate) fn all_ledger_model_rows(conn: &Connection) -> rusqlite::Result<Vec<LedgerModelRow>> {
    let mut stmt = conn.prepare(
        "SELECT path, session_key, model, input_tokens, output_tokens,
              cache_read, cache_creation
       FROM session_model_usage",
    )?;
    stmt.query_map([], |row| {
        Ok(LedgerModelRow {
            path: row.get(0)?,
            session_key: row.get(1)?,
            model: row.get(2)?,
            input_tokens: row.get(3)?,
            output_tokens: row.get(4)?,
            cache_read: row.get(5)?,
            cache_creation: row.get(6)?,
        })
    })?
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const TABLES: [&str; 7] = [
        "meta",
        "ingested_files",
        "seen_requests",
        "usage_hourly",
        "seen_tool_calls",
        "session_ledger",
        "session_model_usage",
    ];

    const V2_DDL: &str = "
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE ingested_files (path TEXT PRIMARY KEY, bytes_parsed INTEGER NOT NULL,
          mtime_ms INTEGER NOT NULL, updated_at INTEGER NOT NULL);
        CREATE TABLE seen_requests (request_key TEXT PRIMARY KEY, path TEXT NOT NULL);
        CREATE INDEX idx_seen_requests_path ON seen_requests (path);
        CREATE TABLE usage_hourly (hour_ms INTEGER NOT NULL, project TEXT NOT NULL,
          model TEXT NOT NULL, input_tokens INTEGER NOT NULL DEFAULT 0,
          output_tokens INTEGER NOT NULL DEFAULT 0, cache_read INTEGER NOT NULL DEFAULT 0,
          cache_creation INTEGER NOT NULL DEFAULT 0, reasoning INTEGER NOT NULL DEFAULT 0,
          message_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (hour_ms, project, model));
        INSERT INTO meta VALUES ('schema_version', '2');
        INSERT INTO ingested_files VALUES ('/t/a.jsonl', 4096, 111, 222);
        INSERT INTO seen_requests VALUES ('req:msg', '/t/a.jsonl');
        INSERT INTO usage_hourly VALUES (3600000, '/p', 'claude-opus', 1, 2, 3, 4, 5, 6);
    ";

    fn db_in(dir: &tempfile::TempDir) -> PathBuf {
        dir.path().join("rollup.db")
    }

    fn ts_v3_db(path: &Path) {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch("PRAGMA journal_mode = WAL").unwrap();
        conn.execute_batch("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)")
            .unwrap();
        conn.execute_batch(SCHEMA_DDL).unwrap();
        conn.execute_batch(
            "INSERT INTO meta VALUES ('schema_version', '3');
             INSERT INTO ingested_files VALUES ('/t/a.jsonl', 4096, 111, 222);
             INSERT INTO seen_requests VALUES ('req:msg', '/t/a.jsonl');
             INSERT INTO usage_hourly VALUES (3600000, '/p', 'claude-opus', 1, 2, 3, 4, 5, 6);
             INSERT INTO seen_tool_calls VALUES ('s1', 'tool-1');
             INSERT INTO session_ledger VALUES ('/t/a.jsonl', 's1', '/p', 100, 200, 3, 1);
             INSERT INTO session_model_usage VALUES ('/t/a.jsonl', 's1', 'claude-opus', 1, 2, 3, 4);",
        )
        .unwrap();
    }

    fn dump(path: &Path) -> Vec<(String, Vec<String>)> {
        let conn = Connection::open(path).unwrap();
        let mut out = Vec::new();
        for table in TABLES {
            let exists: bool = conn
                .query_row(
                    "SELECT count(*) > 0 FROM sqlite_master WHERE type = 'table' AND name = ?",
                    [table],
                    |row| row.get(0),
                )
                .unwrap();
            if !exists {
                continue;
            }
            let mut stmt = conn.prepare(&format!("SELECT * FROM {table}")).unwrap();
            let width = stmt.column_count();
            let mut rows: Vec<String> = stmt
                .query_map([], |row| {
                    (0..width)
                        .map(|i| row.get::<_, rusqlite::types::Value>(i))
                        .collect::<rusqlite::Result<Vec<_>>>()
                        .map(|values| format!("{values:?}"))
                })
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap();
            rows.sort();
            out.push((table.to_string(), rows));
        }
        out
    }

    fn meta(path: &Path, key: &str) -> Option<String> {
        get_meta(&Connection::open(path).unwrap(), key).unwrap()
    }

    #[test]
    fn v4_db_gains_the_codex_archive_without_a_rewind() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        {
            let conn = open_rollup_db(&path).unwrap();
            conn.execute_batch(
                "INSERT INTO ingested_files VALUES ('/t/a.jsonl', 4096, 111, 222);
                 INSERT INTO usage_hourly VALUES (3600000, '/p', 'claude-opus', 1, 2, 3, 4, 5, 6);
                 INSERT INTO session_ledger VALUES ('/t/a.jsonl', 's1', '/p', 100, 200, 3, 1);
                 DROP TABLE codex_thread_archive;
                 UPDATE meta SET value = '4' WHERE key = 'schema_version';",
            )
            .unwrap();
        }
        let before = dump(&path);
        let conn = open_rollup_db(&path).unwrap();
        assert_eq!(
            get_meta(&conn, "schema_version").unwrap().as_deref(),
            Some("6")
        );
        assert_ne!(
            get_meta(&conn, LEDGER_REBUILD_PENDING).unwrap().as_deref(),
            Some("1")
        );
        assert_eq!(get_meta(&conn, BILLING_CORRECTION_PENDING).unwrap(), None);
        drop(conn);
        assert_eq!(dump(&path)[1..], before[1..]);
        assert!(dir.path().join("rollup.db.v4.bak").exists());
        let count: i64 = Connection::open(&path)
            .unwrap()
            .query_row("SELECT count(*) FROM codex_thread_archive", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0);
    }

    #[test]
    fn fresh_db_is_v6_rust_written_with_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        let conn = open_rollup_db(&path).unwrap();
        assert_eq!(
            get_meta(&conn, "schema_version").unwrap().as_deref(),
            Some("6")
        );
        assert_eq!(get_meta(&conn, BILLING_CORRECTION_PENDING).unwrap(), None);
        assert_eq!(get_meta(&conn, "writer").unwrap().as_deref(), Some("rust"));
        let baks: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".bak"))
            .collect();
        assert!(baks.is_empty(), "unexpected backups: {baks:?}");
    }

    #[test]
    fn ts_v3_db_gets_pre_rust_backup_equal_to_original() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        let before = dump(&path);
        drop(open_rollup_db(&path).unwrap());
        let bak = sibling(&path, ".pre-rust.bak");
        assert_eq!(dump(&bak), before);
        assert_eq!(dump(&sibling(&path, ".v3.bak")), before);
        assert_eq!(meta(&path, "writer").as_deref(), Some("rust"));
        let names: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains(".tmp-"))
            .collect();
        assert!(names.is_empty(), "temp backup left behind: {names:?}");
    }

    #[test]
    fn pre_rust_backup_is_taken_once() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        drop(open_rollup_db(&path).unwrap());
        let bak = sibling(&path, ".pre-rust.bak");
        let first = std::fs::metadata(&bak).unwrap();
        drop(open_rollup_db(&path).unwrap());
        let second = std::fs::metadata(&bak).unwrap();
        assert_eq!(first.modified().unwrap(), second.modified().unwrap());
        assert_eq!(first.len(), second.len());
    }

    #[test]
    fn existing_pre_rust_backup_is_never_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        let bak = sibling(&path, ".pre-rust.bak");
        std::fs::write(&bak, "sentinel").unwrap();
        drop(open_rollup_db(&path).unwrap());
        assert_eq!(std::fs::read_to_string(&bak).unwrap(), "sentinel");
        assert_eq!(meta(&path, "writer").as_deref(), Some("rust"));
    }

    #[test]
    fn failed_pre_rust_backup_refuses_the_open_and_writes_nothing_because_hard_link_never_replaces_an_existing_backup()
     {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        let before = dump(&path);
        // A dangling link reads as absent, so the backup is attempted, and hard_link fails EEXIST on it.
        let bak = sibling(&path, ".pre-rust.bak");
        std::os::unix::fs::symlink(dir.path().join("missing/dir/target.db"), &bak).unwrap();
        let err = open_rollup_db(&path).unwrap_err().to_string();
        assert!(
            err.starts_with("pre-rust backup failed: "),
            "unexpected error: {err}"
        );
        assert_eq!(meta(&path, "writer"), None);
        assert_eq!(dump(&path), before);
    }

    #[test]
    fn second_open_of_a_rust_written_db_takes_no_write_transaction_and_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        drop(open_rollup_db(&path).unwrap());
        let holder = Connection::open(&path).unwrap();
        holder.execute_batch("BEGIN IMMEDIATE").unwrap();
        let started = std::time::Instant::now();
        let conn = open_rollup_db(&path).unwrap();
        assert!(started.elapsed() < std::time::Duration::from_secs(2));
        drop(conn);
        holder.execute_batch("ROLLBACK").unwrap();
        let baks: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains(".bak"))
            .collect();
        assert!(baks.is_empty(), "unexpected backups: {baks:?}");
    }

    #[test]
    fn v2_db_leaves_a_pre_rust_backup_equal_to_the_original() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        Connection::open(&path)
            .unwrap()
            .execute_batch(V2_DDL)
            .unwrap();
        let before = dump(&path);
        drop(open_rollup_db(&path).unwrap());
        assert_eq!(dump(&sibling(&path, ".pre-rust.bak")), before);
    }

    #[test]
    fn failed_vacuum_leaves_nothing_at_the_backup_path() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        let tmp = sibling(&path, &format!(".pre-rust.bak.tmp-{}", std::process::id()));
        std::fs::create_dir(&tmp).unwrap();
        let err = open_rollup_db(&path).unwrap_err().to_string();
        assert!(
            err.starts_with("pre-rust backup failed: "),
            "unexpected error: {err}"
        );
        assert!(!sibling(&path, ".pre-rust.bak").exists());
    }

    #[test]
    fn unwritable_upgrade_backup_still_lets_the_migration_succeed() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        Connection::open(&path)
            .unwrap()
            .execute_batch(V2_DDL)
            .unwrap();
        std::os::unix::fs::symlink(
            dir.path().join("missing/dir/target.db"),
            sibling(&path, ".v2.bak"),
        )
        .unwrap();
        let conn = open_rollup_db(&path).unwrap();
        assert_eq!(
            get_meta(&conn, "schema_version").unwrap().as_deref(),
            Some("6")
        );
        assert!(!sibling(&path, ".v2.bak").exists());
    }

    #[test]
    fn v2_db_migrates_to_v6_and_rewinds_cursors() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        Connection::open(&path)
            .unwrap()
            .execute_batch(V2_DDL)
            .unwrap();
        let before = dump(&path);
        let conn = open_rollup_db(&path).unwrap();
        assert!(sibling(&path, ".v2.bak").exists());
        assert_eq!(dump(&sibling(&path, ".v2.bak")), before);
        assert_eq!(
            get_meta(&conn, "schema_version").unwrap().as_deref(),
            Some("6")
        );
        assert_eq!(
            get_meta(&conn, LEDGER_REBUILD_PENDING).unwrap().as_deref(),
            Some("1")
        );
        let cursors: Vec<i64> = conn
            .prepare("SELECT bytes_parsed FROM ingested_files")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert_eq!(cursors, vec![0]);
        assert_eq!(seen_keys(&conn), [("req:msg".into(), "/t/a.jsonl".into())]);
        drop(conn);
        let after = dump(&path);
        let find = |tables: &[(String, Vec<String>)]| {
            tables
                .iter()
                .find(|(name, _)| name == "usage_hourly")
                .cloned()
        };
        assert_eq!(find(&after), find(&before), "usage_hourly changed");
    }

    fn seen_keys(conn: &Connection) -> Vec<(String, String)> {
        conn.prepare("SELECT request_key, path FROM seen_requests ORDER BY request_key")
            .unwrap()
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    }

    #[test]
    fn v3_db_migrates_in_place_to_v6_with_legacy_keys_and_a_pending_correction() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        Connection::open(&path)
            .unwrap()
            .execute_batch("INSERT INTO meta VALUES ('writer', 'rust')")
            .unwrap();
        let before = dump(&path);
        let conn = open_rollup_db(&path).unwrap();
        assert_eq!(dump(&sibling(&path, ".v3.bak")), before);
        assert_eq!(
            get_meta(&conn, "schema_version").unwrap().as_deref(),
            Some("6")
        );
        for flag in [LEDGER_REBUILD_PENDING, BILLING_CORRECTION_PENDING] {
            assert_eq!(
                get_meta(&conn, flag).unwrap().as_deref(),
                Some("1"),
                "{flag}"
            );
        }
        assert_eq!(seen_request(&conn, "req:msg").unwrap(), Seen::Legacy);
        assert_eq!(seen_keys(&conn), [("req:msg".into(), "/t/a.jsonl".into())]);
        assert!(!has_seen_tool_call(&conn, "s1", "tool-1").unwrap());
        assert_eq!(
            get_ingested_file(&conn, "/t/a.jsonl")
                .unwrap()
                .unwrap()
                .bytes_parsed,
            0
        );
        drop(conn);

        let migrated = dump(&path);
        drop(open_rollup_db(&path).unwrap());
        assert_eq!(dump(&path), migrated, "a second open changed the DB");
    }

    #[test]
    fn record_billed_keeps_the_recording_path_and_reads_back_billed() {
        let conn = open_rollup_db(Path::new(":memory:")).unwrap();
        let billed = |output: i64| BilledRequest {
            tokens: BilledTokens {
                input_tokens: 1,
                output_tokens: output,
                cache_read: 3,
                cache_creation: 4,
            },
            hour_ms: 3_600_000,
            project: "/p".into(),
            model: "m".into(),
        };
        assert_eq!(seen_request(&conn, "k").unwrap(), Seen::Unseen);
        record_billed(&conn, "k", "/a", &billed(2)).unwrap();
        record_billed(&conn, "k", "/b", &billed(50)).unwrap();
        assert_eq!(seen_request(&conn, "k").unwrap(), Seen::Billed(billed(50)));
        assert_eq!(seen_keys(&conn), [("k".into(), "/a".into())]);
    }

    #[test]
    fn v1_db_gains_seen_requests_path_and_keeps_keys() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        Connection::open(&path)
            .unwrap()
            .execute_batch(
                "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
                 CREATE TABLE seen_requests (request_key TEXT PRIMARY KEY);
                 CREATE TABLE ingested_files (path TEXT PRIMARY KEY, bytes_parsed INTEGER NOT NULL,
                   mtime_ms INTEGER NOT NULL, updated_at INTEGER NOT NULL);
                 INSERT INTO meta VALUES ('schema_version', '1');
                 INSERT INTO seen_requests VALUES ('legacy:1'), ('legacy:2');",
            )
            .unwrap();
        let conn = open_rollup_db(&path).unwrap();
        let rows: Vec<(String, String)> = conn
            .prepare("SELECT request_key, path FROM seen_requests ORDER BY request_key")
            .unwrap()
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert_eq!(
            rows,
            vec![
                ("legacy:1".to_string(), String::new()),
                ("legacy:2".to_string(), String::new()),
            ]
        );
        assert_eq!(seen_request(&conn, "legacy:1").unwrap(), Seen::Legacy);
        assert!(sibling(&path, ".v1.bak").exists());
    }

    #[test]
    fn newer_version_is_refused_untouched_after_its_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        ts_v3_db(&path);
        Connection::open(&path)
            .unwrap()
            .execute_batch("UPDATE meta SET value = '7' WHERE key = 'schema_version'")
            .unwrap();
        let before = dump(&path);
        let err = open_rollup_db(&path).unwrap_err();
        assert_eq!(err.to_string(), "Unsupported rollup schema version: 7");
        assert_eq!(dump(&path), before);
        assert_eq!(meta(&path, "writer"), None);
        assert!(sibling(&path, ".v7.bak").exists());
    }

    #[test]
    fn opener_sets_wal_and_busy_timeout() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open_sqlite_file(&dir.path().join("nested/x.db")).unwrap();
        let mode: String = conn
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))
            .unwrap();
        let timeout: i64 = conn
            .query_row("PRAGMA busy_timeout", [], |row| row.get(0))
            .unwrap();
        assert_eq!(mode, "wal");
        assert_eq!(timeout, 5000);
    }

    #[test]
    fn add_hourly_row_sums_every_count() {
        let conn = open_rollup_db(Path::new(":memory:")).unwrap();
        let row = HourlyRow {
            hour_ms: 3_600_000,
            project: "/p".into(),
            model: "m".into(),
            input_tokens: 1,
            output_tokens: 2,
            cache_read: 3,
            cache_creation: 4,
            reasoning: 5,
            message_count: 6,
        };
        add_hourly_row(&conn, &row).unwrap();
        add_hourly_row(&conn, &row).unwrap();
        assert_eq!(
            all_hourly_rows(&conn).unwrap(),
            vec![HourlyRow {
                input_tokens: 2,
                output_tokens: 4,
                cache_read: 6,
                cache_creation: 8,
                reasoning: 10,
                message_count: 12,
                ..row
            }]
        );
    }

    #[test]
    fn add_ledger_row_keeps_earliest_nonzero_project() {
        let conn = open_rollup_db(Path::new(":memory:")).unwrap();
        let row = |project: &str, project_ts_ms: i64, last_ts_ms: i64| LedgerFileRow {
            path: "/t/a.jsonl".into(),
            session_key: "s1".into(),
            project: project.into(),
            project_ts_ms,
            last_ts_ms,
            interactions: 1,
            tool_calls: 2,
        };
        add_ledger_row(&conn, &row("/late", 200, 200)).unwrap();
        add_ledger_row(&conn, &row("/early", 100, 150)).unwrap();
        add_ledger_row(&conn, &row("/untimed", 0, 300)).unwrap();
        add_ledger_row(&conn, &row("/later", 250, 250)).unwrap();
        add_ledger_row(&conn, &row("", 50, 50)).unwrap();
        assert_eq!(
            all_ledger_rows(&conn).unwrap(),
            vec![LedgerFileRow {
                path: "/t/a.jsonl".into(),
                session_key: "s1".into(),
                project: "/early".into(),
                project_ts_ms: 100,
                last_ts_ms: 300,
                interactions: 5,
                tool_calls: 10,
            }]
        );
    }

    #[test]
    fn rewind_zeroes_cursors_and_tool_calls_but_keeps_seen_requests() {
        let conn = open_rollup_db(Path::new(":memory:")).unwrap();
        let file = IngestedFile {
            path: "/t/a.jsonl".into(),
            bytes_parsed: 4096,
            mtime_ms: 111,
        };
        upsert_ingested_file(&conn, &file, 222).unwrap();
        record_billed(&conn, "req:msg", "/t/a.jsonl", &BilledRequest::default()).unwrap();
        mark_seen_tool_call(&conn, "s1", "tool-1").unwrap();
        rewind_rollup(&conn).unwrap();
        assert_eq!(
            get_ingested_file(&conn, "/t/a.jsonl").unwrap(),
            Some(IngestedFile {
                bytes_parsed: 0,
                ..file
            })
        );
        assert!(!has_seen_tool_call(&conn, "s1", "tool-1").unwrap());
        assert_ne!(seen_request(&conn, "req:msg").unwrap(), Seen::Unseen);
    }

    #[test]
    fn per_file_clears_and_tool_call_prune() {
        let conn = open_rollup_db(Path::new(":memory:")).unwrap();
        let ledger = |path: &str, session_key: &str| LedgerFileRow {
            path: path.into(),
            session_key: session_key.into(),
            ..LedgerFileRow::default()
        };
        let usage = LedgerModelRow {
            path: "/a".into(),
            session_key: "s1".into(),
            model: "m".into(),
            input_tokens: 1,
            output_tokens: 2,
            cache_read: 3,
            cache_creation: 4,
        };
        add_ledger_row(&conn, &ledger("/a", "s1")).unwrap();
        add_ledger_row(&conn, &ledger("/b", "s2")).unwrap();
        add_ledger_model_row(&conn, &usage).unwrap();
        add_ledger_model_row(&conn, &usage).unwrap();
        assert_eq!(all_ledger_model_rows(&conn).unwrap()[0].cache_creation, 8);
        mark_seen_tool_call(&conn, "s1", "t").unwrap();
        mark_seen_tool_call(&conn, "s2", "t").unwrap();
        record_billed(&conn, "r1", "/a", &BilledRequest::default()).unwrap();

        clear_ledger_for_file(&conn, "/a").unwrap();
        clear_seen_requests_for_file(&conn, "/a").unwrap();
        prune_seen_tool_calls(&conn).unwrap();

        assert!(all_ledger_model_rows(&conn).unwrap().is_empty());
        assert_eq!(all_ledger_rows(&conn).unwrap(), vec![ledger("/b", "s2")]);
        assert!(!has_seen_tool_call(&conn, "s1", "t").unwrap());
        assert!(has_seen_tool_call(&conn, "s2", "t").unwrap());
        assert_eq!(seen_request(&conn, "r1").unwrap(), Seen::Unseen);

        upsert_ingested_file(&conn, &IngestedFile::default(), 0).unwrap();
        clear_ingested_file(&conn, "").unwrap();
        assert_eq!(get_ingested_file(&conn, "").unwrap(), None);
    }

    fn assert_uuid_v4(value: Option<String>) -> String {
        let value = value.expect("generation is set");
        assert_eq!(uuid::Uuid::parse_str(&value).unwrap().get_version_num(), 4);
        value
    }

    fn has_object(conn: &Connection, kind: &str, name: &str) -> bool {
        conn.query_row(
            "SELECT count(*) > 0 FROM sqlite_master WHERE type = ? AND name = ?",
            [kind, name],
            |row| row.get(0),
        )
        .unwrap()
    }

    #[test]
    fn fresh_db_has_the_v6_tables_a_generation_and_nothing_to_backfill() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open_rollup_db(&db_in(&dir)).unwrap();
        assert!(has_object(&conn, "table", "usage_requests"));
        assert!(has_object(&conn, "index", "idx_usage_requests_seq"));
        assert!(has_object(&conn, "table", "session_origin"));
        assert_uuid_v4(generation(&conn).unwrap());
        assert_eq!(get_meta(&conn, REQUESTS_BACKFILL_PENDING).unwrap(), None);
        assert_eq!(
            get_meta(&conn, LEDGER_REBUILD_PENDING).unwrap().as_deref(),
            Some("0")
        );
        assert_eq!(replay_epoch(&conn).unwrap(), 0);
    }

    fn v5_db(path: &Path) {
        drop(open_rollup_db(path).unwrap());
        Connection::open(path)
            .unwrap()
            .execute_batch(
                "INSERT INTO ingested_files VALUES ('/t/a.jsonl', 4096, 111, 222);
                 INSERT INTO seen_requests VALUES ('req:msg', '/t/a.jsonl', 1, 2, 3, 4, 3600000, '/p', 'claude-opus');
                 INSERT INTO usage_hourly VALUES (3600000, '/p', 'claude-opus', 1, 2, 3, 4, 0, 1);
                 INSERT INTO seen_tool_calls VALUES ('s1', 'tool-1');
                 INSERT INTO session_ledger VALUES ('/t/a.jsonl', 's1', '/p', 100, 200, 3, 1);
                 INSERT INTO session_model_usage VALUES ('/t/a.jsonl', 's1', 'claude-opus', 1, 2, 3, 4);
                 DROP TABLE usage_requests;
                 DROP TABLE session_origin;
                 DELETE FROM meta WHERE key = 'generation';
                 UPDATE meta SET value = '5' WHERE key = 'schema_version';",
            )
            .unwrap();
    }

    #[test]
    fn v5_db_migrates_to_v6_with_a_backup_a_generation_and_a_pending_backfill() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        v5_db(&path);
        let before = dump(&path);
        assert_eq!(generation(&Connection::open(&path).unwrap()).unwrap(), None);

        let conn = open_rollup_db(&path).unwrap();
        assert_eq!(dump(&sibling(&path, ".v5.bak")), before);
        assert_eq!(
            get_meta(&conn, "schema_version").unwrap().as_deref(),
            Some("6")
        );
        assert_uuid_v4(generation(&conn).unwrap());
        assert_eq!(
            get_meta(&conn, REQUESTS_BACKFILL_PENDING)
                .unwrap()
                .as_deref(),
            Some("1")
        );
        assert_eq!(
            get_meta(&conn, LEDGER_REBUILD_PENDING).unwrap().as_deref(),
            Some("0")
        );
        assert_eq!(get_meta(&conn, BILLING_CORRECTION_PENDING).unwrap(), None);
        assert!(has_object(&conn, "table", "usage_requests"));
        assert!(has_object(&conn, "table", "session_origin"));
        drop(conn);
        assert_eq!(dump(&path)[1..], before[1..]);

        let migrated = dump(&path);
        let generation_after = meta(&path, "generation");
        drop(open_rollup_db(&path).unwrap());
        assert_eq!(dump(&path), migrated, "a second open changed the DB");
        assert_eq!(meta(&path, "generation"), generation_after);
    }

    #[test]
    fn older_versions_also_leave_a_pending_backfill() {
        let dir = tempfile::tempdir().unwrap();
        let path = db_in(&dir);
        Connection::open(&path)
            .unwrap()
            .execute_batch(V2_DDL)
            .unwrap();
        let conn = open_rollup_db(&path).unwrap();
        assert_eq!(
            get_meta(&conn, REQUESTS_BACKFILL_PENDING)
                .unwrap()
                .as_deref(),
            Some("1")
        );
        assert_uuid_v4(generation(&conn).unwrap());
    }

    fn request(key: &str, hour_ms: i64, output: i64) -> RequestRow {
        RequestRow {
            request_key: key.into(),
            session_key: "s1".into(),
            ts_ms: hour_ms + 60_000,
            hour_ms,
            project: "/p".into(),
            model: "m".into(),
            tokens: BilledTokens {
                input_tokens: 10,
                output_tokens: output,
                cache_read: 3,
                cache_creation: 4,
            },
        }
    }

    fn upsert(conn: &mut Connection, row: &RequestRow) -> bool {
        let tx = conn.transaction().unwrap();
        let wrote = upsert_request(&tx, row).unwrap();
        tx.commit().unwrap();
        wrote
    }

    fn stored(conn: &Connection) -> Vec<StoredRequest> {
        requests_since(conn, 0).unwrap().0
    }

    #[test]
    fn upsert_raises_each_field_to_its_max_and_keeps_the_first_writers_metadata() {
        let mut conn = open_rollup_db(Path::new(":memory:")).unwrap();
        assert!(upsert(&mut conn, &request("k", 3_600_000, 2)));
        assert_eq!(stored(&conn)[0].seq, 1);

        let mut later = request("k", 7_200_000, 50);
        later.session_key = "fork".into();
        later.ts_ms = 7_260_000;
        later.project = "/other".into();
        later.model = "other".into();
        later.tokens.input_tokens = 5;
        assert!(upsert(&mut conn, &later));
        assert_eq!(
            stored(&conn),
            [StoredRequest {
                request_key: "k".into(),
                session_key: "s1".into(),
                ts_ms: 3_660_000,
                hour_ms: 3_600_000,
                project: "/p".into(),
                model: "m".into(),
                tokens: BilledTokens {
                    input_tokens: 10,
                    output_tokens: 50,
                    cache_read: 3,
                    cache_creation: 4,
                },
                seq: 2,
            }]
        );

        assert!(!upsert(&mut conn, &later));
        assert!(!upsert(&mut conn, &request("k", 3_600_000, 2)));
        assert_eq!(stored(&conn)[0].seq, 2);
        assert_eq!(requests_since(&conn, 0).unwrap().1, 2);
    }

    #[test]
    fn requests_since_returns_rows_past_the_cursor_in_seq_order_with_the_current_seq() {
        let mut conn = open_rollup_db(Path::new(":memory:")).unwrap();
        assert_eq!(requests_since(&conn, 0).unwrap(), (vec![], 0));
        upsert(&mut conn, &request("a", 7_200_000, 2));
        upsert(&mut conn, &request("b", 10_800_000, 2));
        upsert(&mut conn, &request("old", 3_600_000, 2));
        upsert(&mut conn, &request("a", 7_200_000, 9));

        let (rows, cursor) = requests_since(&conn, 1).unwrap();
        let seen: Vec<(&str, i64, i64)> = rows
            .iter()
            .map(|r| (r.request_key.as_str(), r.hour_ms, r.seq))
            .collect();
        assert_eq!(
            seen,
            [
                ("b", 10_800_000, 2),
                ("old", 3_600_000, 3),
                ("a", 7_200_000, 4)
            ]
        );
        assert_eq!(cursor, 4);
        assert_eq!(requests_since(&conn, 4).unwrap(), (vec![], 4));
    }

    #[test]
    fn legacy_residual_is_hourly_less_the_requests_it_holds() {
        let mut conn = open_rollup_db(Path::new(":memory:")).unwrap();
        let hourly = HourlyRow {
            hour_ms: 3_600_000,
            project: "/p".into(),
            model: "m".into(),
            input_tokens: 25,
            output_tokens: 4,
            cache_read: 6,
            cache_creation: 8,
            reasoning: 0,
            message_count: 3,
        };
        add_hourly_row(&conn, &hourly).unwrap();
        add_hourly_row(
            &conn,
            &HourlyRow {
                hour_ms: 7_200_000,
                input_tokens: 10,
                output_tokens: 2,
                cache_read: 3,
                cache_creation: 4,
                message_count: 1,
                ..hourly.clone()
            },
        )
        .unwrap();
        upsert(&mut conn, &request("a", 3_600_000, 2));
        upsert(&mut conn, &request("b", 7_200_000, 2));
        let mut larger = request("c", 3_600_000, 9);
        larger.tokens.cache_read = 0;
        upsert(&mut conn, &larger);

        assert_eq!(
            legacy_residual(&conn).unwrap(),
            [HourlyRow {
                input_tokens: 5,
                output_tokens: 0,
                cache_read: 3,
                cache_creation: 0,
                message_count: 1,
                ..hourly
            }]
        );
    }

    #[test]
    fn an_origin_mark_inserted_twice_is_stored_once() {
        let conn = open_rollup_db(Path::new(":memory:")).unwrap();
        insert_origin_mark(&conn, "s2", "host-b", 50).unwrap();
        insert_origin_mark(&conn, "s1", "host-a", 100).unwrap();
        insert_origin_mark(&conn, "s1", "host-a", 100).unwrap();
        assert_eq!(
            origin_marks(&conn).unwrap(),
            [
                ("s1".into(), "host-a".into(), 100),
                ("s2".into(), "host-b".into(), 50),
            ]
        );
    }

    #[test]
    fn each_rewind_raises_the_epoch_by_one_with_the_flag() {
        let mut conn = open_rollup_db(Path::new(":memory:")).unwrap();
        for expected in 1..=2 {
            let tx = conn.transaction().unwrap();
            assert_eq!(rewind_rollup(&tx).unwrap(), expected);
            set_meta(&tx, LEDGER_REBUILD_PENDING, "0").unwrap();
            drop(tx);
            assert_eq!(replay_epoch(&conn).unwrap(), expected - 1, "rolled back");
            let tx = conn.transaction().unwrap();
            assert_eq!(rewind_rollup(&tx).unwrap(), expected);
            tx.commit().unwrap();
            assert_eq!(replay_epoch(&conn).unwrap(), expected);
            assert_eq!(
                get_meta(&conn, LEDGER_REBUILD_PENDING).unwrap().as_deref(),
                Some("1")
            );
        }
    }
}

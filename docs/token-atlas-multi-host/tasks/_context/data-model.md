# Data model (schema v6)

Authoritative source for verification: `packages/monitor/cockpit-rs/src/atlas/rollup_db.rs`.

## Existing (v5), unchanged

- `usage_hourly(hour_ms, project, model, input_tokens, output_tokens, cache_read, cache_creation, reasoning, message_count)` PK `(hour_ms, project, model)`. `project` is the absolute cwd. Rows outlive their transcripts.
- `seen_requests(request_key PK, path, …billed amounts, hour_ms/project/model bucket)` — deleted with its transcript (`clear_seen_requests_for_file`). A request bills each field's **largest** snapshot; a later snapshot bills `max(0, new − billed)` into the first snapshot's bucket.
- `session_ledger`, `session_model_usage`, `seen_tool_calls`, `codex_thread_archive`, `ingested_files`, `meta(key, value)`.
- Migrations: `open_rollup_db` → `migrate`; a version-changing migration first writes `rollup.db.v<old>.bak` with `VACUUM INTO` (`backup_before_upgrade`); a newer version is refused untouched.

## New in v6

```sql
CREATE TABLE usage_requests (
  request_key    TEXT PRIMARY KEY,   -- same key as seen_requests (dedup.rs request key)
  session_key    TEXT NOT NULL,      -- transcript sessionId, else the transcript file name (rollup_update.rs fallback_session)
  ts_ms          INTEGER NOT NULL,   -- first snapshot's timestamp
  hour_ms        INTEGER NOT NULL,   -- same bucket rule as usage_hourly (local hour start)
  project        TEXT NOT NULL,      -- absolute cwd, as usage_hourly
  model          TEXT NOT NULL,
  input_tokens   INTEGER NOT NULL DEFAULT 0,
  output_tokens  INTEGER NOT NULL DEFAULT 0,
  cache_read     INTEGER NOT NULL DEFAULT 0,
  cache_creation INTEGER NOT NULL DEFAULT 0,
  reasoning      INTEGER NOT NULL DEFAULT 0,
  seq            INTEGER NOT NULL    -- change sequence: meta request_seq + 1, assigned inside the write transaction on insert or raise
);
CREATE INDEX idx_usage_requests_seq ON usage_requests (seq);
CREATE TABLE session_origin (
  session_id TEXT NOT NULL,
  host_id    TEXT NOT NULL,
  ts_ms      INTEGER NOT NULL,
  PRIMARY KEY (session_id, host_id, ts_ms)
);
```

Meta keys: `generation` (UUID; set on DB create, by the v5→v6 migration, and anew on every `--rebuild`), `request_seq` (integer, last assigned `seq`; incremented inside the same write transaction that writes the row, which is opened per file with `TransactionBehavior::Immediate` before the file's metadata stat, cursor and `seen_requests` are read, so a file another process grew and ingested while this one waited is never misread as truncated, so two ingest processes serialize instead of failing a read-to-write upgrade with SQLITE_BUSY and never add one slice twice, so commit order equals `seq` order and a reader never sees a gap close later), `requests_backfill_pending` ('1' after the v5→v6 migration until the backfill pass completes), `replay_epoch` (integer, incremented with every raise of `ledger_rebuild_pending`; a run reads it before, or in one read transaction with, the two pending flags; every raise compares it with the run's last-seen value inside its transaction and on a mismatch rewinds every file and replays; a run clears that flag only when it raised it and the epoch still equals its own, and a run that finds the epoch moved stops).

## Rules

- **Never prune** `usage_requests` or `session_origin`. `--rebuild` keeps them (and changes `generation`).
- **Upsert**: per field `max(existing, snapshot)`; assign a new `seq` only when a field rises or the row is new. No wall clock is used for change tracking. `hour_ms`/`project`/`model`/`ts_ms`/`session_key` stay the first writer's (a forked session replays old message ids under a new `sessionId`; the first writer keeps the original).
- **Backfill** (v5→v6): replay every on-disk transcript and fill `usage_requests` only — `usage_hourly`, `seen_requests` and the ledger must end byte-identical. Clear `requests_backfill_pending` in the same transaction as the last file, or in its own transaction when no transcript is on disk.
- **Legacy residual** per `(hour_ms, project, model)`: `usage_hourly − Σ usage_requests` per token field, clamped at 0; `message_count` residual = `usage_hourly.message_count − count(usage_requests)`, clamped at 0.
- **Home-relative project**: replace a leading `<home>` (the exporting machine's home, path-separator aware) with `~`; leave other paths as they are. An empty home rewrites nothing. After the `~`, convert `\` separators to `/`, so `C:\Users\x\proj` → `~/proj`. At merge, also rewrite any other machine's home prefix (`/Users/<name>/`, `/home/<name>/`, `C:\Users\<name>\`) to `~/`, because a transcript synced from a machine with another home keeps that machine's absolute cwd. Applied at export and to local rows at merge. It is the merge key; display follows it only when more than one host is known.

## Imported host DB (`<data>/hosts/<host-id>.db`)

Holds one remote's export. This is the canonical schema, created on a `full: true` import:

```sql
CREATE TABLE usage_requests (
  request_key TEXT PRIMARY KEY, session_key TEXT NOT NULL, ts_ms INTEGER NOT NULL,
  hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0, cache_creation INTEGER NOT NULL DEFAULT 0,
  reasoning INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL
);
CREATE TABLE session_origin (session_id TEXT NOT NULL, host_id TEXT NOT NULL, ts_ms INTEGER NOT NULL,
  PRIMARY KEY (session_id, host_id, ts_ms));
CREATE TABLE codex_threads (thread_id TEXT PRIMARY KEY, record TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, cached_input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL, reasoning_output_tokens INTEGER NOT NULL);
CREATE TABLE opencode_hourly (hour_ms INTEGER NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (hour_ms, model));
CREATE TABLE opencode_projects (project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (project, model));
CREATE TABLE legacy (hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, message_count INTEGER NOT NULL,
  PRIMARY KEY (hour_ms, project, model));
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); -- host_id, name, url, cursor, generation
```

`usage_requests` has the same columns as `rollup.db`'s, with `project` already home-relative. `codex_threads.record` is the export's `record` object verbatim (see api-contract). `meta` is a key/value table (`key TEXT PRIMARY KEY, value TEXT NOT NULL`) holding the keys `host_id`, `name`, `url`, `cursor` and `generation`. `host_id` is validated as a UUID before the file name is built. Every pull is one HTTP request whose response is fully parsed before one write transaction opens. Just before opening, the import re-reads config and drops the response when its url is no longer in `remotes`. A `full: false` response applies only to an existing DB (opened without create) whose `meta.cursor` and `meta.generation` equal the values this request sent; otherwise it is dropped and the next pull is full. Only a `full: true` response may create the file. That transaction, when the response says `full: true`, first clears every table; then it upserts `usage_requests` (max per field) and replaces `session_origin`, `codex_threads`, `opencode_hourly`, `opencode_projects` and `legacy` whole (the export always sends them whole), then writes `meta.cursor`. It also writes `meta.generation`. A failed request or parse writes nothing, so the old data stays. The file is never deleted for a re-pull. `cursor` and `generation` live only in this DB's `meta`, committed with the rows.

## Known hosts

A host is known when it is the local host or has a `<data>/hosts/<id>.db` whose `<id>` is a canonical UUID. Merge, `hosts[]` and `host list` use this rule. The `host` query parameter accepts exactly the ids in the payload's `hosts[]`: known hosts plus the `unattributed:<ids>` pseudo-hosts, matched as strings (no path is ever built from a pseudo-host id). `host remove` renames the DB, so the host stops being known; a DB left behind by a hand edit of the config stays known until `host remove <id>`.

## Attribution (merge)

For each request key (merged across all DBs, max per field):

1. **Origin mark** — skip when `session_key` is empty. Among all hosts' `session_origin` rows for that `session_key`: (a) the host of the latest mark with `ts_ms <= request.ts_ms` owns it; (b) else the host of the earliest mark with `ts_ms >= request.ts_ms` owns it, but only when `request.ts_ms` is not older than that host's earliest mark in any session (so history from before a host had marks is never claimed by a later resume); (c) else fall through to tier 2. Marks come from `turn.start` and `session.measure`, each stamped with the handler's `Date.now()` (`ts` on stdin), which `measure` keeps when it lies within 60 s of its own clock and otherwise replaces with that clock, so a hook process that starts late never puts a mark after the turn's first request. So (a) covers every turn of a session started after marks existed, and (b) covers a run where only `session.measure` fired.
2. **Single holder** — else, if exactly one host's DB holds the key, that host owns it.
3. **Unattributed** — else it belongs to the pseudo-host `unattributed:<sorted host ids joined by ,>`.

Codex threads and OpenCode rows belong to the host that exported them (deduped by thread id / by host).

For a key held by several DBs, token fields take the max; `ts_ms`, `hour_ms`, `project`, `model` and `session_key` come from the owner's copy (tier 1 or 2), else from the copy of the smallest host id (local id included), so every build gives the same answer.

## Sync groups (legacy only)

Two hosts are in one group when their `usage_requests` share any non-empty `session_key` (transitive closure). Within a group, a legacy bucket takes the per-field max across the group's hosts and is attributed to the group's unattributed pseudo-host when more than one host holds it; across groups, legacy buckets add.

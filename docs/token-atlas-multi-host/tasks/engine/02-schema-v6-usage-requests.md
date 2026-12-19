# ENGINE-02: Schema v6 per-request table and origin marks

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/data-model.md`
>
> **Depends on**: none — foundation task
> **Blocks**: mod/01, sync/01, engine/03
> **Status**: todo
> **Models**: dev=opus/high

## Goal

`rollup.db` moves to schema v6: every ingested Claude request is kept forever in a per-request table with a change sequence, origin marks have a table, and helpers expose requests, residual legacy usage, marks and the DB generation to the export and merge code.

## Files to create / modify

- `packages/monitor/cockpit-rs/src/atlas/rollup_db.rs` (modify) — `SCHEMA_VERSION` 6, new DDL, v5→v6 migration, meta keys, the public helpers below, unit tests.
- `packages/monitor/cockpit-rs/src/atlas/rollup_update.rs` (modify) — upsert `usage_requests` during ingest inside a per-file `Immediate` transaction opened before the file's metadata stat and cursor read, the backfill pass, `generation` renewal on `--rebuild`, `replay_epoch` ownership of `ledger_rebuild_pending` and the raced-ingest result, unit tests.
- `packages/monitor/skills/usage-dashboard/contract/golden.ts` (modify) — `dumpRollup` drops the random `generation` meta key, the way it already drops `writer`.
- `packages/monitor/skills/usage-dashboard/contract/golden.contract.test.ts` (modify) — the "rollup migrate v2" test expects `schemaVersion` `"6"`.
- `packages/monitor/skills/usage-dashboard/contract/golden/rollup/*.json` (modify) — re-recorded: `meta.json` and the scenario goldens that embed rollup meta (`incremental-append`, `transcript-deleted`, `rebuild`, `migrate-v2`, `refuse-newer`).
- `packages/monitor/skills/usage-dashboard/contract/golden/SHA256SUMS` (modify) — the `rollup/` lines only.

No other file. `mod.rs`, `measure.rs`, `server.rs`, `claude.rs`, every other contract test and the stats goldens (`golden/stats.json`, `golden/sources/`, `golden/live.json`) stay untouched.

## Implementation notes

### Why this table exists

`usage_hourly(hour_ms, project, model)` is an aggregate, and `seen_requests` rows are deleted with their transcript (`clear_seen_requests_for_file`). Two machines whose `~/.claude/projects/` are synced both ingest the same requests, and nothing left on disk can deduplicate them after pruning. `usage_requests` keeps one row per request key forever so a later cross-machine merge can dedupe by key.

### Schema v6 (add to `SCHEMA_DDL`)

```sql
CREATE TABLE IF NOT EXISTS usage_requests (
  request_key    TEXT PRIMARY KEY,   -- the same key seen_requests uses (rollup_update.rs request_key())
  session_key    TEXT NOT NULL,      -- transcript sessionId, else the transcript file name (parse_slice's fallback_session)
  ts_ms          INTEGER NOT NULL,   -- first snapshot's timestamp
  hour_ms        INTEGER NOT NULL,   -- hour_start_ms(ts), the usage_hourly bucket rule
  project        TEXT NOT NULL,      -- absolute cwd, exactly as usage_hourly stores it
  model          TEXT NOT NULL,      -- same model string usage_hourly stores
  input_tokens   INTEGER NOT NULL DEFAULT 0,
  output_tokens  INTEGER NOT NULL DEFAULT 0,
  cache_read     INTEGER NOT NULL DEFAULT 0,
  cache_creation INTEGER NOT NULL DEFAULT 0,
  reasoning      INTEGER NOT NULL DEFAULT 0,
  seq            INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_requests_seq ON usage_requests (seq);
CREATE TABLE IF NOT EXISTS session_origin (
  session_id TEXT NOT NULL,
  host_id    TEXT NOT NULL,
  ts_ms      INTEGER NOT NULL,
  PRIMARY KEY (session_id, host_id, ts_ms)
);
```

The `project`/`model`/`hour_ms` columns must hold exactly the values the same request contributes to `usage_hourly` (the `BilledRequest` bucket in `parse_slice`), so the legacy residual subtracts like from like.

### Meta keys

- `generation` — a UUID v4 string (`uuid::Uuid::new_v4().to_string()`). Set when a DB is created, set by the v5→v6 migration, and replaced with a new UUID on every `--rebuild` (`UpdateOptions { rebuild: true }`). Only an explicit rebuild renews it; the internal replays (`ledger_rebuild_pending`, `billing_correction_pending`, truncation) keep it, because they do not change `usage_requests`.
- `request_seq` — integer as text, the last assigned `seq`; absent means 0.
- `requests_backfill_pending` — `'1'` from the v5→v6 migration until the backfill pass completes.
- `replay_epoch` — integer as text, absent means 0; incremented in the same transaction as every raise of `ledger_rebuild_pending` (see Ingest).

### Migration v5 → v6 (`migrate` in `rollup_db.rs`)

- Add `"5"` to the upgradable versions; it does **not** rewind (`rewinds` stays `1|2|3`), so cursors, `seen_requests`, the ledger and `usage_hourly` are untouched.
- `open_rollup_db` already writes `rollup.db.v5.bak` through `backup_before_upgrade` (`VACUUM INTO`) before any version-changing migration; keep that path and do not add a second backup.
- Run the DDL, set `generation` (new UUID), set `requests_backfill_pending = '1'`, then `schema_version = '6'`.
- A brand-new DB (no stored version) gets the tables and a `generation` but **no** backfill flag: it has nothing to backfill, the normal ingest fills `usage_requests`.
- A stored version newer than 6 is still refused untouched (`Unsupported rollup schema version`).
- Upgrades from 1–4 run through to 6 in one open as today; set `requests_backfill_pending = '1'` for them too (their rewind replay fills `usage_requests` through the normal ingest, and the backfill pass then finds nothing new).

### Upsert rule (used by ingest and backfill)

```rust
pub(crate) struct RequestRow {
    pub request_key: String,
    pub session_key: String,
    pub ts_ms: i64,
    pub hour_ms: i64,
    pub project: String,
    pub model: String,
    pub tokens: BilledTokens, // input, output, cache_read, cache_creation, reasoning
}

/// Inserts a new row or raises fields; returns true when it wrote.
pub(crate) fn upsert_request(tx: &Transaction, row: &RequestRow) -> rusqlite::Result<bool>;
```

- Row absent → insert with `seq = request_seq + 1` and store the new `request_seq`.
- Row present → each token field becomes `max(existing, snapshot)`. If at least one field rose, assign a new `seq` the same way; otherwise write nothing.
- `ts_ms`, `hour_ms`, `project`, `model` and `session_key` stay the **first writer's** and are never overwritten (a forked session replays old message ids under a new `sessionId`; the first writer keeps the original).
- No wall clock is used for change tracking. `seq` is incremented inside the same write transaction that writes the row.

### Ingest (`ingest_file` in `rollup_update.rs`)

- Carry, per parsed request, the fields `RequestRow` needs out of `parse_slice` (it already builds `Request { session_key, snapshot: BilledRequest { tokens, hour_ms, project, model }, … }`; add the first snapshot's `ts_ms`). Upsert every request of the slice with its **largest** snapshot, whether or not `seen_requests` bills anything for it: the table records what the request is, not what this run billed.
- Open one write transaction per file with `db.transaction_with_behavior(TransactionBehavior::Immediate)` **before** the `std::fs::metadata` stat, `get_ingested_file` and `parse_slice`, and run everything on it: the stat, the cursor read, the truncation check, `parse_slice` (its `seen_requests` lookups decide what this slice bills; it takes a `&Connection`, which the transaction derefs to), the stale-ledger clear, the `usage_hourly`, `seen_requests`, ledger, `usage_requests` and `ingested_files` writes. Today `drop_stale_ledger` and the early `upsert_ingested_file` (no new bytes, or no whole line) open their own writes; they move onto this transaction, so a file is one transaction. Two ingest processes (dashboard load plus the nudged `rollup-update`) then serialize per file under the write lock: the second reads the cursor and the `seen_requests` amounts the first committed, so it can neither bill a request twice nor add a slice to `usage_hourly` twice. A truncated file rolls the transaction back and returns `Truncated`. The stat sits inside the lock because a size read before it can predate another process's ingest of the same file: that process grows the file and advances `bytes_parsed` while this one waits, and the stale size then reads as smaller than the cursor, a false `Truncated` that rewinds and replays every file. A waiter blocks up to its connection's `busy_timeout`.
- New meta key `replay_epoch` (integer as text, absent = 0). Every raise of `ledger_rebuild_pending` increments it in the same transaction: `rewind_rollup` (used by `--rebuild`, a pending ledger replay, a pending billing correction and the truncation replay) and the survivor rewind in `prune_missing_files`, which sets the flag directly rather than through `rewind_rollup`.
- `update_rollup` tracks the epoch it last saw. At start it reads `replay_epoch` before `ledger_rebuild_pending` and `billing_correction_pending`, or all three in one read transaction, as one function returning the three values: read after the flags, a rewind landing between the reads would hand the run that rewind's epoch as its own while it believes no replay is pending. Whenever the run raises the flag itself (the prune, the opening rewind, the truncation rewind), it replaces the last-seen value with the epoch its own raise wrote, read back inside the raising transaction, and records that it raised the flag.
- Every raise first reads the stored `replay_epoch` inside its own transaction and compares it with the run's last-seen value; each raise path takes that value as a parameter. On a mismatch another process rewound since the run last looked, so the run treats itself as replay pending: that raise rewinds all files (`rewind_rollup`, not only the prune's survivors), and the run adds every file to its `ledger_rebuild` set, clears `ledger_seen` and the legacy fix's `first`/`largest` maps, and replays from byte 0. Without the check a survivor-only raise would adopt the other process's epoch and then ingest the files that rewind reset without clearing their ledger rows first.
- Inside each file's transaction, before reading the cursor, read `replay_epoch`. When it differs from the epoch the run last saw, roll back and return a new `Ingest::Raced` (beside today's `Ingested` and `Truncated`): another process rewound the DB mid-run, so this run's `ledger_rebuild` set and `ledger_seen` map are stale, and going on would add ledger rows on top of rows the other replay has yet to clear, or clear a file's rows and never re-add them.
- `update_rollup` handles `Ingest::Raced` apart from `Truncated` (today every non-`Ingested` result triggers a rewind and replay; a race must not). On `Raced`, in the main loop and in the truncation replay's inner loop (which today ignores `ingest_file`'s result), the run stops at once: no further file, no `apply_legacy_fix`, no write to `ledger_rebuild_pending`. The process that rewound owns the replay; if it dies, the flag it left at `'1'` makes the next run replay from byte 0.
- End of run, in one Immediate transaction: read `replay_epoch`; only when this run raised the flag and the stored epoch still equals the one its own last raise wrote, apply the legacy fix's writes (`apply_legacy_fix` takes that transaction instead of opening its own) and set `ledger_rebuild_pending` to `'0'`. Otherwise write neither. A run that never raised the flag never writes it, so a non-replay run cannot clear the pending flag of another process's replay. Today's unconditional `set_meta(LEDGER_REBUILD_PENDING, "0")` goes away. Write the end-of-run step as its own function taking the run's epoch and whether it raised the flag, so a test can call it with a stale epoch. Because that unconditional write is what gives a brand-new DB its `ledger_rebuild_pending` key today, DB creation (no stored version) now writes `ledger_rebuild_pending = '0'` with the other initial meta keys, so the rollup goldens of runs that never rewind keep the key; never restore the unconditional end-of-run write to keep a golden.
- Never prune `usage_requests` or `session_origin`: `prune_missing_files`, `rewind_rollup`, truncation and `--rebuild` leave both tables as they are. Replays (`--rebuild`, a pending ledger replay, a truncated file) re-upsert, which raises nothing that is already at its max, so no new `seq` is assigned for unchanged rows.

### Backfill (v5 → v6)

`update_rollup` checks `requests_backfill_pending` at start. When `'1'`:

- Read every on-disk `.jsonl` under the projects dir from byte 0 (in the sorted order `dedup::walk_files` returns) and upsert `usage_requests` only, using the same request key, model, bucket, session key and largest-snapshot rules as the ingest.
- Write nothing else: `usage_hourly`, `seen_requests`, `ingested_files`, `session_ledger`, `session_model_usage` and `seen_tool_calls` must end byte-identical to before the backfill.
- Commit per file (Immediate transaction). Clear `requests_backfill_pending` (set it to `'0'` or delete it) in the same transaction as the last file, or in its own transaction when no transcript is on disk.
- A backfill that dies midway leaves the flag at `'1'`, and the next run restarts the backfill from the first file; re-upserting is idempotent.
- Run the backfill before the normal ingest loop of the same run.

### Helpers (public within the crate, in `rollup_db.rs`)

```rust
pub(crate) const REQUESTS_BACKFILL_PENDING: &str = "requests_backfill_pending";

/// Rows with seq > cursor, ordered by seq, plus the current request_seq (0 when unset).
/// Read both in one read transaction so the cursor matches the rows.
pub(crate) fn requests_since(conn: &Connection, cursor: i64)
    -> rusqlite::Result<(Vec<StoredRequest>, i64)>;

pub(crate) struct StoredRequest {
    pub request_key: String, pub session_key: String, pub ts_ms: i64, pub hour_ms: i64,
    pub project: String, pub model: String, pub tokens: BilledTokens, pub seq: i64,
}

/// Per (hour_ms, project, model): usage_hourly − Σ usage_requests per token field, each clamped at 0;
/// message_count residual = usage_hourly.message_count − count(usage_requests rows), clamped at 0.
/// Returns only buckets with at least one non-zero field.
pub(crate) fn legacy_residual(conn: &Connection) -> rusqlite::Result<Vec<HourlyRow>>;

/// INSERT OR IGNORE into session_origin.
pub(crate) fn insert_origin_mark(conn: &Connection, session_id: &str, host_id: &str, ts_ms: i64)
    -> rusqlite::Result<()>;

/// Every session_origin row as (session_id, host_id, ts_ms), ordered by session_id, ts_ms.
pub(crate) fn origin_marks(conn: &Connection) -> rusqlite::Result<Vec<(String, String, i64)>>;

/// meta.generation; None for a DB that has not been opened by a v6 build.
pub(crate) fn generation(conn: &Connection) -> rusqlite::Result<Option<String>>;
```

`HourlyRow` is the existing struct `add_hourly_row`/`all_hourly_rows` use. Reuse `BilledTokens` for token fields. Do not add an origin-mark writer path to `rollup-update`; the mark writer (`cockpit atlas measure`) opens the DB itself without migrating and calls `insert_origin_mark`.

### Rollup goldens

`dumpRollup` in `golden.ts` dumps the whole `meta` table except `writer` (`RUST_ONLY_META_KEY`), so `golden/rollup/meta.json` and every scenario golden pin `schema_version` `"5"` and the meta key set; `golden.contract.test.ts` (the "rollup migrate v2" test) expects `schemaVersion` `"5"`. Schema v6 changes both, so this task owns them:

- Filter `generation` out of the `meta` dump next to `writer` (a UUID differs per run). Keep `request_seq`, `requests_backfill_pending` and `replay_epoch`: they are deterministic for the fixture (`replay_epoch` appears in the scenarios that rewind).
- Change the expectation to `"6"`.
- Build the release binary (the recorder runs `target/release/cockpit`), then re-record every rollup golden with the same helpers the suite compares through:

  ```sh
  cd packages/monitor/skills/usage-dashboard/contract && OUT=golden/rollup bun -e 'import { recordRollupTables, recordScenario, SCENARIOS, ROLLUP_TABLES } from "./golden"; const put = (f, v) => Bun.write(process.env.OUT + "/" + f + ".json", JSON.stringify(v, null, 2) + "\n"); const dump = await recordRollupTables(); for (const t of ROLLUP_TABLES) await put(t, dump[t]); for (const [name, f] of Object.entries(SCENARIOS)) await put(f, await recordScenario(name));'
  ```

  Run against today's binary this command reproduces the committed files byte for byte, so its diff after the change shows only what v6 changed. `git diff packages/monitor/skills/usage-dashboard/contract/golden/rollup` must touch only `meta` arrays (`schema_version` and the new meta keys, `replay_epoch` included); a changed `usage_hourly`, `seen_requests`, `ingested_files` or ledger row is a regression, not a re-record.

- Replace the `rollup/` lines of `golden/SHA256SUMS` with the output of `cd packages/monitor/skills/usage-dashboard/contract/golden && sha256sum rollup/*.json`. Leave its other lines alone (nothing verifies the file today, and several of them are already stale).

### Edge cases

- A request whose snapshots straddle two runs: the second run's larger `output_tokens` raises the row and assigns a new `seq`; `hour_ms` stays the first snapshot's.
- A key first seen in a fork's transcript before the original's (sorted file order) keeps the fork's `session_key`; that is accepted, the first writer wins.
- Requests deleted from disk before v6 exist only in `usage_hourly`; `legacy_residual` is what reports them.

## Acceptance criteria

- [ ] `SCHEMA_VERSION` is 6; a fresh DB has `usage_requests`, `idx_usage_requests_seq`, `session_origin`, a UUID `generation` and no `requests_backfill_pending = '1'` (unit test).
- [ ] Opening a v5 fixture DB writes `rollup.db.v5.bak`, sets `schema_version = '6'`, a UUID `generation` and `requests_backfill_pending = '1'`, and leaves `usage_hourly`, `seen_requests`, `ingested_files` and the ledger tables byte-identical (unit test comparing row dumps before and after).
- [ ] After the backfill run on a v5 fixture with transcripts on disk, every on-disk request key has a `usage_requests` row, `usage_hourly`/`seen_requests`/`ingested_files`/ledger rows are byte-identical to before, and `requests_backfill_pending` is cleared (unit test).
- [ ] With no transcript on disk, the backfill still clears `requests_backfill_pending` (unit test).
- [ ] A later larger snapshot of an existing request raises the row's amounts and assigns a new, larger `seq`; an unchanged re-ingest (`--rebuild`) assigns no new `seq` and changes no row (unit test).
- [ ] `--rebuild` keeps every `usage_requests` and `session_origin` row and replaces `generation` with a different UUID; an internal replay (ledger replay pending) keeps `generation` (unit test).
- [ ] Deleting a transcript prunes its `seen_requests` rows but leaves its `usage_requests` rows (unit test).
- [ ] `legacy_residual`: a fixture whose transcript was deleted before v6 yields a residual equal to its tokens and message count; a fixture with every transcript on disk yields none (unit tests).
- [ ] `requests_since(conn, c)` returns exactly the rows with `seq > c` in `seq` order, including an old `hour_ms` ingested late, and returns the current `request_seq` as the cursor (unit test).
- [ ] `ingest_file` takes its Immediate transaction before it reads the cursor or `seen_requests` (unit test that fails on today's code): a second connection opens an Immediate transaction, ingests the appended slice there (advances the file's `bytes_parsed`, records its `seen_requests` rows, adds it to `usage_hourly`), holds the lock briefly, then commits; meanwhile a thread runs `ingest_file` over the same slice on the first connection. Afterwards `usage_hourly` holds the slice once. Today that thread reads the stale cursor before it blocks and adds the slice a second time.
- [ ] `ingest_file` stats the file inside its Immediate transaction (unit test): a second connection opens an Immediate transaction; a thread starts `ingest_file` on the first connection and blocks on the lock (wait briefly so it is blocked); the second connection then appends a slice to the transcript, ingests it (advances `bytes_parsed` to the new size) and commits. The thread's `ingest_file` returns `Ingest::Ingested` and rewinds nothing: `ledger_rebuild_pending`, `replay_epoch` and every other file's `bytes_parsed` are unchanged, and `usage_hourly` holds the slice once.
- [ ] The start read returns `replay_epoch` with both pending flags consistently (unit test): another connection's `rewind_rollup` committed before it returns the flag `'1'` with that rewind's epoch; one committed after it makes the run's next raise or ingest see an epoch that differs from the one returned.
- [ ] A prune survivor raise called with a last-seen epoch older than the stored one rewinds every file, not only the survivors, and the run then ends with ledger rows equal to a clean `--rebuild` of the same transcripts (no doubled interactions or tool calls) and `ledger_rebuild_pending` cleared (unit test).
- [ ] The opening rewind called with a stale last-seen epoch takes the epoch its own raise wrote as last-seen, and the run ends with ledger rows equal to a clean `--rebuild` and `ledger_rebuild_pending` cleared (unit test).
- [ ] The truncation rewind called with a stale last-seen epoch clears `ledger_seen` and the legacy fix maps, replays every file from byte 0, and the run ends with ledger rows equal to a clean `--rebuild` and `ledger_rebuild_pending` cleared (unit test).
- [ ] `replay_epoch` rises by one with each `rewind_rollup` and with each `prune_missing_files` survivor rewind, in the transaction that raises `ledger_rebuild_pending` (unit tests).
- [ ] An ingest that finds `replay_epoch` changed since its run last saw it (`ingest_file` called with a context holding an older epoch than the stored one) rolls back, returns `Ingest::Raced`, adds nothing to `usage_hourly`, `usage_requests` or the ledger, and the run stops without a rewind (unit test).
- [ ] A replay run whose epoch is overtaken by another connection's rewind (the end-of-run step, a function of its own, called with an epoch older than the stored one) ends with `ledger_rebuild_pending` still `'1'` and `billing_correction_pending` untouched (no `apply_legacy_fix`); the next run replays from byte 0 and clears both (unit test).
- [ ] A run whose only raise is its prune's survivor rewind, with no other rewind, clears `ledger_rebuild_pending` at the end; the end-of-run step of a run that raised nothing leaves a `'1'` set by another connection at `'1'` (unit tests).
- [ ] `insert_origin_mark` twice with identical values stores one row; `origin_marks` returns it (unit test).
- [ ] A stored schema version 7 is refused and the file is left unchanged (unit test).
- [ ] The golden contract suite passes with the re-recorded rollup goldens: `golden/rollup/` differs from before only in `meta` arrays, `golden.ts` filters `generation`, the migrate-v2 test expects `"6"`, and `golden/stats.json`, `golden/sources/` and `golden/live.json` are unchanged.

## Verification

- [ ] `cd packages/monitor/cockpit-rs && cargo test`
- [ ] `cd packages/monitor/cockpit-rs && cargo test atlas::rollup` (the rollup_db and rollup_update tests, including every new one above)
- [ ] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`
- [ ] `bun test packages/monitor/skills/usage-dashboard/contract/`
- [ ] `bunx --bun tsc --noEmit`
- [ ] `rg -n "SCHEMA_VERSION: i64 = 6" packages/monitor/cockpit-rs/src/atlas/rollup_db.rs` prints one line.
- [ ] `git diff --quiet -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json packages/monitor/skills/usage-dashboard/contract/golden/sources packages/monitor/skills/usage-dashboard/contract/golden/live.json` exits 0 (stats goldens unchanged).
- [ ] `git diff -U0 -- packages/monitor/skills/usage-dashboard/contract/golden/rollup | rg '^[-+] ' | rg -v '"(key|value)": |^[-+]\s*[{}],?$'` prints nothing (only meta key/value lines changed).
- [ ] `cd packages/monitor/skills/usage-dashboard/contract/golden && sha256sum -c SHA256SUMS 2>/dev/null | rg '^rollup/' | rg -v ': OK$'` prints nothing.

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 5 is an automatic veto. This task writes `rollup.db`, so the data-safety veto applies: history no transcript can rebuild must never be lost or double-counted.

| Dimension               | Weight | 0–1 (fail)                                                                               | 2–3 (below bar)                                                                                                                                                                                        | 4–5 (pass)                                                                                                                                                                                       |
| ----------------------- | ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Correctness             | ×3     | Migration or backfill changes `usage_hourly`/ledger, or `usage_requests` rows get pruned | Happy path works; `seq` assigned on unchanged rows, `generation` renewed on internal replays, a cursor or `seen_requests` read outside the write lock, or a run clearing a flag another process raised | Every rule above holds: byte-identical v5 tables, never-pruned rows, max-per-field upsert, first-writer metadata, per-file Immediate txn opened before the cursor read, `replay_epoch` ownership |
| Test coverage           | ×2     | No new tests                                                                             | Migration and upsert tested; backfill, residual, race or refusal paths missing                                                                                                                         | Every acceptance criterion has a test that fails without the change, failure paths included                                                                                                      |
| Interface & readability | ×1     | Helpers leak SQL strings to callers or duplicate parse logic between ingest and backfill | Usable, but helper signatures or names differ from the ones above                                                                                                                                      | Helpers exactly as specified, one shared request-extraction path for ingest and backfill                                                                                                         |
| Assumptions & docs      | ×1     | Unexplained constants or silent behaviour changes                                        | Constraints present but scattered                                                                                                                                                                      | Non-obvious constraints (why Immediate, why first writer wins) stated once in the commit body or a one-line why                                                                                  |

## Out of scope

- Writing origin marks from `cockpit atlas measure` and the monitor mod — the mark writer owns that, calling `insert_origin_mark`.
- The `/api/export` payload, cursor handling over HTTP and home-relative projects — the export endpoint owns them.
- Imported `hosts/<id>.db` files and pulling remotes — the pull client owns them; this task never touches `hosts/`.
- Merging, attribution, sync groups and `/api/stats` changes — the merge step owns them; single-host stats output must stay byte-identical.
- Host identity and config — owned by the host-identity code; `generation` is a DB property, not a host id.

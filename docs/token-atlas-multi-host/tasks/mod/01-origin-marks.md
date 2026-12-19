# MOD-01: Origin marks from the monitor mod

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/data-model.md`
>
> **Depends on**: engine/01, engine/02
> **Blocks**: sync/01, engine/03
> **Status**: done

## Goal

Every turn of a Claude Code session that runs the monitor mod leaves an origin mark `(session_id, host_id, ts_ms)` in this machine's `rollup.db`, so merged usage can attribute each request to the machine that ran it, and the export handler can trigger the throttled rollup nudge.

## Files to create / modify

- `packages/monitor/hooks/register.ts` (modify) — add `sessionId` and `ts` to the `session.measure` stdin payload; add a `turn.start` hook that runs `cockpit atlas measure` with `{sessionId, ts}` only.
- `packages/monitor/hooks/measure.test.ts` (modify) — mod tests for both payloads.
- `packages/monitor/cockpit-rs/src/atlas/measure.rs` (modify) — read `sessionId` and `ts`, insert one origin mark, expose `nudge_rollup()`.

## Implementation notes

### What already exists (consume, do not re-create)

- Host identity: `crate::atlas::host::host_id() -> anyhow::Result<String>` — returns this machine's UUID v4 from `<data>/host-id`, creating it atomically on first need.
- Schema v6 helper in `packages/monitor/cockpit-rs/src/atlas/rollup_db.rs`: `insert_origin_mark(conn: &rusqlite::Connection, session_id: &str, host_id: &str, ts_ms: i64) -> rusqlite::Result<()>` — inserts into `session_origin`; the primary key `(session_id, host_id, ts_ms)` makes an exact duplicate a no-op. Read the real signature in that file before calling it; if it differs only in types, adapt the call, not the helper.
- `session_origin` table (schema v6):

```sql
CREATE TABLE session_origin (
  session_id TEXT NOT NULL,
  host_id    TEXT NOT NULL,
  ts_ms      INTEGER NOT NULL,
  PRIMARY KEY (session_id, host_id, ts_ms)
);
```

- The schema version lives in `meta(key, value)` under key `schema_version` (string `'6'` for v6). Path: `paths::rollup_db_path()`.
- `measure.rs` today: `run_measure` reads stdin, `ingest(payload)` calls `cache_rate_limits(payload)` then `nudge(marker, throttle, "rollup-update")` (5 min throttle, marker `<cache>/.rollup-nudge`) and, when `LLM_QUOTA_INGEST_URL` is set, `nudge(..., "push-usage")`. `nudge` spawns a detached `cockpit atlas <sub>` and never reaps it.

### Mod (`register.ts`)

- `session.measure` handler: add `sessionId: await $.session.id()` and `ts: Date.now()` to the existing payload object, both read inside the handler. Keep `rate_limits` exactly as today (key omitted when `e.rateLimits` is empty).
- New `turn.start` handler. Call `next(e)` first. Then start the same argv the `session.measure` handler uses (the plugin's `skills/cockpit/bin/cockpit` with args `atlas measure`), with stdin `JSON.stringify({ sessionId, ts })`, where `sessionId = await $.session.id()` and `ts = Date.now()` taken in the handler before the spawn, **without awaiting the process**: `void $.process.run(...).catch(() => {})`, so the mark never delays the turn's first model call. Send no `rate_limits` key. Return the result of `next`.
- Skip subagent turns: `TurnStartInput` carries `agentId?: string` (a subagent's or teammate's id; absent on the main loop) in current engine types — `packages/monitor/.claude-plugin/types/claude-code/index.d.ts` is an older copy without it; `packages/guard/.claude-plugin/types/claude-code/index.d.ts` has it, and `packages/guard/hooks/register.ts` already branches on `e.agentId` in `turn.start`. The `turn.start` hook returns `next(e)` without spawning when `e.agentId` is set (a subagent's mark would name the same host and session, so this only saves a spawn). Mod test: a `turn.start` with `agentId` spawns nothing.
- A rejected `$.process.run` must not throw out of either handler (the `turn.start` call through its `.catch`, `session.measure` through try/catch): measure must never fail a turn.
- `/clear` and `/resume` switch the session id without a `session.start`; reading `$.session.id()` inside each handler (never caching it at module scope) is what keeps the mark on the current session.
- TypeScript: `type`, not `interface`; no new dependency.

### `measure.rs`

Order inside `ingest`: `cache_rate_limits` → `record_origin_mark` → rollup nudge → push nudge. Insert before the nudge so the spawned `rollup-update` never holds the write lock first.

```rust
fn session_id_of(payload: &[u8]) -> Option<String>;          // non-empty "sessionId" string, else None
fn mark_ts(payload: &[u8], now_ms: i64) -> i64;              // "ts" when an integer within 60 s of now_ms, else now_ms
fn record_origin_mark(payload: &[u8], now_ms: i64);           // silent on every failure
fn open_v6_for_marks(db: &Path) -> Option<rusqlite::Connection>;
pub(crate) fn nudge_rollup() -> Option<std::process::Child>;  // the existing throttled detached rollup-update nudge
```

- `open_v6_for_marks`: `Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_WRITE)` — **no** `SQLITE_OPEN_CREATE`, so a missing `rollup.db` is never created; set `busy_timeout` (e.g. 2 s) so an ingest holding the write lock delays instead of dropping the mark; then read `meta.schema_version`; return `None` unless it equals `"6"`. Never call `open_rollup_db` here — it migrates, and a v5→v6 migration plus backfill cannot run inside a turn-time hook (`$.process.run` kills at 30 s).
- `record_origin_mark`: no `sessionId` → return without opening anything. `host::host_id()` error → return. Otherwise `insert_origin_mark(conn, session_id, host_id, now_ms)`, result ignored.
- `ts_ms` = `mark_ts(payload, real_now_ms())`: the payload's `ts` when it is an integer within 60 s (either side) of the wall clock, else the wall clock. The `turn.start` spawn is not awaited and the insert can wait on `busy_timeout`, so a wall-clock read in `measure` can land after the turn's first request, and tier (a) attribution (latest mark at or before the request) would then give that request to the previous host of a resumed session; the 60 s bound keeps a skewed or bogus `ts` from placing a mark far from when it was written.
- `nudge_rollup()`: the current rollup branch of `ingest` lifted into a `pub(crate)` function returning the spawned `Child` (`None` when throttled or on any failure). Change the private `nudge` to return `Option<Child>` so both branches share it. `run_measure` drops the child as today (this process exits within ms, init reaps it); the long-running export server will reap it with `process_alive::reap_in_background`. Keep the existing why-comment accurate for the short-lived caller.
- A payload without `rate_limits` (the `turn.start` payload) leaves the rate-limit cache untouched — already true of `build_rate_limits_record`; pin it with a test.
- `measure` always exits 0.

### Test notes

- Rust tests use a temp dir and the existing test env helper in `paths.rs` tests to point HOME/XDG away from the real data; never touch the user's real `rollup.db`. Build a v6 DB for the test through the schema-v6 open path in `rollup_db.rs` (`open_rollup_db` on a fresh temp path), and a v5 DB by writing `schema_version = '5'` into a bare `meta` table.
- Make the core testable without stdin: e.g. `record_origin_mark_at(db: &Path, host_id: &str, payload: &[u8], now_ms: i64)` called by `record_origin_mark`.
- Unit tests must never reach `nudge_rollup()`: under `cargo test`, `current_exe()` is the test binary, so a real nudge would spawn it. Either make the nudge injectable (e.g. `ingest_with(payload, now_ms, nudge: impl FnOnce())`, with `ingest` passing the real nudge) or test the mark insert through `record_origin_mark_at` and the rate-limit path through `cache_rate_limits` alone, never through `ingest`.
- Mod tests run only through `claude plugin test` on a copy (bun and tsc exclude `packages/monitor/hooks/**`). In `measure.test.ts`, stub `session.id` as a noun (`{ value: "<id>" }`) and `process.run` as today.

## Acceptance criteria

- [x] Recording a mark for `{"sessionId":"s1"}` against a v6 `rollup.db` leaves exactly one `session_origin` row `("s1", <host_id()>, ts)` (Rust unit test through the testable core, with no real nudge spawned).
- [x] A payload without `sessionId` (`{}`, `{"rate_limits":{…}}`, `{"sessionId":""}`, not-JSON) records no mark, and a truthy `rate_limits` payload still produces the rate-limit record (Rust unit tests).
- [x] A payload `{"sessionId":"s1"}` with no `rate_limits` produces no rate-limit record (Rust unit test).
- [x] `mark_ts`: a `ts` 30 s before `now_ms` is kept; a `ts` 61 s before or after `now_ms`, a missing `ts`, a string `ts` and a non-integer `ts` each give `now_ms` (Rust unit test).
- [x] A `rollup.db` at schema v5 gets no mark and is left byte-identical (no migration, no `.bak`, `schema_version` still `5`) (Rust unit test).
- [x] A missing `rollup.db` gets no mark and is not created (Rust unit test).
- [x] `nudge_rollup` is `pub(crate)`, returns `Option<std::process::Child>`, and keeps the 5-minute throttle (`rg -n "pub\(crate\) fn nudge_rollup\(\) -> Option<" packages/monitor/cockpit-rs/src/atlas/measure.rs` matches; the existing `nudge_throttle_boundary` test still passes).
- [x] `session.measure` sends `{ rate_limits: {…}, sessionId, ts }` and, with no windows, `{ sessionId, ts }`, where `ts` is the stubbed `Date.now()` value (mod test).
- [x] A `turn.start` runs `cockpit atlas measure` once with stdin exactly `{"sessionId":"<id>","ts":<stubbed Date.now()>}` and returns without awaiting it (a `process.run` stub that never resolves does not block the handler) (mod test).
- [x] A rejected `process.run` does not make either handler throw (mod test).

## Verification

- [x] `cd packages/monitor/cockpit-rs && cargo test`
- [x] `cd packages/monitor/cockpit-rs && cargo test measure`
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` then `bun test packages/monitor/skills/usage-dashboard/contract/`
- [x] `d=$(mktemp -d) && cp -R packages/monitor/.claude-plugin packages/monitor/hooks "$d" && claude plugin test "$d"; rm -rf "$d"`

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 5 is an automatic veto. (This task writes `rollup.db`: data-safety veto.)

| Dimension               | Weight | 0–1 (fail)                                                                       | 2–3 (below bar)                                                                       | 4–5 (pass)                                                                                                                           |
| ----------------------- | ------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Correctness             | ×3     | migrates or creates `rollup.db`, or a failure can fail the turn                  | marks recorded but a turn is missed or marked twice, or v5/missing DB handling drifts | one mark per main turn and per measure, v5 and missing DB untouched, rate-limit cache unchanged                                      |
| Test coverage           | ×2     | no new tests                                                                     | happy path only                                                                       | v6, v5, missing DB, no sessionId, no rate_limits, `ts` kept or replaced, non-blocking turn.start and rejected process.run all pinned |
| Interface & readability | ×1     | stdin parsing, DB open and insert tangled in one function with no seam for tests | usable but `nudge_rollup` duplicates `nudge`                                          | small typed functions, one shared `nudge`, testable core taking a path                                                               |
| Assumptions & docs      | ×1     | unexplained busy timeout or open flags                                           | constraints stated in the wrong place                                                 | the no-create / no-migrate reason stated once as a one-line why                                                                      |

## Out of scope

- The schema v6 tables, `insert_origin_mark` and the migration — the schema task owns `rollup_db.rs`.
- `host_id()`, config and the `host` CLI — the host identity task owns `host.rs`.
- Calling `nudge_rollup()` from `/api/export` and reaping its child — the export task owns `server.rs` and `export.rs`.
- Attribution logic that reads marks — the merge task owns it.
- Marks for Codex or OpenCode sessions — deferred: their data is never synced between machines.

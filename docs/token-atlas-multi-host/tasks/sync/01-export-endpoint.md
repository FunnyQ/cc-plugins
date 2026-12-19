# SYNC-01: Export endpoint and listen socket

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/data-model.md`
> - `../_context/api-contract.md`
>
> **Depends on**: engine/01, engine/02, mod/01
> **Blocks**: sync/02, engine/03
> **Status**: done

## Goal

A machine running `cockpit atlas serve` answers an authenticated `GET /api/export` with its own usage (Claude requests, origin marks, Codex threads, OpenCode usage, legacy residual) as an incremental, content-free JSON payload, on 127.0.0.1 and, when configured, on a second `listen.addr` socket that serves nothing else.

## Files to create / modify

- `packages/monitor/cockpit-rs/src/atlas/export.rs` (new) — payload builder and the `/api/export` handler, with its unit tests.
- `packages/monitor/cockpit-rs/src/atlas/server.rs` (modify) — route `/api/export` in `dispatch`; bind and retry the second `listen.addr` listener in `serve`. Do not touch `handle_stats` or the stats cache.
- `packages/monitor/cockpit-rs/src/atlas/mod.rs` (modify) — add the `pub mod export;` line only.
- `packages/monitor/cockpit-rs/src/atlas/codex.rs` (modify) — extract `pub(crate) fn source_from_threads` out of `load`'s loop (`load` output unchanged); add `pub(crate) fn thread_from_record`, the inverse of the export `record` projection.
- `packages/monitor/skills/usage-dashboard/contract/export.contract.test.ts` (new) — black-box tests against the release binary.

## Implementation notes

### What already exists when this task starts

These symbols land before this task; use them, do not re-implement them:

- `host::host_id() -> anyhow::Result<String>` — this machine's UUID v4 from `<data>/host-id`.
- `host::load_config() -> Config` with `Config { name: Option<String>, listen: Option<Listen { addr: String, token: String }>, remotes: Vec<Remote { url, token }> }`; a missing or unparseable file reads as an empty config. `host::display_name(&Config) -> String` (config `name`, else hostname). `host::home_relative(project: &str, home: &str) -> String` (leading home → `~`, Windows separators become `/` after `~`, empty home rewrites nothing).
- `paths::atlas_data_dir()`, `paths::atlas_config_path()`, `paths::hosts_dir()`, plus the existing `paths::home()` and `paths::rollup_db_path()`.
- In `rollup_db.rs` (schema v6): `requests_since(conn, cursor)`, `legacy_residual(conn)`, `origin_marks(conn)`, `generation(conn)`, and meta keys `request_seq`, `generation`, `requests_backfill_pending`. `usage_requests` columns: `request_key, session_key, ts_ms, hour_ms, project (absolute cwd), model, input_tokens, output_tokens, cache_read, cache_creation, reasoning, seq`. `session_origin(session_id, host_id, ts_ms)`. Read the real helper signatures in `rollup_db.rs` before calling them.
- `measure::nudge_rollup() -> Option<std::process::Child>` — the existing 5-minute-throttled detached `rollup-update` spawn.

### Request handling order (`GET /api/export`)

1. **Auth.** Re-read config with `host::load_config()` on every request. Require `Authorization: Bearer <listen.token>`. Return 401 `{"error":"unauthorized"}` when the header is missing or wrong, when `listen` is absent, or when `listen.token` is not exactly 64 hex characters. Compare in constant time (XOR-fold over equal-length bytes; a length mismatch fails without early exit on content). Never log the token.
2. **Nudge.** Call the injected nudge; production passes `measure::nudge_rollup`. Hand any child to `process_alive::reap_in_background(child)`, as `launch_opener` in `server.rs` does. `serve` is long-running, so an unreaped child would stay a zombie. The handler itself never reads a transcript. The handler takes the nudge as a parameter (e.g. `nudge: fn() -> Option<std::process::Child>`) so Rust unit tests pass a no-op: under `cargo test`, `current_exe()` is the test binary, so a real nudge would spawn it.
3. **Backfill gate and build**, both inside one `tokio::task::spawn_blocking`, because `serve` runs a current-thread runtime (`new_current_thread` in `server::run`) and blocking work would stall `/api/stats`, `/api/live` and static files. In that closure: open `rollup.db` through the normal `open_rollup_db` path (it may migrate and `VACUUM INTO`, so it must never run on the async thread); while `meta.requests_backfill_pending` is `'1'`, return 503 `{"error":"backfill pending"}` and nothing else; otherwise build the payload, serialize it with `serde_json::to_vec`, and, when the request accepts gzip (read `static_files::accepts_gzip(headers)` before spawning and move the bool in), gzip it with `static_files::gzip6`, all inside the same closure. The closure returns the encoded bytes, never the payload struct or a `Value`, as `server.rs` does for `/api/stats` through `StatsBody::encode`: serializing and compressing a large payload is blocking work too.
4. **Respond** 200, `Content-Type: application/json`, with the bytes the closure returned, plus `Content-Encoding: gzip` when they were gzipped. No ETag, no cache.

### Query parameters and `full`

`GET /api/export[?since=<cursor>&generation=<uuid>]`. Read `request_seq`, `generation` and the request rows in **one read transaction**, so the cursor matches the rows.

- `full = true` and `requests` holds **every** row when any of: `since` absent; `generation` absent; `generation` differs from this DB's `meta.generation`; `since > meta.request_seq` (the DB was recreated).
- Otherwise `full = false` and `requests` holds rows with `seq > since`.
- An unparseable `since` (not a non-negative integer) is treated as absent (full).
- `cursor` = `meta.request_seq` (0 when unset).
- `marks`, `codexThreads`, `opencodeHourly`, `opencodeProjects` and `legacy` are always sent whole, with or without `since`.

### Payload (exact keys)

```json
{
  "version": 1,
  "host": "<host-id>",
  "name": "<display name>",
  "home": "~",
  "generation": "<uuid>",
  "cursor": 4821,
  "full": true,
  "requests": [
    {
      "key": "",
      "session": "",
      "ts": 0,
      "hour": 0,
      "project": "~/…",
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0,
      "seq": 0
    }
  ],
  "marks": [{ "session": "", "ts": 0 }],
  "codexThreads": [
    {
      "id": "",
      "record": {},
      "input": 0,
      "cachedInput": 0,
      "output": 0,
      "reasoningOutput": 0
    }
  ],
  "opencodeHourly": [
    {
      "hour": 0,
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0
    }
  ],
  "opencodeProjects": [
    {
      "project": "~/…",
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0
    }
  ],
  "legacy": [
    {
      "hour": 0,
      "project": "~/…",
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0,
      "messages": 0
    }
  ]
}
```

Field sources:

- `requests[]` — from `usage_requests`: `key`=`request_key`, `session`=`session_key`, `ts`=`ts_ms`, `hour`=`hour_ms`, `project`=`host::home_relative(project, paths::home())`, token fields 1:1, `seq`.
- `marks[]` — `session_origin` rows whose `host_id` equals the local id only; `session`=`session_id`, `ts`=`ts_ms`.
- `legacy[]` — `legacy_residual(conn)`: per `(hour_ms, project, model)`, `usage_hourly − Σ usage_requests` per token field clamped at 0, `messages` = `message_count − count(rows)` clamped at 0; only rows with any non-zero field; `project` home-relative.
- `opencodeHourly[]` — from `opencode::load(&ctx)` → `OpenCodeSource.usage` (a `ProviderUsage`), its hourly-by-model buckets. `opencodeProjects[]` — its per-project, per-model totals (`project_model_usage`), project home-relative. OpenCode has no per-hour project dimension, so do not invent one. An `opencode::load` error exports empty arrays.
- `codexThreads[]` — see next section.
- Exported data comes only from this machine's own `rollup.db`, Codex and OpenCode sources. **Never** read `hosts/*.db`.

### Codex threads and the `record` projection

Build the thread set exactly as `codex::load` does, without its aggregation:

```rust
let (rows, mut threads, _walked) = codex::discover_threads();
// archived: same capture/read_archive dance as codex::load, against open_rollup_db(&paths::rollup_db_path())
codex::merge_archived(&mut threads, archived);
```

`discover_threads` reads rollouts through the existing `codex-sessions.db` cache, the same path `/api/stats` already takes, so this is allowed on the request path. One entry per thread id. Skip every thread whose id contains a path separator (`/` or `\`): `collect_threads` in `codex.rs` falls back to the rollout file path as the id when neither the index row nor the session carries one, and that path would leak the machine's home and the rollout location. `record` is exactly:

```json
{ "createdMs": 0, "updatedMs": 0, "cwd": "~/…", "model": "", "tokensUsed": 0,
  "summary": null | { "timestampMs": 0, "cwd": "~/…", "model": "", "tokenUsage": {…},
                      "tokenEvents": [{ "timestampMs": 0, "usage": {…} }], "userMessages": 0, "toolCalls": 0 } }
```

- `createdMs` / `updatedMs` from `codex::thread_times(index, session)`; `cwd`, `model`, `tokensUsed` from the `IndexRow` (null when absent), `cwd` home-relative.
- `summary` is `null` for an index-only thread (`session: None`), else the `CodexSessionSummary` fields listed, with its `cwd` home-relative.
- Top-level `input`, `cachedInput`, `output`, `reasoningOutput` = the summary's `tokenUsage` totals; 0 for an index-only thread.
- **Never** export the Codex index `title`, `rollout_path`, `Thread.files`, `source`, or any message text. Serialize through a dedicated export struct, never by serializing `Thread`/`IndexRow` wholesale, so a field added later cannot leak.
- `IndexRow`, `Thread`, `CodexSessionSummary` fields are `pub(super)` or private today; widen visibility only as far as `export.rs` needs (`pub(super)` reaches sibling modules under `atlas`).

### Extract `codex::source_from_threads`

Move the body of `codex::load` after `merge_archived` (the loop over `threads.values()` building `ProviderUsage`, project and daily activity, the week-hour matrix, the ledger, interaction and tool-call totals, into the returned `CodexSource`) into:

```rust
pub(crate) fn source_from_threads(
    rows: &[CodexThreadRow],
    threads: &IndexMap<String, Thread>,
    walked_count: usize,
) -> CodexSource
```

This three-parameter signature is the final one: later code calls it exactly so. If the loop reads something else, derive it from these three inside the function, keeping `load`'s behaviour byte-identical. `load` becomes discover → archive → merge → `Ok(source_from_threads(...))`. A later merge step rebuilds imported threads into the same types and calls this function, which is why it must not read any file itself. This is a pure structural move: run the Codex unit tests and the golden suite before and after.

### Add `codex::thread_from_record`

```rust
pub(crate) fn thread_from_record(id: &str, record: &serde_json::Value) -> (CodexThreadRow, Thread)
```

The inverse of the export `record` projection: it rebuilds an index row and a `Thread` (with its `CodexSessionSummary` when `summary` is not null) from one exported `record`, with `title`/`rollout_path`/`source` empty and `files` empty. It exists so the stats merge can aggregate imported Codex threads with `source_from_threads`. Missing or mistyped fields read as absent (`None`), never panic. Use the real type names in `codex.rs` if they differ.

### Second listener (`listen.addr`)

In `serve`, after the 127.0.0.1 bind, read config once:

- No `listen`, or `listen.token` not 64 hex characters → bind nothing else.
- Else parse `listen.addr` as a `SocketAddr`; spawn a task that tries `TcpListener::bind(addr)`. On failure log once to stderr (`atlas: cannot listen on <addr>: <error> — retrying every 30s`, no token), keep serving 127.0.0.1, and retry until it succeeds, without logging each retry. The retry interval is a parameter of the bind-retry function (a named 30 s constant in production), so a test can pass a short value. On success serve a second router on it that routes `GET /api/export` to the same handler and answers 404 to every other path and method (static files, `/api/stats`, `/api/live` are **not** reachable there).
- The address is read only at start; the token is re-read per request (step 1), so `unlisten` or a new token takes effect at once, while a changed address needs a restart.
- The 127.0.0.1 router routes `/api/export` through `dispatch` with the same auth.

### Tests to write

Rust unit tests in `export.rs` (in-memory or temp-dir `rollup.db` through the existing test env helpers; every handler test injects a no-op nudge, never `measure::nudge_rollup`):

- constant-time token check: right token passes; wrong, empty, short, non-hex, missing `listen` → unauthorized.
- `full` truth table: no `since`; `since` with matching generation → delta only (`seq > since`); generation mismatch → full; `since > request_seq` → full; unparseable `since` → full.
- an old `hour_ms` row ingested late (high `seq`) is returned by `since` — the row's age does not matter, only `seq`.
- marks: only rows with the local `host_id`.
- legacy: a bucket with a residual is exported; a bucket fully covered by requests is not.
- projects: `/home/u/x` → `~/x` with home `/home/u`; `/opt/x` unchanged.
- Codex record: built from a `Thread` whose index carries a title and rollout path — the serialized record has exactly the six keys, no `title`, no `rollout`; index-only thread → `summary: null` and zero top-level tokens.
- Codex ids: a thread keyed by a file path (`/home/u/.codex/sessions/x.jsonl`, and one with `\` separators) is left out of `codexThreads`; a thread with a plain id is kept.
- `source_from_threads` on a fixture equals what `load` returned before the move (existing Codex tests stay green).
- `thread_from_record` round trip: project a `Thread` (with a summary, and index-only) to its `record`, rebuild it with `thread_from_record`, project again; the two records are equal.
- bind retry: with an address taken by another listener and a short retry interval (e.g. 50 ms), the second listener binds after the blocker is dropped, and the failure is logged once.
- with no `listen` config, `serve` binds only `127.0.0.1` (no second listener task is spawned).

Contract tests in `export.contract.test.ts`, using `startAtlas` / `rawGet` from `serve.ts` and `makeFixtureHome` / `freePort` from `fixtures.ts`, with a fixture config at `<XDG_CONFIG_HOME>/q-lab/token-atlas/config.json`.

**Setup step:** before any authorized `/api/export` request, create an empty, fresh throttle marker at `<fixture HOME>/.cache/token-atlas/.rollup-nudge` (`paths::token_atlas_cache_dir()` joined with `.rollup-nudge`, as `measure.rs` writes it; mtime = now). The 5-minute throttle then suppresses the detached `rollup-update` spawn, so no background process rewrites the fixture DB mid-test.

Cases:

- no token → 401; wrong token → 401; no `listen` in config → 401 even with a bearer header.
- right token → 200 JSON with every top-level key above, `version: 1`, `full: true`, `host` matching the fixture's `host-id`; the body never contains the fixture's absolute home path, a Codex title, or a rollout path.
- `Accept-Encoding: gzip` → `Content-Encoding: gzip`.
- `since=<cursor>&generation=<gen>` from the first response → `full: false`, empty `requests`.
- 503 `{"error":"backfill pending"}` when the fixture DB has `requests_backfill_pending = '1'`, and 401 (not 503) without a token in that state.
- token removed from config between two requests on one running server: the first request answers 200, the second 401.
- with `listen.addr` = `127.0.0.1:<second free port>` (a second `freePort()`, distinct from the server's own port; never `127.0.0.2`, since macOS `lo0` carries only `127.0.0.1`): `/api/export` answers there with the token; `/api/stats` and `/` answer 404 there. Without `listen`, nothing listens on that port.

## Acceptance criteria

- [x] Missing or wrong token → 401 `{"error":"unauthorized"}`, on both listeners; no `listen` config or a token that is not 64 hex characters → 401 always.
- [x] Auth runs before the backfill gate: a tokenless request during backfill gets 401, an authorized one gets 503 `{"error":"backfill pending"}`.
- [x] `since` returns only rows with `seq > since` (`full: false`), including an old hour ingested late; a generation mismatch, a missing generation, or `since > request_seq` returns every row with `full: true`.
- [x] `cursor` equals `meta.request_seq` (0 when unset) and is read in the same read transaction as the rows.
- [x] Every exported project path is home-relative; `marks` hold only the local host's marks; nothing is read from `hosts/*.db`.
- [x] Codex `record` objects carry exactly `createdMs, updatedMs, cwd, model, tokensUsed, summary`; no title, rollout path or message text appears anywhere in the payload; a thread whose id contains `/` or `\` is not exported (unit test in `export.rs`).
- [x] No `listen` config → no socket beyond 127.0.0.1; with `listen.addr` set, that socket serves `/api/export` only (other paths 404); a failed bind logs once, keeps 127.0.0.1 serving and retries every 30 s.
- [x] A token removed from config stops exports at once without a restart (contract test: second request on the same server → 401).
- [x] `codex::thread_from_record(id, record)` rebuilds a `(CodexThreadRow, Thread)` whose re-projection equals the original `record` (unit test).
- [x] `codex::load` output is unchanged after `source_from_threads` is extracted (golden suite green).
- [x] `mod.rs` gains only `pub mod export;`.

## Verification

- [x] `cd packages/monitor/cockpit-rs && cargo test`
- [x] `cd packages/monitor/cockpit-rs && cargo test export::` — the new unit tests run and pass.
- [x] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`
- [x] `bun test packages/monitor/skills/usage-dashboard/contract/` — includes `export.contract.test.ts` and the unchanged golden suite.
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `rg -n "pub mod export;" packages/monitor/cockpit-rs/src/atlas/mod.rs` finds the line.
- [x] `rg -n "fn source_from_threads|fn thread_from_record" packages/monitor/cockpit-rs/src/atlas/codex.rs` finds both functions.

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                | 2–3 (below bar)                                                                               | 4–5 (pass)                                                                                                           |
| ----------------------- | ------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | export unauthenticated, leaks a title/path, or second socket serves stats | happy path works; `full` edge cases, backfill ordering, or bind retry drift from the contract | every contract rule holds: auth order, `full` table, one read transaction, content-free payload, listen-only routing |
| Test coverage           | ×2     | no tests for auth or `full`                                               | happy-path contract test only                                                                 | unit tests pin each rule above; contract tests cover 401/503/gzip/delta/second-listener 404                          |
| Interface & readability | ×1     | handler mixes I/O and payload shaping, `Thread` serialized wholesale      | works, but payload types implicit (`json!` blobs) or visibility widened needlessly            | typed export structs, pure payload builder over a `Connection`, minimal visibility changes                           |
| Assumptions & docs      | ×1     | magic numbers (30 s, 64 hex) unexplained                                  | constants present, intent unclear                                                             | named constants; one-line why only for the current-thread runtime / zombie reaping                                   |

## Out of scope

- Pulling and importing remote exports, `hosts/*.db`, `hosts/state.json` and the reqwest `gzip` feature — the pull client owns them.
- Merging hosts, attribution, `/api/stats?host=`, the stats handler and cache — the merge step owns them; leave `handle_stats` untouched.
- The `host` CLI (`listen`, `unlisten`, `add`, `remove`, `list`) and config writing — already built.
- Schema v6, backfill and the `rollup_db.rs` helpers — already built; call them, do not change them.
- Origin marks and `measure.rs` — already built; only call `measure::nudge_rollup()`.
- Service installation (systemd, launchd) — non-goal; nothing is installed.

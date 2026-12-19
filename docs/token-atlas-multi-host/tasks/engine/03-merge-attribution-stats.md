# ENGINE-03: Merge, attribution and per-host stats

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/data-model.md`
> - `../_context/api-contract.md`
>
> **Depends on**: engine/01, engine/02, sync/01, sync/02, mod/01
> **Blocks**: ui/01
> **Status**: todo
> **Models**: dev=opus/high

## Goal

`/api/stats` merges the local `rollup.db` with every imported `<data>/hosts/<id>.db`, counts each request once, attributes it to the machine that ran it, and answers `?host=<id|all>` with `hosts[]` and `dailyByHost`, while a single-host payload stays byte-identical to today.

## Files to create / modify

- `packages/monitor/cockpit-rs/src/atlas/merge.rs` (new) — dedupe by request key, three-tier attribution, sync groups, legacy residual merge, per-host Claude/Codex/OpenCode usage.
- `packages/monitor/cockpit-rs/src/atlas/mod.rs` (modify) — add `pub mod merge;` only.
- `packages/monitor/cockpit-rs/src/atlas/stats.rs` (modify) — feed merged per-host sources into the payload; add `hosts[]` and `dailyByHost`; take a host filter; extend `fingerprint`.
- `packages/monitor/cockpit-rs/src/atlas/claude.rs` (modify) — only to let `merge.rs` build a per-host Claude `ProviderUsage` from request rows through the same aggregation `read_rollup_aggregates` uses. Single-host output unchanged.
- `packages/monitor/cockpit-rs/src/atlas/server.rs` (modify) — the stats handler only: parse `host`, start `remote::refresh` before the ETag check, key the stats cache by host.
- `packages/monitor/skills/usage-dashboard/contract/multihost.contract.test.ts` (new, required) — two-host fixture built from seeded `hosts/<id>.db` files only; no live pull.

## Implementation notes

### What already exists when this task starts

- `rollup.db` is schema v6 with `usage_requests` and `session_origin` (columns in `../_context/data-model.md`). Helpers in `rollup_db.rs`: `requests_since(conn, cursor)` (cursor 0 = every row), `legacy_residual(conn)`, `origin_marks(conn)`, `generation(conn)`.
- `host.rs`: `host::host_id() -> anyhow::Result<String>`, `host::load_config() -> Config`, `host::display_name(&Config) -> String`, `host::home_relative(project: &str, home: &str) -> String` (empty home rewrites nothing; Windows separators become `/` after `~`). `paths::atlas_data_dir()`, `paths::atlas_config_path()`, `paths::hosts_dir()`.
- `remote.rs`: `remote::refresh(ctx)` pulls due remotes (single-flight, 5-minute throttle per remote, never blocks); it writes `hosts/<id>.db` and `hosts/state.json` (`{ "<host-id>": { name, url, lastAttemptMs, lastSuccessMs, lastError } }` plus url-keyed entries for never-reached remotes).
- Imported host DB schema, exactly as in `../_context/data-model.md` "Imported host DB" (copied here so this task stands alone; `project` is already home-relative on the exporter, `session_origin.host_id` is that remote's id, `codex_threads.record` is the export's `record` JSON text, and `meta` is a key/value table holding `host_id`, `name`, `url`, `cursor` and `generation`):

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

- `codex.rs` (not owned by this task; call only): `pub(crate) fn source_from_threads(rows: &[CodexThreadRow], threads: &IndexMap<String, Thread>, walked_count: usize) -> CodexSource` — the aggregation `codex::load` runs over index rows plus parsed summaries; and `pub(crate) fn thread_from_record(id: &str, record: &serde_json::Value) -> (CodexThreadRow, Thread)` — rebuilds one exported `record` into those types (title, rollout path, source and files empty).
- Exported Codex `record` shape: `{ createdMs, updatedMs, cwd, model, tokensUsed, summary }`, `summary` = `null` for an index-only thread, else `{ timestampMs, cwd, model, tokenUsage, tokenEvents: [{timestampMs, usage}], userMessages, toolCalls }`. No title, no rollout path.
- Today: `stats::build(ctx)` (`stats.rs:29`) calls `load_sources`, which reads `claude::load` (rollup aggregates through `read_rollup_aggregates` + ledger), `codex::load`, `opencode::load`, then `assemble`. `ProviderUsage` (`model.rs`) holds `model_usage`, `daily_model_usage`, `hourly_usage`, `project_tokens`, `project_model_usage`. `server.rs` `handle_stats` computes `stats::fingerprint` in `spawn_blocking`, returns 304 on a matching `W/"<boot_id>-<fingerprint>"` ETag, then `cached_stats(&app.stats, &fingerprint, || stats::build(&ctx))`.

### Known hosts

A host is known when it is the local host or has a `<data>/hosts/<id>.db` whose `<id>` is a canonical UUID (8-4-4-4-12 lowercase hex). Ignore every other file in `hosts/` (`*.removed-<ms>`, `*.replaced-<ms>`, `-wal`, `-shm`, `state.json`). A configured remote that was never pulled is not known. **When only the local host is known, skip merging entirely and run today's code path**, so the payload is byte-identical (no `hosts`, no `dailyByHost`, absolute project paths).

### Merge (`merge.rs`)

Run in `spawn_blocking` (the server is a current-thread runtime). Open each `hosts/*.db` read-only.

1. **Collect request rows** from the local `rollup.db` (`requests_since(conn, 0)`, host = local id) and each host DB (host = its id). Normalise every `project` to the merge key: `host::home_relative(project, local_home)` for local rows, then rewrite any other machine's home prefix (`/Users/<name>/`, `/home/<name>/`, `C:\Users\<name>\`) to `~/` for every row, because a transcript synced from a machine with another home keeps that machine's absolute cwd.
2. **Dedupe by `request_key`**: token fields (`input_tokens`, `output_tokens`, `cache_read`, `cache_creation`, `reasoning`) take the max across copies. Remember which hosts hold each key.
3. **Attribute** each merged key:
   1. **Origin mark** — skip when `session_key` is empty. Among all hosts' `session_origin` rows for that `session_key` (local via `origin_marks(conn)`, remote from each host DB): (a) the host of the latest mark with `ts_ms <= request.ts_ms` owns it; (b) else the host of the earliest mark with `ts_ms >= request.ts_ms` owns it, but only when `request.ts_ms` is not older than that host's earliest mark in any session; (c) else fall through.
   2. **Single holder** — exactly one host's DB holds the key → that host.
   3. **Unattributed** — pseudo-host `unattributed:<sorted holder ids joined by ,>`.
4. **Non-token fields** of a multi-copy key (`ts_ms`, `hour_ms`, `project`, `model`, `session_key`) come from the owner's copy (tier 1 or 2), else from the copy of the smallest host id (local included). Every build must give the same answer: never depend on HashMap iteration order (use `IndexMap`/`BTreeMap` or sort).
5. **Sync groups (legacy only)** — two hosts are in one group when their `usage_requests` share any non-empty `session_key`; take the transitive closure (union-find over host ids). Legacy rows: local from `legacy_residual(conn)`, remote from each host DB's `legacy` table, keyed `(hour_ms, home-relative project, model)`. Within a group, a bucket takes the per-field max across the group's hosts; when more than one host of the group holds the bucket it is attributed to that group's pseudo-host `unattributed:<sorted group host ids>`, else to the single holder. Across groups, buckets add.
6. **Codex** — per host: local threads via `codex::load` as today; each imported host's `codex_threads` rows rebuilt with `codex::thread_from_record(thread_id, &record)` into a `Vec<CodexThreadRow>` and an `IndexMap<String, Thread>` keyed by thread id, then aggregated with `codex::source_from_threads(&rows, &threads, rows.len())`. Codex threads belong to the host that exported them; dedupe by thread id (first by smallest host id).
7. **OpenCode** — per host: local via `opencode::load`; imported from `opencode_hourly` (hourly and daily by model) and `opencode_projects` (project totals). Belongs to the exporting host.
8. **Per-host Claude `ProviderUsage`** — feed each host's attributed request rows plus its attributed legacy buckets through the same aggregation `read_rollup_aggregates` performs on `usage_hourly` rows (model usage, project usage, `hourly_usage` keyed `claude:<model>`, `daily_model_usage` by `fmt_date(hour_ms)`). In `claude.rs`, extract that loop body into a `pub(crate)` function over an iterator of hourly-shaped rows; `read_rollup_aggregates` calls it unchanged. This keeps the "all" total equal to merged requests + merged legacy.

Suggested shape (adapt names to the file's style):

```rust
pub(crate) struct HostUsage {
    pub id: String,            // host id or "unattributed:<ids>"
    pub name: String,
    pub local: bool,
    pub claude: ProviderUsage,
    pub codex: CodexSource,
    pub opencode: ProviderUsage,
}
pub(crate) fn merge_hosts(ctx: &Ctx, local_id: &str) -> anyhow::Result<Vec<HostUsage>>;
```

### Stats payload (`stats.rs`)

- `stats::build(ctx)` gains a host filter (`Option<&str>`, `None` = all). With one known host it ignores the filter path entirely and returns today's payload.
- With several known hosts: `all` sums every `HostUsage`; `host=<id>` uses only that host's (pseudo-hosts included). Feed the selected usage into the existing `assemble` path so every existing key keeps its shape. `ledger`, `sessions` and `live` stay local regardless of the filter.
- Project display with several known hosts: every project row (local included) shows its home-relative path (`~/…`), so one project on two machines is one row.
- Add `hosts`: one entry per known host plus each pseudo-host that owns any usage: `{ "id", "name", "local": bool, "lastSuccessMs": number|null, "error": string|null }`. Local: `name` from `host::display_name`, `lastSuccessMs` null, `error` null. Remote: `name` from its DB `meta.name`, `lastSuccessMs`/`error` (from `lastError`) from `hosts/state.json`. Pseudo-host: `name` = `Unattributed (<nameA>, <nameB>)` in id order, `local: false`, `lastSuccessMs: null`, `error: null`. No `stale` field (the dashboard computes it; the payload is cached). Order: the local host first, then known remotes sorted by host id, then pseudo-hosts sorted by id.
- Add `dailyByHost`: `{ "<YYYY-MM-DD>": { "<host id>": costUSD } }`, cost computed with the same pricing table and `usage_cost` as `daily`, over every provider of that host. Always over all hosts, whatever the filter.
- `stats::fingerprint` additionally notes the mtimes of `<data>/hosts/state.json` and the config file (`paths::atlas_config_path()`). Do not stat `hosts/*.db`: WAL writes leave the main file's mtime alone, and `state.json` is rewritten after every pull.

### Server (`server.rs`, stats handler only)

- Parse `?host=`. Default `all`. Accept exactly the ids the payload's `hosts[]` carries (pseudo-hosts matched as strings; never build a path from a pseudo-host id). Any other value → 400 `{"error":"unknown host"}`, not cached. With one known host only `all` (or no parameter) is valid.
- Start `remote::refresh` in the background (`tokio::spawn`, not awaited) at the top of `handle_stats`, **before** the ETag/304 check, so an idle viewer's reload still pulls.
- Key the stats cache by `(host, fingerprint)`. With `host=all` or no `host` parameter the ETag stays today's `W/"<boot_id>-<fingerprint>"` (`http.contract.test.ts` pins it as `/^W\/"[^-"]+-\d+:\d+(\.\d+)?"$/`). Only an explicit non-`all` host appends it: `W/"<boot_id>-<fingerprint>-<host>"`, so switching the picker never 304s into another host's body. The cache holds at most one entry per accepted host value.

### Edge cases

- A host DB that fails to open or lacks a table: skip that host for this build (log once to stderr), never fail the whole response.
- Request in a host DB with `session_key` empty: tier 1 skipped; it joins no sync group.
- Local DB not v6 (newer schema refused): today's fallback behaviour stands.

## Acceptance criteria

- [ ] With no `hosts/` directory and no config, every existing `/api/stats` key is byte-identical: `bun test packages/monitor/skills/usage-dashboard/contract/golden.contract.test.ts` passes with `golden/stats.json`, `golden/sources/` and `golden/live.json` unchanged, and the payload has neither `hosts` nor `dailyByHost`.
- [ ] `merge.rs` unit tests give the expected per-host totals for: one host; two synced hosts holding the same keys (each request counted once); two unsynced hosts (totals add); a cross-host resume (one `session_key`, marks from host A then host B, each host owns its own turns by rule 1a).
- [ ] Unit tests pin tier 1(b) (only a later mark exists → that host, unless the request predates that host's first mark anywhere), tier 2 (single holder), tier 3 (pseudo-host id `unattributed:<sorted ids>`), and the smallest-host-id choice of non-token fields when no owner exists; the result is identical across repeated builds.
- [ ] Unit tests pin sync groups: shared non-empty `session_key` → per-field max of legacy buckets, attributed to the group pseudo-host when both hold it; no shared key → legacy buckets add; transitive A–B, B–C puts A and C in one group.
- [ ] A unit test shows `/Users/alice/x` from one host and `~/x` from another merge into one project key `~/x`.
- [ ] `multihost.contract.test.ts` seeds a fixture home with a local `rollup.db` and one `hosts/<uuid>.db` (plus `state.json`), and asserts: `hosts` lists the local host (`local: true`) and the remote with its `lastSuccessMs` and `error`; `dailyByHost` has both ids; `?host=<remote id>` totals equal only that host's tokens; `?host=all` totals equal the deduped sum; `?host=bogus` → 400 `{"error":"unknown host"}`; project rows are home-relative; `hosts[]` is ordered local, remotes by id, pseudo-hosts by id. It also seeds an unattributed case (a request key held by both hosts with no origin mark) where `?host=unattributed:<a>,<b>` answers 200. The fixture uses seeded `hosts/<id>.db` files only and never pulls: its `config.json` `remotes` lists each seeded host's url, and its seeded `state.json` sets every entry's `lastAttemptMs` to `FIXTURE_NOW_MS` (the fixture pins the server's clock to it through `TOKEN_ATLAS_NOW_MS`, and the pull client reads "now" from `ctx.now_ms`), so the refresh each request starts finds nothing due and does nothing.
- [ ] A `merge.rs` unit test of mutual sync seeds both sides directly with SQL, calling neither the export builder nor the import step: side A is a local `rollup.db` holding request keys `k1`, `k2` plus `hosts/<B>.db` holding `k2`, `k3`; side B is the mirror (local `rollup.db` with `k2`, `k3` plus `hosts/<A>.db` with `k1`, `k2`). Each side passes its own local id to `merge_hosts` explicitly, and the test points `HOME`/XDG at each side's directory in turn through the one existing test env helper (`TestEnv`, which holds a global lock, so a second instance would deadlock: re-point it with `env.set`). The merged totals of both sides are equal. That repeated pulls never accumulate is pinned by the pull client's own test (three rounds of pulls leave identical tables), not here.
- [ ] A server unit test shows a request with a matching ETag still starts `remote::refresh` (e.g. via an injected counter), that two `host` values get different ETags, and that `host=all` and no `host` parameter both get today's `W/"<boot_id>-<fingerprint>"` shape.
- [ ] A test shows `stats::fingerprint` changes when `hosts/state.json` is rewritten.
- [ ] `rg -n "pub mod merge;" packages/monitor/cockpit-rs/src/atlas/mod.rs` prints one line.

## Verification

- [ ] `cd packages/monitor/cockpit-rs && cargo test`
- [ ] `cd packages/monitor/cockpit-rs && cargo test merge`
- [ ] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`
- [ ] `bun test packages/monitor/skills/usage-dashboard/contract/`
- [ ] `bun test packages/monitor/skills/usage-dashboard/contract/multihost.contract.test.ts`
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `git diff --quiet -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json packages/monitor/skills/usage-dashboard/contract/golden/sources packages/monitor/skills/usage-dashboard/contract/golden/live.json` exits 0 (stats goldens untouched).

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                       | 2–3 (below bar)                                                                                | 4–5 (pass)                                                                                                        |
| ----------------------- | ------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | A stats golden changes, or a synced request counts twice         | Totals right but a tier, sync-group or home-prefix rule drifts, or results vary between builds | Every attribution tier, group rule and project-key rule matches; single host byte-identical; deterministic output |
| Test coverage           | ×2     | No merge tests                                                   | Happy-path two-host test only                                                                  | Each tier, group case, home rewrite, 400 path, ETag/refresh order and fingerprint pinned by a failing-first test  |
| Interface & readability | ×1     | Merge logic smeared through `stats.rs` or duplicated aggregation | Works but types unclear, or a second copy of the Claude aggregation loop                       | `merge.rs` owns merging; one shared aggregation in `claude.rs`; small typed functions                             |
| Assumptions & docs      | ×1     | Unexplained thresholds or skipped hosts with no trace            | Edge cases handled silently                                                                    | Skipped host logged once; why-comments only for outside constraints (WAL mtime, current-thread runtime)           |

## Out of scope

- The device picker, stacked chart, stale badge and "this machine only" labels — Deferred. Reason: the dashboard frontend is its own unit of work and consumes this payload.
- Pulling, importing and `state.json` writes — Deferred. Reason: `remote::refresh` already owns them; this task only triggers it and reads its output.
- The export endpoint and its listener in `server.rs` — Deferred. Reason: already built; touch only the stats handler.
- Any schema change to `rollup.db` — Deferred. Reason: schema v6 is fixed; this task only reads it.
- Exporting or merging the session ledger, sessions or live panel — Deferred. Reason: they stay local-only by decision.

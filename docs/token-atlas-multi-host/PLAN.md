# Token Atlas multi-host usage

> **Status**: approved
> **Owner**: Q
> **Last updated**: 2026-12-19
> **Max parallel**: unlimited
> **Task cut**: ownership

## Overview

Let token atlas show usage from several machines: each machine's own, and everyone's merged. Requests are deduplicated across machines that sync `~/.claude/projects/`, and each request is attributed to the machine that ran it, like macOS Screen Time's per-device view.

## Goals

- One dashboard shows the summed Claude, Codex and OpenCode usage of every configured machine, each request counted once.
- A device picker filters every usage panel to one machine; the daily chart stacks by machine.
- A single-machine user sees no change: same payload keys, same DOM.

## Non-goals

- No sync of `rollup.db` files themselves (concurrent SQLite writers corrupt it).
- No transcript content leaves a machine: no prompt, title, rollout path or message text. No session ledger and no live-session data is exported; the session list and the live panel stay local-only and are labelled so.
- No service installation (systemd, launchd); `host listen` prints instructions only.
- No dashboard settings panel; setup is the CLI plus a hand-editable config.
- No release, version bump, tag or CHANGELOG entry.
- No change to cockpit (`src/server/` outside `atlas`); `/api/export` lives on the atlas server only.
- No change to `push-usage` (rate-limit push), which stays as it is.

## Context

- Today each machine's `~/.local/share/q-lab/token-atlas/rollup.db` (schema v5) holds only what it ingested. `usage_hourly` is aggregated by `(hour_ms, project, model)`, and `seen_requests` keys are deleted when their transcript is deleted (`rollup_db.rs` `clear_seen_requests_for_file`), so pruned history cannot be deduplicated after the fact. Hence a new never-pruned per-request table.
- `usage_hourly.project` holds the absolute cwd (`/home/funnyq/Projects/...`); macOS homes are `/Users/<name>`, Windows `C:\\Users\\<name>`.
- Q syncs `~/.claude/projects/` between two Macs (Syncthing) and not with Linux, so the two Macs' DBs overlap. The design must not assume any topology, OS, or hostname uniqueness (macOS default hostnames collide).
- Transcripts carry no hostname or machine id (checked 2026-12-19).
- `claude -p` loads the monitor mod and fires `session.start` and `session.measure` (measured with `--debug`, 2026-12-19). `--bare`, Agent SDK runs without user settings, and machines without monitor fire neither.
- A Claude session can be resumed on another Mac with the same `sessionId`, so attribution is per turn, not per session.
- The atlas server (`cockpit atlas serve`) is not a daemon; it runs while someone uses the dashboard. A remote is reachable only while its server runs.
- Baseline at `a74725a`: `cargo test`, `bunx --bun tsc --noEmit`, and the usage-dashboard contract suite are green (`tasks/_context/baseline.md`).

## Requirements

### MVP

1. **Host identity** — a UUID v4 in `<data>/host-id` (data = `~/.local/share/q-lab/token-atlas`, honouring `XDG_DATA_HOME`), created on first need; display name = config `name`, else hostname.
   - Acceptance: two calls return the same id; importing a remote whose id equals the local id fails with an error naming both.
2. **Per-request table** — schema v6 adds `usage_requests` and `session_origin` (see `_context/data-model.md`). Ingest upserts `usage_requests` alongside `usage_hourly`; rows are never pruned. The v5→v6 migration backs up with `VACUUM INTO` (`rollup.db.v5.bak`) and backfills `usage_requests` from transcripts still on disk without adding anything to `usage_hourly`.
   - Acceptance: after migration `usage_hourly` is byte-identical; every on-disk request has a row; a later larger snapshot raises the row's amounts and assigns it a new `seq`.
3. **Legacy residual** — per `(hour_ms, project, model)`: `usage_hourly − Σ usage_requests`, each field clamped at 0.
   - Acceptance: a fixture whose transcript was deleted before v6 yields a residual equal to its tokens; a fixture with all transcripts on disk yields none.
4. **Origin marks** — the monitor mod passes `sessionId` and `ts` (the handler's `Date.now()`) on stdin to `cockpit atlas measure` at each `turn.start` (payload `{sessionId, ts}` only) and `session.measure` (with the rate limits); `measure` inserts `(session_id, host_id, ts_ms)` into `session_origin`, with `ts_ms` = `ts` when it lies within 60 s of its own clock, else that clock. A payload without `rate_limits` leaves the rate-limit cache untouched.
   - Acceptance: one measure call records one mark; a payload without `sessionId` records none and still caches rate limits.
5. **Export API** — `GET /api/export[?since=<cursor>&generation=<uuid>]` on the atlas server (`_context/api-contract.md`), served on `listen.addr` only when configured, bearer token required, gzip.
   - Acceptance: missing or wrong token → 401; `since` returns only rows with `seq > since`, including an old hour ingested late; 503 while the v6 backfill is pending; no `listen` config → no socket beyond 127.0.0.1.
6. **Pull and import** — at most once per 5 minutes per remote, triggered by every `/api/stats` request before its ETag check, background, 5 s connect and 60 s total timeout per remote; writes `<data>/hosts/<host-id>.db` only, one request and one transaction per pull; the client sends its cursor and generation, and the server answers `full: true` with every row when they no longer match (rebuild, recreated DB), which the client applies by replacing the host's tables; failure keeps the cache and records the error and last-success time.
   - Acceptance: unreachable remote → cached data plus that host's old `lastSuccessMs` and its `error`; three rounds of pulls of an unchanged remote leave every table of its host DB identical (a pull-client unit test).
7. **Merge and attribution** — dedupe requests by key across local and imported DBs, max per field; attribute by the three tiers; detect sync groups by shared `session_key`; legacy residuals take per-bucket max within a group and sum across groups; projects compare home-relative (`~/...`). Display: with one known host, project names and paths are unchanged (absolute, as today); with more than one host, every project row (local included) shows its home-relative path, so one project on two machines is one row.
   - Acceptance: fixtures for one host, two synced hosts, two unsynced hosts, and a cross-host resume give the expected per-host totals; a mutual sync seeded directly by SQL (A: local `{k1,k2}` + B's host DB `{k2,k3}`; B the mirror) gives equal merged totals on both sides.
8. **Stats by host** — `/api/stats?host=<id|all>` (default `all`); payload adds `hosts[]` and `dailyByHost` only when more than one host is known. With one host every existing key is byte-identical to today.
   - Acceptance: with no config the golden contract suite passes with `golden/stats.json`, `golden/sources/` and `golden/live.json` unchanged (the rollup goldens are re-recorded once for schema v6, `meta` arrays only).
9. **Host CLI** — `cockpit atlas host list | add <url> <token> | remove <id|url> | listen <addr> | unlisten`.
   - Acceptance: contract tests cover each subcommand; `list` never prints a token; `listen` prints the token once plus the serve command and service samples.
10. **Dashboard** — device picker (hidden with one host), daily chart stacked by host, per-host last-sync and stale badge, "this machine only" labels on the session ledger and live panel. Every one of these renders only when the payload carries `hosts[]`.
    - Acceptance: with a two-host stats fixture the picker lists All plus two hosts; with one host the rendered DOM matches today.

### Later

- **Incremental legacy** — legacy residuals are re-sent whole on every pull; small at measured sizes.
- **Exporting the session ledger** — session counts stay local.
- **Codex/OpenCode origin marks** — not needed while their data is never synced between machines.

## Tech decisions

- **Stack**: Rust 2024-edition crate `packages/monitor/cockpit-rs` (axum, rusqlite, reqwest, tokio, serde_json, uuid, jiff already in Cargo.toml); TypeScript Claude Code mod `packages/monitor/hooks/register.ts`; petite-vue + Chart.js frontend committed in `packages/monitor/skills/usage-dashboard/dashboard/dist/` (no build step).
- **Storage**: `rollup.db` schema v6; imports in `<data>/hosts/<host-id>.db`; config `~/.config/q-lab/token-atlas/config.json` (honour `XDG_CONFIG_HOME`).
- **Deployment**: ships in the monitor plugin; the `cockpit` binary is fetched by the plugin's shim.
- **Visual design**: none — reuse existing controls, chart styles and Sunrise Atlas tokens.
- **Conventions**: `_context/shared.md`.

## Architecture

```
session.measure (mod) ──stdin {sessionId, ts, rate_limits}──▶ cockpit atlas measure ──▶ session_origin
transcripts ──rollup-update──▶ rollup.db: usage_hourly (unchanged) + usage_requests (v6)
remote "cockpit atlas serve" ──GET /api/export──▶ remote.rs ──▶ <data>/hosts/<id>.db
stats.rs ──▶ merge.rs (rollup.db + hosts/*.db + codex/opencode) ──▶ /api/stats?host= ──▶ dashboard
```

New Rust modules under `src/atlas/`: `host.rs` (identity, config, `host` CLI), `export.rs` (payload + handler), `remote.rs` (pull/import), `merge.rs` (dedupe, attribution, groups).

## Bucketing

- **Strategy**: by layer, cut by file ownership.
- **Why**: engine/01 and engine/02 own disjoint files and start in parallel. After them the work is a chain, because each step consumes a symbol the previous one adds (`nudge_rollup`, the export payload, `hosts/*.db`, the merged stats payload) and `mod.rs`/`server.rs`/`codex.rs` edits must not overlap.

### Buckets

- **`engine/`** — host identity, config and CLI; schema v6; merge and stats.
- **`sync/`** — export endpoint and server listen; pull/import and setup docs.
- **`mod/`** — origin marks (mod + `measure.rs`).
- **`ui/`** — dashboard frontend.
- **`review/`** — final review only.

## Task index

| Bucket | NN  | Title                    | Status | Pass line | Depends on                                     |
| ------ | --- | ------------------------ | ------ | --------- | ---------------------------------------------- |
| engine | 01  | host-identity-config-cli | todo   | > 4.0     | —                                              |
| engine | 02  | schema-v6-usage-requests | todo   | > 4.0     | —                                              |
| mod    | 01  | origin-marks             | todo   | > 4.0     | engine/01, engine/02                           |
| sync   | 01  | export-endpoint          | todo   | > 4.0     | engine/01, engine/02, mod/01                   |
| sync   | 02  | pull-import-docs         | todo   | > 4.0     | sync/01                                        |
| engine | 03  | merge-attribution-stats  | todo   | > 4.0     | engine/01, engine/02, sync/01, sync/02, mod/01 |
| ui     | 01  | device-picker            | todo   | > 4.0     | engine/03                                      |
| review | 01  | final review 🏁          | todo   | > 4.0     | ui/01                                          |

Run options: Sim Instructor engine **fable** (the Opus path with model fable), depth **Standard**. No design phase.

### Task specs

- **engine/01 host-identity-config-cli** — owns `src/atlas/host.rs` (new), `src/atlas/paths.rs`, `src/atlas/mod.rs` (`pub mod host;`, the `host` arm of `run`'s match, the `USAGE` line), `skills/usage-dashboard/contract/host.contract.test.ts` (new). Exposes `host::host_id() -> anyhow::Result<String>`, `host::display_name(&Config) -> String`, `host::load_config() -> Config`, `host::save_config(&Config)`, `host::home_relative(project: &str, home: &str) -> String` (empty home rewrites nothing; Windows separators become `/` after `~`), types `Config { name, listen: Option<Listen{addr, token}>, remotes: Vec<Remote{url, token}> }`; `paths::atlas_data_dir()`, `paths::atlas_config_path()`, `paths::hosts_dir()`. CLI `cockpit atlas host …` per api-contract (atomic `host-id` creation, `add` normalizes the url and rejects a path or query, `remove` moves the WAL sidecars, `listen` prints a live atlas server's pid with `stop it, then start the unit`, since a reused server exits 0 and the restart-on-failure units never restart it; `remove` leaves `state.json` to the refresh coordinator). `list` reads remote status from `<data>/hosts/state.json` when present (written by sync/02), else shows "never synced".
- **engine/02 schema-v6-usage-requests** — owns `src/atlas/rollup_db.rs`, `src/atlas/rollup_update.rs`. SCHEMA_VERSION 6; tables per data-model; v5→v6 migration with `VACUUM INTO` backup and a `requests_backfill_pending` meta flag; ingest upserts `usage_requests` (max per field; a new `seq` from meta `request_seq` in the same write transaction when inserted or raised); backfill replays on-disk transcripts filling `usage_requests` only; `generation` meta (UUID) set on create, by the v5→v6 migration, and anew on `--rebuild`; helpers `requests_since(conn, cursor)`, `legacy_residual(conn)`, `insert_origin_mark(conn, session_id, host_id, ts_ms)`, `origin_marks(conn)`, `generation(conn)`; each file ingests in one Immediate transaction opened before `get_ingested_file` and `parse_slice`, so the cursor and `seen_requests` are read under the write lock; every raise of `ledger_rebuild_pending` increments meta `replay_epoch`, an ingest that finds the epoch moved returns `Ingest::Raced` and stops the run, and a run clears the flag and runs `apply_legacy_fix` only when it raised the flag and the epoch still equals its own; a run that raised nothing never writes the flag. Also owns the rollup goldens v6 changes: `contract/golden.ts` (filter the random `generation` meta key), `contract/golden.contract.test.ts` (expect schema `"6"`), the re-recorded `contract/golden/rollup/*.json` and their `golden/SHA256SUMS` lines; `golden/stats.json`, `golden/sources/` and `golden/live.json` stay unchanged.
- **mod/01 origin-marks** — owns `packages/monitor/hooks/register.ts`, `packages/monitor/hooks/measure.test.ts`, `src/atlas/measure.rs`. Mod adds `sessionId` (`await $.session.id()`, read inside the handler) and `ts: Date.now()` to the `session.measure` stdin payload and adds a `turn.start` hook that runs `cockpit atlas measure` with `{sessionId, ts}` only; `measure` uses `ts` when within 60 s of its clock, else its clock; `measure.rs` exposes `pub(crate) fn nudge_rollup() -> Option<std::process::Child>` (the existing throttled detached `rollup-update` nudge; the long-running export handler reaps the child with `process_alive::reap_in_background`, as `server.rs` does for its opener) and inserts one mark via engine/02's helper using engine/01's `host_id()`, opening `rollup.db` with rusqlite directly with `SQLITE_OPEN_READ_WRITE` and no create flag, plus a `busy_timeout` (never `open_rollup_db`, which migrates), reading `meta.schema_version` first and inserting before its own nudge: a DB that is not schema v6 (or missing) gets no mark. Failures are silent (measure must never fail a turn).
- **sync/01 export-endpoint** — owns `src/atlas/export.rs` (new), `src/atlas/server.rs`, `src/atlas/mod.rs` (`pub mod export;` only), `src/atlas/codex.rs` (extract `pub(crate) fn source_from_threads(rows: &[CodexThreadRow], threads: &IndexMap<String, Thread>, walked_count: usize) -> CodexSource` out of `load`'s loop, so `load` and engine/03's merge share one aggregation, `load` output unchanged; add `pub(crate) fn thread_from_record(id: &str, record: &serde_json::Value) -> (CodexThreadRow, Thread)`, the inverse of the export `record` projection, with a round-trip unit test), `skills/usage-dashboard/contract/export.contract.test.ts` (new). Builds the payload; projects home-relative; reads Codex threads via `codex::discover_threads` + `codex::merge_archived` (rollouts through the existing `codex-sessions.db` cache, as `/api/stats` already does) and projects each to the `record` shape in api-contract (no title, no rollout path, cwd home-relative; a thread whose id contains `/` or `\`, the file-path fallback of `collect_threads`, is skipped); OpenCode hourly via `opencode::load` (reads `opencode.db`); route `/api/export` on every listener; auth, then `measure::nudge_rollup()` (child reaped in the background), then 503 while backfill is pending; payload built, serialized and gzipped in one `spawn_blocking` closure that returns the encoded bytes; `full` per api-contract; the token is re-read from config per request; a failed `listen.addr` bind logs once, keeps 127.0.0.1 and retries every 30 s; when `config.listen` is set, `serve` binds a second listener on `listen.addr` that serves `/api/export` only and requires the token; 127.0.0.1 listener also requires the token for `/api/export`.
- **sync/02 pull-import-docs** — owns `src/atlas/remote.rs` (new), `src/atlas/mod.rs` (`pub mod remote;` only), `packages/monitor/cockpit-rs/Cargo.toml` (reqwest `gzip` feature only), `skills/usage-dashboard/README.md`, `CLAUDE.md` (monitor dashboard section only). `remote::refresh(ctx)` pulls due remotes concurrently (single-flight per process, 5 min throttle, timeouts per api-contract, import in `spawn_blocking`, redirects off with any 3xx a failure), writes `hosts/<id>.db` in one transaction per pull per data-model "Imported host DB" (cursor and generation in its `meta`), writes `hosts/state.json` in the exact shape of api-contract "Pull client rules", only when its serialized content changed, and never creates it when config has no remotes; validates the reported id as a UUID; refuses a remote whose id equals the local id or is held by another url still in config; retires the old DB when a configured url reports a new id.
- **engine/03 merge-attribution-stats** — owns `src/atlas/merge.rs` (new), `src/atlas/mod.rs` (`pub mod merge;` only), `src/atlas/stats.rs`, `src/atlas/claude.rs` (only to let merge.rs build a per-host Claude `ProviderUsage` from request rows through the same aggregation `read_rollup_aggregates` uses; single-host output unchanged), `src/atlas/server.rs` (stats handler only: parse `host` (unknown → 400, not cached), start `remote::refresh` in the background before the ETag check, key the stats cache by host), and `skills/usage-dashboard/contract/multihost.contract.test.ts` (new, required: two-host fixture built from seeded `hosts/<id>.db` files only, no live pull: its `config.remotes` lists each seeded url and its seeded `state.json` sets `lastAttemptMs` to `FIXTURE_NOW_MS`, the clock the fixture pins through `TOKEN_ATLAS_NOW_MS` and the pull client reads as `ctx.now_ms`, so the refresh each request starts does nothing; an unattributed `?host=unattributed:<a>,<b>` → 200 case; unknown host → 400). A `merge.rs` unit test covers mutual sync with both sides seeded directly by SQL (A: local `{k1,k2}` + `hosts/<B>.db` `{k2,k3}`; B the mirror), merged totals equal on both sides; it calls neither the export builder nor the import step, and sync/02's three-round pull test pins non-accumulation. With `host=all` or no parameter the stats ETag stays `W/"<boot_id>-<fingerprint>"` (pinned by `http.contract.test.ts`); only an explicit non-`all` host appends `-<host>`. It does not own `codex.rs`: imported Codex threads are rebuilt with `codex::thread_from_record` and aggregated with `codex::source_from_threads(rows, threads, walked_count)` (three parameters, from sync/01). `hosts[]` order: local host first, then known remotes sorted by host id, then pseudo-hosts sorted by id. The `mod.rs` and `server.rs` edits are sequential along engine/01 → sync/01 → sync/02 → engine/03, which the dependency edges already order. `stats::fingerprint` adds the mtimes of `hosts/state.json` and the config file (not `hosts/*.db`, whose WAL writes leave the main file's mtime alone).
- **ui/01 device-picker** — owns `dashboard/dist/modules/dashboard-app.js`, `dashboard/dist/partials/dashboard/hero.html` (the picker sits beside the provider switch and range select), `dashboard/dist/partials/dashboard/trend-and-distribution.html`, `dashboard/dist/partials/dashboard/session-ledger.html`, `dashboard/dist/partials/dashboard/live.html`, `dashboard/dist/styles/controls-and-charts.css`, `dashboard/dashboard-app.test.ts` (the existing Bun test of `dashboard-app.js`).

## Cross-bucket dependencies

```
engine/01 ─┐
           ├─▶ mod/01 ─▶ sync/01 ─▶ sync/02 ─▶ engine/03 ─▶ ui/01 ─▶ review/01
engine/02 ─┘
```

## Acceptance checks a person performs

- (debrief) Linux ↔ MacBook ↔ Mac mini: run `host listen` / `host add` for real; the dashboard shows three hosts with plausible totals.
- (debrief) Start a session on the MacBook, `--resume` it on the Mac mini; each host gets its own turns.
- (debrief) Device picker, stacked chart and stale badge look right in light and dark themes.
- (debrief) Upgrade Q's real `rollup.db` to v6: run `cockpit atlas rollup-update` once before opening the dashboard; `rollup.db.v5.bak` exists and dashboard totals are unchanged.

## Eval rubric

Shared bar in `tasks/_context/rubric.md`: Correctness ×3, Test coverage ×2, Interface & readability ×1, Assumptions & docs ×1; pass > 4.0; veto Correctness < 4; data-safety veto Correctness < 5 for any task that writes `rollup.db` or `hosts/*.db`. Final review adds Leanness ×1.

## Open questions

None blocking.

## Known gaps

- Requests from `--bare`, SDK runs without user settings, or machines without monitor carry no origin mark; when their transcript is synced they show as unattributed. Totals stay correct.
- Untagged pre-v6 history of synced machines stays unattributed.
- The systemd/launchd samples run the plugin's `skills/cockpit/bin/cockpit` shim with `COCKPIT_PLUGIN_ROOT` set; the plugin root path is versioned, so re-run `host listen` and reinstall the unit after a plugin update. They restart on failure only, so an old-root service and a new-root dashboard never supersede each other in a loop.
- `session_origin` marks are never pruned and are sent whole on every pull (two marks per turn). Upgrade trigger: when a full pull of marks takes over 5 s, give `session_origin` a seq and send marks incrementally like requests.
- A changed `listen.addr` needs a server restart; a changed or removed token does not.
- `[chain]` advisories sync/01→sync/02 and sync/02→engine/03 kept split: separate test surfaces, and a merged task would carry far more than 8 acceptance criteria.
- One shared non-empty `session_key` joins two hosts into a sync group for good, so a transcript copied by hand between unsynced machines turns their pre-v6 legacy from summed into max per bucket (undercount only where both had pre-v6 usage in the same hour, project and model). A share threshold was considered and left out: no measured data to set it.
- Legacy residual max-per-bucket undercounts when two synced hosts both worked in the same hour on the same project before syncing began.
- The first dashboard load after the v6 upgrade runs the backfill inline (update_rollup on the stats path) and can pass the dashboard's 20 s timeout on a large corpus; run rollup-update first.
- engine/03 owns six files (merge.rs, mod.rs line, stats.rs, claude.rs, server.rs stats handler, multihost contract test); kept as one task because the merge and the payload it feeds are tested together.

## References

- Interview 2026-12-18/19 (this session); repo `CLAUDE.md` "Usage rollup DB".

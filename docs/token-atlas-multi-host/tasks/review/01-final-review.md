# REVIEW-01: Final review

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/data-model.md`
> - `../_context/api-contract.md`
>
> **Depends on**: ui/01
> **Status**: done
> **Final review**: true

## Goal

Token atlas merges usage from several machines end to end, from origin marks to the device picker, and a single-machine user sees byte-identical output, with every baseline suite still green.

## Files to create / modify

This review creates no file. It may edit only files this leg already changed, to fix an integration, consistency or regression defect it finds:

- `packages/monitor/cockpit-rs/src/atlas/host.rs`, `paths.rs`, `mod.rs` (modify, fix only) — host id, config, `host` CLI, `pub mod` lines
- `packages/monitor/cockpit-rs/src/atlas/rollup_db.rs`, `rollup_update.rs`, `measure.rs` (modify, fix only) — schema v6, upsert, backfill, origin marks, `nudge_rollup`
- `packages/monitor/cockpit-rs/src/atlas/export.rs`, `server.rs`, `codex.rs` (modify, fix only) — export endpoint, listeners, stats handler
- `packages/monitor/cockpit-rs/src/atlas/remote.rs`, `merge.rs`, `stats.rs`, `claude.rs`, `packages/monitor/cockpit-rs/Cargo.toml`, `packages/monitor/cockpit-rs/Cargo.lock` (modify, fix only) — pull, merge, per-host stats, reqwest `gzip` feature only (the lock file only for entries that feature pulls in)
- `packages/monitor/hooks/register.ts`, `measure.test.ts` (modify, fix only) — mod marks
- `packages/monitor/skills/usage-dashboard/contract/{host,export,multihost}.contract.test.ts` (modify, fix only)
- `packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` (modify, fix only)
- `packages/monitor/skills/usage-dashboard/dashboard/dist/` files the leg changed, `packages/monitor/skills/usage-dashboard/README.md`, `CLAUDE.md` monitor dashboard section (modify, fix only)

Never edit `packages/monitor/skills/usage-dashboard/contract/golden/stats.json`, `packages/monitor/skills/usage-dashboard/contract/golden/sources/` or `packages/monitor/skills/usage-dashboard/contract/golden/live.json`: unchanged stats goldens are the proof that one host is byte-identical. The `golden/rollup/` files, `golden/SHA256SUMS`, `golden.ts` and `golden.contract.test.ts` were re-recorded for schema v6 earlier in this leg; that diff is expected and must touch only rollup `meta` arrays.

## Implementation notes

Review the whole diff against the rules below, which are the plan's goal restated. Run every check, fix what fails in the files above, then rerun the suites. Use `git diff --name-only <baseRef> -- <paths>` and `git diff <baseRef> -- <paths>` to see the leg's changes; earlier work is already committed, so `git status` shows nothing useful.

### End-to-end flow that must compose

```
turn.start / session.measure (mod) ─stdin {sessionId, ts[, rate_limits]}─▶ cockpit atlas measure ─▶ session_origin
transcripts ─rollup-update─▶ rollup.db v6: usage_hourly (unchanged) + usage_requests (seq)
remote "cockpit atlas serve" ─GET /api/export?since&generation─▶ remote::refresh ─▶ <data>/hosts/<id>.db
stats.rs ─▶ merge.rs (rollup.db + hosts/*.db + Codex + OpenCode) ─▶ /api/stats?host= ─▶ dashboard picker
```

Trace one request key through every hop: written by ingest with a `seq`, exported with `seq > since`, imported with max per field into `hosts/<id>.db`, merged once across DBs, attributed to one host, shown under that host in the picker and in `dailyByHost`.

### Rules to check across module boundaries

- **Single host unchanged.** With no config and no `hosts/` directory, `/api/stats` carries no `hosts` and no `dailyByHost` key, every other key is byte-identical to the baseline, and the dashboard renders no picker, no stacked chart, no stale badge and no "this machine only" label.
- **Known hosts** = the local host plus each `<data>/hosts/<id>.db` whose `<id>` is a canonical UUID (8-4-4-4-12 lowercase hex). Merge, `hosts[]` and `host list` use this one rule. The `host` query parameter accepts exactly the ids in `hosts[]` (pseudo-hosts `unattributed:<ids>` included, matched as strings); anything else → 400 `{"error":"unknown host"}`, not cached.
- **No content leaves a machine.** An export carries keys, session ids, timestamps, hours, home-relative projects, model ids, token counts and Codex message/tool-call counts only. `codexThreads[].record` is exactly `{createdMs, updatedMs, cwd, model, tokensUsed, summary}`, `summary` null or exactly `{timestampMs, cwd, model, tokenUsage, tokenEvents, userMessages, toolCalls}`. Never a Codex `title`, `rollout_path`, prompt or message text, and no Codex thread whose id contains `/` or `\` (a file-path fallback id). No session ledger and no live data are exported.
- **Export only own data.** `/api/export` reads the local `rollup.db`, Codex and OpenCode sources, never `hosts/*.db`.
- **Imports never touch `rollup.db`.** Only `<data>/hosts/<id>.db` and `hosts/state.json` are written by a pull; `state.json` has one writer, the refresh coordinator, and holds `{name, url, lastAttemptMs, lastSuccessMs, lastError}` per id (url-keyed for never-reached remotes), no cursor or generation; it is rewritten only when its serialized content changed and never created while config has no remotes.
- **Export order.** Auth first (401 `{"error":"unauthorized"}`, constant-time compare, token re-read from config per request; a non-64-hex token means 401 always and no second listener), then `measure::nudge_rollup()` with its child reaped in the background, then 503 `{"error":"backfill pending"}` while `meta.requests_backfill_pending = '1'`, then the payload built, serialized and gzipped inside one `spawn_blocking` closure that returns the encoded bytes.
- **Cursor.** `cursor = meta.request_seq`; `full: true` with every row when `since` or `generation` is absent, `generation` differs, or `since > request_seq`; else rows with `seq > since`. `marks`, `codexThreads`, `opencodeHourly`, `opencodeProjects`, `legacy` are always sent whole.
- **Import.** One request, then one transaction; `full: true` clears every table first; `full: false` applies only to an existing DB opened without create whose `meta.cursor` and `meta.generation` equal what was sent; config is re-read just before the transaction and a url no longer in `remotes` is dropped; a failed request or parse writes nothing.
- **Attribution tiers** per request key, merged with max per token field: (1) skip if `session_key` is empty; else the host of the latest mark with `ts_ms <= request.ts_ms` for that session; else the host of the earliest mark with `ts_ms >= request.ts_ms`, only when the request is not older than that host's earliest mark in any session; (2) else the single host holding the key; (3) else `unattributed:<sorted host ids joined by ,>`. Non-token fields come from the owner's copy, else from the smallest host id's copy.
- **Sync groups** join hosts sharing any non-empty `session_key` (transitive). Legacy buckets take the per-field max within a group and add across groups.
- **Home-relative projects** are the merge key: leading home → `~`, `\\` → `/` after `~`, empty home rewrites nothing, and at merge other homes (`/Users/<name>/`, `/home/<name>/`, `C:\\Users\\<name>\\`) become `~/`. Display is absolute with one known host, home-relative with several.
- **Stale** is computed by the dashboard: `lastSuccessMs` null or older than 15 minutes at render time; the payload carries no clock-derived field.
- **Stats freshness.** `remote::refresh` starts before the ETag check, single-flight per process, and judges a remote due against `ctx.now_ms`; `stats::fingerprint` includes the mtimes of `hosts/state.json` and the config file. With `host=all` or no `host` parameter the ETag is today's `W/"<boot_id>-<fingerprint>"`; only an explicit non-`all` host appends `-<host>`.
- **Leanness.** Look for helpers duplicated between `export.rs`, `remote.rs` and `merge.rs` (UUID validation, home-relative rewrite, token-field structs), a second Codex aggregation beside `codex::source_from_threads`, options or config fields no requirement names, and new crates beyond reqwest's `gzip` feature. Transitive `Cargo.lock` entries pulled in by that feature are accepted.

### Known gaps to leave alone

These are recorded decisions, not defects: requests from `--bare`, SDK runs without user settings or machines without monitor carry no mark; untagged pre-v6 history of synced machines stays unattributed; service samples run the plugin's `skills/cockpit/bin/cockpit` shim under a versioned plugin root; a changed `listen.addr` needs a restart; one shared `session_key` joins a sync group for good; legacy max-per-bucket can undercount pre-sync overlap; the first dashboard load after the v6 upgrade runs the backfill inline (`update_rollup` on the stats path) and can pass the dashboard's 20 s timeout on a large corpus, so `rollup-update` is run first.

## Acceptance criteria

- [x] `git diff --name-only <baseRef> -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json packages/monitor/skills/usage-dashboard/contract/golden/sources packages/monitor/skills/usage-dashboard/contract/golden/live.json` prints nothing, `git diff -U0 <baseRef> -- packages/monitor/skills/usage-dashboard/contract/golden/rollup | rg '^[-+] ' | rg -v '"(key|value)": |^[-+]\s*[{}],?$'` prints nothing (rollup goldens changed only in `meta`), and `bun test packages/monitor/skills/usage-dashboard/contract/golden.contract.test.ts` passes (single host byte-identical).
- [x] `git diff --name-only <baseRef> -- packages/monitor/cockpit-rs/src/atlas/host.rs packages/monitor/cockpit-rs/src/atlas/export.rs packages/monitor/cockpit-rs/src/atlas/remote.rs packages/monitor/cockpit-rs/src/atlas/merge.rs packages/monitor/skills/usage-dashboard/contract/host.contract.test.ts packages/monitor/skills/usage-dashboard/contract/export.contract.test.ts packages/monitor/skills/usage-dashboard/contract/multihost.contract.test.ts` lists all seven paths.
- [x] `rg -c "^pub mod (host|export|remote|merge);" packages/monitor/cockpit-rs/src/atlas/mod.rs` prints `4`.
- [x] `rg -n "SCHEMA_VERSION: i64 = 6" packages/monitor/cockpit-rs/src/atlas/rollup_db.rs` matches.
- [x] `git diff --name-only <baseRef> -- packages/monitor/cockpit-rs/src/server/ CHANGELOG.md packages/monitor/.claude-plugin/plugin.json packages/monitor/.codex-plugin/plugin.json` prints nothing (no cockpit change, no version bump, no changelog).
- [x] The `export.contract.test.ts` payload key-set assertion for `codexThreads[].record` passes (exactly `createdMs, updatedMs, cwd, model, tokensUsed, summary`; no `title` or `rollout_path`).
- [x] The one-host, two-synced-hosts, two-unsynced-hosts and cross-host-resume scenarios give the expected per-host totals in `merge.rs` unit tests (`cargo test merge`); a `merge.rs` unit test seeds both sides of a mutual sync directly with SQL (side A: local `rollup.db` with `k1`, `k2` plus `hosts/<B>.db` with `k2`, `k3`; side B the mirror) and finds merged totals equal on both sides; the pull client's test shows three rounds of pulls of an unchanged remote leave identical tables; `multihost.contract.test.ts` passes, builds its hosts from seeded `hosts/<id>.db` files only (no live pull: `config.remotes` lists each seeded url and `state.json` sets `lastAttemptMs` to `FIXTURE_NOW_MS`, the clock the fixture pins and the pull client reads as `ctx.now_ms`), and covers the two-host payload (`hosts[]` lists both plus any pseudo-host, `dailyByHost` present), a pseudo-host `?host=unattributed:...` answering 200, and an unknown host answering 400.
- [x] (debrief) Every defect this review found is fixed in the files listed above and covered by a test that fails without the fix.
- [x] (debrief) Linux ↔ MacBook ↔ Mac mini: run `host listen` / `host add` for real; the dashboard shows three hosts, and each host's figure in the merged view equals that machine's own single-host `/api/stats` total for the same range.
- [x] (debrief) Start a session on the MacBook, `--resume` it on the Mac mini; `?host=<MacBook id>` shows only the turns run on the MacBook, `?host=<Mac mini id>` only those run on the Mac mini, and no turn of that session lands under an `unattributed:` pseudo-host.
- [x] (debrief) In both light and dark themes, check the device picker, the host chips (stale badge included), the stacked daily chart and the "This machine only" labels: each renders legibly with no overlap or clipping.
- [x] (debrief) Record the dashboard totals before upgrading the real `rollup.db` to v6; run `cockpit atlas rollup-update` once before opening the dashboard; after the upgrade `rollup.db.v5.bak` exists and every recorded total is equal.

## Verification

- [x] `cd packages/monitor/cockpit-rs && cargo test` passes.
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` succeeds, then `bun test packages/monitor/skills/usage-dashboard/contract/` passes.
- [x] `d=$(mktemp -d) && cp -R packages/monitor/.claude-plugin packages/monitor/hooks "$d" && claude plugin test "$d"; rm -rf "$d"` passes (mod marks at `turn.start` and `session.measure`).
- [x] `git diff --name-only <baseRef> -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json packages/monitor/skills/usage-dashboard/contract/golden/sources packages/monitor/skills/usage-dashboard/contract/golden/live.json` prints nothing.

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Integration < 4 is an automatic veto.

| Dimension           | Weight | 0–1 (fail)                                                                                                                             | 2–3 (below bar)                                                                              | 4–5 (pass)                                                                                                   |
| ------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Integration         | ×3     | A request key is lost or counted twice between ingest, export, import and merge                                                        | The flow composes on the happy path; a rebuild, a removed host or a pseudo-host breaks a hop | Every hop composes, including full re-pulls, removed hosts, pseudo-host filters and cross-host resume        |
| Meets the PLAN goal | ×2     | No merged view, or the single-host payload or DOM changed                                                                              | Merged totals work; per-host filtering, stacking or labels are partial                       | Merged totals counted once, picker filters every usage panel, daily chart stacks by host, one host unchanged |
| Consistency         | ×1     | Modules disagree on an id rule, a cursor rule or a payload field name                                                                  | Rules agree but helpers are duplicated or docs drift from code                               | One rule per concept, shared by every module; README and CLAUDE.md match the code                            |
| No regressions      | ×2     | A baseline suite is red or a stats golden changed                                                                                      | Suites green but a cockpit, version or changelog file changed                                | All baseline suites green, stats goldens untouched, nothing outside the plan's files changed                 |
| Leanness            | ×1     | Abstractions with one caller, config nobody sets, a new crate beyond reqwest `gzip` (its transitive `Cargo.lock` entries are accepted) | Some duplicated helpers or speculative options remain                                        | No dead code, no duplicate helper, no option without a requirement across the whole diff                     |

## Out of scope

- New features (session-ledger export, Codex/OpenCode origin marks, incremental legacy) — Deferred. Reason: recorded as later work, not part of this leg.
- Service installation (systemd, launchd) — Deferred. Reason: `host listen` prints samples only by decision.
- Release, version bump, tag or CHANGELOG entry — Deferred. Reason: no release in this plan.
- Re-scoring each module on its own — Deferred. Reason: each module's own rubric already graded it; this review judges the whole.

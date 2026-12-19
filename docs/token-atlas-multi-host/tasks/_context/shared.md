# Shared context

> All tasks reference this. Decisions here override anything inferred from the codebase.

## Project at a glance

Token atlas is the usage dashboard of the `monitor` plugin in the `q-lab-marketplace` repo. Its engine and server are Rust (`packages/monitor/cockpit-rs/src/atlas/`, run as `cockpit atlas <sub>`); its frontend is committed static files in `packages/monitor/skills/usage-dashboard/dashboard/dist/`. This plan makes it merge usage from several machines.

## Tech stack

- **Engine/server**: Rust crate `packages/monitor/cockpit-rs` — axum 0.8, tokio, rusqlite 0.40, reqwest 0.12, serde_json, uuid, jiff. Add no new crate unless the task says so (the one planned change: reqwest's `gzip` feature).
- **Mod**: TypeScript Claude Code function-hooks module `packages/monitor/hooks/register.ts` (no `Bun` global; runs commands through `$.process.run`).
- **Frontend**: petite-vue + Chart.js, vendored, no build step.
- **Tests**: Rust unit tests in each module's `#[cfg(test)] mod tests`; Bun black-box contract tests in `packages/monitor/skills/usage-dashboard/contract/` that run the release binary.

## Code style

- Follow the surrounding file's style. Run `cargo fmt` on Rust you touch (Odin's format hook also formats on save).
- TypeScript: `type` over `interface`; no runtime npm dependency.
- Write no comment by default. Keep a one-line why only for a constraint from outside the codebase (e.g. "notify drops the handler on its own thread").
- Do not handle errors the code cannot reach; do not add options or layers no requirement needs.
- Tests pin behaviour, not comments: a claim worth keeping becomes an assertion.
- Prices are per 1M tokens in USD; cost is always computed downstream from tokens, never stored.
- Model keys are namespaced `provider:model` (e.g. `claude:claude-opus-4-7`).
- Never read Claude transcript contents on the request path (`/api/stats`, `/api/export`): read `rollup.db`. Codex and OpenCode go through the existing `codex::load` (rollouts behind its `codex-sessions.db` cache) and `opencode::load` (`opencode.db`), exactly as `/api/stats` does today.

## File / directory layout

- Rust atlas modules: `packages/monitor/cockpit-rs/src/atlas/<name>.rs`, registered in `src/atlas/mod.rs` (`pub mod <name>;`, added by the task that creates the module) and, for a CLI subcommand, in the `match` in `mod.rs`'s `run` plus its `USAGE` string.
- Paths come from `src/atlas/paths.rs` (`home()`, `rollup_db_path()`, XDG-aware data dir `<XDG_DATA_HOME or ~/.local/share>/q-lab/token-atlas`). Tests override `HOME`/XDG through the existing test env helper in that file's tests.
- Contract tests: `<topic>.contract.test.ts` beside `cli.contract.test.ts`, using `launcher.ts` (`run(fixture, sub, env)`) and `fixtures.ts`.
- Dashboard: `dist/modules/dashboard-app.js` (petite-vue app, fetches `/api/stats`), `dist/partials/dashboard/*.html`, `dist/styles/*.css` (each linked from `index.html`).

## Commit & branching style

- Branch: `main` (GitHub Flow).
- Tasks do not commit. Supercruise commits each task as it lands; leave changes unstaged.
- Do not bump versions or edit `CHANGELOG.md`.

## Verification baseline

All green at `a74725a` (see `baseline.md`):

- `cd packages/monitor/cockpit-rs && cargo test`
- `bunx --bun tsc --noEmit` (must print nothing)
- `bun test packages/monitor/skills/usage-dashboard/contract/` — needs the release binary: run `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` first after any Rust change.
- The monitor mod's tests run through `claude plugin test` on a copy: `d=$(mktemp -d) && cp -R packages/monitor/.claude-plugin packages/monitor/hooks "$d" && claude plugin test "$d"; rm -rf "$d"`.
- Never start or restart the user's running `cockpit atlas serve` or cockpit daemon; tests bind their own ports.

## Decisions frozen during interview

- **Machine identity is a UUID**, not the hostname — default macOS hostnames collide; hostname is only the display default.
- **Imports never touch `rollup.db`** — they go to `<data>/hosts/<host-id>.db`, so A↔B mutual pulls cannot loop.
- **Export only own data** — a host exports rows from its own `rollup.db`, never rows it imported.
- **No topology config** — sync groups are detected from shared `session_key`s; no OS or group setting exists.
- **Single host is unchanged** — with no imported host, `/api/stats` output and the DOM are byte-identical to today.
- **No content leaves a machine** — exported rows carry keys, session ids, timestamps, hours, home-relative projects, model ids, token counts and Codex message/tool-call counts only. No prompt, title, rollout path or message text.
- **Project display** — home-relative is the merge key. With one known host, projects display exactly as today (absolute); with several, every project row shows its home-relative path.
- **Export is off by default** — no `listen` in config → no socket beyond 127.0.0.1, and `/api/export` still requires the token.
- **Pull is lazy** — triggered by every `/api/stats` request (before its ETag check), throttled to once per 5 minutes per remote, 5 s connect and 60 s total timeout, never blocks the stats response.

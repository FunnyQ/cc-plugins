# Shared context

> All tasks reference this. Decisions here override anything inferred from the codebase.

## Project at a glance

Token Atlas is the local usage dashboard of the `monitor` plugin: `cockpit atlas serve` (Rust, port 5938, binds 127.0.0.1) serves the static directory `packages/monitor/skills/usage-dashboard/dashboard/dist/` and the JSON endpoints `/api/stats`, `/api/live`, `/api/pricing/refresh`. This plan rebuilds that static directory from an empty page and adds one field to the payload. Its user is one developer checking quota burn, spend, and where tokens went.

## Tech stack

- **Frontend**: plain ES modules, petite-vue (vendored at `dist/vendor/petite-vue.es.js`), hand-written SVG. No build step, no bundler, no runtime npm dependency, no canvas, no Chart.js.
- **Tests**: Bun with TypeScript (`bun:test`). Tests live in `packages/monitor/skills/usage-dashboard/dashboard/*.test.ts` and import the `dist/modules/*.js` files directly.
- **Backend**: Rust crate `packages/monitor/cockpit-rs`, engine in `src/atlas/`.

## Code style

- Use `type`, never `interface`, in TypeScript.
- Write no comment by default. Keep a one-line why only for a constraint from outside this codebase.
- Build the smallest thing the task states. Add no option, layer, or abstraction a current requirement does not need.
- Do not handle errors the code cannot reach.
- Take every colour from a token in `dist/styles/tokens.css`. Only `tokens.css` and `shell.css` may hold a colour literal. `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are not literals and are allowed anywhere. The check for a panel sheet is `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' <sheet>` printing nothing.
- Never encode data by hue alone: every sequential ramp also changes lightness, every categorical colour pairs with a label.
- A module named `derive-*.js` or `chart-*.js` is pure: no `window`, `document`, `fetch`, `Date.now()`, or `localStorage`. Pass the clock in as a number.
- Put text into the DOM through petite-vue interpolation or `textContent`; never build HTML strings from payload values.
- Price is USD per 1M tokens. Model keys are namespaced `provider:model`, e.g. `claude:claude-opus-4-7`.

## File / directory layout

- `dist/styles/` and `dist/modules/` and `dist/partials/` are flat: no subdirectories.
- When the plan is done, `dist/fonts/` holds `archivo-latin.woff2` and `jetbrains-mono-latin.woff2` and nothing else, and `dist/assets/` is gone. The cleanup task removes the old files.
- `dist/index.html` links every stylesheet directly, in cascade order: `tokens.css`, `shell.css`, then the seven `panel-<name>.css`. Never use `@import`.
- Panel names are fixed: `pulse`, `spend`, `cache`, `allocation`, `sessions`, `rhythm`, `system`.
- A panel task touches only its own `panel-<name>.js`, `derive-<name>.js`, `panel-<name>.html`, `panel-<name>.css`, and `derive-<name>.test.ts`. It never edits `index.html`, `app.js`, `shell.*`, `tokens.css`, `store.js`, `format.js`, or a `chart-*.js`. When a panel needs a token or a store field that is missing, it reports that and stops; it does not add it.
- Scratch a command writes goes outside the repo, under `/tmp/q-lab/monitor/usage-dashboard/` in a `mktemp -d` leaf.

## Commit & branching style

- Branch: `token-atlas-redesign`, off `main`. PR target: `main`.
- Tasks do not commit. Supercruise commits each task as it lands; leave changes unstaged.
- No task bumps a version, edits `CHANGELOG.md`, or cuts a tag.

## Verification baseline

Commands every task can rely on, run from the repo root (see `baseline.md`; all green at the base commit):

- `bun test packages/monitor/skills/usage-dashboard/dashboard/`
- `bunx --bun tsc --noEmit` — whole repo against the root `tsconfig.json`; must print nothing. Never name files on its command line.
- `bun test packages/monitor/skills/usage-dashboard/contract/` — needs the binary at `packages/monitor/cockpit-rs/target/release/cockpit`. A worktree gets the binary built at the base commit; it reflects Rust edits only after `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` (minutes).
- `packages/monitor/skills/cockpit/bin/cockpit atlas serve` opens a browser on port 5938. Q runs it; sub-agents do not.

## Decisions frozen during interview

- **Data boundary** — frontend first. The only payload change is the additive `cacheSavingsUSD` field.
- **Visual world** — Sunrise Atlas is retired in full. The approved mock `docs/token-atlas-redesign/design/mock.html` ("Clipped and stamped": loose leaves on a coloured divider board, Clay palette, skeuomorphic shadows and paper grain) is the only visual authority; `_context/design.md` carries its values. The old `PRODUCT.md` and `DESIGN.md` bans on shadows and skeuomorphism no longer hold.
- **Navigation** — one board at a time. A tab rail swaps the visible panel; the URL hash holds its name.
- **Series cap** — six categorical slots plus "other"; three plus "other" in the scatter. A slot follows the model, never its rank in the current range or provider filter. A host pick loads another payload and may reassign slots.
- **Scope** — every data capability of the old dashboard stays reachable; presentation is free.
- **First screen** — burn rate and remaining quota.
- **New views** — burn-down forecast, cache efficiency with dollars saved, project × model matrix, session scatter.
- **Forecast method** — linear extrapolation of `usedPercent ÷ elapsedPercent`, plus the window's hourly token curve scaled to `usedPercent`. Label it an estimate. No quota history is stored.
- **Themes** — light and dark through `[data-theme]` on `<html>`, toggled instantly, first load from `prefers-color-scheme`, stored under `token-atlas:theme:v1`. Desktop first, usable at 420px.
- **Cutover** — in place on one branch; no second directory, no flag.
- **Human checks** — comparison with the mock and legibility on real data are `(debrief)` items. Everything else is a command.
- **Release** — out of scope.

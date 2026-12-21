# FINISH-02: Rewrite the docs

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/design.md`
> - `../_context/baseline.md`
>
> **Depends on**: finish/01
> **Blocks**: review/01
> **Status**: done

## Goal

Every document that describes Token Atlas describes the rebuilt dashboard ("Clipped and stamped", seven panels on a tab rail, hand-written SVG) and no longer describes Sunrise Atlas, Chart.js, or files that are gone.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/PRODUCT.md` (modify) — rewrite: product truth and the new design direction
- `packages/monitor/skills/usage-dashboard/DESIGN.md` (modify) — rewrite: the design system of the shipped dashboard
- `packages/monitor/skills/usage-dashboard/DESIGN.json` (modify) — rewrite: the same tokens as `DESIGN.md`, as valid JSON
- `packages/monitor/skills/usage-dashboard/SHAPE.md` (modify) — rewrite: the seven panels, controls, and states
- `packages/monitor/skills/usage-dashboard/SKILL.md` (modify) — fix the description of the frontend only
- `packages/monitor/skills/usage-dashboard/README.md` (modify) — fix the description and the file tree
- `CLAUDE.md` (modify) — the usage-dashboard lines listed below, nothing else

## Implementation notes

Read the shipped files before writing: `packages/monitor/skills/usage-dashboard/dashboard/dist/index.html`, `dist/styles/tokens.css`, `dist/partials/shell.html`, and `ls -R packages/monitor/skills/usage-dashboard/dashboard/dist`. The docs describe what is on disk. When a doc and the disk disagree, the disk wins; when this task file and the disk disagree, stop and report the difference.

Write one instruction or fact per sentence. Keep each file's existing frontmatter keys where it has frontmatter (`SKILL.md` `name` and `description` keep their meaning; change wording only where it names Chart.js or Sunrise Atlas). Never write the identifiers `installBloomTracker`, `hero-wave-drift`, `chart.umd.js`, or `fraunces-variable` in any doc, not even to say they are gone. Do not add a changelog section, a version, or a date of release to any doc.

### Facts every doc must agree on

- **Product**: Token Atlas is the local usage dashboard of the `monitor` plugin. `cockpit atlas serve` (Rust, port 5938, binds 127.0.0.1) serves `packages/monitor/skills/usage-dashboard/dashboard/dist/` and `/api/stats`, `/api/live`, `/api/pricing/refresh`. Providers: Claude Code, Codex, and OpenCode. It reads imported hosts too (`hosts`, `dailyByHost`). Its user is one developer who checks quota burn, spend, and where tokens went, on a desktop browser, several times a day.
- **First screen**: burn rate and remaining quota. Claude 5h, Claude weekly, and Codex weekly windows with a burn-down forecast, live sessions, and today's usage.
- **Visual direction**: "Clipped and stamped", Clay palette. Each panel is a coloured divider board. Data sits on off-white leaves with a punched hole, soft shadows, and paper grain. Chart lines look drawn in pencil. Desk props carry state: a rubber stamp, a sticky flag, a paper clip, metal rings. The bar in Q's words: "bold and playful", "more skeuomorphic, refined, not too much like vector art", low-chroma Morandi colour, "not like a usual dashboard". Black-with-neon is ruled out. Sunrise Atlas is retired in full: no hero wave, bloom tracker, Fraunces, sunrise ramp, background photograph, or logo image. The old bans on drop shadows and skeuomorphism no longer hold; delete them, do not restate them.
- **Navigation**: one board at a time. A tab rail of seven tabs swaps the visible panel and the board colour. The URL hash holds the panel name; an unknown hash falls back to `pulse`. There is no modal: project detail is a leaf beside the matrix. A theme or panel switch is instant, with no View Transitions cross-fade.
- **Panels**, in rail order: `pulse` (quota windows, burn-down forecast, live sessions, today), `spend` (period cost and tokens, delta, budget, trend by model or by host, anomalies), `cache` (hit rate, dollars saved by cache, token composition), `allocation` (project × model matrix, per-model cost table, project detail), `sessions` (log-scale cost scatter, ledger), `rhythm` (weekday × hour heatmap, calendar), `system` (hosts, data health, pricing).
- **Controls**: host pick, provider filter, range (`24h`, `7d`, `30d`, `90d`, `all`) with previous and next stepping, theme toggle, refresh, export (view JSON, models CSV, projects CSV).
- **Stack**: plain ES modules, petite-vue (vendored at `dist/vendor/petite-vue.es.js`), hand-written SVG. No build step, no bundler, no runtime npm dependency, no canvas, no Chart.js. `dist/vendor/` holds petite-vue only.
- **Charts**: `chart-*.js` and `derive-*.js` modules are pure functions from data to geometry, tested with `bun test`.
- **File layout** under `dist/`: `index.html`, `app.js`; `modules/` (`store.js`, `format.js`, `shell.js`, `chart-scale.js`, `chart-path.js`, `chart-axis.js`, seven `panel-<name>.js`, seven `derive-<name>.js`); `partials/` (`shell.html`, seven `panel-<name>.html`); `styles/` (`tokens.css`, `shell.css`, seven `panel-<name>.css`); `fonts/` (`archivo-latin.woff2`, `jetbrains-mono-latin.woff2`); `vendor/`. All three directories are flat. There is no `dist/assets/`.
- **Stylesheets**: `index.html` links 9 sheets directly, in cascade order: `tokens.css`, `shell.css`, then the seven panel sheets. Never `@import`: a chained import is discovered only after its parent downloads. Add a new sheet as a `<link>`.
- **Fonts**: Archivo for interface text and JetBrains Mono for numbers and code. Both are variable woff2 files, SIL OFL, self-hosted in `dist/fonts/`. No network font.
- **Theme**: light and dark through `[data-theme]` on `<html>`. Every colour token is declared twice in `dist/styles/tokens.css` (`:root` and `:root[data-theme="dark"]`). First load follows `prefers-color-scheme`; the pick is stored under `token-atlas:theme:v1`. Only `tokens.css` and `shell.css` hold a colour literal.
- **Series cap**: six categorical slots (`--s1` to `--s6`) plus "other" (`--s-other`); three plus "other" in the scatter. A slot follows the model, never its rank in the current range or provider filter. A host pick loads another payload and may reassign slots. Slots are assigned in fixed order and never cycled. `--s4` is under 3:1 contrast on the light leaf, so legends and tooltips carry identity for it.
- **Payload**: unchanged except one additive field, `cacheSavingsUSD`, on every per-model usage row. A browser that meets a payload without it treats it as 0.
- **Forecast**: linear extrapolation from one `usedPercent` sample, plus the window's hourly token curve scaled to that percentage. It is labelled an estimate. No quota history is stored.
- **Known gaps** (state these where the doc covers the panel):
  - Project rows carry no dates, so Allocation is an all-history view and does not follow the range.
  - Ledger rows carry no host, so Sessions and the 24h heatmap show the local machine only; a remote host pick shows an "unavailable for this host" leaf.
  - The all-history and daily-range heatmaps include temp-directory sessions; the 24h heatmap does not.
  - A quota reading belongs to the local machine while the burn-down curve takes its shape from the picked host's hourly tokens.

### Per file

- **`PRODUCT.md`** — name each of the seven panels in backticks (`pulse` … `system`) and say that the URL hash picks the panel; then who it is for, what it answers first, the providers and hosts it covers, the visual direction paragraph above with Q's quoted words, the anti-references (black-with-neon, the retired Sunrise Atlas, "a usual dashboard"), and the design principles: one board at a time; identity never by hue alone; every number on a leaf; props carry state, not decoration.
- **`DESIGN.md`** — the design system as shipped: colour tokens for both themes, board hues, data colours and the series cap, the sequential ramp, type scale, layout grid, leaves, elevation, controls, tab rail, tables, chart marks, desk props, states, motion, do and don't. Take every value from `dist/styles/tokens.css` and `dist/styles/shell.css`; `../_context/design.md` has the same structure and may be used as the outline. Do not name the mock's "mock only" state select or its `?demo=` parameter as product features.
- **`DESIGN.json`** — the machine-readable companion of `DESIGN.md`: name, world, colours for light and dark, board hues, series slots, ramp, typography, radius, spacing. Every hex in it also appears in `dist/styles/tokens.css`. It must parse as JSON. Remove every Sunrise Atlas key.
- **`SHAPE.md`** — the seven panels, each named in backticks, with the leaves each holds, the URL hash that picks one, the controls, and the states: loading, error, empty range, stale quota window, expired quota window, percent-only window, cockpit down (live rows inert), single host against all devices, newer-rollup alert, over budget. Say that the page fetches `/api/stats` at start, on every host pick, and every 60 seconds while the tab is visible, and filters range and provider in the browser. Say that `/api/live` is polled every 3 seconds and pauses while the tab is hidden.
- **`SKILL.md`** — replace "petite-vue + Chart.js" with "petite-vue with hand-written SVG charts". Change nothing about how the skill launches the server, its triggers, or its commands.
- **`README.md`** (the package's) — the description and the file tree, matching the file layout above ("9 sheets", no `chart.umd.js`).
- **`CLAUDE.md`** (repo root) — edit only these places, all in the monitor material:
  - Architecture tree: `PRODUCT.md            # design direction — Sunrise Atlas` → name "Clipped and stamped".
  - "Data flow" item 4: "renders with petite-vue and Chart.js" → "renders with petite-vue and hand-written SVG".
  - "Key design decisions" → **Theme**: tokens live in `styles/tokens.css`; the toggle is instant; drop the View Transitions sentence.
  - "Key design decisions" → the `index.html` bullet: 9 sheets, same reason, same rule.
  - "Key design decisions" → delete the **`.jpg` in `assets/`** bullet, the **Sunrise Bloom** bullet, and the **Hero wave** bullet. Nothing they describe exists.
  - "Key design decisions" → add one bullet for the panel structure (one store module, one module per panel, pure `derive-*` and `chart-*` modules, a panel task never edits the store) and one for the series cap.
  - "Code Conventions": "Charts use Chart.js." → "Charts are hand-written SVG."
  - Leave every other line of `CLAUDE.md` byte for byte, including the rollup, imported-hosts, live-panel, cockpit, and release sections.

## Acceptance criteria

- [x] `rg -n "installBloomTracker|hero-wave-drift|chart.umd.js|fraunces-variable" packages/monitor/skills/usage-dashboard/*.md CLAUDE.md` prints nothing.
- [x] (debrief) `rg -n "Chart\.js" packages/monitor/skills/usage-dashboard/SKILL.md packages/monitor/skills/usage-dashboard/README.md packages/monitor/skills/usage-dashboard/SHAPE.md CLAUDE.md` prints only lines that say Chart.js is not used or is gone.
- [x] (debrief) `DESIGN.json` parses as JSON, and every hex colour in `DESIGN.md` and `DESIGN.json` appears in `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/tokens.css` or `shell.css`.
- [x] (debrief) Every `dist/` path named in the seven files exists on disk.
- [x] (debrief) `DESIGN.md` states the series cap, the slot-follows-model rule, and the `--s4` contrast note; `SHAPE.md` or `PRODUCT.md` states the four known gaps.
- [x] (debrief) `CLAUDE.md` differs only in the places listed above: `git diff -- CLAUDE.md` shows no hunk outside the monitor architecture-tree line, "Data flow", "Key design decisions", and the one "Code Conventions" bullet.
- [x] (debrief) `for t in pulse spend cache allocation sessions rhythm system '#2D6CA8' '#C2572E' '#1F8A70' '#C99414' '#8A4A9A' '#D0668A' Archivo 'JetBrains Mono'; do rg -qiF -- "$t" packages/monitor/skills/usage-dashboard/DESIGN.md || echo "missing $t"; done` prints nothing: the seven tab names, the six series hex values of the light theme, and the two font names each appear in `DESIGN.md`.

## Verification

- [x] `bun test packages/monitor/skills/usage-dashboard/dashboard/` exits 0 and reports 0 fail.
- [x] `bunx --bun tsc --noEmit` exits 0 and prints nothing.
- [x] `rg -n "installBloomTracker|hero-wave-drift|chart.umd.js|fraunces-variable" packages/monitor/skills/usage-dashboard/*.md CLAUDE.md` prints nothing.
- [x] `bun -e 'JSON.parse(await Bun.file("packages/monitor/skills/usage-dashboard/DESIGN.json").text())'` exits 0.
- [x] ``for f in PRODUCT DESIGN SHAPE; do for p in pulse spend cache allocation sessions rhythm system; do rg -q "#$p\b|\`$p\`" packages/monitor/skills/usage-dashboard/$f.md || echo "$f $p"; done; rg -qi "hash" packages/monitor/skills/usage-dashboard/$f.md || echo "$f hash"; done`` prints nothing.
- [x] `git status --short -- packages/monitor/skills/usage-dashboard/PRODUCT.md packages/monitor/skills/usage-dashboard/DESIGN.md packages/monitor/skills/usage-dashboard/DESIGN.json packages/monitor/skills/usage-dashboard/SHAPE.md packages/monitor/skills/usage-dashboard/SKILL.md packages/monitor/skills/usage-dashboard/README.md CLAUDE.md` shows all seven paths as modified.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                           | 2–3 (below bar)                                                           | 4–5 (pass)                                                                                      |
| ----------------------- | ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | a doc still describes Sunrise Atlas or Chart.js as current                           | the new world is described but a path, count, or token value is wrong     | every stated path, sheet count, token value, and behaviour matches the files on disk            |
| Test coverage           | ×2     | no check was run; `DESIGN.json` does not parse                                       | the rg checks pass but paths and hex values were not checked against disk | every runnable check passes and each named path and hex was checked against `dist/`             |
| Interface & readability | ×1     | the seven docs contradict each other                                                 | consistent, but terms drift (sheet, leaf, card used for one thing)        | one term per thing across all seven files; one fact per sentence                                |
| Assumptions & docs      | ×1     | `CLAUDE.md` changed outside the listed places, or a file outside the list was edited | known gaps are missing or vague                                           | the four known gaps and the `--s4` note are stated; nothing outside the seven files was touched |

## Out of scope

- The repo root `README.md` — it names neither Sunrise Atlas nor Chart.js, so it needs no edit.
- `CHANGELOG.md`, any `plugin.json` version, and tags — Deferred. Reason: Q cuts the release after merge.
- Any file under `packages/monitor/skills/usage-dashboard/dashboard/` or `packages/monitor/skills/usage-dashboard/contract/` — the docs follow the code; a defect found in the code is reported, not fixed here.
- `packages/monitor/skills/cockpit/` docs — cockpit's dashboard is unchanged.

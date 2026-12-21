# Token Atlas Redesign

> **Status**: approved
> **Owner**: Q
> **Last updated**: 2026-12-21
> **Max parallel**: unlimited
> **Task cut**: ownership

## Overview

Rebuild the Token Atlas dashboard (`packages/monitor/skills/usage-dashboard/dashboard/dist/`) from an empty page: a new visual world chosen through impeccable, a new information hierarchy led by "how fast am I burning and how much quota is left", and hand-written SVG charts in place of Chart.js. The Rust engine keeps its payload and gains one additive field.

## Run options (approved)

- **Sim Instructor engine**: Codex
- **Review depth**: Standard (floor 2, checkpoint 5, cap 8, narrow +5)
- **Design phase**: impeccable, ending in `docs/token-atlas-redesign/design/mock.html`
- **Probed commands** (the only ones the gate dry-run runs): `bun test packages/monitor/skills/usage-dashboard/dashboard/`, `bunx --bun tsc --noEmit`, `bun test packages/monitor/skills/usage-dashboard/contract/`

## Goals

- The first screen answers burn rate and remaining quota: Claude 5h, Claude weekly, Codex weekly, live sessions, today.
- Every data capability of the current dashboard stays reachable. Presentation is free to merge, reorder, or change chart form.
- Four new views ship: quota burn-down forecast, cache efficiency with dollars saved, project × model matrix, session scatter.
- Charts are pure functions from data to SVG geometry, tested with `bun test`.
- The 89KB `dashboard-app.js` becomes one store module plus one module per panel.

## Non-goals

- No build step, no runtime npm dependency, no new vendored chart library.
- No change to any existing `/api/stats`, `/api/live`, `/api/export` field, to `rollup.db`, or to multi-host import.
- No recorded history of `usedPercent`. The forecast uses one sample.
- No `dist-next/` directory and no serve flag. One branch replaces `dist/` in place.
- No version bump, CHANGELOG entry, or tag. Q runs `/logbook:release` after merge.
- No change to cockpit's dashboard.
- Sunrise Atlas is retired: no hero wave, bloom tracker, Fraunces, sunrise ramp, background photograph, or logo image carried over.
- No modal. Project detail is a leaf beside the matrix.
- No View Transitions cross-fade. A theme or panel switch is instant.

## Context

- Today: petite-vue, Chart.js (line, bar, doughnut), 16 runtime-fetched partials, 12 stylesheets, one app module. 14 regions: hero, KPI, live, usage limits, trend, model donut, model cost table, budget, anomalies, heatmap and calendar, projects with detail modal, session ledger, data health, host switcher. Plus export, range stepping, theme toggle.
- `PRODUCT.md`, `DESIGN.md`, `DESIGN.json`, and `SHAPE.md` describe Claude + Codex only. The payload also carries OpenCode, `hosts`, `dailyByHost`, and `usageLimits`.
- Baseline at `eaa3e7b`: all three probed commands are green.
- Measured on Q's data: `hourlyUsage` holds 3,025 buckets over 360 days; `ledger` holds 101 sessions; 23 projects; 9 models; 5 hosts.
- `/api/stats` carries no unit price, so cache savings cannot be computed in the browser. Q approved an additive Rust field.
- `usageLimits` carries one `usedPercent` sample per window. Q approved linear extrapolation plus the window's hourly token shape.
- Q's answer on the data boundary: frontend first; change the payload only when a view cannot be computed from it ("if really needed, we can go for" a payload redesign).
- Q's answer on first-screen questions: burn rate and quota first; "you can suggest anything worth to build". Q accepted all four suggested views.
- Design phase, Q's words in order: the look must be "bold and playful"; black-with-neon is ruled out; then "Tabbed manual" direction "with lower-chroma colour" and "not like a usual dashboard"; then "Loose leaves, but more skeuomorphic, more refined, not too much like vector art"; then the "Clipped and stamped" card with "three colour schemes to pick from, try Morandi colours"; then scheme "C · Clay" and "one board at a time" navigation; then approval of `design/mock.html`.
- These lines supersede the old `PRODUCT.md` bans on drop shadows and skeuomorphism. `finish/02` rewrites that file.
- The dataviz palette validator sets the series cap: six categorical slots plus "other", three plus "other" in the scatter. Q's data has nine models, so three fold into "other".
- The page fetches `/api/stats` at start, on every host pick, and every 60 seconds while visible (`/api/stats?host=<id>` for a single host) and filters range and provider in the browser. `SHAPE.md` says otherwise and is stale.

## Requirements

### MVP

1. **Pulse (first screen)** — per quota window, a burn-down chart: actual cumulative curve (hourly tokens in the window, scaled to `usedPercent`), a linear forecast `usedPercent ÷ elapsedPercent` extended to `resetAt`, and the time it crosses 100% when it does. Live sessions and today's totals sit beside it.
   - Acceptance: `forecast()` returns the crossing time for a window at 60% used and 40% elapsed, and `null` at 13% used and 59% elapsed. A reading is stale when the server says so or when it is over 5 minutes old; a stale leaf still prints the used percentage, the reset time, and the capture age, and dims the curve. An expired window, and the case of no window at all, each draw an explicit state. A window with a percentage but no reset time shows the percentage and no forecast. A live row is inert while `cockpitUp` is false.
2. **Spend** — period cost and tokens, delta against the previous period, budget progress, trend by model, by host when all devices are selected, and anomalies.
   - Acceptance: a daily row without `costUSD` gets a token-proportional share of the total. The trend stacks one series per host only for all devices, all providers, cost, and a daily range. Budget progress covers the current calendar month whatever range is picked.
3. **Cache efficiency** — hit rate `cacheRead ÷ (input + cacheRead)` over time, token composition, and dollars saved from `cacheSavingsUSD`.
   - Acceptance: `hitRate()` returns 0, not NaN, when there is no input, and the hit-rate line breaks at such a day. Saved dollars equal the sum of the field over visible models.
4. **`cacheSavingsUSD` field** — every model-usage row the server prices gains `cacheSavingsUSD = cacheReadTokens × (inputRate − cacheReadRate) ÷ 1e6`, floored at 0, and 0 when the model has no finite cache-read rate.
   - Acceptance: a `cargo test` case pins the arithmetic. The golden `stats.json` is re-recorded and differs only by the new key. Every existing contract test passes unchanged.
5. **Allocation** — a project × model matrix (rows by cost, cell intensity by cost relative to the largest cell), the per-model cost table, and project detail. The matrix and project detail cover all history, because the payload dates no project row; the leaf says so.
   - Acceptance: the matrix shows at most 10 project rows and 6 model columns, plus one fold row and one fold column labelled "`<n>` more", so 23 projects × 9 models stays legible. A select in the project-detail leaf lists every project, so a folded one is still reachable. External models keep their mark. Pricing confidence stays visible.
6. **Sessions** — a scatter: x time, y cost on a log scale, colour by model (series slots 1 to 3, the rest as "other"), size by tool calls. The ledger table sits below. A point opens the session in cockpit when cockpit is up and the row's id is one cockpit accepts; otherwise the point is inert. The ledger holds the local machine's sessions only, so a remote host pick shows an "unavailable for this host" leaf.
   - Acceptance: temp-dir sessions are left out of both. A zero-cost session sits on a floor row and never produces `-Infinity`.
7. **Rhythm** — weekday × hour heatmap and the activity calendar.
   - Acceptance: the heatmap follows the picked range (`weekHourMatrix` for all history, `dailyHourCounts` for a daily range, the ledger for 24h); the calendar renders from `activityDays`, falling back to `dailyHourCounts`. Every sequential ramp varies lightness as well as hue.
8. **System** — host chips with sync age and error, data health, pricing metadata, the newer-rollup alert.
   - Acceptance: a remote unsynced for over 15 minutes reads as stale. The alert shows only when the payload carries `rollupSchemaNewer`.
9. **Shell and controls** — one board at a time: a tab rail of seven tabs swaps the visible panel and the board colour, and the URL hash holds the panel name. Light and dark themes through `[data-theme]`, provider filter, range with stepping and arrow keys, host picker, refresh, export (JSON, models CSV, projects CSV), loading, error, and empty states. Desktop first, usable at 420px.
   - Acceptance: a hash naming no panel falls back to `pulse`, at load and on every later hash change. Each panel supplies the board's debossed figure and caption. A host change during a request discards the stale response. A removed host or a 400 resets to all and refetches once. Every `var(--x)` is defined. Every `href`, `src`, `url()`, partial, and import the shell references resolves to a file; after cleanup the same holds for every file under `dist/` outside `dist/vendor/`.
10. **Cleanup and docs** — delete every replaced file and rewrite the documents that describe the dashboard.
    - Acceptance: `vendor/chart.umd.js`, the old stylesheets, partials, modules, the bloom test, and the old app test are gone. `PRODUCT.md`, `DESIGN.md`, `DESIGN.json`, `SHAPE.md`, `SKILL.md`, `README.md`, and the dashboard sections of the repo `CLAUDE.md` match the shipped page.

### Later

- **Recorded quota history** — needs storage and a schema in `measure.rs`. One sample is enough for a first forecast.
- **Chart-level drill-down and brushing** — wait until the static views prove which ones earn it.

## Tech decisions

- **Stack**: Bun and TypeScript for tests; plain ES modules, petite-vue (vendored), hand-written SVG. No build step.
- **Charts**: `modules/chart-*.js` are pure: data in, numbers and path strings out. Partials bind them with petite-vue. No canvas.
- **Derivations**: `modules/derive-*.js` are pure and hold every computed view. Each has a `*.test.ts` in `dashboard/`.
- **Backend**: one additive field in `cockpit-rs/src/atlas/stats.rs`, using rates from `pricing.rs`. Cost stays computed per request, so a price correction still applies retroactively.
- **Visual design**: the approved mock is `docs/token-atlas-redesign/design/mock.html` ("Clipped and stamped", Clay palette); `_context/design.md` inlines its values. Fonts are Archivo and JetBrains Mono (variable woff2, SIL OFL), stored at `docs/token-atlas-redesign/design/fonts/` and copied to `dist/fonts/` by `core/03`. `design/options.html` is the colour comparison Q chose from, kept for the record.
- **Cutover**: feature branch `token-atlas-redesign`, in place. Rollback is not merging, or a revert.
- **Conventions**: see `_context/shared.md`.

## Architecture

See `_context/frontend.md` for the file layout, the store contract, and the stub seam. See `_context/data-contract.md` for the payload and the new field.

```
dist/
├── index.html            links every sheet; one root placeholder
├── app.js                loads partials, mounts the root
├── vendor/petite-vue.es.js
├── fonts/archivo-latin.woff2  jetbrains-mono-latin.woff2
├── styles/tokens.css  shell.css  panel-<name>.css ×7
├── partials/shell.html   partials/panel-<name>.html ×7
└── modules/
    ├── store.js  format.js  shell.js
    ├── chart-scale.js  chart-path.js  chart-axis.js
    ├── derive-<name>.js ×7
    └── panel-<name>.js ×7
```

## Bucketing

- **Strategy**: layer, then feature.
- **Why**: the foundation lands first in three tasks; seven panels then run side by side with disjoint files.

### Buckets

- **`backend/`** — the Rust field and the re-recorded golden.
- **`core/`** — store, chart primitives, shell and tokens.
- **`panels/`** — one task per panel.
- **`finish/`** — deletion of the old files, then the documents.
- **`review/`** — the closing gate.

## Task index

Run options: Sim Instructor **Codex**, depth **Standard** (14 tasks, 5 buckets), design phase **impeccable**.

| Bucket  | NN  | Title                        | Status | Pass line | Depends on                   |
| ------- | --- | ---------------------------- | ------ | --------- | ---------------------------- |
| backend | 01  | cache-savings-field          | todo   | > 4.0     | —                            |
| core    | 01  | store-and-format             | todo   | > 4.0     | —                            |
| core    | 02  | chart-primitives             | todo   | > 4.0     | —                            |
| core    | 03  | shell-tokens-and-panel-stubs | todo   | > 4.0     | core/01                      |
| panels  | 01  | pulse                        | todo   | > 4.0     | core/02, core/03             |
| panels  | 02  | spend                        | todo   | > 4.0     | core/02, core/03             |
| panels  | 03  | cache                        | todo   | > 4.0     | core/02, core/03, backend/01 |
| panels  | 04  | allocation                   | todo   | > 4.0     | core/02, core/03             |
| panels  | 05  | sessions                     | todo   | > 4.0     | core/02, core/03             |
| panels  | 06  | rhythm                       | todo   | > 4.0     | core/02, core/03             |
| panels  | 07  | system                       | todo   | > 4.0     | core/03                      |
| finish  | 01  | remove-old-dashboard         | todo   | > 4.0     | panels/01–07                 |
| finish  | 02  | rewrite-docs                 | todo   | > 4.0     | finish/01                    |
| review  | 01  | final review 🏁              | todo   | > 4.0     | finish/02                    |

## Task specs

All dashboard paths below are relative to `packages/monitor/skills/usage-dashboard/dashboard/`. What each `Depends on` edge consumes is named in brackets.

### backend/01 cache-savings-field — Models: dev=opus/high

- Files: `packages/monitor/cockpit-rs/src/atlas/stats.rs` (modify), `packages/monitor/cockpit-rs/src/atlas/pricing.rs` (modify), `packages/monitor/skills/usage-dashboard/contract/golden/stats.json` (modify), `packages/monitor/skills/usage-dashboard/contract/golden/SHA256SUMS` (modify), `packages/monitor/skills/usage-dashboard/contract/golden.ts` (modify only if `STATS_KEYS` or a helper needs the key).
- Add `pub fn cache_savings(usage: &ModelUsage, model: &str, table: &PricingTable) -> f64` to `pricing.rs`; add `cache_savings_usd: f64` serialized as `cacheSavingsUSD` to `SerializedModelUsage` and `ModelRow` in `stats.rs`.
- Verification: `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`; `cargo test --manifest-path packages/monitor/cockpit-rs/Cargo.toml cache_savings`; `bun test packages/monitor/skills/usage-dashboard/contract/`; `bunx --bun tsc --noEmit`.

### core/01 store-and-format — Models: dev=opus/high

- Files: `dist/modules/store.js` (new), `dist/modules/format.js` (new), `store.test.ts` (new), `format.test.ts` (new).
- Ports every data behaviour of `dist/modules/dashboard-app.js` and `dashboard-utils.js` that is not drawing. Contract in `_context/frontend.md`.
- Verification: `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `bunx --bun tsc --noEmit`.

### core/02 chart-primitives

- Files: `dist/modules/chart-scale.js`, `dist/modules/chart-path.js`, `dist/modules/chart-axis.js` (all new), `chart.test.ts` (new).
- Verification: `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `bunx --bun tsc --noEmit`.

### core/03 shell-tokens-and-panel-stubs — depends on core/01 [`createStore` and `format.js` exports]

- Files: `dist/index.html` (modify), `dist/app.js` (modify), `dist/partials/shell.html` (new), `dist/styles/tokens.css` (new), `dist/styles/shell.css` (new), `dist/modules/shell.js` (new), seven stubs each of `dist/modules/panel-<name>.js`, `dist/partials/panel-<name>.html`, `dist/styles/panel-<name>.css` (new), `dist/fonts/archivo-latin.woff2` and `dist/fonts/jetbrains-mono-latin.woff2` (new, copied from `docs/token-atlas-redesign/design/fonts/`), `dist-integrity.test.ts` (new), `css-vars.test.ts` (modify: recursive globs).
- After this task the old partials, sheets, and modules are orphaned but still on disk; the old tests keep passing against them.
- Debrief: side by side with `docs/token-atlas-redesign/design/mock.html`, both themes, 1280 and 420.
- Verification: `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `bunx --bun tsc --noEmit`.

### panels/01–07 — each depends on core/03 [its three stub files, `tokens.css`, the store on the root scope]; 01–06 also on core/02 [chart modules]; 03 also on backend/01 [`cacheSavingsUSD`]

Each owns exactly: `dist/modules/panel-<name>.js` (modify), `dist/modules/derive-<name>.js` (new), `dist/partials/panel-<name>.html` (modify), `dist/styles/panel-<name>.css` (modify), `derive-<name>.test.ts` (new).

| NN  | name       | Requirement | Old behaviours to keep                                                                                                                                                                                  |
| --- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | pulse      | 1           | usage-limit windows for Claude and Codex, stale capture label, live rows bound to the store's clock and `openInCockpit` (the store owns the pause and the inert rule; the panel owns the inert styling) |
| 02  | spend      | 2           | summary deltas, budget states, previous-period trend, per-host stacking rule, anomalies (median-based)                                                                                                  |
| 03  | cache      | 3           | token composition percentages                                                                                                                                                                           |
| 04  | allocation | 5           | model cost share, external badge, pricing basis label, fallback models, project detail with provider split                                                                                              |
| 05  | sessions   | 6           | temp-dir sessions absent (the store filters them with `isTempPath`), ledger sort, show-more, cost-basis note, `n/a` for an unavailable cost                                                             |
| 06  | rhythm     | 7           | heatmap and calendar cell titles                                                                                                                                                                        |
| 07  | system     | 8           | host stale rule (15 min), sync label, chip title never null, data-health status classes, newer-rollup alert, pricing refresh                                                                            |

- Debrief on each: side by side with the mock, both themes, 1280 and 420.
- Verification on each: `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `bunx --bun tsc --noEmit`.

### finish/01 remove-old-dashboard — depends on panels/01–07 [no remaining import of the old files]

- Files (delete): `dist/modules/dashboard-app.js`, `dashboard-utils.js`, `bloom-tracker.js`, `hero-motion-settler.js`; `dist/partials/dashboard.html` and `dist/partials/dashboard/*`; `dist/styles/{activity,base,controls-and-charts,data-health,hero,live,loading,misc,overview,panels,responsive,tables-and-modal}.css`; `dist/vendor/chart.umd.js`; `dist/assets/dashboard-bg-dawn.jpg`, `dashboard-bg-dusk.jpg`, `token-atlas-logo.png`, and `dist/fonts/fraunces-variable.woff2`; `dashboard-app.test.ts`; `packages/monitor/skills/usage-dashboard/contract/bloom-selector.test.ts`; (modify) `packages/monitor/skills/usage-dashboard/contract/http.contract.test.ts`, whose "never gzipped" loop requests the deleted jpg and font; (modify) `dist-integrity.test.ts` to walk every file under `dist/` outside `dist/vendor/`; `packages/monitor/skills/usage-dashboard/scripts/.impeccable/hook.cache.json`.
- Before deleting `dashboard-app.test.ts`, confirm each of its 22 test names has a counterpart in `store.test.ts` or a `derive-*.test.ts`; list the mapping in the task report.
- Verification: `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `bun test packages/monitor/skills/usage-dashboard/contract/`; `bunx --bun tsc --noEmit`; `rg -n "chart.umd|dashboard-app|bloom" packages/monitor/skills/usage-dashboard/dashboard/dist` prints nothing.

### finish/02 rewrite-docs — depends on finish/01 [the final file list]

- Files (modify): `packages/monitor/skills/usage-dashboard/PRODUCT.md`, `DESIGN.md`, `DESIGN.json`, `SHAPE.md`, `SKILL.md`, `README.md`; repo `CLAUDE.md` (Monitor: dashboard internals — Data flow item 4, Key design decisions: theme, `index.html` sheet count, Sunrise Bloom, Hero wave, `.jpg` rule; the architecture tree line for usage-dashboard).
- Verification: `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `rg -n "installBloomTracker|hero-wave-drift|chart.umd.js|fraunces-variable" packages/monitor/skills/usage-dashboard/*.md` prints nothing (the docs may still say that Sunrise Atlas and Chart.js are gone).

### review/01 final review — Final review: true; depends on finish/02

- Rubric: Integration ×3, Meets the goal ×3, Consistency ×2, No regressions ×2, Leanness ×1; pass > 4.0; Integration < 4 veto.
- Verification: `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`; `bun test packages/monitor/skills/usage-dashboard/dashboard/`; `bun test packages/monitor/skills/usage-dashboard/contract/`; `bunx --bun tsc --noEmit`; `git diff --name-only <baseRef> -- packages/monitor/skills/usage-dashboard/dashboard/dist` lists the new files and the deletions.
- Debrief: legibility of burn-down, matrix, and scatter on Q's real `rollup.db` through `packages/monitor/skills/cockpit/bin/cockpit atlas serve`.

## Cross-bucket dependencies

```
core/01 ─→ core/03 ─┐
core/02 ────────────┼─→ panels/01,02,04,05,06 ─┐
backend/01 ─────────┴─→ panels/03 ─────────────┼─→ finish/01 → finish/02 → review/01
                core/03 ─→ panels/07 ──────────┘
```

## Open questions

1. **Golden re-record procedure** — no reference implementation remains: regenerating means writing Rust output over the golden files and reviewing that diff by hand. `backend/01` does that for `stats.json` and updates `SHA256SUMS`.

## Known gaps

- Project rows carry no dates, so Allocation cannot follow the range. It is an all-history view.
- Ledger rows carry no host. Sessions and the 24h heatmap show the local machine only.
- The all-history and daily-range heatmaps include temp-directory sessions; the 24h heatmap does not, because only the ledger can be filtered.

- The contract suite in a frontend task's worktree runs against the binary built at the base commit. `backend/01`, `core/03`, `finish/01`, and `review/01` rebuild it before they run the contract suite.
- The geometry of a chart is tested; whether it reads well is a `(debrief)` check.
- A quota reading belongs to the local machine; the burn-down curve takes its shape from the picked host's hourly tokens. With a remote host picked the shape is an estimate, and the panel says so.
- The mock omits the `24h` range button and draws one synthetic data set. `_context/design.md` says to build `24h`.
- `--s4` is under 3:1 contrast on the light leaf. Legends and tooltips carry identity for it.
- `cargo build` and `cargo test` were not probed, so the gate dry-run skips them.

## References

- `packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` — the old behaviour tests that `core/01` and the panels port; `_context/data-contract.md` numbers the behaviours, which do not map one-to-one onto test names
- `_context/baseline.md` — baseline at `eaa3e7b`

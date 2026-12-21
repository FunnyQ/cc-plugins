# Token Atlas redesign: final review

Base: `0ae9138f39c3de6b4b04f941721968e3e8d9eeb7`. Ran from the review/01 worktree: `cargo build --release` passed, `bun test packages/monitor/skills/usage-dashboard/dashboard/` passed (116), `env -u COCKPIT_BIN bun test packages/monitor/skills/usage-dashboard/contract/` passed (131), and `bunx --bun tsc --noEmit` printed nothing.

## Checklist

- PASS 1 Pulse: forecast crossing at 60%/40% and none at 13%/59%, expiry before stale, all four window states, inert live row (`dashboard/derive-pulse.test.ts`, `dist/modules/derive-pulse.js`, `dist/partials/panel-pulse.html`)
- PASS 2 Spend: `costUSD` is filled on every daily row with a token-proportional share, the host-stacked trend shows only for all/all/cost/daily, and the budget covers the calendar month (`dashboard/store.test.ts`, `dashboard/derive-spend.test.ts`)
- PASS 3 Cache efficiency: `hitRate` returns 0 on a zero denominator, the series breaks on a null rate, and `byModel.cacheSavingsUSD` is summed per range and provider (`dashboard/derive-cache.test.ts`, `dashboard/store.test.ts`)
- PASS 4 `cacheSavingsUSD`: the cargo test in `cockpit-rs/src/atlas/pricing.rs` pins the arithmetic; the golden `contract/golden/stats.json` diff against base holds only `cacheSavingsUSD` lines
- PASS 5 Allocation: 10×6 matrix plus fold row and column, model table, and project-detail leaf with a select, with no modal (`dashboard/derive-allocation.test.ts`, `dist/partials/panel-allocation.html`)
- PASS 6 Sessions: log-scale scatter with a floor row and no `-Infinity`, `n/a` rows left out, temp paths excluded, `canOpenLedgerRow` gating (`dashboard/derive-sessions.test.ts`, `dashboard/store.test.ts`)
- PASS 7 Rhythm: the heatmap source follows the range (`weekHourMatrix` / `dailyHourCounts` / ledger), and the ramps change lightness (`dashboard/derive-rhythm.test.ts`, `dist/styles/tokens.css`)
- PASS 8 System: 15-minute stale rule, sync labels, health, pricing refresh, and the newer-rollup alert only with `rollupSchemaNewer` (`dashboard/derive-system.test.ts`)
- PASS 9 Shell and controls: tabs and hash with an unknown hash falling back to `pulse`, theme, filters, ranges and stepping, host reset on 400, stale responses discarded, exports, and the empty leaf only on spend/cache/rhythm (`dashboard/dist-integrity.test.ts`, `dashboard/store.test.ts`)
- PASS 10 Cleanup and docs: every "Gone" path is absent, and the docs carry no old-page terms (`rg` checks under Verification; `packages/monitor/skills/usage-dashboard/*.md`)
- PASS Reactivity: `app.js` wraps the store and each panel in `reactive()`, `#app` carries `v-scope`, and no panel partial does (`dashboard/dist-integrity.test.ts`)
- PASS Ownership: panel sheets hold no colour literal, and only `tokens.css` and `shell.css` define shared classes (`dashboard/css-vars.test.ts`, colour `rg` checks)
- PASS Purity: no `derive-*.js` or `chart-*.js` touches window, document, fetch, `Date.now()` or `localStorage` (`dashboard/chart.test.ts`, `dashboard/derive-*.test.ts`)
- PASS Series colour: six slots plus "other", keyed on the model across filters (`store.modelSlots` in `dist/modules/store.js`, `dashboard/store.test.ts`)
- PASS Non-goals held: no build step, no npm runtime dependency, only `petite-vue.es.js` vendored, no canvas, no `dist-next/`, no version bump, rollup and export untouched (`dist/vendor/`, `git diff --stat`)
- PASS Leanness: the one-caller factory map in `app.js`, the `PANELS` copy in `store.js`, the duplicated ledger filter in `hasWindow`, and the unused constants were removed (`dist/app.js`, `dist/modules/store.js`, `dist/modules/derive-system.js`)

## Defects

- FIXED 5 The project list under a provider filter kept projects with no activity for that provider, and the provider split showed every provider (Codex at 187% of a Claude-only cost). Now filtered on activity and scoped to the picked provider (`store.test.ts`, "a provider pick hides projects it never touched…").
- FIXED 9 `app.js` read `localStorage` outside any guard, so blocked storage stopped the mount. It now falls back to `null`, which the store's guarded reads already tolerate (`dist-integrity.test.ts`, "app boot survives blocked storage").
- FIXED 2 An anomaly could report the tokens metric when only cost passed its threshold (`derive-spend.test.ts`, "an anomaly reports only a metric that passed its own threshold").
- FIXED 7 The calendar counted `messages` instead of `interactions` (`derive-rhythm.test.ts`, "the calendar counts interactions…").
- FIXED 6 A `mixed` ledger model was labelled Claude. `modelLabel` now takes the row's provider (`format.test.ts`, "a mixed-model session takes its provider from the row").
- FIXED 2 Host series were keyed in payload order but coloured in picker order (local first), so a host could paint as "other". Both now use `store.hostOptions` (`derive-spend.test.ts`, "host series follow the picker's local-first order…").
- FIXED 8 The System board figure could exceed four characters past 9,999 hosts. It now uses `formatFigure` (`derive-system.test.ts`).
- FIXED 9 The payload is frozen on assignment, so petite-vue no longer deep-proxies thousands of rows (`store.test.ts` asserts `Object.isFrozen(s.stats)`). `previousLine` now reads `trend` instead of redrawing the whole chart.
- OPEN 2 Daily ranges slice the last N payload rows. `build_daily()` emits sparse dates, so `7d` can span months. Fixing it needs calendar-based bounds and zero-filled days across `sliceDays`, `bounds` and `hasWindow`, which is not a small, local fix.
- OPEN 2 With a provider picked, stepping back stops at the first empty period, even when older activity exists for that provider. This needs a navigation redesign together with the sparse-date fix above.
- OPEN 9 The empty-range leaf keys on `summary.tokens === 0`, so a range with interactions but no token accounting reads "No usage". This needs per-panel empty predicates.
- OPEN 9 Store getters recompute on every read and are re-read by every hidden panel each 1 Hz tick. A memo keyed on store state would conflict with `store.test.ts`, which mutates `stats.daily` in place and expects `byModel` to follow.
- FIXED 9 Browser startup called native timers with an invalid receiver. The shell now uses the global receiver by default (`dist-integrity.test.ts`).
- FIXED 9 The bundled petite-vue threw while proxying model slots. The derived Map now stays outside the proxy (`store.test.ts`).
- FIXED 9 Nested loops in Allocation, Sessions and Rhythm lost their parent element during mounting. Layout-neutral groups now provide a parent for insertion (`panel-allocation.html`, `panel-sessions.html`, `panel-rhythm.html`).
- FIXED 9 Switching providers left pending bindings reading removed model columns and missing period comparisons. Allocation now prepares tooltip text with its matrix, and Spend binds only available comparisons. Verified by switching providers on port 5999 with Allocation visible and hidden.
- FIXED 9 Pulse kept reading a removed forecast endpoint when quota data went stale. The marker now binds to a local endpoint only while one exists.

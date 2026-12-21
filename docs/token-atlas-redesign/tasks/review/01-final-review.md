# REVIEW-01: Final review

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/design.md`
> - `../_context/baseline.md`
>
> **Depends on**: finish/02
> **Status**: todo
> **Final review**: true

## Goal

The rebuilt Token Atlas dashboard is confirmed to work as one page: every panel composes with the shell and the store, every requirement below holds, nothing the old page could show is lost, and the three baseline commands are green.

## Files to create / modify

- `docs/token-atlas-redesign/review-notes.md` (new) — the review report: a checklist with one line per requirement and per cross-cutting check below, each starting with `- PASS` or `- FAIL` followed by the evidence (a file path or test name), then every defect found and what was done about it, each defect on a line starting with `- OPEN` or `- FIXED`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/**` (modify, only to fix a defect this review finds) — the shipped page.
- `packages/monitor/skills/usage-dashboard/dashboard/*.test.ts` (modify, only to add a test for a defect this review fixes).
- `packages/monitor/skills/usage-dashboard/*.md`, `packages/monitor/skills/usage-dashboard/DESIGN.json`, `CLAUDE.md` (modify, only where a document contradicts the shipped page).

## Implementation notes

This task reviews the whole change. It does not re-score single pieces of work. Fix a defect only when the fix is small and local; write every other defect into the report as open. The colour-literal checks treat `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens as allowed. The report's checklist holds exactly 16 lines (ten requirements, six cross-cutting checks), each starting with `- PASS` or `- FAIL` and naming a file or test as evidence. Any other defect line starts with `- OPEN` or `- FIXED`, so it does not change the count of 16. Never commit. Never bump a version, edit `CHANGELOG.md`, or cut a tag.

### What was built

The static directory `packages/monitor/skills/usage-dashboard/dashboard/dist/` was rebuilt from an empty page, and the Rust engine gained one additive field. The expected end state:

```
dist/
├── index.html            links tokens.css, shell.css, then seven panel sheets; no @import
├── app.js                loads partials, wraps the store in reactive(), mounts #app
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

Panel names: `pulse`, `spend`, `cache`, `allocation`, `sessions`, `rhythm`, `system`.

Gone: `dist/modules/dashboard-app.js`, `dashboard-utils.js`, `bloom-tracker.js`, `hero-motion-settler.js`; `dist/partials/dashboard.html` and `dist/partials/dashboard/`; the twelve old sheets (`activity`, `base`, `controls-and-charts`, `data-health`, `hero`, `live`, `loading`, `misc`, `overview`, `panels`, `responsive`, `tables-and-modal`); `dist/vendor/chart.umd.js`; `dist/assets/`; `dist/fonts/fraunces-variable.woff2`; `dashboard/dashboard-app.test.ts`; `packages/monitor/skills/usage-dashboard/contract/bloom-selector.test.ts`.

### Requirement checklist

Check each one against the code and the tests, and record the result in the report.

1. **Pulse** — per quota window (Claude 5h, Claude weekly, Codex weekly) a burn-down chart: the cumulative curve scaled to `usedPercent`, a linear forecast to `resetAt`, and the crossing time when the forecast passes 100%. Live sessions and today's totals sit beside it. `forecast()` gives a crossing time at 60% used and 40% elapsed, and no crossing at 13% used and 59% elapsed. Expiry is judged against the real clock before the stale rule. Stale, expired, percent-only, and missing windows each draw their own state. A live row is inert while `cockpitUp` is false.
2. **Spend** — period cost and tokens, delta against the previous period, budget progress, trend by model, anomalies. The store fills `costUSD` on every daily row; a row the payload left without one gets a token-proportional share. The trend stacks one series per host only for all devices, all providers, cost mode, and a daily range. Budget progress covers the current calendar month whatever range is picked.
3. **Cache efficiency** — hit rate `cacheRead ÷ (input + cacheRead)` over time (`hitRate()` returns 0, never NaN, when the denominator is 0, and the series line breaks at a day with no input), token composition, and dollars saved as the sum of `cacheSavingsUSD` over visible models; `byModel` carries `cacheSavingsUSD`, summed from its source rows, also when rebuilt for a range or provider.
4. **`cacheSavingsUSD`** — every priced model-usage row carries `cacheReadTokens × (inputRate − cacheReadRate) ÷ 1e6`, floored at 0, and 0 without a finite cache-read rate. A `cargo test` case pins the arithmetic. The golden `stats.json` differs from the base commit only by the new key. No existing payload field changed name, order, or value.
5. **Allocation** — a project × model matrix of 10 rows and 6 columns plus one fold row and one fold column, labelled "`<n>` more"; the per-model cost table; project detail as a leaf with a select listing every project. No modal. The leaf says the view covers all history. External models keep their mark and pricing confidence stays visible.
6. **Sessions** — a scatter (x time, y cost on a log scale, colour by series slots 1 to 3 plus "other", size by tool calls) above the ledger table. Temp-directory sessions appear in neither. A zero-cost session sits on the floor and never yields `-Infinity`. A row with an unavailable cost prints `n/a` and is left out of the scatter. A point opens cockpit only when `canOpenLedgerRow(row)` holds. A remote host pick shows an "unavailable for this host" leaf.
7. **Rhythm** — weekday × hour heatmap and activity calendar. The heatmap follows the range: `weekHourMatrix` (7 rows by `Date#getDay()`, 24 hours each) for all history, `dailyHourCounts` for a daily range, the ledger for 24h. Every sequential ramp changes lightness as well as hue.
8. **System** — host chips with sync age and error, data health, pricing metadata, pricing refresh. A remote unsynced for over 15 minutes reads as stale. The newer-rollup alert shows only when the payload carries `dataHealth.rollupSchemaNewer`.
9. **Shell and controls** — one board at a time: seven tabs swap the visible panel and the board colour, and the URL hash holds the panel name; an unknown hash falls back to `pulse`, at load and on hash change. Light and dark through `[data-theme]`, switched instantly. Provider filter, range (`24h`, `7d`, `30d`, `90d`, `all`) with stepping and arrow keys, host picker, refresh, export (JSON, models CSV, projects CSV), loading, error, and empty states; the empty-range leaf replaces only spend, cache, and rhythm. `stats` is null during a host switch, so no view or export shows one host's data under another's name. A host change during a request discards the stale response. A removed host or a 400 resets to all and refetches once. Usable at 420px wide.
10. **Cleanup and docs** — every file in the "Gone" list is absent. `packages/monitor/skills/usage-dashboard/PRODUCT.md`, `DESIGN.md`, `DESIGN.json`, `SHAPE.md`, `SKILL.md`, `README.md`, and the dashboard sections of the repo `CLAUDE.md` describe the shipped page.

### Cross-cutting checks

- **Reactivity**: every panel factory and `createRoot` receives the `reactive()` proxy of the store, never the raw object; `#app` carries `v-scope`; no panel partial carries `v-scope`.
- **Ownership**: no panel module, partial, or sheet redefines a shared class from `shell.css`; no panel sheet holds a colour literal; only `tokens.css` and `shell.css` do.
- **Purity**: no `derive-*.js` or `chart-*.js` touches `window`, `document`, `fetch`, `Date.now()`, or `localStorage`.
- **Series colour**: at most six categorical slots plus "other"; a slot follows the model across range and provider filters.
- **Non-goals held**: no build step, no runtime npm dependency, no new vendored chart library, no canvas, no `dist-next/`, no version bump, no change to cockpit's own dashboard, no change to `rollup.db` or `/api/export`.
- **Leanness**: look across the whole diff for an abstraction with one caller, an option nobody sets, or a hand-rolled copy of something the platform already gives.

### Known gaps, accepted (do not file these as defects)

- Project rows carry no dates, so Allocation is an all-history view.
- Ledger rows carry no host, so Sessions and the 24h heatmap show the local machine only.
- The all-history and daily-range heatmaps include temp-directory sessions; the 24h heatmap does not.
- With a remote host picked, the burn-down curve's shape is an estimate, and the panel says so.
- `--s4` is under 3:1 contrast on the light leaf; legends and tooltips carry identity for it.
- The mock draws no `24h` range button; the shipped page has one.

## Acceptance criteria

- [ ] The report at `docs/token-atlas-redesign/review-notes.md` holds one PASS or FAIL line with evidence (a file path or test name) for each of the ten requirements and each cross-cutting check.
- [ ] No requirement line in `docs/token-atlas-redesign/review-notes.md` reads FAIL; a defect that was found is either fixed with a test or listed there as open with its reason.
- [ ] Every file in the "Gone" list is absent, and `packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/` holds exactly `archivo-latin.woff2` and `jetbrains-mono-latin.woff2`.
- [ ] `dist/index.html` links exactly nine sheets in the order `tokens.css`, `shell.css`, then the seven panel sheets, and no sheet uses `@import`.
- [ ] No panel partial contains `v-scope`, and no `dist/styles/panel-*.css` contains a hex, `rgb(`, or `oklch(` colour literal.
- [ ] The golden `packages/monitor/skills/usage-dashboard/contract/golden/stats.json` differs from the base commit only by added `cacheSavingsUSD` keys.
- [ ] (debrief) Open `docs/token-atlas-redesign/design/mock.html` beside the shipped page, in light and dark, at 1280 and 420 wide, and confirm all seven panels match the mock's leaves, board colours, tab rail, and props.
- [ ] (debrief) Legibility on real data. Q runs this, start to finish; an agent never starts or stops the server. From the repo root, after the release build: `COCKPIT_HOME=$(mktemp -d) COCKPIT_PLUGIN_ROOT=$PWD/packages/monitor COCKPIT_BIN=$PWD/packages/monitor/cockpit-rs/target/release/cockpit packages/monitor/skills/cockpit/bin/cockpit atlas serve --port 5999 --no-open`. The fresh `COCKPIT_HOME` holds the server's discovery file, so this neither reuses nor supersedes a Token Atlas that is already running; usage data still comes from the real rollup. Confirm `curl -s http://127.0.0.1:5999/api/stats | rg -c cacheSavingsUSD` prints a number above 0, open `http://127.0.0.1:5999`, and check that the burn-down, the project × model matrix, and the session scatter are legible in both themes. Stop the server with Ctrl-C.

## Verification

- [ ] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` exits 0.
- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes.
- [ ] After the cargo build, `env -u COCKPIT_BIN bun test packages/monitor/skills/usage-dashboard/contract/` passes, so the suite uses the binary built here.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `git diff --name-only <baseRef> -- packages/monitor/skills/usage-dashboard/dashboard/dist` lists, among its output, `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/store.js`, `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/shell.js`, `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/tokens.css` and `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-app.js`.
- [ ] `rg -c '^- (PASS|FAIL)' docs/token-atlas-redesign/review-notes.md` prints `16`, one line for each of the ten requirements and the six cross-cutting checks.
- [ ] `rg -n '^- FAIL' docs/token-atlas-redesign/review-notes.md` prints nothing.
- [ ] `rg -n '^- OPEN' docs/token-atlas-redesign/review-notes.md` prints each open defect, if any; the final reply must repeat that output, and each `- OPEN` line names its requirement number.
- [ ] `rg -n "chart.umd|dashboard-app|bloom" packages/monitor/skills/usage-dashboard/dashboard/dist` prints nothing.
- [ ] `rg -n "v-scope" packages/monitor/skills/usage-dashboard/dashboard/dist/partials --glob 'panel-*.html'` prints nothing.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles --glob 'panel-*.css'` prints nothing.
- [ ] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials --glob 'panel-*.html'` prints nothing.
- [ ] `git diff <baseRef> -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json | rg '^[-+][^-+]' | rg -v cacheSavingsUSD` prints nothing.
- [ ] `rg -o 'styles/[a-z-]+\.css' packages/monitor/skills/usage-dashboard/dashboard/dist/index.html` prints exactly `styles/tokens.css`, `styles/shell.css`, then `styles/panel-pulse.css`, `panel-spend`, `panel-cache`, `panel-allocation`, `panel-sessions`, `panel-rhythm`, `panel-system` (each with `.css`), in that order, one per line.
- [ ] `ls packages/monitor/skills/usage-dashboard/dashboard/dist/fonts` prints exactly `archivo-latin.woff2` and `jetbrains-mono-latin.woff2`.
- [ ] `test ! -e packages/monitor/skills/usage-dashboard/dashboard/dist/vendor/chart.umd.js` exits 0.
- [ ] `ls packages/monitor/skills/usage-dashboard/dashboard/dist/vendor` prints exactly `petite-vue.es.js`.
- [ ] `rg -n "installBloomTracker|hero-wave-drift|chart.umd.js|fraunces-variable" packages/monitor/skills/usage-dashboard/*.md` prints nothing.
- [ ] (debrief) Both debrief checks under Acceptance criteria are done and their outcome is recorded.

## Eval rubric

> Scale: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Integration < 4 is an automatic veto.

| Dimension      | Weight | 0–1 (fail)                                                                 | 2–3 (below bar)                                                            | 4–5 (pass)                                                                                        |
| -------------- | ------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Integration    | ×3     | The page does not mount, or a panel reads a store field that is absent     | Panels render alone, but a shared class, the hash, or reactivity breaks    | All seven panels work through one reactive store and one shell; every reference resolves          |
| Meets the goal | ×3     | The first screen does not answer burn rate and quota, or a view is missing | All views exist, but a requirement's acceptance line fails                 | All ten requirements hold with evidence; every old data capability is still reachable             |
| Consistency    | ×2     | Panels invent their own colours, classes, or formats                       | Mostly shared, with a few local copies of a shell class or a format helper | One token source, one set of shared classes, one formatter; docs match the shipped page           |
| No regressions | ×2     | A baseline command is red, or an existing payload field changed            | Commands are green, but a kept behaviour of the old page has no test       | All three baseline commands green; the golden differs only by the new key; kept behaviours tested |
| Leanness       | ×1     | Layers or options with no current caller across the diff                   | A few one-use indirections or hand-rolled platform features                | Each module earns its place; nothing is configurable that nobody configures                       |

## Out of scope

- Releasing — Deferred. Reason: the owner cuts the release after merge; no version, changelog, or tag change here.
- Recorded quota history and chart drill-down — Deferred. Reason: later work, not part of this rebuild.
- Rewriting a panel that works but could be nicer — Deferred. Reason: this gate checks integration and the goal, not taste.

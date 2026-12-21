# PANELS-02: Spend panel

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/design.md`
> - `../_context/baseline.md`
>
> **Depends on**: core/02, core/03
> **Blocks**: finish/01
> **Status**: todo

## Goal

The Spend board shows the picked period's cost and tokens, the change against the previous period, month-to-date budget progress, the cost trend by model or by host, and the unusual days.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-spend.js` (new) — pure derivations for the panel.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-spend.test.ts` (new) — `bun:test` suite for every export of `derive-spend.js`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-spend.js` (modify) — replace the stub with the real panel object.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-spend.html` (modify) — replace the empty section with the four leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-spend.css` (modify) — layout rules the shared classes do not cover.

Edit no other file. The store, `format.js`, the chart modules, `shell.*`, `tokens.css`, `index.html` and `app.js` already exist and are read-only here. When a store getter, a format function, a chart export, a shared class, or a token named below is missing, stop and report which one; do not add it and do not work around it.

## Implementation notes

Write `derive-spend.test.ts` first, then the module.

### What already exists

- The stub `dist/modules/panel-spend.js` exports `SpendPanel(store)` returning `{ figure: "", caption: "" }`. `app.js` already calls `reactive(SpendPanel(store))` and puts the result on the root scope as `spend`. Keep the export name and the single `store` parameter.
- The stub partial is `<section class="panel panel-spend"></section>`. Keep that root element and add no `v-scope`: the vendored petite-vue copies a child scope's properties, so state changed through one would not reach the shell. Every expression names the root scope: `spend.trend`, `store.window.label`.
- `.panel` is `display: contents`, so each `.leaf` you write is a direct grid item of the 12-column board.

### Store inputs (read only, already filtered by host, range, offset and provider)

- `store.window` → `{ fromMs, toMs, label, isHourly }`.
- `store.daily` → `Daily[]`; empty in the 24h range. `store.hourly` → `Hourly[]`.
- `store.summary` → `Summary`; `store.previous` → `{ daily, hourly, summary, … } | null` for the window before.
- `store.monthDaily` → provider-filtered daily rows of the current calendar month through today, whatever range is picked.
- `store.modelSlots` (Map of model key → slot 1–6), `store.slotOf(modelKey)` (0 for an unslotted model), `store.seriesColor(slot)` (`"var(--s1)"` … `"var(--s6)"`, `"var(--s-other)"` for 0), `store.hostSlot(hostId)` (1–6, then 0).
- `store.hostKey`, `store.providerKey`, `store.rangeKey`, `store.nowTick`.
- Unfiltered fields come from `store.stats`: `budget` (`{ monthlyBudgetUSD: number | null, source, loaded, error }`), `dailyByHost` (`Record<YYYY-MM-DD, Record<hostId, number>>`, cost), `hosts` (`{ id, name, local, lastSuccessMs, error }[]`).
- Never re-filter `store.stats.daily` by range or provider in this panel.
- `store.stats` is `null` before the first response and during a host switch, and a hidden panel still evaluates its bindings. The panel reads the payload only through store getters or as `store.stats?.x ?? <default>`, so `figure`, `caption` and every getter below return an empty value on a store that has not loaded, and none throws.

```ts
type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  reasoningTokens: number;
  costUSD: number;
  cacheSavingsUSD: number;
  provider: string;
  isExternal: boolean;
};
type Daily = {
  date: string;
  messages: number;
  sessions: number;
  toolCalls: number;
  tokens: number;
  tokensByModel: Record<string, number>;
  usageByModel: Record<string, ModelUsage>;
  costUSD?: number;
};
type Hourly = {
  timestampMs: number;
  date: string;
  tokens: number;
  costUSD: number;
  tokensByModel: Record<string, number>;
  usageByModel: Record<string, ModelUsage>;
};
```

### `derive-spend.js` (pure: no `window.location`, `window.document`, `window.setTimeout`, `window.addEventListener`, `document.`, `fetch(`, `Date.now()`, `localStorage`; the clock arrives as a number)

```js
export function summarize(daily)              // → { costUSD, tokens, rows }
export function delta(current, previous)      // → { sign: "up" | "down" | "flat", pct } | null
export function budgetView(budget, monthDaily, nowMs)
export function trendSeries(rows, mode, slotKeys) // mode: "cost" | "tokens"
export function hostSeries(dailyByHost, hosts, days)
export function anomalies(daily)
export function headline(summary, change, windowLabel) // → { figure, caption }
```

- **`summarize`** — sums `costUSD` and `tokens` over the rows it is given and returns them with those rows as `rows`. The store has already filled `costUSD` on every `store.daily` and `store.monthDaily` row, and `store.hourly` rows carry it in the payload, so the function apportions nothing; a non-finite `costUSD` or `tokens` counts as 0, and an empty list gives zeros. Example: rows `[{tokens: 300, costUSD: 6}, {tokens: 100, costUSD: 2}]` give `costUSD` 8 and `tokens` 400. In the 24h range the panel passes `store.hourly`, which has the same fields with an hour for a date.
- **`delta`** — `null` when `previous` is not a finite number above 0. Otherwise `pct = |current − previous| ÷ previous × 100` and exactly one `sign`: `"up"` when current is larger, `"down"` when smaller, `"flat"` when equal.
- **`budgetView`** → `{ configured, error, source, monthlyBudgetUSD, monthToDateUSD, projectedUSD, remainingUSD, usedPct, projectedPct, state }`.
  - `configured` is `budget?.loaded === true && typeof budget.monthlyBudgetUSD === "number"`.
  - `monthToDateUSD` = Σ `costUSD ?? 0` of `monthDaily`.
  - `projectedUSD` = `monthToDateUSD ÷ max(1, day of month of nowMs) × days in that month`, in local time.
  - `usedPct` and `projectedPct` are against `monthlyBudgetUSD`, and 0 when the budget is absent or at or under 0. They are not clamped; the partial clamps only the bar width with `clampPercent`.
  - `remainingUSD` = budget − month to date, or `null` without a budget.
  - `state` from `usedPct`: `"over"` at 100 or more, `"high"` at 80 or more, `"medium"` at 50 or more, otherwise `"low"`; a non-finite value is `"low"`.
- **`trendSeries`** → `{ keys, columns: [{ label, tMs, total, parts: [{ key, value }] }] }`. One column per row, in row order. `keys` is the entries of `slotKeys` that have a value above 0 in any row, in `slotKeys` order, then `"other"` when any other model has a value. `value` is `usageByModel[key].costUSD` in cost mode and `tokensByModel[key]` in tokens mode; every model outside `slotKeys` sums into `"other"`. The panel passes the keys of `store.modelSlots` in slot order, so a model keeps its colour under any filter.
- **`hostSeries`** → the same `{ keys, columns }` shape with host ids as keys. `days` is the list of `YYYY-MM-DD` strings of the picked range. The first six hosts in `hosts` order are their own keys; every later host sums into `"other"`. A day missing from `dailyByHost` is a column of zeros.
- **`anomalies`** → at most three `{ date, metric: "cost" | "tokens", ratio, value, topModel }`, highest ratio first.
  - Take the days with cost above 0 or tokens above 0. Fewer than 5 such days → `[]`.
  - Compute the median of their costs and the median of their tokens (mean of the two middle values for an even count). Both at or under 0 → `[]`.
  - A day is cost-elevated when the cost median is above 0, its cost is at least 1 (USD), and cost ÷ median is at least 2. It is token-elevated when the token median is above 0, its tokens are at least 50,000, and tokens ÷ median is at least 2.
  - `metric` is `"cost"` when the day is cost-elevated and its cost ratio is at least its token ratio, otherwise `"tokens"`. `topModel` is the model key with the largest value of that metric on that day, or `null`.
  - Name the three thresholds as constants. An hourly row list (24h range) is never passed: the panel returns `[]` when `store.window.isHourly` is true.
- **`headline`** — `figure` is the period cost through `formatFigure(cost, "usd")` (at most four characters, for example `$87`, `$1.2K`). `caption` is one plain sentence with the number in it and no em dash, for example "Spent $87.40 in the last 7 days, up 12% on the 7 days before." Without a previous period it stops after the first clause. With no cost and no tokens both are `""`. `headline` takes the formatted strings it needs as arguments or imports `format.js`; it does not read the clock.

### `panel-spend.js`

`SpendPanel(store)` returns one object. Panel-local view state lives on it, not in the store: `mode` (`"cost"` by default, `"tokens"`).

Getters:

- `rows` — `store.window.isHourly ? store.hourly : store.daily`.
- `summary` — `summarize(rows)`.
- `change` — `{ cost, tokens, sessions }`, each `delta(current, previous)` against `store.previous`, each `null` when `store.previous` is `null`.
- `byHost` — true only when `store.hostKey === "all"`, `store.providerKey === "all"`, `mode === "cost"`, `store.window.isHourly` is false, and the payload carries a non-empty `hosts` list and a `dailyByHost` (a machine with no imported host has neither, and then the model trend draws). `dailyByHost` has no provider dimension, so any provider pick falls back to the model trend.
- `trend` — `hostSeries(store.stats?.dailyByHost ?? {}, store.stats?.hosts ?? [], days)` when `byHost`, otherwise `trendSeries(rows, mode, slotKeys)`; plus the drawing geometry built with the chart modules (`band` and `linear` from `chart-scale.js`, `stack` and `line` from `chart-path.js`, `niceTicks` from `chart-axis.js`).
- `previousLine` — the previous period's per-column totals as a `line(points)` path aligned to the current columns by index, or `""` when `store.previous` is `null`.
- `legend` — one entry per key: swatch colour and label. Model trend: `store.seriesColor(store.slotOf(key))` and `modelLabel(key)`. Host trend: `store.seriesColor(store.hostSlot(id))` and the host name. The `"other"` key uses `store.seriesColor(0)` and reads "`<n>` more" for models and "`<n>` more hosts" for hosts.
- `budget` — `budgetView(store.stats?.budget ?? null, store.monthDaily, store.nowTick)`.
- `unusual` — `store.window.isHourly ? [] : anomalies(summary.rows)`.
- `figure`, `caption` — from `headline(…)`.

### Leaves (`panel-spend.html`), in this order

1. **"Daily cost by model"** — `class="leaf c8 ringed"`, never tilted. Title reads "Daily cost by host" when `spend.byHost`, "Hourly cost by model" in the 24h range, and "tokens" for "cost" in tokens mode. A `.seg` group with two `aria-pressed` buttons, Cost and Tokens, sets `spend.mode`. One SVG with a `viewBox`, `width: 100%`, `role="img"`, and an `aria-label` that states the period and total.
   - Stacked bars: one `<rect>` per part, `rx="1"`, a 2px gap between segments and between columns, fill from the legend colour.
   - Grid lines in `--ink` at 14% opacity; baseline `--ink` 1.5px; axis labels `500 11px var(--f-num)` in `--ink-2`.
   - The previous period is one dashed line (`stroke-dasharray: 4 4`, 2.5px, round caps, `filter: url(#pencil)`), named in the legend as "previous period".
   - Every segment carries `:data-tip` with the date, the series label, and the formatted value. The shell draws the tooltip; create no tooltip element.
   - A `.legend` sits under the chart whenever there are two or more series. Text stays in ink; only the 10px swatch carries the series colour.
2. **"This period"** — `class="leaf c4 tilt-a"`. Key-values (`.kv`): cost (`.big`), tokens, sessions. Beside each, the change: an inline SVG arrow up or down (never a Unicode arrow), the percentage, and "vs previous period"; "no change" for `flat`; nothing when the change is `null`. No status colour on a delta: spend going up is not an error.
3. **"Budget"** — `class="leaf c4 tilt-b"`.
   - Not configured: one sentence naming the file to create (`budget.source`, falling back to `~/.config/cc-dashboard/budget.json`), and `budget.error` when present.
   - Configured: month to date of budget, a `.bar` whose fill width is `clampPercent(usedPct)%` (fill becomes `--caution` over 80% and `--warn` over 100%, through the shared class), the printed percentage unclamped, the remaining amount, and one sentence "On pace for $583 by month end."
   - `state === "over"`: add `<span class="stamp flow">Over budget</span>`.
   - A line says the budget covers the calendar month, so it does not follow the range picker.
4. **"Unusual days"** — `class="leaf c8"`, no tilt because it holds a table. Inside a `.scroll` wrapper, a table: date, value (`.n`), "× median" (`.n`), top model. With no rows, one sentence instead: "Nothing unusual in this period.", or "Unusual days need a daily range." in the 24h range, or "Need at least 5 active days for a baseline." when fewer than five days have usage.

States this panel draws itself: budget not configured, budget error, over budget, no previous period, no unusual days, the 24h hourly variant, by-host trend, by-model trend. Loading, load error, and the empty range are the shell's; do not draw them.

### `panel-spend.css`

- Every class starts with `panel-spend` or `spend-`.
- No colour literal; `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are allowed. No custom property whose name starts with `--s`, `--q`, `--h-`, `--leaf`, or `--ink`. Use only tokens that `tokens.css` defines; an undefined `var(--x)` fails `css-vars.test.ts`.
- Do not redefine a shared class (`leaf`, `ringed`, `tilt-a`, `tilt-b`, `c4`, `c8`, `big`, `sub`, `num`, `n`, `kv`, `seg`, `btn`, `scroll`, `legend`, `sw`, `chart`, `grid`, `axis`, `pencil`, `bar`, `stamp`).
- Under 900px the shell already collapses the board to one column and removes tilt and rings. The chart must stay readable at 420px wide: thin the x-axis labels rather than letting them collide.
- No transition or entrance animation.

## Acceptance criteria

- [ ] `summarize` sums `costUSD` and `tokens` over the rows it is given (costs 6 and 2 with tokens 300 and 100 give 8 and 400), counts a non-finite `costUSD` as 0, and returns zeros for an empty list.
- [ ] `delta` returns exactly one of `"up"`, `"down"`, `"flat"`, and `null` when the previous value is 0, negative, or not finite.
- [ ] `budgetView` sums the rows it is given, projects by day of month, returns `state` `"over"` at 100% and `"high"` at 80%, leaves `usedPct` unclamped above 100, and reports `configured: false` for `{ monthlyBudgetUSD: null }`.
- [ ] `trendSeries` keeps `slotKeys` order, folds every other model into `"other"`, and omits a key with no value in any row; `hostSeries` folds the seventh and later hosts into `"other"` and fills a missing day with zeros.
- [ ] `anomalies` returns `[]` for fewer than 5 active days, at most 3 rows sorted by ratio, and applies the three thresholds (ratio 2, cost 1 USD, 50,000 tokens).
- [ ] `derive-spend.test.ts` builds `SpendPanel` on a `createStore(fakeDeps)` that was never started (`stats` is `null`) and reads `figure`, `caption`, and every getter the partial binds; none throws.
- [ ] `SpendPanel(store)` with a fake store returns `byHost === true` only for host `"all"`, provider `"all"`, cost mode, a daily range, and a payload with `hosts` and `dailyByHost` (a payload without them gives `false`), and its `figure` is at most four characters.
- [ ] `dist/partials/panel-spend.html` has the root `<section class="panel panel-spend">`, no `v-scope`, and four `.leaf` elements; `dist/styles/panel-spend.css` holds no colour literal, and the partial's `style="` attributes hold none.
- [ ] Every selector in `dist/styles/panel-spend.css` starts with a `.panel-spend` or `.spend-` class, so no shared shell class is redefined.
- [ ] `dist/modules/derive-spend.js` is pure: it touches none of `window.location`, `window.document`, `window.setTimeout`, `window.addEventListener`, `document.`, `Date.now`, `localStorage`, `fetch(`.
- [ ] (debrief) Open `docs/token-atlas-redesign/design/mock.html#spend` beside the running dashboard's Spend board, in light and dark, at 1280 and 420 wide: leaves, type, bar chart, legend, budget bar and stamp match the mock, and nothing overflows sideways at 420.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including `derive-spend.test.ts` and `css-vars.test.ts`.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `rg -n "v-scope" packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-spend.html` prints nothing.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-spend.css` prints nothing.
- [ ] `rg --pcre2 -n '^\s*\.(?!panel-spend\b|spend-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-spend.css` prints nothing.
- [ ] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-spend.html` prints nothing.
- [ ] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-spend.js` prints nothing.
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-spend.js packages/monitor/skills/usage-dashboard/dashboard/derive-spend.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-spend.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-spend.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-spend.css` lists all five paths.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                           | 2–3 (below bar)                                                                            | 4–5 (pass)                                                                                                                |
| ----------------------- | ------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | A derivation gives wrong numbers, or the board does not render       | Daily model trend works; the by-host rule, the 24h variant, or budget month scope is wrong | All seven exports match the rules above; by-host only under its four conditions; budget ignores the range picker          |
| Test coverage           | ×2     | No `derive-spend.test.ts`, or it only checks that functions exist    | Happy paths only                                                                           | Every export tested with empty input, zero totals, a non-finite `costUSD`, the fold into "other", and each threshold edge |
| Interface & readability | ×1     | `derive-spend.js` reads the clock or the DOM, or exports are renamed | Pure, but the panel re-filters raw stats or keeps view state in the store                  | Pure derivations, store getters only, panel state on the panel object, names say what a thing is                          |
| Assumptions & docs      | ×1     | A file outside the five is edited, or a colour literal appears       | Thresholds inline as bare numbers; a shared class redefined                                | Thresholds are named constants, only tokens and shared classes are used, nothing outside the five files is touched        |

## Out of scope

- A "daily burn" figure — Dropped. Reason: the period cost and its change already answer it, and no leaf in the approved mock shows it.
- Editing the store, `format.js`, a chart module, the shell, or `tokens.css` — Not this task's files. Report a missing piece and stop.
- Cache hit rate, savings, and token composition — They belong to the Cache board.
- Exports and the range, provider, and host controls — The shell's controls leaf and the store own them.
- Loading, load-error, and empty-range leaves — The shell draws them in place of this panel.
- Committing, version bumps, and `CHANGELOG.md` — Tasks leave changes unstaged.

# PANELS-03: Cache panel

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/design.md`
> - `../_context/baseline.md`
>
> **Depends on**: core/02, core/03, backend/01
> **Blocks**: finish/01
> **Status**: todo

## Goal

The Cache board shows the cache hit rate over the picked range, how the tokens split by kind, and how many dollars the cache saved.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-cache.js` (new) — pure derivations for this panel.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-cache.test.ts` (new) — tests for every export of `derive-cache.js`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-cache.js` (modify) — replace the stub with `CachePanel(store)`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-cache.html` (modify) — replace the empty section with the three leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-cache.css` (modify) — layout rules for this panel only.

Edit no other file. If a store getter, a format function, a chart function, a shared class, or a token named below is missing or behaves differently, stop and report it; do not add or change it.

## Implementation notes

Write `derive-cache.test.ts` first, see it fail, then write the code.

### What already exists

- The stub `panel-cache.js` exports `CachePanel(store)` returning `{ figure: "", caption: "" }`. The boot code calls it once and wraps the result with petite-vue's `reactive()`. The root scope exposes it as `cache` beside `store`.
- The stub partial holds only `<section class="panel panel-cache"></section>`. Keep that root element and add no `v-scope`. Expressions name the objects: `cache.rate`, `store.window.label`.
- `.panel` is `display: contents`, so each leaf is a direct grid item of the 12-column board.
- The shell already draws the loading leaf, the error leaf, and the empty-range leaf in place of this panel. This panel draws none of them.

### Store inputs (read only, already filtered by host, range, offset, and provider)

- `store.window` → `{ fromMs, toMs, label, isHourly }`.
- `store.daily` → daily rows; empty in the 24h range. `store.hourly` → hourly rows; use these when `store.window.isHourly` is true. Both row kinds carry `usageByModel: Record<string, ModelUsage>` and a time (`date` on a daily row). Read the store module for the exact time field of an hourly row before writing the series.
- `store.byModel` → `ModelRow[]`, where `ModelRow = ModelUsage & { model: string }`.
- `store.slotOf(modelKey)` → `1`–`6` or `0`; `store.seriesColor(slot)` → `"var(--s1)"` … `"var(--s6)"`, or `"var(--s-other)"` for `0`.

```ts
type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  cacheSavingsUSD: number; // absent on a payload from an older server
};
```

`cacheSavingsUSD` is the server's figure: cache-read tokens × (input rate − cache-read rate) ÷ 1e6, floored at 0, and 0 for a model with no finite cache-read rate. The browser has no unit prices and never recomputes it. Treat a missing or non-finite value as 0.

### `derive-cache.js` (pure: no `window`, `document`, `fetch`, `Date.now()`, or `localStorage`)

```js
export function sumUsage(rows)
// rows: [{ usageByModel }] or ModelRow[] → { inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens }
// a missing or non-finite field counts as 0; [] gives all zeros

export function hitRate(usage)
// cacheReadTokens ÷ (inputTokens + cacheReadTokens), as 0–1; 0 when the denominator is 0

export function hitRateSeries(rows, timeOf)
// rows: store.daily or store.hourly; timeOf(row) → ms
// → [{ tMs, rate, inputTokens, cacheReadTokens }], one per row, in row order
// a row whose denominator is 0 gets rate: null, so the line breaks there and never dips to 0

export function savings(byModel)
// → { totalUSD, rows: [{ model, savedUSD, cacheReadTokens, hitRate }] }
// savedUSD = cacheSavingsUSD ?? 0 (non-finite also 0); rows sorted by savedUSD descending,
// then by cacheReadTokens descending; a model with 0 cacheReadTokens is left out

export function composition(usage)
// usage: the result of sumUsage → [{ key, label, tokens, share }] in this fixed order:
// cacheRead "Cache read", cacheCreation "Cache write", input "Input", output "Output"
// share = tokens ÷ total, as 0–1; all shares are 0 when the total is 0

export function headline(usage, totalUSD, formatFigure)
// → { figure, caption }
// figure = formatFigure(hitRate(usage) * 100, "percent"), e.g. "64%"
// caption = "<figure> of input came from cache, saving <amount>." with the amount passed in by the caller as text
// when inputTokens + cacheReadTokens is 0 → { figure: "", caption: "" }
```

Sample: `hitRate({ inputTokens: 250, cacheReadTokens: 750, outputTokens: 9, cacheCreationTokens: 9 })` is `0.75`. `composition({ inputTokens: 10, outputTokens: 10, cacheReadTokens: 70, cacheCreationTokens: 10 })` gives shares `0.7, 0.1, 0.1, 0.1` in the order above. `savings([{ model: "claude:a", cacheReadTokens: 5, inputTokens: 5 }])` gives `totalUSD: 0` and one row with `savedUSD: 0`.

Pin the caption wording you choose for `headline` in the test. If the signature above forces an awkward caller, pass the formatted amount as a fourth argument; keep the function pure either way.

### `panel-cache.js`

`store.stats` is `null` before the first response and during a host switch, and hidden panels still evaluate their bindings (`v-show` only sets `display`). The panel reads the payload only through store getters (`window`, `daily`, `hourly`, `byModel`, `slotOf`, `seriesColor`), which return empty values on a `null` payload, or as `store.stats?.x ?? <default>`; it never writes `store.stats.<x>` unguarded.

`CachePanel(store)` returns getters only, plus no state of its own:

- `rows` — `store.window.isHourly ? store.hourly : store.daily`.
- `usage` — `sumUsage(rows)`.
- `rate` — the hit-rate chart model: points from `hitRateSeries`, an x scale from `time([fromMs, toMs], …)`, a y scale from `linear([0, 1], …)`, path strings from `line(points)` split at every `null` rate, and y ticks at 0, 25, 50, 75, 100%. Import the scale and path functions from `./chart-scale.js`, `./chart-path.js`, `./chart-axis.js`; do not reimplement them.
- `saved` — `savings(store.byModel)` with each row given `label` (`modelLabel`), `color` (`store.seriesColor(store.slotOf(model))`), and formatted text (`formatUSD`, `formatTokens`, `formatPercent`).
- `parts` — `composition(usage)` with formatted tokens and percentages.
- `figure`, `caption` — from `headline`. `figure` is at most four characters.

Formatting comes from `./format.js`: `formatUSD`, `formatTokens`, `formatPercent`, `formatFigure`, `formatDate`, `formatDateTime`, `modelLabel`.

### `panel-cache.html` — three leaves, in this order

1. **"Cache hit rate"** — `<article class="leaf c8 ringed">`. One SVG line chart (`class="chart"`): grid lines and axis text with the shared `grid` and `axis` classes, the data line with class `pencil`, 2.5 to 3px, round joins and caps. One series, so no legend. Each point has a hit target larger than the mark carrying `:data-tip` with the date (or hour), the rate, and the two token counts. Under the title, a `.sub` line gives the range label and the formula in words: "cache read ÷ (input + cache read)".
2. **"Saved by cache"** — `<article class="leaf c4">`. The total as a `.big` figure, then a table of `saved.rows`: model (with a `.sw` swatch in its slot colour), saved dollars, cache-read tokens, hit rate. Number cells use the shared `n` class. A total of 0 prints "$0.00" with a `.sub` line: "No cache discount recorded for this range."
3. **"Token composition"** — `<article class="leaf c8">`. One horizontal stacked bar of the four parts with a 2px leaf-coloured gap between segments, and a `.legend` naming each part with its token count and percentage. Segment colours are `var(--s1)` to `var(--s4)` in the fixed part order; `--s4` is under 3:1 on the light leaf, which is why the legend and a `:data-tip` on every segment are required. A segment under 1% still draws at least 2px wide.

Put payload text into the DOM through petite-vue interpolation only. Create no tooltip element; the shell shows `#tip` for `[data-tip]`.

### `panel-cache.css`

- Every class it defines starts with `panel-cache` or `cache-`.
- No colour literal (`rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are allowed). No custom property whose name starts with `--s`, `--q`, `--h-`, `--leaf`, or `--ink`. Every `var(--x)` it uses is defined in `tokens.css` or carries a fallback, or the directory-wide `css-vars.test.ts` fails.
- Do not redefine a shared class (`leaf`, `ringed`, `c4`, `c8`, `big`, `sub`, `n`, `legend`, `sw`, `chart`, `grid`, `axis`, `pencil`).
- Under 900px wide the board is one column; the chart keeps its aspect ratio and the table scrolls inside a `.scroll` wrapper.

## Acceptance criteria

- [ ] `derive-cache.js` exports `sumUsage`, `hitRate`, `hitRateSeries`, `savings`, `composition`, and `headline` with the behaviour above, imports nothing but other pure modules, and uses no `window.location`, `window.document`, `window.setTimeout`, `window.addEventListener`, `document.`, `Date.now`, `localStorage`, or `fetch(` (a store field is named `window`, so a bare `window.` is allowed).
- [ ] `hitRate` returns 0 for a zero denominator, and `hitRateSeries` gives `rate: null` for such a row; no export ever returns `NaN` or `Infinity`.
- [ ] `savings` treats a missing, `null`, or non-finite `cacheSavingsUSD` as 0 and sums the rest exactly.
- [ ] `composition` returns four parts in the fixed order whose shares sum to 1 within 1e-9, or are all 0 for an empty range.
- [ ] `CachePanel(store)` reads `store.hourly` when `store.window.isHourly` is true and `store.daily` otherwise, and its `figure` is at most four characters or `""`.
- [ ] `panel-cache.html` keeps the root `<section class="panel panel-cache">` with no `v-scope` and holds the three leaves titled "Cache hit rate", "Saved by cache", and "Token composition".
- [ ] `panel-cache.css` holds no colour literal, and `panel-cache.html` holds no colour literal inside a `style="` attribute (the two `rg` checks under Verification print nothing).
- [ ] Every selector in `panel-cache.css` starts with a `.panel-cache` or `.cache-` class, so no shared shell class is redefined.
- [ ] `derive-cache.test.ts` builds `CachePanel(createStore(fakeDeps))` on a store that was never started (`store.stats` is `null`) and reads `figure`, `caption`, and every getter the partial binds (`rows`, `usage`, `rate`, `saved`, `parts`); none throws.
- [ ] (debrief) Open the built dashboard on the Cache tab beside `docs/token-atlas-redesign/design/mock.html#cache`, in light and dark themes, at 1280 and 420 wide; the three leaves match the mock's layout, type, and colour.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including `derive-cache.test.ts`.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `rg -n "v-scope" packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-cache.html` prints nothing.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-cache.css` prints nothing.
- [ ] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-cache.html` prints nothing.
- [ ] `rg --pcre2 -n '^\s*\.(?!panel-cache\b|cache-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-cache.css` prints nothing.
- [ ] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-cache.js` prints nothing.
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-cache.js packages/monitor/skills/usage-dashboard/dashboard/derive-cache.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-cache.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-cache.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-cache.css` lists all five paths.
- [ ] (debrief) The side-by-side comparison with the mock named in the acceptance criteria.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                             | 2–3 (below bar)                                                                                  | 4–5 (pass)                                                                                            |
| ----------------------- | ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | Hit rate uses another formula, or savings is recomputed in the browser | Numbers right on full data; zero denominators, missing `cacheSavingsUSD`, or the 24h range drift | All three leaves right in every range; missing field is 0; no `NaN`; line breaks on empty rows        |
| Test coverage           | ×2     | No `derive-cache.test.ts`, or it tests only one export                 | Happy path per export                                                                            | Every export tested with empty input, zero denominator, missing and non-finite savings, share sum     |
| Interface & readability | ×1     | Derivations touch the DOM or the clock; panel re-filters raw `stats`   | Pure, but signatures differ from the ones stated or names are vague                              | Exports match the stated signatures; panel object is getters only; chart functions reused, not copied |
| Assumptions & docs      | ×1     | A file outside the five is edited, or a colour literal is added        | Unexplained constants (minimum segment width, tick list)                                         | Only the five files change; each constant is named; a missing store field was reported, not patched   |

## Out of scope

- Computing savings from prices in the browser — Deferred. Reason: the payload carries no unit price; the server field is the only source.
- Cache savings per project or per session — Deferred. Reason: no leaf in the approved mock shows it.
- Loading and error leaves — the shell draws them for every panel — and the empty-range leaf, which the shell draws in place of this panel.
- Editing the store, format, chart, shell, or token files — another owner; report a gap and stop.

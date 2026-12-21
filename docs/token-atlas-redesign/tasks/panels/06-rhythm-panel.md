# PANELS-06: Rhythm panel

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

The Rhythm tab shows when the work happens: a weekday × hour heatmap that follows the picked range, and an activity calendar of the last 26 weeks.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-rhythm.js` (new) — pure derivations: `heatmap`, `calendar`, `headline`.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-rhythm.test.ts` (new) — tests for the three functions.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-rhythm.js` (modify) — replace the stub `RhythmPanel(store)` with the real panel object.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-rhythm.html` (modify) — replace the empty section with the two leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-rhythm.css` (modify) — the panel's own layout rules.

Touch no other file. The store (`dist/modules/store.js`), `format.js`, the chart modules, `shell.*`, `tokens.css`, `index.html` and `app.js` belong to others. When a store field or a token this file names is missing, stop and report it; do not add it.

## Implementation notes

Write `derive-rhythm.test.ts` first, then the code.

### What already exists

- The stub `dist/modules/panel-rhythm.js` exports `RhythmPanel(store)` returning `{ figure: "", caption: "" }`. `app.js` wraps the result in petite-vue's `reactive()` and puts it on the root scope as `rhythm`, next to `store`.
- The stub partial holds only `<section class="panel panel-rhythm"></section>`. Keep that root element and add no `v-scope`: expressions name the root scope, for example `rhythm.cells`, `store.rangeKey`.
- The shell shows its own loading and error leaves and hides this panel then. When the filtered range holds no usage, the shell replaces this panel with its empty-range leaf. This panel draws no state of its own for those three.
- `dist/modules/chart-scale.js` exports `quantize(level, steps)`: a level 0–1 gives an integer `0…steps-1`; a level `<= 0` or non-finite gives `-1`.
- `dist/modules/format.js` exports `formatFigure(n, kind)` (at most four characters; `"count"` gives `101`, `1.2K`; non-finite gives `"?"`).
- `shell.css` defines `leaf`, `ringed`, `c7`, `c5`, `sub`, `legend`, `cell`, `scroll`. A `.cell` takes `data-q="0"` … `"5"` for the six steps of the sequential ramp `--q0` … `--q5`, or `data-q="e"` for "no value" (no fill, an inset 1px rule). Use these classes; never redefine them.

### Inputs

- `store.heatmapMatrix` — `number[7][24] | null`. Row index is `Date#getDay()` (0 is Sunday), column index is the hour. It already follows the picked range: all history, a bounded daily range, or the 24h window. It is `null` in the 24h range when the picked host is a remote one, because session rows exist for the local machine only.
- `store.stats?.dailyHourCounts ?? {}` — `Record<"YYYY-MM-DD", number[]>`, up to 24 entries per day, possibly empty; `store.stats` is `null` on a cold boot.
- `store.stats?.activityDays ?? []` — `[{ date: "YYYY-MM-DD", messages, sessions, interactions }]` (read only `date` and `messages`, and treat a missing `messages` as 0).
- `store.nowTick` — the clock in milliseconds. `store.rangeKey` — `"24h" | "7d" | "30d" | "90d" | "all"`. `store.providerKey` — `"all"` or a provider.

### Cold boot

`store.stats` is `null` before the first response and during a host switch, and hidden panels still evaluate their bindings (`v-show` only sets `display`). The panel reads the payload only through store getters or as `store.stats?.x ?? <default>`, and never writes `store.stats.<x>` unguarded.

### `derive-rhythm.js`

Pure: no `window`, `document`, `fetch`, `Date.now()`. `new Date(ms)` on a passed-in number is fine.

```js
export function heatmap(matrix)
// → { rows: [{ day: "Mon"…"Sun", cells: [{ day, hour, count, level, q }] }], max, total }
// rows are reordered to start on Monday: getDay() order 1,2,3,4,5,6,0. Each row has 24 cells.
// level = count / max (0 when max is 0); q = quantize(level, 6), so -1 means "no value".
// matrix null → { rows: [], max: 0, total: 0 }. A short or missing row reads as zeros.

export function calendar(dailyHourCounts, activityDays, nowMs)
// → { weeks: [{ key, cells: [{ date, count, level, q, future }] }], monthLabels: [{ week, label }], max }
// 26 week columns ending with the week that holds nowMs. Weeks start on Monday; each has 7 cells.
// count for a date = activityDays' `messages` for it; when the date is absent there,
// the sum of dailyHourCounts[date]; otherwise 0.
// future = the date is after the local day of nowMs; a future cell has count 0 and q -1.
// level = count / max over the 26 weeks; q = quantize(level, 6).
// monthLabels: one entry for each week that holds the first day of a month, label "Jan"…"Dec".

export function headline(heat)
// heat is the result of heatmap(). → { figure, caption }
// total 0 → { figure: "", caption: "" }.
// otherwise figure = the busiest hour as two digits plus "h" ("14h"), ties to the earlier hour,
// summed over all seven days; caption = "Busiest around 14:00 on Tuesdays." naming the weekday
// of the single largest cell.
```

Sample: a matrix that is all zeros except `matrix[2][14] = 8` and `matrix[0][9] = 4` gives `rows[0].day === "Mon"`, `rows[1].cells[14]` `{ count: 8, level: 1, q: 5 }`, `rows[6].cells[9]` `{ count: 4, level: 0.5 }`, `max: 8`, `total: 12`, and `headline` → `{ figure: "14h", caption: "Busiest around 14:00 on Tuesdays." }`.

### `panel-rhythm.js`

```js
import { heatmap, calendar, headline } from "./derive-rhythm.js";
export function RhythmPanel(store) {
  return {
    get heat() {}, // heatmap(store.heatmapMatrix)
    get weeks() {}, // calendar(store.stats?.dailyHourCounts ?? {}, store.stats?.activityDays ?? [], store.nowTick)
    get figure() {}, // headline(this.heat).figure
    get caption() {}, // headline(this.heat).caption
    get heatNote() {}, // see "Notes on the heatmap leaf"
    cellTip(cell) {}, // "Tue 14:00 · 8 messages"
    dayTip(cell) {}, // "2026-12-21 · 42 interactions"; "" for a future cell
  };
}
```

The two tooltip strings keep the old page's wording: `<weekday> <hour>:00 · <n> messages` and `<date> · <n> interactions`. Bind them with `:data-tip`; the shell draws the tooltip. Never create a tooltip element.

### Leaves

Two leaves, direct children of the section, in this order:

1. **"Weekday × hour"** — `class="leaf ringed c7"`. A grid of 7 rows × 24 columns of `.cell`, a weekday label at the start of each row, hour labels under the columns at 0, 6, 12, 18, and a `.legend` that reads "less … more" with the six ramp steps. Cells are 22px tall, 2px gap, `border-radius: 2px`. `:data-q` is the cell's `q`, or `"e"` when `q` is -1.
2. **"Last 26 weeks"** — `class="leaf c5"`. 26 columns × 7 rows of `.cell`, month labels above, the same legend. A future cell is `visibility: hidden` and has no tooltip.

Under 900px wide both leaves span the full width; wrap each grid in `.scroll` so it scrolls inside its leaf instead of widening the page.

### Notes on the heatmap leaf

`heatNote` returns one of these, checked in order, or `""`:

- `store.heatmapMatrix === null` → `"Hourly detail is kept for this machine only."` The grid is not drawn; the calendar leaf still is.
- `store.providerKey !== "all"` and `store.rangeKey !== "24h"` → `"all providers"`, printed beside the leaf title as `.sub`, because only the 24h source carries a provider.

### Style rules

- Every class this sheet defines starts with `panel-rhythm` or `rhythm-`.
- No colour literal (`rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are allowed), and no custom property starting with `--s`, `--q`, `--h-`, `--leaf` or `--ink`. Every `var(--x)` it uses must exist in `tokens.css`; `css-vars.test.ts` fails otherwise.
- The ramp changes lightness as well as hue; do not replace it with opacity steps of one colour.
- Weekday and hour labels use the number face (`--f-num`) only for the hours.

## Acceptance criteria

- [ ] `derive-rhythm.test.ts` exists and passes; it covers the sample above, an all-zero matrix, a `null` matrix, and a matrix with a short row.
- [ ] `heatmap` returns 7 rows of 24 cells starting on Monday, with `level` in 0–1 and `q` from `quantize(level, 6)`.
- [ ] `calendar` returns exactly 26 weeks of 7 cells ending in the week of `nowMs`, marks later dates `future`, and falls back from `activityDays` to the sum of `dailyHourCounts`; a test pins each of the three.
- [ ] `headline` returns empty strings for a zero total and a `figure` of at most four characters otherwise.
- [ ] `dist/modules/derive-rhythm.js` contains no `window.location`, `window.document`, `window.setTimeout`, `window.addEventListener`, `document.`, `Date.now`, `localStorage` or `fetch(` (a store field is named `window`, so a bare `window.` is allowed).
- [ ] `dist/partials/panel-rhythm.html` has the root `<section class="panel panel-rhythm">`, no `v-scope`, and both leaf titles "Weekday × hour" and "Last 26 weeks".
- [ ] `dist/styles/panel-rhythm.css` holds no colour literal (hex, `rgb()`/`rgba()` not wrapping a `var()`, `hsl()`, `oklch()`, `oklab()`, `lab()`, `lch()`), and `dist/partials/panel-rhythm.html` holds none in a `style="` attribute.
- [ ] Every selector in `dist/styles/panel-rhythm.css` starts with a `.panel-rhythm` or `.rhythm-` class, so no shared shell class is redefined.
- [ ] `derive-rhythm.test.ts` also builds `RhythmPanel(createStore(fakeDeps))` on a store that was never started (`stats` is `null`) and reads `figure`, `caption`, and every getter the partial binds (`heat`, `weeks`, `heatNote`, and the calls `cellTip` and `dayTip`): none throws.
- [ ] (debrief) Open `docs/token-atlas-redesign/design/mock.html#rhythm` beside the built page on the Rhythm tab, in light and dark, at 1280 and 420 wide: leaves, cell size, legend and labels match, and nothing overflows the page.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-rhythm.js` prints nothing.
- [ ] `rg -n 'v-scope' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-rhythm.html` prints nothing.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-rhythm.css` prints nothing.
- [ ] `rg --pcre2 -n '^\s*\.(?!panel-rhythm\b|rhythm-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-rhythm.css` prints nothing.
- [ ] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-rhythm.html` prints nothing.
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-rhythm.js packages/monitor/skills/usage-dashboard/dashboard/derive-rhythm.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-rhythm.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-rhythm.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-rhythm.css` lists all five paths.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                 | 2–3 (below bar)                                                            | 4–5 (pass)                                                                                      |
| ----------------------- | ------ | ---------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | Rows or hours transposed, or the heatmap ignores the range | Normal data draws; null matrix, future days or the provider note are wrong | Monday-first 7 × 24, 26 weeks, both notes, both tooltip strings, and the headline all match     |
| Test coverage           | ×2     | No derive test                                             | Only the sample matrix is tested                                           | Zero, null, short row, future dates, and the `activityDays` fallback each have a test           |
| Interface & readability | ×1     | Derive module reads the clock or the DOM                   | Pure, but return shapes differ from the ones stated here                   | Pure, shapes as stated, panel object is getters only, class names carry the `rhythm-` prefix    |
| Assumptions & docs      | ×1     | Edits a shared file or adds a colour literal               | Stays in its files but leaves an unexplained constant                      | Only the five files change; 26, 6 and 22 are named constants; a missing store field is reported |

## Out of scope

- Building `heatmapMatrix` from the payload — the store does it; this panel never filters raw stats by range or provider.
- Removing temp-directory sessions from the all-history and daily-range heatmaps — not possible: only session rows can be filtered, and those feed the 24h range alone.
- Loading, error and empty-range leaves — the shell draws them, and the empty-range leaf replaces this panel.
- An hourly-distribution bar chart — Deferred. Reason: the heatmap already carries it.

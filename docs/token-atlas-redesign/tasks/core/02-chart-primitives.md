# CORE-02: Chart primitives

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/baseline.md`
>
> **Depends on**: none — foundation task
> **Blocks**: panels/01, panels/02, panels/03, panels/04, panels/05, panels/06
> **Status**: todo

## Goal

Every panel can turn numbers into SVG coordinates, path strings, and axis ticks through three small pure modules, with no chart library.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-scale.js` (new) — `linear`, `log10`, `time`, `band`, `quantize`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-path.js` (new) — `line`, `area`, `stack`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-axis.js` (new) — `niceTicks`.
- `packages/monitor/skills/usage-dashboard/dashboard/chart.test.ts` (new) — one `bun:test` suite for all three modules.

## Implementation notes

Write `chart.test.ts` first, then the modules.

### Rules for all three modules

- Plain ES modules with named exports only. No default export, no class, no dependency, no build step.
- Pure: no `window`, `document`, `fetch`, `Date.now()`, or `localStorage`. `time` may construct `new Date(ms)` from a value it is given, to find local boundaries.
- No colour, no DOM, no SVG element creation. The modules return numbers, arrays, and path strings; the panel partials write the `<svg>` markup.
- `chart-scale.js` may import `niceTicks` from `./chart-axis.js`. No other import.
- A function never returns `NaN`, `Infinity`, or `-Infinity`, and never throws on empty input.
- Path numbers are rounded to 2 decimals and printed without trailing zeros (`10`, `2.5`, `3.33`).
- Write no comment. Add no option, export, or helper beyond this list. In particular there is no `arc` export: the design has no donut or gauge.
- The test file imports the modules by relative path, for example `import { linear } from "./dist/modules/chart-scale.js"`, the way the other tests beside it import `dist/modules/*.js`. Use `type`, never `interface`, if the test needs a type.

### `chart-scale.js`

```js
export function linear(domain, range)        // → (v) => number, with .invert(px) and .ticks(count)
export function log10(domain, range, floor)  // → (v) => number, with .ticks()
export function time(domainMs, range)        // → (ms) => number, with .ticks(count)
export function band(keys, range, padding)   // → (key) => start, with .bandwidth
export function quantize(level, steps)       // → integer
```

`domain` and `range` are two-element arrays `[from, to]`. A range may run downward (`[200, 0]` for an SVG y axis).

**`linear(domain, range)`** — straight interpolation, not clamped.

| Call                                     | Result                                                           |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `linear([0, 100], [0, 200])(50)`         | `100`                                                            |
| `linear([0, 100], [200, 0])(25)`         | `150`                                                            |
| `linear([0, 100], [0, 200])(150)`        | `300`                                                            |
| `linear([5, 5], [0, 200])(5)`            | `0` (a zero-width domain maps everything to `range[0]`)          |
| `linear([0, 100], [0, 200])(NaN)`        | `0` (a non-finite value maps to `range[0]`)                      |
| `linear([0, 100], [0, 200]).invert(100)` | `50`                                                             |
| `linear([5, 5], [0, 200]).invert(80)`    | `5`                                                              |
| `linear([0, 100], [0, 200]).ticks(5)`    | `[0, 20, 40, 60, 80, 100]`, the result of `niceTicks(0, 100, 5)` |

**`log10(domain, range, floor)`** — a base-10 log scale for cost, where a value can be 0.

- The effective lower bound is `Math.max(domain[0], floor)`. `floor` is a positive number such as `0.01`.
- A value at or under 0, a non-finite value, and a value under the effective lower bound all map to `range[0]`.
- A value above `domain[1]` is not clamped.
- When the effective lower bound is at or above `domain[1]`, every value maps to `range[0]`.
- `.ticks()` returns each power of ten inside the effective domain, ascending.

| Call                                         | Result                    |
| -------------------------------------------- | ------------------------- |
| `log10([0.01, 100], [300, 0], 0.01)(0.01)`   | `300`                     |
| `log10([0.01, 100], [300, 0], 0.01)(1)`      | `150`                     |
| `log10([0.01, 100], [300, 0], 0.01)(100)`    | `0`                       |
| `log10([0.01, 100], [300, 0], 0.01)(0)`      | `300`                     |
| `log10([0.01, 100], [300, 0], 0.01)(-5)`     | `300`                     |
| `log10([0, 100], [300, 0], 0.01)(0.001)`     | `300`                     |
| `log10([0.01, 100], [300, 0], 0.01).ticks()` | `[0.01, 0.1, 1, 10, 100]` |

Compare the tick values in the test with `toBeCloseTo`, and round each tick to its power of ten in the code (`10 ** k` with integer `k`), so `0.1` is not `0.10000000000000002`.

**`time(domainMs, range)`** — `linear` over epoch milliseconds, plus calendar ticks.

- `.ticks(count)` returns epoch-millisecond values that fall on local-time boundaries inside the domain, both ends included.
- When the domain spans more than 48 hours the boundaries are local midnights. Otherwise they are local whole hours.
- When there are more boundaries than `count`, keep every `n`-th, where `n = Math.ceil(boundaries / count)`, starting from the first.
- Day ticks step by calendar day with `new Date(y, m, d + 1)`, never by adding 86,400,000, because a daylight-saving change makes a local day 23 or 25 hours long.
- Local whole-hour boundaries take precedence. Hour ticks enumerate instants from the first whole local hour at or after the domain start in steps of 3,600,000 ms of elapsed time, never by `setHours(h + 1)`, and keep an instant only when its local minutes, seconds and milliseconds are 0. When a step lands off a whole local hour (a fractional offset change), move forward to the next whole local hour and continue from there. Thin to `count` afterwards.
- `count` under 1 and an empty or inverted domain return `[]`.

Build test inputs with `new Date(2026, 0, 5, 0, 0).getTime()` (local constructors) so the suite passes in any time zone. Sample: a domain from 5 January 2026 00:00 local to 12 January 2026 00:00 local with `ticks(8)` returns the 8 local midnights of 5 to 12 January; with `ticks(4)` it returns those of 5, 7, 9, and 11 January. A domain from 09:30 to 15:30 on one local day with `ticks(10)` returns the whole hours 10:00 to 15:00. Hourly ticks are strictly increasing and each is a whole local hour; for an unthinned domain inside one UTC offset, consecutive gaps are 3,600,000 ms.

**`band(keys, range, padding)`** — equal slots for categories (bars, heatmap columns).

- `step = (range[1] - range[0]) / keys.length`.
- `.bandwidth = step * (1 - padding)`, with `padding` from 0 to 1.
- `scale(key) = range[0] + index * step + (step * padding) / 2`.
- An unknown key returns `undefined`. An empty `keys` gives `.bandwidth` of `0`.

| Call                                                  | Result      |
| ----------------------------------------------------- | ----------- |
| `band(["a", "b", "c", "d"], [0, 400], 0.2).bandwidth` | `80`        |
| `band(["a", "b", "c", "d"], [0, 400], 0.2)("a")`      | `10`        |
| `band(["a", "b", "c", "d"], [0, 400], 0.2)("c")`      | `210`       |
| `band(["a", "b"], [0, 100], 0)("b")`                  | `50`        |
| `band(["a"], [0, 100], 0)("z")`                       | `undefined` |
| `band([], [0, 100], 0.2).bandwidth`                   | `0`         |

**`quantize(level, steps)`** — maps a 0–1 level onto a step of the sequential ramp. The heatmap, the calendar, and the matrix call it with `steps` 6, and the result picks a `data-q` value.

- A `level` at or under 0, or non-finite, returns `-1`, which means "no value".
- Otherwise it returns `Math.min(steps - 1, Math.floor(level * steps))`.

| Call                | Result |
| ------------------- | ------ |
| `quantize(0, 6)`    | `-1`   |
| `quantize(NaN, 6)`  | `-1`   |
| `quantize(0.01, 6)` | `0`    |
| `quantize(0.5, 6)`  | `3`    |
| `quantize(1, 6)`    | `5`    |
| `quantize(1.7, 6)`  | `5`    |

### `chart-path.js`

```js
export function line(points)            // [{ x, y }] → "M…L…"
export function area(points, baselineY) // [{ x, y }] → closed path string
export function stack(rows, keys)       // → { [key]: [{ y0, y1 }] }
```

**`line(points)`** — a point whose `x` or `y` is not finite is skipped, and the line joins its neighbours. No finite point gives `""`. One finite point gives a lone move command.

| Call                                                         | Result               |
| ------------------------------------------------------------ | -------------------- |
| `line([{ x: 0, y: 10 }, { x: 5, y: 2.5 }, { x: 10, y: 0 }])` | `"M0,10L5,2.5L10,0"` |
| `line([{ x: 0, y: 1 }, { x: 5, y: NaN }, { x: 10, y: 3 }])`  | `"M0,1L10,3"`        |
| `line([{ x: 1 / 3, y: 2 }])`                                 | `"M0.33,2"`          |
| `line([])`                                                   | `""`                 |

**`area(points, baselineY)`** — the same line, closed down to the baseline: after the last finite point, a line to `(lastX, baselineY)`, a line to `(firstX, baselineY)`, then `Z`. No finite point gives `""`.

| Call                                           | Result                     |
| ---------------------------------------------- | -------------------------- |
| `area([{ x: 0, y: 10 }, { x: 10, y: 4 }], 20)` | `"M0,10L10,4L10,20L0,20Z"` |
| `area([], 20)`                                 | `""`                       |

**`stack(rows, keys)`** — `rows` is an array of plain objects; `keys` gives the stacking order from the bottom up. The result has one array per key, each as long as `rows`, in data units (the caller scales them). A missing, non-finite, or negative value counts as 0.

```js
stack([{ a: 1, b: 2 }, { a: 3 }, { a: -4, b: NaN }], ["a", "b"]);
// → { a: [{ y0: 0, y1: 1 }, { y0: 0, y1: 3 }, { y0: 0, y1: 0 }],
//     b: [{ y0: 1, y1: 3 }, { y0: 3, y1: 3 }, { y0: 0, y1: 0 }] }
stack([], ["a"]); // → { a: [] }
```

### `chart-axis.js`

```js
export function niceTicks(min, max, count) // → number[]
```

- `raw = (max - min) / count`; `pow = 10 ** Math.floor(Math.log10(raw))`; `f = raw / pow`.
- `step = pow ×` 1 when `f < 1.5`, 2 when `f < 3`, 5 when `f < 7`, otherwise 10.
- Take the first index as `Math.ceil(min / step - 1e-9)` and the last as `Math.floor(max / step + 1e-9)`; the ticks are `index * step` for each index from first to last, ascending. The `1e-9` slack keeps a decimal endpoint such as `0.3` (where `0.3 / 0.1` is `2.9999999999999996`) from being dropped.
- Round each `index * step` to the step's decimal places, so no tick carries float noise such as `0.30000000000000004`.
- `min === max` returns `[min]`. `count` under 1, `min > max`, and a non-finite argument return `[]`.

| Call                     | Result                       |
| ------------------------ | ---------------------------- |
| `niceTicks(0, 100, 5)`   | `[0, 20, 40, 60, 80, 100]`   |
| `niceTicks(0, 87, 4)`    | `[0, 20, 40, 60, 80]`        |
| `niceTicks(0, 1, 5)`     | `[0, 0.2, 0.4, 0.6, 0.8, 1]` |
| `niceTicks(0, 0.3, 3)`   | `[0, 0.1, 0.2, 0.3]`         |
| `niceTicks(0.1, 0.3, 2)` | `[0.1, 0.2, 0.3]`            |
| `niceTicks(3, 47, 5)`    | `[10, 20, 30, 40]`           |
| `niceTicks(-50, 50, 4)`  | `[-40, -20, 0, 20, 40]`      |
| `niceTicks(7, 7, 5)`     | `[7]`                        |
| `niceTicks(0, 100, 0)`   | `[]`                         |

## Acceptance criteria

- [ ] The three modules export exactly these names and no others: `linear`, `log10`, `time`, `band`, `quantize`; `line`, `area`, `stack`; `niceTicks`. A test asserts the export lists with `Object.keys(await import(…)).sort()`.
- [ ] `chart.test.ts` asserts every row of every sample table above and both `stack` samples.
- [ ] `log10` returns a finite number for 0, a negative number, `NaN`, and `Infinity`, and `linear` returns a finite number for a zero-width domain.
- [ ] `time(...).ticks` passes the three samples above, with inputs built from local `Date` constructors, and a test asserts hourly ticks are strictly increasing, each is a whole local hour, and, for an unthinned domain inside one UTC offset, consecutive gaps are 3,600,000 ms.
- [ ] `line` and `area` skip non-finite points, round to 2 decimals, and return `""` for no finite point.
- [ ] `niceTicks(0, 1, 5)` and `niceTicks(0, 0.3, 3)` hold no value with more than 2 decimal places, and `niceTicks(0, 0.3, 3)` returns `[0, 0.1, 0.2, 0.3]` and `niceTicks(0.1, 0.3, 2)` returns `[0.1, 0.2, 0.3]`, so both decimal endpoints are tested.
- [ ] The three modules contain none of `window`, `document`, `fetch`, `Date.now`, `localStorage`, and no comment or URL string.
- [ ] No file outside the four listed under "Files to create / modify" is changed.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including `chart.test.ts` and every test that was green before.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `rg -n '\bwindow\b|\bdocument\b|\bfetch\(|Date\.now|localStorage|//|/\*' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-scale.js packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-path.js packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-axis.js` prints nothing (the modules hold no comment and no URL string).
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-scale.js packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-path.js packages/monitor/skills/usage-dashboard/dashboard/dist/modules/chart-axis.js packages/monitor/skills/usage-dashboard/dashboard/chart.test.ts` lists all four paths.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                        | 2–3 (below bar)                                                                                                                             | 4–5 (pass)                                                                                                               |
| ----------------------- | ------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Correctness             | ×3     | A sample table row fails, or an export is missing or renamed      | Samples pass, but a zero, negative, non-finite, empty, or zero-width input yields `NaN`, `Infinity`, or a throw, or ticks carry float noise | Every sample and every stated edge rule holds; day ticks survive a 23- or 25-hour local day                              |
| Test coverage           | ×2     | No `chart.test.ts`, or it only checks that functions exist        | Happy-path rows only; empty input, zero, and non-finite input untested, or time tests depend on the machine's time zone                     | Every export tested with its sample rows plus empty, zero, non-finite, and inverted-range cases; passes in any time zone |
| Interface & readability | ×1     | A module touches the DOM, a global clock, or returns SVG elements | Pure, but with extra exports, options, or a helper used once                                                                                | Exactly the nine exports with the given signatures; each function reads top to bottom without indirection                |
| Assumptions & docs      | ×1     | Files outside the four are edited, or comments narrate the code   | Unexplained constants beyond the tick rule and the 48-hour switch                                                                           | Only the constants this file names appear; nothing outside the file list is touched; no comment                          |

## Out of scope

- Axis, grid, or legend markup — Deferred. Reason: each panel partial writes its own `<svg>` and uses the shared `chart`, `grid`, `axis`, and `legend` classes the shell sheet defines.
- An `arc` or pie helper — Not built. Reason: the approved design has no donut, ring, or gauge.
- Curve smoothing — Not built. Reason: the hand-drawn look comes from the shell's `#pencil` SVG filter, applied in CSS, not from path geometry.
- Tooltip and hover logic — Deferred. Reason: the shell owns one tooltip, driven by a `data-tip` attribute on each mark.
- Colour and series-slot assignment — Deferred. Reason: the store assigns slots and `tokens.css` holds the colours.

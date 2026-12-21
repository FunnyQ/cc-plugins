# PANELS-01: Pulse panel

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
> **Status**: done

## Goal

The first board answers "how fast am I burning and how much quota is left": one burn-down leaf per quota window with a forecast, the live sessions, and today's usage.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-pulse.js` (new) — pure forecast, burn curve, window view, default front, headline.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-pulse.test.ts` (new) — `bun:test` suite for every export of `derive-pulse.js`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-pulse.js` (modify) — replace the stub with the real `PulsePanel(store)`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-pulse.html` (modify) — replace the empty section with the leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-pulse.css` (modify) — the cascade layout and nothing the shell sheet already defines.

Touch no other file. The store, the format module, the chart modules, the shell, and `tokens.css` already exist and belong to other work. When a store field, a format function, a shared class, or a token named below is missing, stop and report it. Do not add it.

## Implementation notes

Write `derive-pulse.test.ts` first, then the code.

### What already exists (consume, never edit)

From `dist/modules/store.js`, on the reactive store the panel factory receives:

- `store.quotaWindows` → `[{ id, provider, label, window, stale, capturedAt, buckets }]` for `claude-5h`, `claude-week`, `codex-week`, in that order; a `null` window is left out, so the array holds 0 to 3 entries. `buckets` is `[{ tMs, tokens }]` from the window start to `store.nowTick`, and is empty when `window.resetAt` is `null`. `stale` is already computed (server flag, a `null` `capturedAt`, or a reading over 5 minutes old). `capturedAt` is an ISO string or `null`.
- `window` is a `LimitWindow`: `{ usedPercent: number | null, resetAt: string | null, elapsedPercent: number | null, remainingMs: number | null, durationMs: number }`. Never use `elapsedPercent` or `remainingMs`: the server computed them when it built the payload.
- `store.todayUsage` → `{ costUSD, tokens, sessions }` for the current local day, all providers.
- `store.liveSessions` (each is `{ provider, id, projectName, cwd, status, statusSource, updatedAt, ageMs, isStale, transcriptPath, model, cockpit }`; `status` is `busy`, `idle`, `waiting`, `active-inferred`, or `recent`), `store.cockpitUp`, `store.nowTick`, `store.openInCockpit(session)`. The store owns the 1Hz clock, its pause, and the rule that opening does nothing while `cockpitUp` is false. The panel only binds them.
- `store.stats?.usageLimits ?? null` and `store.stats?.codexUsageLimits ?? null` for the `error` and `source` text of the "All windows" leaf. `store.stats` is `null` before the first response and during a host switch, and hidden panels still evaluate their bindings (`v-show` only sets `display`), so the panel reads the payload only through store getters or as `store.stats?.x ?? <default>`, never as `store.stats.x`.

From `dist/modules/format.js`: `formatUSD`, `formatTokens`, `formatPercent`, `formatDuration`, `formatDateTime`, `formatAgo(ms, now)`, `providerLabel`, `clampPercent(n)`, `formatFigure(n, kind)`.

From the chart modules: `linear(domain, range)` and `time(domainMs, range)` (`chart-scale.js`, each with `.ticks(count)`), `line(points)` and `area(points, baselineY)` (`chart-path.js`), `niceTicks(min, max, count)` (`chart-axis.js`).

Shared classes from the shell sheet, to use and never redefine: `leaf`, `ringed`, `tilt-a`, `tilt-b`, `c4`, `c8`, `big`, `huge`, `sub`, `warn`, `num`, `n`, `row`, `kv`, `scroll`, `click`, `inert`, `dot`, `chart`, `grid`, `axis`, `pencil`, `sk`, `stamp` (with `flow`, `muted`), `flag`, `clip`. The SVG filters `#pencil` and `#rough` and the tooltip element live in the shell; put a tooltip on a mark with `:data-tip="…"`.

### `derive-pulse.js` (pure: no `Date.now()`, `document`, or global `window`; the `window` field of a quota entry is data)

```js
export function forecast(limitWindow, nowMs)
// → { state, ratePerMs, projectedPercentAtReset, crossesAtMs }
export function burnCurve(quotaWindow, nowMs) // → [{ tMs, percent }]
export function windowView(quotaWindow, nowTick) // → { state, forecast, curve }
export function defaultFront(views) // → index into views, or -1 for []
export function headline(views, frontIndex) // → { figure, caption }
```

`forecast`, checked in this order:

1. `usedPercent` is `null` → `"unavailable"`.
2. `resetAt` parses to a time at or before `nowMs` → `"expired"`.
3. `resetAt` is `null`, or `elapsedMs = nowMs − (resetMs − durationMs)` is at or under 0 or not finite → `"percent-only"`.
4. Otherwise `"forecast"`: `ratePerMs = usedPercent ÷ elapsedMs`, `projectedPercentAtReset = ratePerMs × durationMs`, `crossesAtMs = windowStartMs + 100 ÷ ratePerMs` when the projection is 100 or more, else `null`.

The three numbers are `null` in every state but `"forecast"`. A `usedPercent` of 0 in the forecast state gives rate 0, projection 0, and a `null` crossing.

`burnCurve`: cumulative tokens of `buckets` at or before `nowMs`, from the window start (`resetMs − durationMs`, percent 0) to `nowMs`, scaled so the last point's `percent` equals `usedPercent`. When the bucket tokens sum to 0 or to a non-finite number (an empty array included), return the straight line `[{ tMs: startMs, percent: 0 }, { tMs: nowMs, percent: usedPercent }]`. When `forecast(quotaWindow.window, nowMs).state` is not `"forecast"`, return `[]`. Percentages are not clamped here; clamp with `clampPercent` only when plotting.

`windowView`, in this order:

1. `f = forecast(quotaWindow.window, nowTick)` first. When `f.state` is `"expired"`, `"unavailable"`, or `"percent-only"`, that result stands: return `{ state: f.state, forecast: f, curve: [] }`. A stale percent-only entry keeps that state, and its leaf prints the capture age beside the percentage.
2. Only then, when `quotaWindow.stale` (so `f.state` is `"forecast"`): with a `null` `capturedAt`, return state `"percent-only"` and an empty curve. Otherwise return state `"stale"`, `curve = burnCurve(quotaWindow, capturedAtMs)` (so only buckets at or before the capture time count and the curve ends there), and `forecast` computed at `capturedAtMs` with `crossesAtMs` set to `null`.
3. Otherwise `{ state: f.state, forecast: f, curve: burnCurve(quotaWindow, nowTick) }`.

Sample: a 5-hour window (`durationMs: 18000000`) that resets at `T + 2h`, `usedPercent: 60`, `nowMs = T` → elapsed 3h, `ratePerMs = 60 ÷ 10800000`, `projectedPercentAtReset = 100`, `crossesAtMs = T + 2h`. The same window with `usedPercent: 30` → projection 50, `crossesAtMs: null`.

`defaultFront`: the index with the highest `forecast.projectedPercentAtReset` (a `null` counts as lower than any number), ties broken by the highest `usedPercent`, then by the lowest index.

`headline`: the figure is `formatFigure(usedPercent, "percent")` of the front view when its state is `"forecast"`; `"?"` when it is `"stale"`, `"expired"`, `"unavailable"`, or `"percent-only"` with a stale reading; `""` with no view. The caption is one sentence: with a crossing time, "`<label>` runs out at `<HH:MM>`, before it resets."; in the forecast state without one, "`<label>` lands at `<n>`% by reset."; otherwise the state line from the table below; `""` with no view. `headline` receives views that already carry `label` and `usedPercent`; pass formatted strings in rather than importing the clock.

### `panel-pulse.js`

```js
export function PulsePanel(store) // → { figure, caption, views, front, frontIndex, setFront(i), liveRows, today, ... }
```

- `views` is a getter mapping `store.quotaWindows` through `windowView(entry, store.nowTick)`, each joined with its entry's `id`, `label`, `provider`, `capturedAt`, and the SVG path strings for its chart.
- `pickedFront` is panel-local state (`null` at first) holding the picked window's stable `id` (`claude-5h`, `claude-week`, `codex-week`), never an index. `frontIndex` is the index of the view whose `id` equals `pickedFront`; when that id is gone after a refresh (or `pickedFront` is `null`), it is `defaultFront(views)`. `setFront(i)` stores `views[i].id`. This state lives on the panel object, never in the store.
- `figure` and `caption` are getters over `headline`. `figure` is at most four characters.
- The object is wrapped with `reactive()` by the boot code. The partial carries no `v-scope` and reads the root scope by name: `pulse.views`, `store.cockpitUp`.

### `panel-pulse.html`

Root element: `<section class="panel panel-pulse">`. Leaves, per the approved mock:

1. **Cascade** (span 8, `c8`): one leaf per view. The front leaf is at `left: 0; top: 60px`; the second at `left: 8%; top: 28px; rotate(-.9deg)`; the third at `left: 14%; top: 0; rotate(1.4deg)`. Each is 86% of the cascade width and 500px tall, absolutely placed. A back leaf uses `--leaf-back`, shows only its title and percentage, and is a `<button>`: click or Enter calls `pulse.setFront(i)`; hover lifts it 8px (`transition: transform .18s cubic-bezier(.2, .9, .3, 1)`). The front leaf shows the label, the used percentage in `.huge`, the word "estimate", time to reset, and the burn-down chart.
2. **Live now** and **Today** (a span-4 column, `c4`): live rows from `store.liveSessions` with status, project, and running time against `store.nowTick`; each row is a button calling `store.openInCockpit(session)` and carries `inert` while `store.cockpitUp` is false. Today prints `store.todayUsage` cost, tokens, and sessions.
3. **All windows** (span 8): a table with one row per quota window: label, used percent, projected percent at reset, reset time, capture age.

Burn-down chart (hand-written SVG, no canvas): x is `time([startMs, resetMs], …)`, y is `linear([0, 100], …)`. Draw the curve with `line()` in the `pencil` class (2px), a dashed straight continuation from the last point to the projection at reset, a rule at 100%, and `grid`/`axis` ticks. Clamp plotted percentages with `clampPercent`; a projection over 100 stops at the 100% rule at `crossesAtMs`. The printed number is never clamped. A hover target wider than the line carries `:data-tip` with the time and percentage.

Props: the front leaf carries the `stamp` "Out at `<HH:MM>`" in `--warn` and the `clip` when `crossesAtMs` is set; the `flag` marks the default front window when another leaf is in front.

States this panel draws:

| State                                                     | Drawing                                                                                                                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No window (drawn only when `store.quotaWindows` is empty) | one leaf in place of the cascade; the "All windows" leaf explains that readings arrive from the Claude Code and Codex sessions on this machine                                              |
| `percent-only`                                            | the percentage, no chart, the line "No reset time in the last reading."                                                                                                                     |
| `stale`                                                   | the used percentage, the reset time, and the capture age; chart at 45% opacity ending at the capture time, muted stamp "Stale · captured `<formatAgo>`", no crossing time, board figure "?" |
| `expired`                                                 | no chart, the line "Window has reset. Waiting for the next reading.", board figure "?"                                                                                                      |
| `unavailable`                                             | no percentage, no chart, the line "No usage figure in the last reading."                                                                                                                    |
| Cockpit down                                              | live rows inert, the leaf title says cockpit is not running, one line names `cockpit server`                                                                                                |
| No live session                                           | the Live now leaf says "Nothing running."                                                                                                                                                   |

Loading, load error, and the empty-range leaf belong to the shell. Pulse stays visible when the range holds no usage, because its data is not range-bound.

### `panel-pulse.css`

- Every class it defines starts with `panel-pulse` or `pulse-`.
- No colour literal (`rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are not literals and are allowed), and no custom property whose name starts with `--s`, `--q`, `--h-`, `--leaf`, or `--ink`. Take colours from existing tokens (`--leaf-back`, `--warn`, `--ink-2`, `--metal`, `--h-rhythm`).
- Under 900px wide the cascade becomes three stacked static leaves, each showing its chart, with no tilt, flag, or clip; a stamp sits in the flow (`stamp flow`).
- Wrap the hover lift in `@media (prefers-reduced-motion: no-preference)`.

## Acceptance criteria

- [x] `derive-pulse.js` exports `forecast`, `burnCurve`, `windowView`, `defaultFront`, and `headline` with the signatures above and reads no clock, DOM, storage, or network (no `window.location`, `document`, `Date.now`, `localStorage`, or `fetch(`; the `window` field of a quota entry is data and allowed).
- [x] `forecast` returns each of the four states for its input, with all three numbers `null` outside `"forecast"`, and never returns `NaN` or `Infinity` (covered for `usedPercent` 0, `null` fields, elapsed 0, and a negative elapsed).
- [x] `burnCurve` ends at `usedPercent`, returns the two-point straight line for empty and zero-token buckets, and returns `[]` outside the forecast state.
- [x] `windowView` reports `"expired"` for a reading that is both stale and past its reset, keeps `"percent-only"` (empty curve) for a stale entry with no reset time, returns `"percent-only"` with an empty curve for a stale forecastable reading with a `null` `capturedAt`, and for `"stale"` a curve whose last `tMs` is the capture time with a `null` `crossesAtMs`.
- [x] `defaultFront` follows projection, then used percent, then index, and returns `-1` for `[]`.
- [x] `PulsePanel(store).figure` is at most four characters for every state, and `figure` and `caption` are `""` when `store.quotaWindows` is empty (tested with a plain-object store).
- [x] `panel-pulse.html` has no `v-scope` and no colour literal in a `style="` attribute, and `panel-pulse.css` holds no colour literal.
- [x] Every selector in `panel-pulse.css` starts with a `.panel-pulse` or `.pulse-` class, so no shared shell class is redefined.
- [x] On `createStore(fakeDeps)` that was never started (`store.stats` is `null`), `derive-pulse.test.ts` builds `PulsePanel(store)` and reads `figure`, `caption`, and every getter the partial binds; none throws.
- [x] The front leaf is remembered by window `id`: a test picks a back leaf, refreshes `store.quotaWindows` in a new order, and the same window is still in front; when the picked `id` is gone, `frontIndex` is `defaultFront(views)`.
- [x] (debrief) Open `docs/token-atlas-redesign/design/mock.html#pulse` beside the running dashboard at `#pulse`, in light and dark, at 1280 and 420 wide: the cascade, the Live now and Today column, and the All windows table match the mock's layout, type, and props.

## Verification

- [x] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including `derive-pulse.test.ts`.
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `rg -n 'v-scope' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-pulse.html` prints nothing.
- [x] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-pulse.css` prints nothing.
- [x] `rg --pcre2 -n '^\s*\.(?!panel-pulse\b|pulse-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-pulse.css` prints nothing.
- [x] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-pulse.html` prints nothing.
- [x] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-pulse.js` prints nothing.
- [x] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-pulse.js packages/monitor/skills/usage-dashboard/dashboard/derive-pulse.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-pulse.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-pulse.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-pulse.css` lists all five paths.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                    | 2–3 (below bar)                                                                              | 4–5 (pass)                                                                                                               |
| ----------------------- | ------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Correctness             | ×3     | forecast math wrong, or a state draws the wrong leaf          | fresh windows right; stale-and-expired order, null capture time, or zero-token buckets drift | every state in the table draws as specified; expiry is judged on the real clock first; no `NaN` reaches the DOM          |
| Test coverage           | ×2     | no derive test                                                | forecast happy path only                                                                     | all five exports tested, including null fields, elapsed at or under 0, empty buckets, stale, expired, and the tie-breaks |
| Interface & readability | ×1     | derive file reads the clock or the DOM; panel edits the store | pure, but view state leaks into the store or the partial uses `v-scope`                      | pure derive file, panel-local front state, shared classes reused, no redefinition                                        |
| Assumptions & docs      | ×1     | a file outside the five is touched                            | a missing store field is worked around silently                                              | the estimate is labelled on the leaf; anything missing upstream is reported, not patched                                 |

## Out of scope

- Storing quota history — Deferred. Reason: the forecast is a linear extrapolation plus the hourly token shape; no history table exists.
- Changing the live poll, the clock, or `openInCockpit` — they belong to the store module.
- Loading, error, and empty-range leaves — the shell draws them.
- Spend, budget, and range-bound numbers — other panels own them.

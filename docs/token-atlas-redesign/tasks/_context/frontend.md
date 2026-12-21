# Frontend architecture

All paths are relative to `packages/monitor/skills/usage-dashboard/dashboard/`.

## Files and owners

| File                                                                                                                                                                              | Created by                                   | Later modified by                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------- |
| `store.test.ts`                                                                                                                                                                   | store task                                   | cleanup task, only to add a missing ported test |
| `dist/modules/store.js`, `dist/modules/format.js`, `format.test.ts`                                                                                                               | store task                                   | nobody                                          |
| `dist/modules/chart-scale.js`, `chart-path.js`, `chart-axis.js`, `chart.test.ts`                                                                                                  | chart task                                   | nobody                                          |
| `dist/index.html`, `dist/app.js`                                                                                                                                                  | exist; rewritten by shell task               | nobody                                          |
| `dist/partials/shell.html`, `dist/styles/tokens.css`, `dist/styles/shell.css`, `dist/modules/shell.js`, `dist/fonts/archivo-latin.woff2`, `dist/fonts/jetbrains-mono-latin.woff2` | shell task                                   | nobody                                          |
| `dist-integrity.test.ts`                                                                                                                                                          | shell task                                   | cleanup task only                               |
| `css-vars.test.ts`                                                                                                                                                                | exists; shell task makes its globs recursive | nobody                                          |
| `dist/modules/panel-<name>.js`, `dist/partials/panel-<name>.html`, `dist/styles/panel-<name>.css`                                                                                 | shell task (stubs)                           | that panel's task only                          |
| `dist/modules/derive-<name>.js`, `derive-<name>.test.ts`                                                                                                                          | that panel's task                            | nobody                                          |

Panel names: `pulse`, `spend`, `cache`, `allocation`, `sessions`, `rhythm`, `system`.

## Boot

`index.html` holds `<div id="dashboard-root"></div>` and `<script type="module" src="/app.js">`. `app.js` fetches `/partials/shell.html` into `#dashboard-root` (its root element is `<div id="app" class="app" v-scope @vue:mounted="mounted()" @vue:unmounted="unmounted()">`), (a boot makes one attempt with a 30-second deadline; when the shell or any partial fails or the deadline passes, it aborts the other fetches and replaces `#dashboard-root` with a plain-text message and a "Reload" button that calls `location.reload()`; there is no in-page retry) fills every `[data-partial]` placeholder in parallel (the fetched markup becomes the placeholder's children, in document order; the placeholder element stays, since it carries `v-show`), then mounts petite-vue on `#app` and calls `store.start()`.

Reactivity rules, which the vendored petite-vue forces:

- `app.js` imports `{ createApp, reactive }` from `/vendor/petite-vue.es.js` and builds `const store = reactive(createStore(deps))`. petite-vue returns a proxy and leaves the original object inert, so every later reference (panel factories, `createRoot`, `store.start()`) uses that proxy and never the raw object.
- Each panel object is wrapped once: `reactive(PulsePanel(store))`.
- `#app` itself carries `v-scope`. Without it petite-vue mounts only the descendant scopes and skips the shell's own bindings.
- No panel partial carries `v-scope`. A child scope copies property descriptors onto a new object, so a primitive changed through it would not reach `active.figure`. Panel markup reads the root scope by name: `pulse.windows`, `store.theme`.

## Store (`dist/modules/store.js`)

```js
export function createStore(deps) // deps: { fetch, storage, now, setInterval, clearInterval, document, open, location, matchMedia, setTimeout, clearTimeout }
```

Returns a plain object petite-vue makes reactive. Every dependency is injected so `store.test.ts` runs without a DOM.

State: `stats`, `loading`, `refreshing`, `error`, `hostKey`, `rangeKey` (`"24h" | "7d" | "30d" | "90d" | "all"`), `rangeOffset`, `providerKey`, `liveSessions`, `cockpitUp`, `cockpitPort`, `nowTick`, `theme`, `pricingRefreshing` (true while a pricing refresh is in flight), `pricingError` (`string | null`, the last refresh failure), `panel` (one of the seven panel names; read from `deps.location.hash` at `start()`, `pulse` when the hash names no panel).

Methods: `start()`, `stop()`, `refresh()`, `setHost(id)`, `setRange(key)`, `stepRange(direction)`, `resetRange()`, `setProvider(key)`, `toggleTheme()`, `setPanel(name)` (ignores an unknown name; writes `deps.location.hash` only when it differs), `syncPanel()` (reads `deps.location.hash` and sets `panel` to the name it holds, or to `pulse` for an empty or unknown hash; never writes the hash, so Back adds no history entry; `start()` calls it once), `hostSlot(hostId)`, `slotOf(modelKey)`, `seriesColor(slot)`, `openInCockpit(session)`, `openLedgerInCockpit(row)`, `canOpenLedgerRow(row)`, `refreshPricing()`, `exportJSON()`, `exportModelsCSV()`, `exportProjectsCSV()`.

Derived, as getters, filtered by host, range, range offset, and provider: `window` (`{ fromMs, toMs, label, isHourly }`), `daily`, `hourly`, `ledger`, `byModel`, `projects`, `summary`, `previous` (the same shapes for the window before, or `null`), `hostOptions`, `canStepBack`, `canStepForward`, `modelSlots`, `ledgerAvailable`, `allProjects`, `quotaWindows`, `todayUsage`, `monthDaily`, `heatmapMatrix`.

Before the first stats response, and while a host switch is pending, `stats` is `null`: `setHost(id)` sets `stats = null` and `loading = true` before it fetches, and the automatic fallback to "all" after a removed host or a 400 goes through the same transition, so no view or export ever shows one host's data under another host's name. The store keeps the last validated `hosts` list in its own state, apart from `stats`, so `hostOptions` still lists "All" and every known host while a switch is pending or after it failed, and the shell keeps its host select usable then. With `stats` `null`, `window` still returns an object, `{ fromMs: 0, toMs: 0, label: "", isHourly: <true when rangeKey is "24h"> }`, and every other getter returns an empty value (`[]`, `null`, `0`, an empty `Map`, a zeroed object) and never throws, and the three exports do nothing. Hidden panels still evaluate their bindings, because `v-show` only sets `display`, so a panel reads the payload through store getters or as `store.stats?.x ?? <default>`.

`daily` and `monthDaily` rows always carry `costUSD`: a row the payload left without one gets its token-proportional share of `summary.estimatedCostUSD`. `byModel`, whenever the store rebuilds it for a range or provider, sums every finite `cacheSavingsUSD` of its source rows (a missing value counts as 0) along with the token and cost fields.

`ledger` never contains a session whose path is a temp directory (`isTempPath` in `format.js`), in any range. The payload's ledger always holds the local machine's sessions and carries no host field, so `ledger` is `[]` and `ledgerAvailable` is `false` when the picked host is neither `"all"` nor the host whose `local` is `true`. With `"all"` picked the Sessions panel labels its leaves "this machine".

`openInCockpit(session)` takes a live session and opens `http://localhost:<cockpitPort>/?session=<id>&provider=<provider or "claude">&project=<cwd>` through `deps.open(url, "_blank", "noopener")`, built with `URLSearchParams`. `canOpenLedgerRow(row)` is true when `cockpitUp` is true and the row's id, with the leading `row.provider + ":"` removed, matches `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` for `claude` and `codex`, or is non-empty for any other provider. `openLedgerInCockpit(row)` does nothing unless that holds, then opens the same URL shape with the stripped id, `row.provider`, and `row.projectPath`.

Three getters ignore the picked range and offset, because the views they feed are about now, and one follows the range:

- `quotaWindows` → `[{ id, provider, label, window, stale, capturedAt, buckets }]` for `claude-5h`, `claude-week`, `codex-week`, in that order, leaving out a window that is `null`. `buckets` is `[{ tMs, tokens }]`: the hourly tokens of that provider's models (key prefix `provider + ":"`) from the window's start to `nowTick`, whatever the provider filter says. `buckets` is empty when `resetAt` is `null`. `stale` is true when the server says so, when `capturedAt` is `null`, or when `nowTick` is more than 5 minutes past `capturedAt`.
- `todayUsage` → `{ costUSD, tokens, sessions }` for the current local day, all providers.
- `monthDaily` → the provider-filtered daily rows of the current calendar month through today.
- `heatmapMatrix` → 7 × 24 counts, row index `Date#getDay()`, for the picked range: `weekHourMatrix` for all history, the sum of `dailyHourCounts` over a bounded daily range, the ledger rows of the window for 24h. Only the 24h branch honours the provider filter, because the other two sources carry no provider; the Rhythm panel prints "all providers" beside the heatmap title when a provider is picked and the range is not 24h. The 24h branch returns `null` when `ledgerAvailable` is false, and the panel then prints "Hourly detail is kept for this machine only."

All four use the loaded payload, so they follow the picked host.

Request lifecycle:

- `start()` owns one 60-second timer that refetches stats while `deps.document` is visible, the 3-second live poll, and the 1Hz clock. `stop()` clears all three, removes the visibility listener the store registered in `start()`, and aborts every outstanding request and its deadline timer. The timer skips a tick while a stats request is outstanding, so a slow server is never starved.
- Stats requests keep a generation number. A response or an error applies only when its generation is still current, and only the current generation's settle clears the outstanding flag. A stats request aborts after 30 seconds and counts as an error. A pricing refresh aborts after 20 seconds, clears its flag, and sets `pricingError`. A response of HTTP 200 whose body has `openRouterError` set or `writtenCount` 0 is also a failure: it sets `pricingError` to `openRouterError`, or to `"No matching prices were written"` when that is empty, and still refetches stats. A host pick, a newer stats request, and `stop()` each advance it.
- The live poll and the pricing refresh are single-flight: each holds an in-flight flag that its own `finally` always clears, whatever happened meanwhile. A host pick does not touch either, since neither request names a host. `stop()` advances a store-wide run number, and a live or pricing response that started under an older run number is dropped. A pricing refresh that succeeds under the current run number triggers one stats refetch for the host picked at that moment; a completion from an older run has no effect.
- `nowTick` also updates on every applied stats response and when the document becomes visible again, so an expired quota window is noticed with no live session.

`allProjects` is every project of the loaded payload over all history, ordered by cost, with no cap. It ignores the range, because a project row carries no dates. With a provider picked, each project's numbers come from its `providers[<provider>]` entry and a project without that entry is left out. With a provider picked, each project's `models` holds only the rows whose `provider` equals the pick. Both CSV exports prefix a text cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return with a single quote, so a spreadsheet shows it as text; numeric cells are untouched. `projects` is the same list, and `exportProjectsCSV()` writes it: the projects export respects the provider and is all-history.

`hostSlot(hostId)` returns `1`–`6` by the host's position in `hostOptions` without the "All" entry, and `0` from the seventh host on. Host series use `seriesColor(hostSlot(id))`.

`modelSlots` is a `Map` from model key to a series slot `1`–`6`: the six models with the highest all-time cost in the loaded payload, before any range or provider filter, in that order. `slotOf(modelKey)` returns the slot, or `0` for every other model. A filter never moves a model to another slot. `seriesColor(slot)` returns `"var(--s1)"` … `"var(--s6)"`, and `"var(--s-other)"` for `0`.

Panels read these getters and never re-filter raw `stats` by range or provider themselves. Fields the store does not filter (`usageLimits`, `codexUsageLimits`, `budget`, `pricingMeta`, `dataHealth`, `hosts`, `weekHourMatrix`, `dailyHourCounts`, `dailyByHost`) are read from `store.stats`.

## Format (`dist/modules/format.js`)

`formatUSD(n)`, `formatTokens(n)` (compact: 1.2K, 3.4M, 5.6B), `formatPercent(n)`, `formatDuration(ms)`, `formatDate(date)`, `formatDateTime(ms)`, `formatAgo(ms, now)`, `modelLabel(key)`, `providerOf(key)`, `providerLabel(key)`, `isTempPath(path)` (true for `/^(\/private)?\/(tmp|var\/folders)(\/|$)/`), `clampPercent(n)` (0–100, for drawing only), `formatFigure(n, kind)` (at most four characters for the board: `kind` `"usd"` gives `$87`, `$1.2K`; `"percent"` gives `64%`; `"count"` gives `101`, `1.2K`; a non-finite `n` gives `"?"`).

## Chart primitives (pure)

```js
// chart-scale.js
export function linear(domain, range)   // → (v) => number, with .invert and .ticks(count)
export function log10(domain, range, floor) // values <= 0 map to range[0]; never NaN or -Infinity
export function time(domainMs, range)   // .ticks(count) returns local day or hour boundaries
export function band(keys, range, padding) // → (key) => start, with .bandwidth
export function quantize(level, steps) // level 0–1 → integer 0…steps-1; a level <= 0 or non-finite returns -1 ("no value")
// chart-path.js
export function line(points)            // [{x,y}] → "M…L…"; skips non-finite points
export function area(points, baselineY) // closed path
export function stack(rows, keys)       // → per key, [{ y0, y1 }]
// chart-axis.js
export function niceTicks(min, max, count) // → number[]
```

## Shell (`shell.html`, `shell.css`, `shell.js`)

The shell owns everything every panel shares. `_context/design.md` gives the values.

- Markup: `.app` grid with the board margin (brand, debossed figure, caption), the board (`<main class="board">`: the controls leaf, then seven panel slots), and the tab rail. One hidden `<svg>` defines the filters `#pencil` and `#rough`. One `#tip` element is the tooltip.
- `shell.js` exports `bootShell(root, fetchFn, doc, timers)` (loads the shell and the partials, and, on a failed or timed-out fetch, draws the plain-text message with its "Reload" button and resolves `false`; the deadline timer is cleared on every exit) and `createRoot(store, panels, doc = document)` → the petite-vue root scope `{ store, pulse, spend, cache, allocation, sessions, rhythm, system, active }`, plus `mounted()` and `unmounted()` methods (`unmounted()` removes the listeners `mounted()` added and calls `store.stop()`), where `active` is a getter returning the panel object named by `store.panel`. `mounted()` sets `document.body.dataset.panel` and `document.documentElement.dataset.theme` and keeps them current, does nothing when `unmounted()` already ran (petite-vue queues `vue:mounted` in a microtask, so an immediate unmount can run first), calls `store.syncPanel()` on every `hashchange` (registered on `doc.defaultView`, since the event fires on the window, not the document), registers the one `keydown` listener for range stepping (ArrowLeft and ArrowRight call `store.stepRange`, skipped when the event target is an input, select, textarea, contenteditable, or a `[role="tab"]`, or when Alt or Shift is held; the store registers no key listener), and shows `#tip` for the nearest `[data-tip]` under the pointer or the focused element.
- A panel slot is the shell's: `<div class="panel-slot" v-show="store.panel === '<name>'" data-partial="panel-<name>"></div>`. `.panel-slot` and `.panel` are `display: contents`, so a panel's leaves are direct grid items of the board.
- The board margin shows `active.figure` and `active.caption`. While `store.loading` or `store.error` is set, the shell shows its own loading or error leaf and hides the slots. When the filtered range holds no usage, the shell shows its empty leaf in place of `spend`, `cache`, and `rhythm` only. `pulse`, `system`, `allocation`, and `sessions` draw from data that is not bound to the range, or own a state of their own.
- Shared classes, defined only in `shell.css`, for panels to use and never redefine: `leaf`, `ringed`, `tilt-a`, `tilt-b`, `c4`, `c5`, `c6`, `c7`, `c8`, `big`, `huge`, `sub`, `warn`, `num`, `n`, `row`, `kv`, `seg`, `btn`, `scroll`, `click`, `inert`, `dot`, `sw`, `legend`, `badge`, `chart`, `grid`, `axis`, `pencil`, `bar`, `cell` (with `data-q="0"`…`"5"` or `"e"`), `mx`, `chips`, `chip`, `sk`, `stamp` (with `flow`, `muted`), `flag`, `clip`.

## Panel seam

```js
// dist/modules/panel-<name>.js
export function <Name>Panel(store) { return { figure, caption, /* getters over store and derive-<name>.js */ } }
```

- `figure` is a getter returning a string of at most four characters for the board's debossed figure; `caption` is a getter returning one sentence. Both return `""` when the panel has nothing to say.
- A panel partial's root element is `<section class="panel panel-<name>">`, with no `v-scope`. Its expressions name the panel object: `pulse.figure`, `spend.trend`.
- A stub exports the function returning `{ figure: "", caption: "" }`, ships a partial with only that empty section, and an empty sheet.
- Every class a panel sheet defines starts with `panel-<name>` or `<name>-`. A panel sheet sets no colour literal and declares no custom property whose name starts with `--s`, `--q`, `--h-`, `--leaf`, or `--ink`.
- Each panel's `derive-<name>.test.ts` also builds `<Name>Panel(createStore(fakeDeps))` on a store that was never started and reads `figure`, `caption`, and every getter its partial binds: none throws.
- A panel puts a tooltip on a mark with `:data-tip="…"`. It never creates its own tooltip element.
- View state that belongs to one panel (the front leaf of the Pulse cascade, the ledger sort key, the picked project, the cost-or-tokens switch) lives on that panel's object, not in the store.

## Derivations (pure, one file per panel)

- `derive-pulse.js`: `forecast(limitWindow, nowMs)` → `{ state, ratePerMs, projectedPercentAtReset, crossesAtMs }`. `state` is `"unavailable"` when `usedPercent` is `null`; `"expired"` when `resetAt` is at or before `nowMs`; `"percent-only"` when `resetAt` is `null` or elapsed is `null` or at or under 0; otherwise `"forecast"`. Elapsed is recomputed from `resetAt`, `durationMs`, and `nowMs`, never taken from `elapsedPercent`. Rate = `usedPercent ÷ elapsedMs`. The three numbers are `null` unless the state is `"forecast"`; `crossesAtMs` is also `null` when the projection at reset is under 100. `burnCurve(quotaWindow, nowMs)` takes one entry of `store.quotaWindows` → cumulative `[{ tMs, percent }]` from the window start to now, scaled so the last point equals `usedPercent`; `buckets` whose tokens sum to 0 or to a non-finite number (an empty array included) give a straight line, and a state other than `"forecast"` gives `[]`. `windowView(quotaWindow, nowTick)` → `{ state, forecast, curve }` is what the panel calls, and it fixes the order: first `forecast(window, nowTick)`, and an `"expired"`, `"unavailable"`, or `"percent-only"` result stands (a stale percent-only entry keeps that state and the panel prints the capture age beside it); then, for a stale entry, `state` is `"stale"` with `curve` from `burnCurve(quotaWindow, capturedAtMs)` using only buckets at or before the capture time and no crossing time, or `"percent-only"` with an empty curve when `capturedAt` is `null`; otherwise the fresh forecast and `burnCurve(quotaWindow, nowTick)`. `defaultFront(views)` returns the index of the highest `projectedPercentAtReset`, then of the highest `usedPercent`, then `0`; `-1` for an empty list. The limit reading belongs to the local machine while the buckets belong to the picked host, so the curve's shape is an estimate; the panel labels it "estimate".
- `derive-spend.js`: `summarize(daily)` (sums rows; the store has already filled every `costUSD`), `delta(current, previous)` → `{ sign: "up"|"down"|"flat", pct }`, or `null` when there is no previous value, `budgetView(budget, monthDaily, nowMs)` (fed `store.monthDaily`), `trendSeries(rows, mode, slotKeys)`, `hostSeries(dailyByHost, hosts, days)` (used only when the host pick is all, the provider pick is all, the mode is cost, the range is daily, and the payload carries a non-empty `hosts` list and a `dailyByHost`), `anomalies(daily)` (against the median). In the 24h range `store.daily` is empty and `store.window.isHourly` is true: `summarize` and `trendSeries` then take `store.hourly` rows, which have the same shape with an hour for a date, and `anomalies` returns `[]`. `derive-cache.js` follows the same rule.
- `derive-cache.js`: `hitRate(usage)` = `cacheRead ÷ (input + cacheRead)`, 0 when the denominator is 0; `sumUsage(rows)` → one usage object `{ inputTokens, outputTokens, cacheReadTokens, cacheCreationTokens }`; `hitRateSeries(rows, timeOf)` → `[{ tMs, rate, inputTokens, cacheReadTokens }]` with `rate: null` for a row whose denominator is 0, so the line breaks there; `savings(byModel)` = Σ `cacheSavingsUSD ?? 0`; `composition(usage)`.
- Every derive file also exports `headline(…)` → `{ figure, caption }` for its panel object.
- `derive-allocation.js`: `matrix(projects, slotKeys, maxRows)` (called with `store.allProjects`, the keys of `store.modelSlots` in slot order, and 10) → `{ rows, cols, cells[{row,col,costUSD,share,level}] }`. Rows are the first `maxRows` projects; columns are the `slotKeys` models that have a cost above 0 in `projects`, in slot order, so at most 6 model columns plus one fold column. `share` is the cell's cost ÷ the total of all cells; `level` is the cell's cost ÷ the largest cell's cost. Every other project folds into one row and every other model into one column, both keyed `"other"` and labelled "`<n>` more". `modelTable(byModel)`; `projectDetail(project)`. The "Project detail" leaf holds a `<select>` listing every entry of `store.allProjects`. The panel keeps one `pickedPath` and exposes `effectivePath`: `pickedPath` when `allProjects` still holds it, else the first project's path, else `null`. The select, the highlighted matrix row, and the detail all read `effectivePath`; picking a matrix row sets the same pick, so a folded project is still reachable.
- `derive-sessions.js`: `points(ledger, floorUSD)` → `[{ id, row, tMs, costUSD, y, model, toolCalls, r }]` (`row` is the ledger row, for `store.openLedgerInCockpit`), a cost of 0 marked `floor: true` and drawn on a dotted floor row 14px under the plot, a cost between 0 and `floorUSD` clamped onto the `floorUSD` gridline, and a row with a `null` cost left out; `sortLedger(rows, key)`.
- `derive-rhythm.js`: `heatmap(matrix)` (fed `store.heatmapMatrix`) → 7 × 24 cells with `level` 0–1, rows reordered to start on Monday; `calendar(dailyHourCounts, activityDays, nowMs)` → ISO-week columns.
- `derive-system.js`: `isHostStale(host, nowMs)` (over 15 minutes), `hostSyncLabel(host, nowMs)`, `hostTitle(host, nowMs)`, `healthStatus(source)`, `pricingBasis(pricingMeta)`.

## Tests that guard the whole directory

- `css-vars.test.ts`: every `var(--name)` used in `dist/` is defined somewhere or carries a fallback.
- `dist-integrity.test.ts`: every `href`, `src`, `url(…)`, `data-partial`, and static `import` path found in `dist/index.html`, `dist/app.js`, `dist/partials/shell.html`, `dist/modules/shell.js`, `dist/styles/tokens.css`, and `dist/styles/shell.css` resolves to a file under `dist/`. The cleanup task widens it to every `.html`, `.js`, and `.css` file under `dist/` except `dist/vendor/`, once no orphan is left.

`dist-integrity.test.ts` asserts over the shell's own references until the cleanup task widens it. `css-vars.test.ts` reads every sheet under `dist/styles/` on purpose: a panel sheet that uses an undefined `var(--x)` fails it, and that is the panel task's failure to fix.

Path rules for `dist-integrity.test.ts`: a `data:` URI is skipped; a `url(#id)` or `href="#id"` must match an `id` defined in `shell.html`; any string literal in a `.js` file that starts with `/partials/` counts as a reference, whatever function receives it, which is how `shell.html` is reached through the injected fetch; every other reference is a file path that must resolve under `dist/`. The test also asserts that each `panel-<name>.js` exports a function named `<Name>Panel`. It never calls one, so it keeps passing when a panel replaces its stub.

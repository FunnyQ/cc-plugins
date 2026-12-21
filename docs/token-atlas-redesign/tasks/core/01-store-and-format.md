# CORE-01: Store and format modules

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/baseline.md`
>
> **Depends on**: none — foundation task
> **Blocks**: core/03
> **Status**: done
> **Models**: dev=opus/high

## Goal

The dashboard has one DOM-free store that owns every fetch, filter, preference, and timer, and one pure formatting module, both covered by tests that inject every dependency.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/store.js` (new) — `createStore(deps)`: state, methods, and derived getters.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/format.js` (new) — pure formatters and key helpers.
- `packages/monitor/skills/usage-dashboard/dashboard/store.test.ts` (new) — store behaviour with fake deps.
- `packages/monitor/skills/usage-dashboard/dashboard/format.test.ts` (new) — formatter cases.

Edit no other file. The old page keeps running beside these files: do not modify `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-app.js`, `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-utils.js`, or `packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts`, and do not import from them.

## Implementation notes

Write the tests first. Import the modules in tests the way `packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` imports a `dist/modules/*.js` file. Both modules are plain ES modules with no import outside `dist/modules/`; `store.js` may import `format.js`. `format.js` uses no `window`, `document`, `fetch`, `Date.now()`, or `localStorage`.

### Old code to read (read only)

Port the data logic; leave every drawing concern (Chart.js datasets, modal, bloom, scroll lock) behind. Line numbers are for `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-app.js` at the base commit:

| Lines         | What it holds                                                                                                                          |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 86, 1805–1815 | preference defaults, `loadPrefs`, `savePrefs`                                                                                          |
| 112–160       | `mounted` / `unmounted`: what starts and stops                                                                                         |
| 161–187       | theme apply and toggle                                                                                                                 |
| 188–235       | 60-second auto-refresh, `fetchLive` with its overlap guard and timeout (196–212), live polling, live clock                             |
| 236–300       | stats load: host request, removed-host and 400 reset, stale-response discard                                                           |
| 313–363       | `refreshPricing` and its single-flight guard (313–315)                                                                                 |
| 364–428       | range change, step, reset, arrow-key rule, host change                                                                                 |
| 429–442       | `hostOptions`                                                                                                                          |
| 511–602       | provider change, the three exports                                                                                                     |
| 603–1112      | provider options, `filteredDaily`, comparison window, range bounds and clamping, `summarizeDaily`, rolling ledger rows, hourly buckets |
| 1113–1130     | `filteredByModel`                                                                                                                      |
| 1461–1469     | month-to-date daily rows for the budget                                                                                                |
| 1596–1620     | `filteredLedger`                                                                                                                       |
| 1674–1720     | heatmap matrix per range                                                                                                               |
| 1880–1893     | `openInCockpit`                                                                                                                        |

Read all of `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-utils.js` (438 lines; its export list starts at line 405) for the formatters, `AUTO_REFRESH_MS` (60,000), and the prefs key.

### Format (`format.js`)

```js
export function formatUSD(n)
export function formatTokens(n) // compact: 1.2K, 3.4M, 5.6B
export function formatPercent(n)
export function formatDuration(ms)
export function formatDate(date)
export function formatDateTime(ms)
export function formatAgo(ms, now)
export function modelLabel(key)
export function providerOf(key) // "claude:claude-opus-4-7" → "claude"
export function providerLabel(key)
export function isTempPath(path) // /^(\/private)?\/(tmp|var\/folders)(\/|$)/
export function clampPercent(n) // 0–100, for drawing only
export function formatFigure(n, kind) // at most four characters
```

`formatFigure`: `"usd"` gives `$87`, `$1.2K`; `"percent"` gives `64%`; `"count"` gives `101`, `1.2K`; a non-finite `n` gives `"?"`. The result never exceeds four characters. Keep the output of the formatters the old utils already have.

### Store shape (`store.js`)

```js
export function createStore(deps)
// deps: { fetch, storage, now, setInterval, clearInterval, document, open, location, matchMedia, setTimeout, clearTimeout }
```

It returns a plain object: data properties, methods, and `get` accessors that read `this`. The caller wraps it with petite-vue's `reactive()` and uses only that proxy, so every method and getter must reach state through `this`, never through a closure over the raw object. Closure variables are fine for things that are not rendered (timer ids, generation counters, in-flight flags).

State: `stats`, `loading`, `refreshing`, `error`, `hostKey`, `rangeKey` (`"24h" | "7d" | "30d" | "90d" | "all"`), `rangeOffset`, `providerKey`, `liveSessions`, `cockpitUp`, `cockpitPort` (fallback 5858), `nowTick`, `theme`, `pricingRefreshing` (true while a pricing refresh is in flight), `pricingError` (`string | null`, the last refresh failure), `panel`.

Methods: `start()`, `stop()`, `refresh()`, `setHost(id)`, `setRange(key)`, `stepRange(direction)`, `resetRange()`, `setProvider(key)`, `toggleTheme()`, `setPanel(name)`, `syncPanel()`, `openInCockpit(session)`, `openLedgerInCockpit(row)`, `canOpenLedgerRow(row)`, `refreshPricing()`, `exportJSON()`, `exportModelsCSV()`, `exportProjectsCSV()`, `hostSlot(hostId)`, `slotOf(modelKey)`, `seriesColor(slot)`.

Getters: `window` (`{ fromMs, toMs, label, isHourly }`), `daily`, `hourly`, `ledger`, `ledgerAvailable`, `byModel`, `projects`, `allProjects`, `summary`, `previous` (the same shapes for the window before, or `null`), `hostOptions`, `canStepBack`, `canStepForward`, `modelSlots`, `quotaWindows`, `todayUsage`, `monthDaily`, `heatmapMatrix`.

### Preferences, theme, panel

- Preferences round-trip through `deps.storage` under `token-atlas:prefs:v1`: `hostKey` (default `"all"`), `rangeKey` (default `"24h"`), `providerKey` (default `"all"`). An unknown value normalises to its default.
- Theme is stored under `token-atlas:theme:v1`. With nothing stored, the first value comes from `deps.matchMedia("(prefers-color-scheme: dark)").matches`. `toggleTheme()` flips and stores it. The store sets no DOM attribute.
- The panel names are `pulse`, `spend`, `cache`, `allocation`, `sessions`, `rhythm`, `system`. `syncPanel()` reads `deps.location.hash` (without `#`) and sets `panel` to the name it holds, or to `pulse` for an empty or unknown hash; it never writes the hash, so Back adds no history entry. `start()` calls it once. `setPanel(name)` ignores an unknown name, otherwise sets `panel` and writes `deps.location.hash` only when it differs from the name.
- The store registers no keyboard listener and no `hashchange` listener; the shell registers both and calls `stepRange` and `syncPanel`.

### Requests and timers

- Stats URL: `/api/stats` for `"all"`, else `/api/stats?host=<encodeURIComponent(id)>`.
- The first fetch is always `/api/stats`. A saved host pick that the first payload lists in `hosts` is fetched next. A payload without `hosts` resets a saved pick and fetches nothing more.
- A picked host missing from a payload, or a 400 answer, resets `hostKey` to `"all"` and refetches once, with `error` left unset. That fallback goes through the same transition as `setHost`: `stats = null` and `loading = true`, then the fetch, so no view or export shows the old host's data while the refetch is pending.
- Stats requests carry a generation number. A host pick, a newer stats request, and `stop()` each advance it. A response or an error applies only when its generation is current, and only the current generation's settle clears the outstanding flag. A stats request aborts after 30 seconds and counts as an error. The 30-second stats deadline and the 20-second pricing deadline use `deps.setTimeout` and `deps.clearTimeout`, never the globals.
- `setHost(id)` sets `stats = null` and `loading = true` before it fetches, so no view or export shows one host's data under another host's name. The store keeps the last validated `hosts` list in its own state, apart from `stats`, so `hostOptions` still lists "All" and every known host while a host switch is pending or after it failed. With `stats` `null`, `window` still returns an object, `{ fromMs: 0, toMs: 0, label: "", isHourly: <true when rangeKey is "24h"> }`; every other getter returns an empty value (`[]`, `null`, `0`, an empty `Map`, a zeroed object) and never throws, and the three exports do nothing.
- `start()` owns three timers: a 60-second stats refetch that runs only while `deps.document` is visible and skips a tick while a stats request is outstanding; the 3-second live poll, paused while hidden; and the 1Hz clock, which skips its update while the document is hidden or `liveSessions` is empty. `start()` also registers the store's visibility listener on `deps.document`, which sets `nowTick` when the document becomes visible again. `stop()` removes that listener, clears all three timers, and aborts every outstanding request and its deadline timer.
- `nowTick` is also set to `deps.now()` on every applied stats response and when the document becomes visible again.
- The live poll (`GET /api/live` → `{ sessions, cockpitPort, cockpitUp }`) and the pricing refresh (`POST /api/pricing/refresh`) are single-flight. Each holds an in-flight flag that its own `finally` always clears. A pricing refresh aborts after 20 seconds (old code: `dist/modules/dashboard-app.js:321-323`), clears its in-flight flag and its timer on every settle, and sets `pricingError` on failure. A response of HTTP 200 whose body has `openRouterError` set or `writtenCount` 0 is also a failure: it sets `pricingError` to `openRouterError`, or to `"No matching prices were written"` when that is empty, and still refetches stats. A host pick touches neither. Keep the live poll's timeout value from old lines 196–212.
- `stop()` advances a store-wide run number. A live or pricing response started under an older run number is dropped. A pricing refresh that succeeds under the current run number triggers one stats refetch for the host picked at that moment, whatever host was picked when it started; a completion from an older run has no effect at all.

### Filtering

- `daily`, `hourly`, `byModel`, `summary`, `previous`, `window` follow host, range, range offset, and provider, as the old getters do. In the 24h range `daily` is empty, `window.isHourly` is `true`, and `hourly` holds the rows.
- `daily` and `monthDaily` rows always carry `costUSD`: a row the payload left without one gets its token-proportional share of `summary.estimatedCostUSD`. This is a store guarantee, so no panel fills it again.
- `byModel`, whenever rebuilt for a range or provider from hourly or daily usage rows, sums every finite `cacheSavingsUSD` of its source rows (a missing value counts as 0) along with the token and cost fields. The old getter copies a fixed field list and would drop it.
- `stepRange(-1 | 1)` moves one window; it does nothing for `"all"` and clamps to the data bounds. `canStepBack` and `canStepForward` report the same bounds.
- `ledger`: in every range, drop a row when `isTempPath(row.projectPath)`; honour the provider and the window. The payload's ledger holds the local machine's sessions and has no host field, so when `hostKey` is neither `"all"` nor the id of the host whose `local` is `true`, `ledger` is `[]` and `ledgerAvailable` is `false`. A row's `costUSD` may be `null` (`costBasis: "unavailable"`); keep the row and keep the `null`.
- `allProjects`: every project of the loaded payload over all history, ordered by cost, no cap, ignoring the range. With a provider picked, each project's numbers come from its `providers[<provider>]` entry and a project without that entry is left out; its `models` then holds only the rows whose `provider` equals the pick. `projects` returns the same list.
- `hostOptions`: "All" (id `"all"`), then every host of the last validated `hosts` list, local first. It reads that kept list, not `stats`, so it is not empty while `stats` is `null`.
- `modelSlots`: a `Map` from model key to `1`–`6`, the six models with the highest all-time cost in the loaded payload before any range or provider filter, in that order. `slotOf(key)` returns the slot or `0`. A range or provider change never moves a model. `seriesColor(slot)` returns `"var(--s1)"` … `"var(--s6)"`, and `"var(--s-other)"` for `0`.
- `hostSlot(id)`: `1`–`6` by position in `hostOptions` without "All"; `0` from the seventh host on.

### Getters that ignore the range

- `quotaWindows` → `[{ id, provider, label, window, stale, capturedAt, buckets }]` for `claude-5h` (`stats.usageLimits.fiveHour`), `claude-week` (`stats.usageLimits.weekly`), `codex-week` (`stats.codexUsageLimits.weekly`), in that order, leaving out a `null` window. `buckets` is `[{ tMs, tokens }]`: hourly tokens of models whose key starts with `provider + ":"`, from the window's start (`resetAt − durationMs`) to `nowTick`, whatever `providerKey` says; empty when `resetAt` is `null`. `stale` is true when the server's `stale` is true, when `capturedAt` is `null`, or when `nowTick` is more than 5 minutes past `capturedAt`.
- `todayUsage` → `{ costUSD, tokens, sessions }` for the current local day, all providers.
- `monthDaily` → provider-filtered daily rows of the current calendar month through today.
- `heatmapMatrix` → 7 × 24 counts, row index `Date#getDay()`: `stats.weekHourMatrix` for `"all"`; the sum of `stats.dailyHourCounts` over the days of a bounded daily range; the `ledger` rows of the window for 24h. Only the 24h branch honours the provider. The 24h branch returns `null` when `ledgerAvailable` is `false`.

```ts
type LimitWindow = {
  usedPercent: number | null;
  resetAt: string | null;
  elapsedPercent: number | null;
  remainingMs: number | null;
  durationMs: number;
};
```

### Cockpit

- `openInCockpit(session)`: nothing while `cockpitUp` is false. Otherwise `deps.open(url, "_blank", "noopener")` with `http://localhost:<cockpitPort>/?` + `URLSearchParams({ session: session.id, provider: session.provider || "claude", project: session.cwd || "" })`.
- `canOpenLedgerRow(row)`: true when `cockpitUp` is true and the id, with a leading `row.provider + ":"` removed, matches `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` for `claude` and `codex`, or is non-empty for any other provider.
- `openLedgerInCockpit(row)`: nothing unless `canOpenLedgerRow(row)`; then the same URL shape with the stripped id, `row.provider`, and `row.projectPath`.

### Exports

`exportJSON()` (current view), `exportModelsCSV()` (provider and range applied), `exportProjectsCSV()` (writes `allProjects`: provider applied, all history). Keep the old column sets and file names. Both CSV exports prefix a text cell that starts with `=`, `+`, `-`, `@`, a tab, or a carriage return with a single quote, so a spreadsheet reads it as text; numeric cells stay untouched. Add `createObjectURL`-style download plumbing only through what `deps.document` offers, as the old code does through `document`.

## Acceptance criteria

- [x] `store.test.ts` builds every store with fake `deps` (including `setTimeout` and `clearTimeout`) and touches no global `window`, `document`, `fetch`, `localStorage`, or real timer.
- [x] Host behaviour is tested: the three URL shapes, saved pick fetched after the first payload, payload without `hosts`, removed host and 400 reset with one refetch and no error, a stale response discarded after a host change, and the fallback refetch held pending: every export does nothing and no getter shows the old host's data.
- [x] Panel behaviour is tested: `syncPanel()` maps a held name, an empty hash, and an unknown hash to the right `panel` without writing the hash, `start()` calls it once, and `setPanel(name)` ignores an unknown name and writes the hash only when it differs.
- [x] Lifecycle is tested: the 60-second tick skips while hidden and while a request is outstanding, a 30-second abort surfaces as an error, the live poll never overlaps, `stop()` clears three timers and drops a late live response, and a pricing success refetches stats once, a fake HTTP 200 response with `openRouterError` set, and another with `writtenCount` 0, each set `pricingError` to that message, a body of `{ writtenCount: 0, openRouterError: null }` sets `pricingError` to `"No matching prices were written"`, all three still refetch stats, and a fake-clock test shows a pricing refresh that times out after 20 seconds releases the guard, sets `pricingError`, and lets a retry succeed.
- [x] `stop()` leaves nothing live: with a stats request pending, `stop()` then a fired visibility change changes no state (`nowTick` included), no fake timer remains, and the pending request's signal is aborted.
- [x] Filtering is tested for `24h`, `7d`, and `all` with a provider picked: `daily`, `hourly`, `summary`, `previous`, range stepping bounds, and the token-proportional cost share on `daily` and `monthDaily` rows.
- [x] `byModel` keeps `cacheSavingsUSD` (sum of finite values, missing counts as 0) when rebuilt from hourly rows in the 24h range and from daily rows in the 7d range, with non-zero savings in both tests.
- [x] Empty states are tested: a pending host switch (`stats` is `null`, `loading` is `true`), a failed host switch, and every getter except `hostOptions` and `window`, and every export, on a never-started store return an empty value or do nothing, without throwing. On that never-started store `window` equals `{ fromMs: 0, toMs: 0, label: "", isHourly: true }` under the default `rangeKey` `"24h"`, and has `isHourly: false` after `setRange("7d")`.
- [x] CSV cells are tested for both exports: a project named `=1+1` is written with a leading single quote, as are `+`, `-`, `@`, tab, and carriage-return starts, alongside names with commas and quotes that keep their escaping, and numeric cells carry no quote.
- [x] `hostOptions` survives a failed switch: load host A, pick host B, let B's request time out, and `hostOptions` still lists "All" and every known host; then `setHost("all")` recovers and loads the payload.
- [x] Clock and cockpit regressions are tested with fake deps: the 1Hz clock skips its update while the document is hidden and while `liveSessions` is empty; an applied stats response sets `nowTick` to `deps.now()` even with no live session; `openInCockpit(session)` calls `deps.open` zero times while `cockpitUp` is false.
- [x] `ledger` drops `/tmp/x`, `/private/tmp/x`, and `/var/folders/x` rows in every range, keeps a `null` cost, and is `[]` with `ledgerAvailable === false` for a remote host pick.
- [x] `quotaWindows`, `todayUsage`, `monthDaily`, and `heatmapMatrix` are tested with `rangeKey` set to `24h` and a non-zero `rangeOffset`, including a window with `resetAt: null`, the 5-minute stale rule, and the three heatmap branches.
- [x] `modelSlots` keeps each model's slot across a range and provider change, gives `0` to a seventh model, and `hostSlot` gives `0` to a seventh host. A host series colour is `seriesColor(hostSlot(id))`, and the seventh host gets slot 0 and `"var(--s-other)"`.
- [x] `format.test.ts` covers every export, including `formatFigure` never exceeding four characters and `"?"` for `NaN`, and `isTempPath` rejecting `/tmpfoo`.

## Verification

- [x] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including the old `dashboard-app.test.ts`.
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/store.js packages/monitor/skills/usage-dashboard/dashboard/dist/modules/format.js packages/monitor/skills/usage-dashboard/dashboard/store.test.ts packages/monitor/skills/usage-dashboard/dashboard/format.test.ts` lists all four paths.
- [x] `git diff --quiet -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-app.js packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-utils.js packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` exits 0.
- [x] `rg -n "\b(window|localStorage|Date\.now)\b|document\." packages/monitor/skills/usage-dashboard/dashboard/dist/modules/format.js` prints nothing.
- [x] `rg -n 'globalThis\.(fetch|localStorage|document)|\bwindow\.(location|localStorage)' packages/monitor/skills/usage-dashboard/dashboard/store.test.ts` prints nothing.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                        | 2–3 (below bar)                                                         | 4–5 (pass)                                                                                    |
| ----------------------- | ------ | ------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | a getter or host rule contradicts the notes above | happy path right; a lifecycle race, null window, or remote ledger wrong | every rule above holds, including generation, single-flight, and range-independent getters    |
| Test coverage           | ×2     | no store test, or tests need a DOM                | filters tested; request lifecycle or host resets untested               | each acceptance item has a failing-first test with fake deps and a fake clock                 |
| Interface & readability | ×1     | reads globals; methods close over the raw object  | injected deps, but state reached outside `this` or names drift          | names match this file exactly; all rendered state through `this`; `format.js` pure            |
| Assumptions & docs      | ×1     | old behaviour silently dropped                    | a port decision made but not reported                                   | every old behaviour kept or named in the final reply with its reason; no unexplained constant |

## Out of scope

- Any DOM work (`data-theme`, `hashchange` listener, keyboard binding for range stepping, tooltips) — the shell module owns it and calls `setPanel`, `stepRange`, and `toggleTheme`.
- Derivations for one panel (forecast, burn curve, deltas, anomalies, matrix, scatter points, host sync labels) — each lives in that panel's own derive module.
- Deleting or editing the old dashboard modules and their test — a later cleanup removes them.
- Ledger sort and show-more state — panel-local view state, not store state.

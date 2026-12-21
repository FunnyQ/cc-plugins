# PANELS-05: Sessions panel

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

The Sessions board shows every local session of the picked range as a point on a time × cost scatter with the sortable ledger table below it, so one expensive session is visible at a glance.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-sessions.js` (new) — pure derivations: scatter points, ledger sort, headline.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-sessions.test.ts` (new) — tests for every export of `derive-sessions.js`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-sessions.js` (modify) — replace the stub with the panel object.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-sessions.html` (modify) — replace the empty section with the two leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-sessions.css` (modify) — panel-only rules.

Edit no other file. The store, the format module, the chart modules, the shell, and `tokens.css` already exist. When a store field, a shared class, or a token named below is missing, stop and report it. Do not add it. Do not commit.

## Implementation notes

Write `derive-sessions.test.ts` first, then the module, then the panel.

### What the panel consumes

From the store (the reactive object on the root scope as `store`):

- `store.ledger` — `LedgerRow[]`, already filtered by range, range offset, and provider, with temp-directory sessions removed. The panel never filters by range, provider, or path itself.
- `store.ledgerAvailable` — `false` when a remote host is picked. The ledger holds the local machine's sessions only.
- `store.hostKey` — `"all"` or a host id.
- `store.window` — `{ fromMs, toMs, label, isHourly }`.

`store.stats` is `null` before the first response and during a host switch, and hidden panels still evaluate their bindings (`v-show` only sets `display`). The panel reads the payload only through the store getters below, or as `store.stats?.x ?? <default>`; it never writes `store.stats.<x>` unguarded.

- `store.slotOf(modelKey)` → `0`–`6`; `store.seriesColor(slot)` → `"var(--s1)"` … `"var(--s6)"`, `"var(--s-other)"` for `0`.
- `store.canOpenLedgerRow(row)` → boolean; `store.openLedgerInCockpit(row)` opens the session in cockpit and does nothing when the first is false.

```ts
type LedgerRow = {
  id: string; // provider-prefixed, e.g. "claude:550e8400-…"
  provider: string;
  timestampMs: number;
  date: string;
  projectPath: string;
  projectName: string;
  model: string; // "provider:model"
  interactions: number;
  toolCalls: number;
  tokens: number;
  costUSD: number | null; // null when costBasis is "unavailable"
  costBasis: string; // "usage" | "thread_tokens" | "unavailable"
  usageByModel: Record<string, unknown>;
};
```

From `dist/modules/format.js`: `formatUSD(n)`, `formatTokens(n)`, `formatDateTime(ms)`, `modelLabel(key)`, `providerLabel(key)`, `formatFigure(n, kind)` (at most four characters; `"count"` gives `101`, `1.2K`).

From the chart modules:

```js
// dist/modules/chart-scale.js
export function log10(domain, range, floor) // values <= 0 map to range[0]; never NaN or -Infinity
export function time(domainMs, range) // .ticks(count) returns local day or hour boundaries
// dist/modules/chart-axis.js
export function niceTicks(min, max, count) // → number[]
```

### `derive-sessions.js` (pure: no `window`, `document`, `Date.now()`)

```js
export const FLOOR_USD = 0.01;
export const INITIAL_VISIBLE = 5;
export const PAGE_SIZE = 50;

export function points(ledger, floorUSD)
// → [{ id, row, tMs, costUSD, y, floor, model, toolCalls, r }]
export function sortLedger(rows, key) // key: "date" | "cost" | "tokens"; returns a new array
export function costLabel(row) // → string
export function headline(ledger) // → { figure, caption }
```

- `points`: one entry per row whose `costUSD` is a finite number. A row with `costUSD: null` is left out. `row` is the ledger row itself. `tMs` is `timestampMs`. `floor` is `true` when `costUSD` is 0, otherwise `false`. `y` is `Math.max(costUSD, floorUSD)` when `costUSD > 0` (a cost between 0 and `floorUSD` lands on the `floorUSD` gridline), and `0` when `floor` is `true` (the panel draws that point on the dotted floor row). `r` is `3 + Math.sqrt(toolCalls ?? 0) / 2.2`.
- `sortLedger`: `"date"` orders by `timestampMs` descending. `"cost"` orders by `costUSD` descending with `null` below every priced row, 0 included, then `timestampMs` descending. `"tokens"` orders by `tokens` descending, then `timestampMs` descending. An unknown key behaves as `"date"`. It never mutates its input.
- `costLabel`: `"n/a"` when `costBasis` is `"unavailable"` or `costUSD` is `null`; `"~" + formatUSD(costUSD)` when `costBasis` is `"thread_tokens"`; otherwise `formatUSD(costUSD)`.
- `headline`: `figure` is `formatFigure(ledger.length, "count")`; `caption` is one sentence naming the count and the costliest priced session, for example `"101 sessions; the costliest was $12.40 in cc-plugins."`. An empty ledger returns `{ figure: "", caption: "" }`.

Sample: `points([{ id: "claude:a", timestampMs: 5, costUSD: 0, toolCalls: 0, model: "claude:x" }, { id: "claude:b", timestampMs: 6, costUSD: null, toolCalls: 4, model: "claude:x" }, { id: "claude:c", timestampMs: 7, costUSD: 0.004, toolCalls: 16, model: "claude:y" }], 0.01)` returns two entries: `a` with `y: 0`, `floor: true`, `r: 3`; `c` with `y: 0.01`, `floor: false`, `r: 3 + 4 / 2.2`.

### `panel-sessions.js`

```js
export function SessionsPanel(store) // → the panel object below
```

State on the object: `sortKey` (`"date"`), `visibleCount` (`INITIAL_VISIBLE`). Getters: `figure`, `caption` (from `headline(store.ledger)`), `available` (`store.ledgerAvailable`), `scopeLabel` (`"this machine"` when `store.hostKey === "all"`, else `""`), `chart` (plot geometry: placed points with `cx`, `cy`, `r`, `fill`, `tip`, `open`; x ticks; y ticks; the floor-row y), `legend`, `rows` (sorted, sliced to `visibleCount`), `hasMore`, `hiddenCount`. Methods: `setSort(key)` (also resets `visibleCount`), `showMore()` (adds `PAGE_SIZE`), `open(row)` (calls `store.openLedgerInCockpit(row)`).

- x scale: `time([store.window.fromMs, store.window.toMs], [left, right])`. When the range is all history, use the smallest and largest `tMs` of the points.
- y scale: `log10([FLOOR_USD, maxCost], [bottom, top], FLOOR_USD)`, where `maxCost` is the largest `y`, at least `1`. Y ticks are the powers of ten inside the domain, labelled with `formatUSD`.
- A point with `floor: true` sits on a dotted floor row 14px under the plot (below the bottom of the y range), labelled `$0`; the `chart` getter returns that row's y. A `null` cost never reaches the chart.
- Colour: slot `store.slotOf(point.model)` when it is 1, 2, or 3, otherwise slot 0. `fill` is `store.seriesColor(slot)`. The legend lists the models that hold slots 1 to 3 and appear in the points, by `modelLabel`, then `"<n> more"` for the count of other distinct models when there is one.
- `tip`: project name, model label, date and time, `costLabel(row)`, tokens, tool calls, in one string.
- `open` on a point or a row is `store.canOpenLedgerRow(row)`. An openable mark carries the shared class `click`, `tabindex="0"`, and opens on click and on Enter. Any other mark carries `inert` and no handler.

### `panel-sessions.html`

Root: `<section class="panel panel-sessions">`, with no `v-scope`. Expressions name the panel object (`sessions.rows`) and `store`. Text reaches the DOM through interpolation only.

Two leaves, both spanning all 12 columns:

1. Scatter leaf, classes `leaf ringed`. Title "Sessions", followed by `sessions.scopeLabel` when set. One `<svg class="chart">` with a `viewBox`, `role="img"`, and an `aria-label`; grid lines; the y axis in dollars; the x axis in time; the dotted `$0` floor row; one `<circle>` per point with `:data-tip`, fill at 80% opacity, and a 2px ring in `var(--leaf)`. The `.legend` sits under the chart.
2. Ledger leaf, class `leaf`, never rotated. Title "Ledger". A `.scroll` wrapper around a table with columns: When, Project, Model, Interactions, Tools, Tokens, Cost. The When, Tokens, and Cost headers are buttons that call `sessions.setSort("date" | "tokens" | "cost")`; the sorted column's `th` carries `aria-sort="descending"`. Number cells carry the class `n`. Cost shows `costLabel(row)`. A line under the table reads "~ marks a cost estimated from thread tokens; n/a means no usage was recorded." A `btn` "Show `<hiddenCount>` more" appears while `sessions.hasMore`.

States this panel draws:

| State                           | Condition                               | What shows                                                                                                                                    |
| ------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal                          | `available` and rows exist              | both leaves                                                                                                                                   |
| Unavailable for this host       | `!sessions.available`                   | one leaf in place of both: "Sessions are kept for this machine only. Pick this machine or All devices."                                       |
| No sessions in this range       | `available` and `store.ledger` is empty | one leaf in place of both: "No sessions in this range." The panel draws this itself; the shell never swaps the panel for its empty-range leaf |
| No priced session               | rows exist, `points` is empty           | the scatter leaf shows "No priced session in this range." in place of the chart; the ledger still shows                                       |
| Cockpit down or id not accepted | `!store.canOpenLedgerRow(row)`          | that point and row are inert                                                                                                                  |

The panel draws "unavailable for this host" when `store.ledgerAvailable` is false and its own "no sessions in this range" state when the ledger is empty. Loading and error belong to the shell. Do not draw them.

### `panel-sessions.css`

Every class starts with `panel-sessions` or `sessions-`. No colour literal; `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are allowed. No custom property whose name starts with `--s`, `--q`, `--h-`, `--leaf`, or `--ink`. Do not redefine a shared class (`leaf`, `ringed`, `scroll`, `click`, `inert`, `legend`, `chart`, `grid`, `axis`, `btn`, `n`). Hover and focus outline a point with `2px solid var(--ink)`. The table has `min-width: 520px` inside `.scroll`, so the page never scrolls sideways at 420px.

## Acceptance criteria

- [ ] `points` leaves out a row with `costUSD: null`, marks a row with cost 0 `floor: true` with a `y` of 0 (drawn on the dotted floor row 14px under the plot), clamps a cost between 0 and `floorUSD` onto `floorUSD`, and sets `r` to `3 + sqrt(toolCalls) / 2.2`; a test covers each case and an empty ledger.
- [ ] `sortLedger` orders by `"date"`, `"cost"`, and `"tokens"` as specified, puts a `null` cost below a cost of 0, and leaves its input array unchanged; tests cover each.
- [ ] `costLabel` returns `"n/a"` for an unavailable cost, a `~` prefix for `"thread_tokens"`, and a plain amount otherwise; tests cover each.
- [ ] `headline` returns a `figure` of at most four characters and `{ figure: "", caption: "" }` for an empty ledger; tests cover both.
- [ ] `SessionsPanel(store)`, tested with a stub store, colours a point with slot 1, 2, or 3 and gives every other model `var(--s-other)`; `setSort` resets `visibleCount` to 5; `showMore` adds 50.
- [ ] `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-sessions.js` is pure: it matches none of `\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(` (a store field is named `window`, so a bare `window.` is allowed).
- [ ] `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-sessions.html` contains no `v-scope` and no `style="` attribute holding a colour literal, `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-sessions.css` holds no colour literal, and every selector in that sheet starts with a `.panel-sessions` or `.sessions-` class, so no shared shell class is redefined; the three `rg` checks under Verification print nothing.
- [ ] `derive-sessions.test.ts` builds `SessionsPanel(createStore(fakeDeps))` on a store that was never started, so `store.stats` is `null`, and reads `figure`, `caption`, and every getter the partial binds (`available`, `scopeLabel`, `chart`, `legend`, `rows`, `hasMore`, `hiddenCount`); none throws.
- [ ] (debrief) Open `docs/token-atlas-redesign/design/mock.html#sessions` beside the built page at `#sessions`, in light and dark, at 1280 and 420 wide: the scatter leaf, the floor row, the legend, and the ledger table match the mock, and nothing scrolls sideways at 420.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including `derive-sessions.test.ts`.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-sessions.js` prints nothing.
- [ ] `rg -n "v-scope" packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-sessions.html` prints nothing.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-sessions.css` prints nothing.
- [ ] `rg --pcre2 -n '^\s*\.(?!panel-sessions\b|sessions-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-sessions.css` prints nothing.
- [ ] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-sessions.html` prints nothing.
- [ ] `rg -n 'store\.stats\.' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-sessions.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-sessions.html` prints nothing.
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-sessions.js packages/monitor/skills/usage-dashboard/dashboard/derive-sessions.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-sessions.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-sessions.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-sessions.css` lists all five paths.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                   | 2–3 (below bar)                                                                            | 4–5 (pass)                                                                                                                      |
| ----------------------- | ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | scatter or ledger missing, or an unknown cost drawn as free                  | points and table render, but the `null`-cost, zero-cost, remote-host, or inert rule drifts | every state in the table holds; log scale never yields NaN; slots 1–3 plus other; sort and show-more as specified               |
| Test coverage           | ×2     | no `derive-sessions.test.ts`                                                 | happy path of `points` and `sortLedger` only                                               | every export tested with empty input, zero cost, `null` cost, sub-floor cost, tie-breaks; panel object tested with a stub store |
| Interface & readability | ×1     | derive module touches the DOM or the clock, or the panel filters raw `stats` | exports differ from the stated signatures, or view state leaks into the store              | pure derive module with the stated exports; sort and paging state on the panel object; names say what they hold                 |
| Assumptions & docs      | ×1     | edits a file outside the five, or adds a store field or token                | unexplained constants in the geometry                                                      | `FLOOR_USD`, `INITIAL_VISIBLE`, `PAGE_SIZE` named once; a missing dependency reported, not patched                              |

## Out of scope

- Filtering temp-directory sessions, range, or provider — the store's `ledger` getter already does it.
- Building the cockpit URL or validating a session id — `store.canOpenLedgerRow` and `store.openLedgerInCockpit` own both.
- The loading and error leaves, the tooltip element, and the `#pencil` filter — the shell owns them.
- A session detail view or a host column — Deferred. Reason: ledger rows carry no host and the payload is frozen.

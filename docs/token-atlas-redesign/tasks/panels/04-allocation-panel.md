# PANELS-04: Allocation panel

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

The Allocation board shows where the money went: a project × model matrix, a detail leaf for any one project, and the per-model cost table.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-allocation.js` (new) — pure derivations: `matrix`, `modelTable`, `projectDetail`, `headline`.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-allocation.test.ts` (new) — `bun:test` suite for the derive file.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-allocation.js` (modify) — replace the stub with the panel object.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-allocation.html` (modify) — replace the empty section with the three leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-allocation.css` (modify) — panel-only layout rules.

Touch no other file. Do not edit `index.html`, `app.js`, `shell.*`, `tokens.css`, `store.js`, `format.js`, or a `chart-*.js`. When a store field, a format function, a shared class, or a token named below is missing, stop and report it; do not add it. Do not commit.

## Implementation notes

Write `derive-allocation.test.ts` first, then the derive file, then the panel object, the partial, and the sheet.

### What already exists

The stub files exist: `panel-allocation.js` exports `AllocationPanel(store)` returning `{ figure: "", caption: "" }`, the partial holds only `<section class="panel panel-allocation"></section>`, and the sheet is empty. The shell already links the sheet, loads the partial into its slot, wraps the panel object in `reactive()`, and puts it on the petite-vue root scope as `allocation`, beside `store`.

From the store (read only):

- `store.allProjects` — every `Project` of the loaded payload over **all history**, ordered by cost, no cap. It ignores the range, because a project row carries no dates. With a provider picked, each project's numbers come from its `providers[<provider>]` entry and a project without that entry is left out; its `models` then holds only the rows of that provider, so `matrix` sums `models` as handed over.
- `store.byModel` — `ModelRow[]` for the picked host, range, and provider.
- `store.modelSlots` — a `Map` from model key to slot `1`–`6` (the six models with the highest all-time cost), in slot order. `store.slotOf(modelKey)` returns the slot or `0`. `store.seriesColor(slot)` returns `"var(--s1)"` … `"var(--s6)"`, or `"var(--s-other)"` for `0`.
- `store.stats.pricingMeta` — `{ defaultsLoaded, openRouter{attempted,used,error}, userOverride{path,loaded,error}, models{priced,default,fallback,fallbackModels[]} }`.

From `dist/modules/format.js`: `formatUSD(n)`, `formatTokens(n)`, `formatPercent(n)`, `formatDate(date)`, `modelLabel(key)`, `providerOf(key)`, `providerLabel(key)`, `formatFigure(n, kind)` (at most four characters; `"usd"` gives `$87`, `$1.2K`; non-finite gives `"?"`).

From `dist/modules/chart-scale.js`: `quantize(level, steps)` — level 0–1 → integer `0`…`steps-1`; a level at or under 0, or non-finite, returns `-1` ("no value").

```ts
type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  reasoningTokens: number;
  costUSD: number;
  cacheSavingsUSD: number;
  provider: "claude" | "codex" | "opencode";
  isExternal: boolean;
};
type ModelRow = ModelUsage & { model: string }; // model is a namespaced key, e.g. "claude:claude-opus-4-7"
type Project = {
  name: string;
  path: string;
  messageCount: number;
  tokens: number;
  costUSD: number;
  providers: Record<
    string,
    {
      messages: number;
      sessions: number;
      toolCalls: number;
      tokens: number;
      costUSD: number;
    }
  >;
  models: ModelRow[];
  firstSeen: string;
  lastSeen: string;
  lastSeenMs: number;
};
```

### `derive-allocation.js` (pure; imports only `format.js`)

```js
export function matrix(projects, slotKeys, maxRows)
// → { rows: [{ key, label, costUSD }], cols: [{ key, label }], cells: [{ row, col, costUSD, share, level }] }
export function modelTable(byModel)
// → [{ model, label, provider, isExternal, costUSD, share, tokens }], ordered by costUSD descending
export function projectDetail(project)
// → { name, path, costUSD, tokens, messageCount, firstSeen, lastSeen,
//     providers: [{ provider, label, costUSD, tokens, sessions, share }],
//     models: [{ model, label, costUSD, share }] }  or null for a null project
export function headline(projects)
// → { figure, caption }
```

`matrix` rules. The panel calls it with `store.allProjects`, `[...store.modelSlots.keys()]`, and `10`.

- Rows are the first `maxRows` projects in the order given, keyed by `path`, labelled by `name`. Every later project folds into one last row with key `"other"` and label `"<n> more"`, where `n` is the number of folded projects. No fold row when nothing folds.
- Columns are the `slotKeys` models that have a cost above 0 somewhere in `projects`, in `slotKeys` order, labelled with `modelLabel(key)`. So at most 6 model columns. Every other model with a cost above 0 folds into one last column with key `"other"` and label `"<n> more"`, where `n` is the number of distinct folded model keys. No fold column when nothing folds. The matrix is therefore at most 10 project rows and 6 model columns, plus one fold row and one fold column.
- A cell exists for every row × column pair. Its `costUSD` is the sum of `project.models[].costUSD` for the projects and models that fall in it.
- `share` is the cell's cost ÷ the sum of all cells (0 when that sum is 0). `level` is the cell's cost ÷ the largest cell's cost (0 when the largest is 0).
- A row's `costUSD` is the sum of its cells.
- Empty `projects` returns `{ rows: [], cols: [], cells: [] }`.

Sample: three projects `a` (`m1` $6, `m9` $1), `b` (`m2` $3), `c` (`m1` $2), `slotKeys = ["m1","m2","m3"]`, `maxRows = 2` → rows `a`, `b`, `other` ("1 more"); cols `m1`, `m2`, `other` ("1 more"); cell `a×m1` has `costUSD 6`, `share 0.5`, `level 1`; cell `other×m1` has `costUSD 2`; `m3` gets no column.

`modelTable` rules: `share` is the row's cost ÷ the total cost (0 when the total is 0); `tokens` is input + output + cacheRead + cacheCreation + reasoning; `provider` and `isExternal` pass through.

`projectDetail` rules: provider entries ordered by cost, `share` against the project's `costUSD` (0 when that is 0); models ordered by cost with the same share rule.

`headline` rules: `figure` is `formatFigure(<number of projects>, "count")`; `caption` is one sentence naming the costliest project and its share of all project cost, for example `"cc-plugins took 41% of all spend."`. Empty input returns `{ figure: "", caption: "" }`.

### `panel-allocation.js`

```js
export function AllocationPanel(store) // → the panel object
```

Getters: `figure`, `caption` (from `headline(store.allProjects)`), `matrix`, `modelRows` (from `modelTable(store.byModel)`), `effectivePath`, `detail` (from `projectDetail` of the project whose `path` equals `effectivePath`, or `null`), `pricingNote`, `fallbackModels`. Panel-local state on the object, never in the store: `pickedPath` (a project `path` or `null`, never rewritten by a refresh) and `pick(path)`, which sets `pickedPath`. `effectivePath` is `pickedPath` when `store.allProjects` still holds a project with that path, else the first project's path, else `null`. The select, the highlighted matrix row, and the detail all read `effectivePath`; picking a matrix row or a select option calls `pick`. Because `pickedPath` is kept, a pick that drops out of `store.allProjects` after a provider change falls back to the first project, and is restored once a later refresh lists it again. `pick("other")` does nothing.

- `store.stats` is `null` before the first response and during a host switch, and hidden panels still evaluate their bindings (`v-show` only sets `display`), so every getter reads the payload only through store getters or as `store.stats?.x ?? <default>`, never as an unguarded `store.stats.<x>`.
- `pricingNote` is the pricing basis label, read from `store.stats?.pricingMeta`: `"OpenRouter prices"` when `pricingMeta?.openRouter?.used`, else `"Bundled default prices"`; append `" + your overrides"` when `pricingMeta?.userOverride?.loaded`.
- `fallbackModels` is `store.stats?.pricingMeta?.models?.fallbackModels ?? []` (an array, possibly empty).

### `panel-allocation.html`

Root element `<section class="panel panel-allocation">`, with **no `v-scope`**. Every expression names the panel object or the store: `allocation.matrix`, `store.seriesColor(…)`. Use only the shell's shared classes plus classes of your own.

Three leaves, in this order:

1. **"Project × model"** — `leaf ringed c8`. Sub-line: `"All history"` (the matrix does not follow the range; the leaf says so). A `.scroll` wrapper holds a `table.mx`: one header row of column labels, one body row per matrix row with the project name, one `.cell` per column, and the row's cost in a `.n` cell. Each cell carries `:data-q` = `quantize(level, 6)` when that is 0–5, or `"e"` when it is `-1` (no fill, inset 1px rule). Each cell carries `:data-tip` with project, model, `formatUSD` cost, and `formatPercent` share. A body row other than `"other"` has class `click` and calls `allocation.pick(row.key)`; the row whose key equals `allocation.effectivePath` carries `aria-selected="true"`. Under the table, a `.legend` reading "less … more" with the six ramp steps.
2. **"Project detail"** — `leaf c4`. A native `<select class="btn">` lists **every** entry of `store.allProjects` (value `path`, text `name`), showing `allocation.effectivePath` (`:value`) and calling `allocation.pick($event.target.value)` on `change`; this is how a folded project is reached. Below it: the path in the number face, a `.kv` block (cost, tokens, messages, first seen, last seen), the provider split as one `.bar` per provider with its label and cost, and the project's models with cost and share. No modal.
3. **"Model cost"** — `leaf c8` spanning the full board (span 12; see the sheet). A `.scroll` table: a `.sw` swatch coloured `store.seriesColor(store.slotOf(row.model))`, model label, provider label, a `.badge` reading "external" when `isExternal`, tokens (`.n`), cost (`.n`), share (`.n`) with a `.bar` whose width is the share. Under the table, one `.sub` line with `allocation.pricingNote`, and when `allocation.fallbackModels` is non-empty a second line `"Priced by fallback: <labels>"` in `.warn`.

States this panel draws itself (loading and error are the shell's; the shell does not replace this panel for an empty range):

- No project (`store.allProjects` empty): the matrix leaf and the detail leaf each show one line, "No project has usage yet."; no table, no select.
- `store.byModel` empty: the model table shows one line, "No model usage in this range."
- A project with zero cost: its cells are `"e"` and its bars have zero width.

### `panel-allocation.css`

Every selector starts with a `.panel-allocation` or `.allocation-` class. No colour literal; `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are allowed. Colours come from tokens (`var(--q0)`…, `var(--ink)`, `var(--rule)`). Declare no custom property starting with `--s`, `--q`, `--h-`, `--leaf`, or `--ink`. Do not redefine a shared class. The sheet sets the span-12 width of the "Model cost" leaf (`grid-column: 1 / -1`), the matrix's sticky first column, and the detail leaf's spacing. Do not rotate a leaf that holds a table. At 420px wide the tables scroll inside `.scroll` (`min-width: 520px` on the table); the page never scrolls sideways.

## Acceptance criteria

- [x] `matrix` with 23 projects, 9 costed models, 6 slot keys, and `maxRows` 10 returns 11 rows (the last keyed `"other"`, labelled "13 more") and 7 columns (the last keyed `"other"`, labelled "3 more"), and the cells sum to the sum of every project's model costs.
- [x] `matrix` omits a slot model with no cost, adds no fold row or column when nothing folds, gives the largest cell `level` 1, and returns empty arrays with no `NaN` for empty input or all-zero costs.
- [x] `modelTable` orders by cost, passes `isExternal` through, and its shares sum to 1 (or are all 0 when the total cost is 0).
- [x] `projectDetail` returns the provider split ordered by cost with shares against the project cost, and `null` for `null`.
- [x] `headline` returns a `figure` of at most four characters and one sentence, and two empty strings for empty input.
- [x] The partial has no `v-scope`, its select iterates `store.allProjects`, and the matrix leaf prints "All history".
- [x] The derive file touches no `window.location`, `window.document`, `window.setTimeout`, `window.addEventListener`, `document.`, `Date.now`, `localStorage`, or `fetch(`.
- [x] The sheet and the partial's `style` attributes hold no colour literal, and every class it defines starts with `panel-allocation` or `allocation-`.
- [x] Every selector in the sheet starts with a `.panel-allocation` or `.allocation-` class, so no shared shell class is redefined.
- [x] `derive-allocation.test.ts` builds `AllocationPanel(createStore(fakeDeps))` on a store that was never started (`stats` is `null`) and reads `figure`, `caption`, and every getter the partial binds (`matrix`, `modelRows`, `effectivePath`, `detail`, `pricingNote`, `fallbackModels`): none throws.
- [x] `derive-allocation.test.ts` drives `AllocationPanel` on a stub store whose `allProjects` it can swap: after `pick("/p/b")`, `effectivePath` and `detail` follow `/p/b`; when `allProjects` is swapped for a list without `/p/b` (a provider change), `effectivePath` and `detail` fall back to the first project; when `allProjects` is swapped back to a list holding `/p/b` (another refresh), `effectivePath` is `/p/b` again with no second `pick`; with an empty `allProjects`, `effectivePath` and `detail` are `null`.
- [x] (debrief) Open `docs/token-atlas-redesign/design/mock.html#allocation` beside the built panel, in light and dark themes, at 1280 and 420 wide: leaves, matrix cells, legend, detail leaf, and model table match the mock.

## Verification

- [x] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes, including `derive-allocation.test.ts`.
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `rg -n "v-scope" packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-allocation.html` prints nothing.
- [x] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-allocation.js` prints nothing.
- [x] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-allocation.css` prints nothing.
- [x] `rg --pcre2 -n '^\s*\.(?!panel-allocation\b|allocation-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-allocation.css` prints nothing.
- [x] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-allocation.html` prints nothing.
- [x] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-allocation.js packages/monitor/skills/usage-dashboard/dashboard/derive-allocation.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-allocation.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-allocation.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-allocation.css` lists all five paths.
- [x] (debrief) With the dashboard served on real data, the matrix stays legible with 23 projects and 9 models, and picking a folded project in the select shows its detail.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                 | 2–3 (below bar)                                                     | 4–5 (pass)                                                                                              |
| ----------------------- | ------ | ---------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | Matrix totals wrong, or a folded project cannot be reached | Caps hold but fold labels, shares, or the zero-cost cases drift     | 10 × 6 cap with "<n> more" folds, sums conserved, every project reachable, external and pricing visible |
| Test coverage           | ×2     | No derive test                                             | Happy path only                                                     | Covers folding, no-fold, empty input, all-zero cost, missing slot model, share sums                     |
| Interface & readability | ×1     | Derive file reads the store or the DOM                     | Pure, but signatures differ from the ones above                     | Four pure exports as specified; the panel object holds only getters, `pickedPath`, and `pick`           |
| Assumptions & docs      | ×1     | Edits a file outside the five, or adds a colour literal    | A cap or step count appears as an unexplained number in the partial | 10 and 6 named once; nothing outside the five files touched; missing inputs reported, not added         |

## Out of scope

- A range-bound matrix — Not possible: a project row carries no dates, so the matrix and project detail are all-history views.
- Projects CSV export — The store owns it; the controls leaf already offers it.
- Changing which six models hold a slot — The store assigns slots once per loaded payload.
- A modal for project detail — Ruled out: detail is a leaf beside the matrix.

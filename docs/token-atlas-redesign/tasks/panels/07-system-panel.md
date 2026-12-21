# PANELS-07: System panel

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/design.md`
> - `../_context/baseline.md`
>
> **Depends on**: core/03
> **Blocks**: finish/01
> **Status**: todo

## Goal

The System board shows every host with its sync state, the health of each data source, the pricing basis with a refresh button, and the newer-rollup alert.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-system.js` (new) — pure functions for host, health and pricing rows.
- `packages/monitor/skills/usage-dashboard/dashboard/derive-system.test.ts` (new) — `bun:test` suite for those functions.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-system.js` (modify) — replace the stub; getters over the store and `derive-system.js`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-system.html` (modify) — replace the empty section with three leaves.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-system.css` (modify) — panel-only layout rules.

Touch no other file. If a store field, a shared class, or a token named below is missing, stop and report it; do not add it.

## Implementation notes

Write `derive-system.test.ts` first, then the module, then the panel object, partial and sheet.

### What already exists

- The shell renders `<div class="panel-slot" v-show="store.panel === 'system'" data-partial="panel-system">` and loads `/partials/panel-system.html` into it. `.panel-slot` and `.panel` are `display: contents`, so each leaf is a direct item of the board's 12-column grid.
- The root scope is `{ store, pulse, spend, cache, allocation, sessions, rhythm, system, active }`. `system` is `reactive(SystemPanel(store))`. The partial carries no `v-scope`; its expressions read `system.<getter>` and `store.<field>`.
- The shell hides every slot while `store.loading` or `store.error` is set and draws those two states itself. The shell does not replace this panel with its empty-range leaf, so the panel must draw correctly when the picked range holds no usage.
- This panel draws no chart and imports no `chart-*.js` module.

### Inputs (read from `store.stats`, never filtered by range or provider)

```ts
type Host = {
  id: string;
  name: string;
  local: boolean;
  lastSuccessMs: number | null;
  error: string | null;
};
type HealthSource = {
  name: string;
  path: string;
  status: string;
  modifiedAt: string | null;
  note: string | null;
};
type DataHealth = {
  sources: HealthSource[];
  counts: Record<string, number>;
  rollupSchemaNewer?: unknown;
};
type PricingMeta = {
  defaultsLoaded: boolean;
  openRouter: { attempted: boolean; used: boolean; error: string | null };
  userOverride: { path: string; loaded: boolean; error: string | null };
  models: {
    priced: number;
    default: number;
    fallback: number;
    fallbackModels: string[];
  };
};
```

`store.stats?.hosts` may be absent (an older server); read it as `store.stats?.hosts ?? []`. `store.stats.pricingMeta` and `store.stats.dataHealth` may be absent too. The clock is `store.nowTick` (milliseconds). The picked host is `store.hostKey` (`"all"` or a host id); pick one with `store.setHost(id)`. Refresh pricing with `store.refreshPricing()`; the store runs one refresh at a time and refetches stats when it succeeds, so the panel keeps no refresh state of its own: `store.pricingRefreshing` is true while one runs and `store.pricingError` holds the last failure or `null`.

### `derive-system.js` (pure: no `window`, `document`, `fetch`, `Date.now()`)

```js
export function isHostStale(host, nowMs) // boolean
export function hostSyncLabel(host, nowMs) // string
export function hostTitle(host, nowMs) // string, never null or ""
export function hostState(host, nowMs) // "ok" | "stale" | "error"
export function healthStatus(source) // "ok" | "missing" | "empty" | "unreadable" | "unknown"
export function healthCounts(counts) // [{ label, value }]
export function pricingBasis(pricingMeta) // { label, state: "priced" | "fallback", rows: [{ label, value }], fallbackModels: string[], warning: string | null }
export function headline(hosts, dataHealth, nowMs) // { figure, caption }
```

- `isHostStale`: `false` when `host.local` is true or `host.id` starts with `"unattributed:"` (a pseudo-host). Otherwise `true` when `lastSuccessMs` is `null` or `nowMs - lastSuccessMs > 15 * 60 * 1000`. Exactly 15 minutes is not stale.
- `hostSyncLabel`, in this order: `"This machine"` when `host.local`; the error when `host.error` is set, cut to 39 characters plus `"…"` when longer than 40; `"Never synced"` when `lastSuccessMs` is `null`; then by whole minutes `m = max(0, floor((nowMs - lastSuccessMs) / 60000))`: `"Synced just now"` for `m < 1`, `"Synced <m> min ago"` for `m < 60`, `"Synced <h> h ago"` with `h = floor(m ÷ 60)` for `m < 1440`, else `"Synced <d> d ago"` with `d = floor(m ÷ 1440)`.
- `hostTitle`: `host.error` in full when set, else `hostSyncLabel(host, nowMs)`.
- `hostState`: `"error"` when `host.error` is set and the host is not local; else `"stale"` when `isHostStale`; else `"ok"`.
- `healthStatus`: returns `source.status` when it is one of `ok`, `missing`, `empty`, `unreadable`; anything else gives `"unknown"`.
- `healthCounts`: seven rows in this order, a missing key giving 0: `claudeTranscriptFiles` "Claude transcripts", `codexSessionFiles` "Codex session files", `codexThreadRows` "Codex thread rows", `openCodeSessionFiles` "OpenCode sessions", `openCodeMessageFiles` "OpenCode messages", `openCodeSessionRows` "OpenCode DB sessions", `openCodeMessageRows` "OpenCode DB messages".
- `pricingBasis`: `label` is `"estimate basis unavailable"` for a missing `pricingMeta`; otherwise `"live + defaults"` when `openRouter.used`, else `"defaults only"`, with `" + override"` appended when `userOverride.loaded`. `state` is `"fallback"` when `models.fallback > 0`, else `"priced"`. `rows`: "OpenRouter" → `"used"` or `"defaults"`; "Override" → `"loaded"` or `"none"`; "Default pricing" → `"<n> models"`; "Fallback pricing" → `"<n> models"`. `warning` is `"Override warning: <userOverride.error>"` or `null`. A missing `pricingMeta` gives `state: "priced"`, empty `rows` and `fallbackModels`, `warning: null`.
- `headline`: `figure` is the count of hosts whose `hostState` is not `"ok"`, as a string, and `"OK"` when that count is 0 or there are no hosts; `caption` is `"<n> of <total> hosts need a look."` when the count is above 0, `"Rollup database is newer than this build."` when `dataHealth.rollupSchemaNewer` is present (this wins, with figure `"!"`), else `"Every source answered."`. The figure is at most four characters.

Sample: `hostSyncLabel({ local: false, error: null, lastSuccessMs: 0 }, 16 * 60000)` → `"Synced 16 min ago"`, and `isHostStale` of the same → `true`.

### `panel-system.js`

```js
export function SystemPanel(store) {
  return {/* getters only */};
}
```

Getters: `figure`, `caption` (from `headline`); `hosts` → `[{ id, name, label, title, state, picked }]` from `store.stats.hosts`, local first, with `picked` true when `id === store.hostKey`; `sources` → `[{ name, path, status, modifiedAt, note }]` with `status` from `healthStatus`; `counts`; `pricing`; `rollupNewer` (boolean, true only when `store.stats?.dataHealth?.rollupSchemaNewer` is present). `store.stats` is `null` before the first response and during a host switch, and hidden panels still evaluate their bindings, so every getter reads the payload only through store getters or as `store.stats?.x ?? <default>` (`hosts` from `store.stats?.hosts ?? []`, `rollupNewer` from `store.stats?.dataHealth?.rollupSchemaNewer`) and returns its empty form when `store.stats` is `null`.

### Partial: three leaves

Root: `<section class="panel panel-system">`. Use the shell's shared classes (`leaf`, `ringed`, `c6`, `chips`, `chip`, `dot`, `kv`, `badge`, `btn`, `stamp`, `flow`, `sub`, `num`, `scroll`, `click`); never redefine them.

1. **Hosts** — `leaf ringed`, full width (span 12). One `chip` per host as a `<button>`: a `dot`, the host name, and the sync label. `:data-tip` and `:title` both carry `hostTitle`. Clicking a chip calls `store.setHost(id)`. The dot is `--good` for `ok`, `--caution` for `stale`, `--warn` for `error`, set through a `data-state` attribute; a stale chip also prints the word "stale", and an error chip prints the truncated error, so state never rides on colour alone. With no hosts, print one line: "This server reports no host list."
2. **Data health** — `leaf c6`. A table inside `.scroll`: source name, path (in `num`), status as a `badge` with `data-status="<status>"` and the status word as text, modified time, note. Under it the seven counts as `kv` pairs. When `system.rollupNewer`, a `stamp flow` reading "Newer rollup" and the sentence "Rollup database is newer than this monitor build — update monitor and restart the dashboard." Neither shows otherwise.
3. **Pricing** — `leaf c6`. The basis label, a `badge` reading "priced" or "fallback in use", the four rows as `kv` pairs, the fallback models as `chip`s when any, the override warning in `--warn` when set, and a `btn` labelled "Refresh pricing" with `title="Fetch latest pricing from OpenRouter and save it to your override file"` that calls `store.refreshPricing()`, is disabled and reads "Refreshing…" while `store.pricingRefreshing` is true, and prints `store.pricingError` in `--warn` under it when set.

Under 900px wide the board is one column; the shell handles that. The tables keep `min-width: 520px` inside `.scroll`.

### Sheet

Every class this sheet defines starts with `panel-system` or `system-`. It holds no colour literal and declares no custom property starting `--s`, `--q`, `--h-`, `--leaf` or `--ink`; colours come from `var(--good)`, `var(--caution)`, `var(--warn)`, `var(--ink-2)`, `var(--rule)`. `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are allowed. Status badge colours: `ok` → `--good`; `empty` → `--caution`; `missing`, `unreadable`, `unknown` → `--warn`.

## Acceptance criteria

- [ ] `isHostStale` is true for a remote at 15 minutes and 1 millisecond and for `lastSuccessMs: null`, and false at exactly 15 minutes, for a local host, and for an id starting `unattributed:`.
- [ ] `hostSyncLabel` returns each of the seven forms above for its input, and `hostTitle` never returns `null` or `""`: the full error wins, else the sync label.
- [ ] `healthStatus` maps the four known statuses to themselves and any other value to `"unknown"`; `healthCounts({})` returns seven rows of 0.
- [ ] `pricingBasis` returns the four label forms, `state: "fallback"` only when `models.fallback > 0`, and the unavailable form for `undefined`.
- [ ] `SystemPanel(store).rollupNewer` is true only when the payload carries `dataHealth.rollupSchemaNewer`, and every getter returns its empty form for `store.stats === null`.
- [ ] `derive-system.test.ts` builds `SystemPanel(createStore(fakeDeps))` on a store that was never started and reads `figure`, `caption`, and every getter the partial binds (`hosts`, `sources`, `counts`, `pricing`, `rollupNewer`): none throws.
- [ ] `figure` is at most four characters for 0, 3 and 12 troubled hosts.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-system.css` prints nothing, `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-system.html` prints nothing, and `rg -n 'v-scope' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-system.html` prints nothing.
- [ ] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-system.js` prints nothing (a store field is named `window`, so a bare `window.` would reject correct code).
- [ ] `rg --pcre2 -n '^\s*\.(?!panel-system\b|system-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-system.css` prints nothing: every selector in the sheet starts with a `.panel-system` or `.system-` class, so no shared shell class is redefined.
- [ ] (debrief) Open `docs/token-atlas-redesign/design/mock.html#system` beside the built page's `#system` board, in light and dark themes, at 1280 and 420 wide, and with the mock's `single-host` and `newer-rollup` states: leaves, chips, badges and the stamp match.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-system.js packages/monitor/skills/usage-dashboard/dashboard/derive-system.test.ts packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-system.js packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-system.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-system.css` lists all five paths.
- [ ] `rg -n '\bwindow\.(location|document|setTimeout|addEventListener)|\bdocument\.|Date\.now|localStorage|\bfetch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/modules/derive-system.js` prints nothing.
- [ ] `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-system.css` prints nothing.
- [ ] `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-system.html` prints nothing.
- [ ] `rg -n 'v-scope' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-system.html` prints nothing.
- [ ] `rg --pcre2 -n '^\s*\.(?!panel-system\b|system-)[A-Za-z_-]' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-system.css` prints nothing.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                             | 2–3 (below bar)                                                        | 4–5 (pass)                                                                                        |
| ----------------------- | ------ | ------------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | stale rule, sync label or rollup alert wrong           | labels right, but pseudo-host, null sync or missing payload keys break | every rule above holds, including the 15-minute boundary, absent `hosts` and absent `pricingMeta` |
| Test coverage           | ×2     | no `derive-system.test.ts`                             | happy path per function only                                           | every export tested with boundary, null and empty inputs                                          |
| Interface & readability | ×1     | derive module reads the clock or the DOM               | exports drift from the signatures above                                | pure functions with the stated names; partial reads `system.*` only                               |
| Assumptions & docs      | ×1     | a file outside the five is edited, or a colour literal | an unexplained number or a redefined shared class                      | only the five files change; constants named; no comment that restates code                        |

## Out of scope

- Host fetching, saved host pick, and the removed-host reset — Deferred. Reason: the store owns them; this panel only calls `store.setHost`.
- A pricing-refresh progress note — Deferred. Reason: the store exposes no refresh state, and the refetch after success updates the leaf.
- Usage-limit capture health — Deferred. Reason: the Pulse board shows stale quota readings.

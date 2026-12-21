# CORE-03: Shell, tokens and panel stubs

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/design.md`
> - `../_context/baseline.md`
>
> **Depends on**: core/01
> **Blocks**: panels/01, panels/02, panels/03, panels/04, panels/05, panels/06, panels/07
> **Status**: todo

## Goal

The dashboard boots into the new binder shell: board margin, controls leaf, seven empty panel slots, and a tab rail that swaps the board, in both themes, with every shared token and class a panel will need.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/index.html` (modify) — link the nine new sheets, keep `#dashboard-root` and the module script.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/app.js` (modify) — rewrite the boot: load the shell, fill the slots, mount, start the store.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/shell.html` (new) — the shell markup.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/tokens.css` (new) — every custom property, light and dark, and the two `@font-face` rules.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/shell.css` (new) — layout, leaves, controls, tab rail, tables, chart classes, props, states, responsive rules.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/shell.js` (new) — `bootShell`, `createRoot`, panel list, tooltip, hash listener.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/panel-*.js` (new) — seven stubs: `pulse`, `spend`, `cache`, `allocation`, `sessions`, `rhythm`, `system`.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/panel-*.html` (new) — seven stub partials, same names.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-*.css` (new) — seven empty sheets, same names.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/*-latin.woff2` (new) — `archivo-latin.woff2` and `jetbrains-mono-latin.woff2`, copied.
- `packages/monitor/skills/usage-dashboard/dashboard/dist-integrity.test.ts` (new) and `packages/monitor/skills/usage-dashboard/dashboard/css-vars.test.ts` (modify) — the two directory guards.

Touch nothing else. In particular leave these on disk and unedited, although nothing loads them after this task: `dist/modules/dashboard-app.js`, `dashboard-utils.js`, `bloom-tracker.js`, `hero-motion-settler.js`, `dist/partials/dashboard.html`, `dist/partials/dashboard/*`, the twelve old sheets in `dist/styles/`, `dist/vendor/chart.umd.js`, `dist/assets/*`, `dist/fonts/fraunces-variable.woff2`, `dashboard-app.test.ts`. The old tests import the old modules directly and must keep passing. Do not edit `dist/modules/store.js` or `dist/modules/format.js`; when the store lacks something named below, stop and report it.

## Implementation notes

Write `dist-integrity.test.ts` and the `css-vars.test.ts` change first, watch them fail, then build.

### Fonts

Copy byte for byte, with `cp`:

- `docs/token-atlas-redesign/design/fonts/archivo-latin.woff2` → `packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/archivo-latin.woff2` (34,940 bytes)
- `docs/token-atlas-redesign/design/fonts/jetbrains-mono-latin.woff2` → `packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/jetbrains-mono-latin.woff2` (31,340 bytes)

In `tokens.css`: `@font-face` for `"Archivo"` with `font-weight: 100 900` and for `"JetBrains Mono"` with `font-weight: 100 800`, both `font-display: swap`, `src: url("/fonts/<file>") format("woff2")`. No other font, no network font.

### `index.html`

Keep `<div id="dashboard-root"></div>` and `<script type="module" src="/app.js"></script>`. Replace the twelve old `<link>` lines with nine, in this order, never `@import`: `/styles/tokens.css`, `/styles/shell.css`, then `/styles/panel-pulse.css`, `panel-spend.css`, `panel-cache.css`, `panel-allocation.css`, `panel-sessions.css`, `panel-rhythm.css`, `panel-system.css`. Add an inline script in `<head>` only if needed to set `data-theme` before first paint; otherwise the store sets it.

### `app.js`

```js
import { createApp, reactive } from "/vendor/petite-vue.es.js";
import { createStore } from "./modules/store.js";
import { createRoot, PANELS } from "./modules/shell.js";
import { PulsePanel } from "./modules/panel-pulse.js"; // … one import per panel
```

Order of work:

1. Fetch `/partials/shell.html` and put it into `#dashboard-root`. Its root element is `<div id="app" class="app" v-scope @vue:mounted="mounted()" @vue:unmounted="unmounted()">`.
2. For every `[data-partial]` element, fetch `/partials/<value>.html` (all in parallel) and set it as that element's content, in document order. Keep the element itself: it carries the slot's `v-show`. A failed fetch is handled as described under the steps.
3. `const store = reactive(createStore(deps))` with `deps = { fetch: (...a) => fetch(...a), storage: localStorage, now: () => Date.now(), setInterval: (...a) => setInterval(...a), clearInterval: (...a) => clearInterval(...a), setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a), document, open: (...a) => window.open(...a), location, matchMedia: (q) => matchMedia(q) }`.
4. Wrap each panel once: `reactive(PulsePanel(store))`, and so on. Always pass the proxy, never the raw store. petite-vue's `reactive` returns a proxy and leaves the original object inert, so a raw reference would update nothing on screen.
5. `createApp(createRoot(store, panels)).mount("#app")`, then `store.start()`.

`#app` must carry `v-scope` itself; without it petite-vue mounts only descendant scopes and skips the shell's bindings. No panel partial carries `v-scope`.

Steps 1 and 2 run inside `bootShell(root, fetchFn, doc)`, exported from `shell.js` so a test can drive them with a fake fetch and a fake root; `app.js` awaits it before step 3. `bootShell` makes one attempt with a 30-second deadline, timed by an injected `setTimeout`/`clearTimeout` pair (an optional fourth argument `timers`, defaulting to the globals, so a test passes a fake). All fetches share one `AbortController` and receive its `signal`. When `shell.html` or any partial fails (a non-ok answer throws `Failed to load partial <path>: HTTP <status>`) or the deadline passes, it aborts the other fetches, replaces the children of `#dashboard-root` with a plain-text message, set through `textContent`, and a "Reload" button whose click calls `doc.location.reload()`, and resolves `false`. The deadline timer is cleared in a `finally`, so success, an HTTP failure, and the timeout all leave no timer behind. On success it resolves `true`, and `app.js` mounts only on `true`. There is no in-page retry. This is the one failure shown outside the shell, since petite-vue is not mounted yet.

### `shell.js`

```js
export const PANELS = ["pulse", "spend", "cache", "allocation", "sessions", "rhythm", "system"];
export async function bootShell(root, fetchFn, doc = document, timers = { setTimeout, clearTimeout }) // resolves true or false
export function createRoot(store, panels, doc = document)
// panels: { pulse, spend, cache, allocation, sessions, rhythm, system }
// → { store, pulse, spend, cache, allocation, sessions, rhythm, system, get active(), mounted(), unmounted() }
```

- `active` returns `panels[store.panel]`.
- The root has a `mounted()` hook, called from `#app`'s `@vue:mounted`, that: sets `doc.body.dataset.panel = store.panel` and `doc.documentElement.dataset.theme = store.theme` now and whenever either changes (a petite-vue `v-effect` on `#app` is the simplest way); calls `store.syncPanel()` on every `hashchange`, registered on `doc.defaultView` (the window, since the event fires there and not on the document) (it reads the hash and sets `panel` to that name, or to `pulse` for an empty or unknown hash, and never writes the hash); registers the one `keydown` listener; and wires the tooltip. `unmounted()`, called from `#app`'s `@vue:unmounted`, removes the `keydown`, tooltip (`pointerover`, `pointerout`, `focusin`, `focusout`), and `hashchange` listeners (the last from `doc.defaultView`) and calls `store.stop()`. `mounted()` does nothing when `unmounted()` already ran, because petite-vue queues `vue:mounted` in a microtask, so an immediate unmount can run first.
- Cold boot: `store.stats` is `null` before the first response and during a host switch. The shell's own bindings read only store getters, which return empty values then, never `store.stats.x` directly.
- Tooltip: one `#tip` element. On `pointerover` and `focusin`, find `event.target.closest("[data-tip]")`; when found, set `#tip`'s `textContent` to the attribute and place it near the pointer or the focused element's box, clamped inside the viewport; hide on `pointerout`, `focusout`, and `Escape`. Text goes in through `textContent` only.
- Tab rail keyboard: Up and Down arrows move to the previous and next tab and select it; Home and End go to the first and last.
- Range stepping: the shell owns the one `keydown` listener, registered in `mounted()`. ArrowLeft and ArrowRight call `store.stepRange(-1)` and `store.stepRange(1)`, skipped when the event target is an input, select, textarea, contenteditable element, or `[role="tab"]`, or when Alt or Shift is held. The store registers no key listener. The tab rail handles Up, Down, Home, and End while a tab has focus, and stops propagation there.

Store members the shell reads (all exist on the store): state `loading`, `refreshing`, `error`, `hostKey`, `rangeKey` (`"24h" | "7d" | "30d" | "90d" | "all"`), `providerKey`, `theme`, `panel`; getters `window` (`{ fromMs, toMs, label, isHourly }`), `summary`, `hostOptions`, `canStepBack`, `canStepForward`; methods `setPanel(name)` (called by a tab click with that tab's name), `syncPanel()` (called by the shell on `hashchange`), `setProvider(key)`, `setRange(key)`, `stepRange(direction)`, `resetRange()`, `setHost(id)`, `refresh()`, `toggleTheme()`, `exportJSON()`, `exportModelsCSV()`, `exportProjectsCSV()`.

### `shell.html`

```html
<div
  id="app"
  class="app"
  v-scope
  @vue:mounted="mounted()"
  @vue:unmounted="unmounted()"
>
  <svg class="defs" width="0" height="0" aria-hidden="true">
    <!-- filters #pencil and #rough -->
  </svg>
  <aside class="margin">
    <!-- brand "Token Atlas"; .deboss {{ active.figure }}; .caption {{ active.caption }} -->
  </aside>
  <main class="board">
    <section class="leaf controls"><!-- controls leaf --></section>
    <!-- shell state leaves: loading, error, empty -->
    <div
      class="panel-slot"
      v-show="store.panel === 'pulse'"
      data-partial="panel-pulse"
    ></div>
    <!-- … six more, in panel order -->
  </main>
  <nav class="rail" role="tablist" aria-label="Panels">
    <!-- seven button[role=tab] -->
  </nav>
  <div id="tip" role="tooltip" hidden></div>
</div>
```

- Filters, defined once here: `#pencil` = `feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2"` into `feDisplacementMap scale="1.6"`; `#rough` = `baseFrequency=".9" numOctaves="2"` into `feDisplacementMap scale="3"`.
- Controls leaf, in this order: provider segmented group (`All`, `Claude`, `Codex`, `OpenCode`), range segmented group (`24h`, `7d`, `30d`, `90d`, `All`), previous-period and next-period buttons (disabled from `canStepBack` / `canStepForward`), a spacer, the host `<select class="btn">` over `store.hostOptions` (never disabled or hidden by `store.loading` or `store.error`, since `store.hostOptions` keeps its entries then), `Refresh`, an Export `<select class="btn">` (JSON, Models CSV, Projects CSV) that calls the matching store method and resets itself, and the theme button labelled with the theme it switches to (`Dark` in light, `Light` in dark). The mock omits `24h`; build it. Segmented buttons carry `aria-pressed`.
- Tabs: `<button role="tab" class="tab" :aria-selected="store.panel === 'pulse'" @click="store.setPanel('pulse')">` with a label slip; labels `Pulse`, `Spend`, `Cache`, `Allocation`, `Sessions`, `Rhythm`, `System`. Only the selected tab has `tabindex="0"`.
- The debossed figure's size follows its length: a class or `data-len` of 1–2, 3, or 4+ characters.
- State leaves owned by the shell:
  - Loading (`store.loading`): leaves with skeleton bars (`.sk`), no figure, caption "Reading the ledger." Slots hidden.
  - Error (`store.error`): one leaf saying what failed, the command to check (`cockpit atlas serve`), a "Try again" button calling `store.refresh()`, and a stamp "No answer". Slots hidden.
  - Empty (not loading, no error, and the filtered range holds no usage: `store.summary` reports zero tokens): one leaf naming the range in words (`store.window.label`) with a button that calls `store.setRange('all')`. It replaces only the `spend`, `cache`, and `rhythm` slots; `pulse`, `system`, `allocation`, and `sessions` always show, since they draw from data that is not range-bound or own a state of their own.
- Icons are inline SVG with `stroke="currentColor"`, `stroke-width="2"`, round caps. No Unicode arrow. No em dash in copy.

### `tokens.css`

Declare each token on `:root` and again on `:root[data-theme="dark"]`:

| Token           | Light                                                            | Dark                                                             |
| --------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| `--leaf`        | `#F0EDE4`                                                        | `#2B2823`                                                        |
| `--leaf-back`   | `#E7E3D8`                                                        | `#24221E`                                                        |
| `--ink`         | `#26241F`                                                        | `#ECE8DF`                                                        |
| `--ink-2`       | `#5B564B`                                                        | `#B3AD9F`                                                        |
| `--rule`        | `#26241F33`                                                      | `#ECE8DF30`                                                      |
| `--warn`        | `#A63F2C`                                                        | `#E8836B`                                                        |
| `--caution`     | `#8F6510`                                                        | `#D9A842`                                                        |
| `--good`        | `#3F6E3A`                                                        | `#7FB877`                                                        |
| `--metal`       | `#A9ABAD`                                                        | `#7D7F82`                                                        |
| `--shadow`      | `40 28 6`                                                        | `0 0 0`                                                          |
| `--edge`        | `#FFFFFFCC`                                                      | `#FFFFFF1A`                                                      |
| `--board-mix`   | `0%`                                                             | `62%`                                                            |
| `--s1` … `--s6` | `#2D6CA8`, `#C2572E`, `#1F8A70`, `#C99414`, `#8A4A9A`, `#D0668A` | `#4A8FD0`, `#D46A3A`, `#27A283`, `#C4952A`, `#9A5FC2`, `#E0668F` |
| `--s-other`     | `#8C877C`                                                        | `#7C776D`                                                        |
| `--q0` … `--q5` | `#E3DCCB`, `#D0C09C`, `#B79C69`, `#977842`, `#705226`, `#473212` | `#39342B`, `#584B33`, `#7C673D`, `#A3864B`, `#CAA862`, `#EDD493` |

Theme-independent, on `:root` only: `--h-pulse #A8935F`, `--h-spend #A57868`, `--h-cache #7E9079`, `--h-allocation #6C8791`, `--h-sessions #74799A`, `--h-rhythm #8A7186`, `--h-system #857565`; `--f-ui: "Archivo", system-ui, sans-serif`; `--f-num: "JetBrains Mono", ui-monospace, monospace`; spacing `--sp1 4px`, `--sp2 8px`, `--sp3 12px`, `--sp4 16px`, `--sp5 24px`, `--sp6 36px`; `--hue` (default `var(--h-pulse)`) and `--board: color-mix(in oklab, var(--hue), #14130F var(--board-mix))`. `body[data-panel="<name>"]` sets `--hue: var(--h-<name>)` for each of the seven names; declare `--board` where `--hue` is set so it recomputes.

### `shell.css`

Build every rule the design context file gives under Typography, Layout, Elevation, Controls, Tab rail, Tables, Charts, Desk props, States, and Motion. Copy exact values, and the two grain data URIs, from `docs/token-atlas-redesign/design/mock.html`; when the mock and the design context file disagree, the mock wins. The load-bearing values:

- Root: `font: 500 14px/1.45 var(--f-ui)`, `font-variant-numeric: tabular-nums`.
- `.app`: grid `232px minmax(0, 1fr) 70px`, `min-height: 100vh`. Margin: `padding: 34px 0 24px 40px`, sticky, full viewport height. Board: `padding: 26px 34px 60px 44px`, 12-column grid, `gap: 22px 26px`.
- `.panel-slot` and `.panel` are `display: contents`, so a panel's leaves are grid items of the board. `v-show` sets `display: none` inline and wins.
- `.leaf` spans 12 columns, `align-self: start`, `border-radius: 3px`, `padding: 16px 22px 18px 46px`, the four-part leaf shadow, the grain over the leaf gradient, the punched hole on `::before`, the ring on `.ringed::after`. `c4`–`c8` set the span. `tilt-a` is `rotate(.5deg)`, `tilt-b` is `rotate(-.4deg)`.
- Tab rail: flex heights `2.2, 2, 1.1, 1.8, 1.6, 1.2, 1`; `transition: margin .09s steps(2)`; selected tab `margin-left: 0` and `background: var(--board)`.
- Under 900px wide: one column; the rail becomes a sticky horizontal strip at the top that scrolls sideways; the margin becomes a normal block above the board; leaves lose tilt and rings, and `.flag` and `.clip` are hidden; `.stamp` is in the flow; `.scroll table { min-width: 520px }`. The page never scrolls sideways at 420px.
- `@media (prefers-reduced-motion: reduce)` removes every transition. Focus: `outline: 2px solid var(--ink); outline-offset: 2px`.
- Colour literals allowed here: only `#14130F` in the board and tab `color-mix` formulas, the label slip (`#FAFAF6E0` on `#26241F`), the flag text `#26241F`, and the white or black inside `color-mix`, shadow highlights (`#FFFFFF40`, `#FFFFFF55`), and the grain URIs. Everything else is a token. `rgb(var(--shadow) / <alpha>)` and `color-mix()` over tokens are not literals and are allowed.

Define all of these shared classes here; panel sheets use them and never redefine them: `leaf`, `ringed`, `tilt-a`, `tilt-b`, `c4`, `c5`, `c6`, `c7`, `c8`, `big`, `huge`, `sub`, `warn`, `num`, `n`, `row`, `kv`, `seg`, `btn`, `scroll`, `click`, `inert`, `dot`, `sw`, `legend`, `badge`, `chart`, `grid`, `axis`, `pencil`, `bar`, `cell` (with `data-q="0"`…`"5"` filled from `--q0`…`--q5`, and `"e"` with no fill and `box-shadow: inset 0 0 0 1px var(--rule)`), `mx`, `chips`, `chip`, `sk`, `stamp` (with `flow`, `muted`), `flag`, `clip`.

### Panel stubs

For each name, with `<Name>` capitalised (`PulsePanel`, `SpendPanel`, `CachePanel`, `AllocationPanel`, `SessionsPanel`, `RhythmPanel`, `SystemPanel`):

```js
// dist/modules/panel-<name>.js
export function <Name>Panel(store) {
  return { figure: "", caption: "" };
}
```

```html
<!-- dist/partials/panel-<name>.html -->
<section class="panel panel-<name>"></section>
```

`dist/styles/panel-<name>.css` is an empty file. With stubs, each tab shows the controls leaf on its board colour and an empty margin figure. As a manual step, not a test, import one stub and confirm its `figure` and `caption` are `""`.

### `dist-integrity.test.ts`

Reads files under `dist/` as text; no DOM, no server.

- Reference check over `dist/index.html`, `dist/app.js`, `dist/partials/shell.html`, `dist/modules/shell.js`, `dist/styles/tokens.css`, `dist/styles/shell.css`: every `href`, `src`, `url(…)`, `data-partial`, static `import` path, and string literal in a `.js` file that starts with `/partials/`, whatever function receives it (so `fetchFn("/partials/shell.html")` inside `bootShell` is collected), resolves. The test also asserts that `/partials/shell.html` is among the collected references. Rules: a `data:` URI is skipped; `url(#id)` or `href="#id"` must match an `id` defined in `shell.html`; a `data-partial` value `x` means `dist/partials/x.html`; a path starting with `/` is relative to `dist/`; every other path is relative to its file; each must be an existing file under `dist/`.
- `index.html` links exactly the nine sheets in the order above.
- Mount cycle: a test builds `createRoot` with a fake store and a fake document that carries a separate `defaultView` event target (the window stand-in), calls `mounted()`, drives one ArrowRight `keydown` through the registered handlers (`stepRange(1)` is called exactly once), dispatches a hash change through `defaultView` (`syncPanel()` is called once, and a hash change dispatched on the document itself calls nothing), then calls `unmounted()`: `store.stop()` was called once and neither the fake document nor its `defaultView` holds a live listener of any kind (`keydown`, `hashchange`, `pointerover`, `pointerout`, `focusin`, `focusout`).
- Unmount before mount: a test builds a fresh `createRoot`, calls `unmounted()` and then `mounted()`: `store.stop()` was called once, and `mounted()` registered no listener and wrote no `dataset` value, so a late `vue:mounted` after an early unmount leaves nothing behind.
- Boot failure: tests call `bootShell` with a fake root, a fake document whose `createElement` returns recordable elements and whose `location.reload` is recorded, a fake fetch, and a fake `setTimeout`/`clearTimeout` pair. (a) One partial answers HTTP 500: the root holds a plain-text message and a "Reload" button, nothing is mounted, the promise resolves `false`, and firing the button's click calls `doc.location.reload()` once. (b) One partial never settles: after the test fires the fake deadline, the root holds the same message and button, the promise resolves `false`, and that fetch's `signal` is aborted. (c) Every fetch succeeds: the root holds the shell markup with every `[data-partial]` filled and the promise resolves `true`. In all three the fake timer pair shows no timer left pending (every set deadline was cleared or fired).: a test builds `createRoot` with fake deps whose first stats fetch is pending, then rejects; the shell state flags read through the store show the loading leaf and then the error leaf, and nothing throws.
- Arrow keys: a test builds `createRoot` with a fake store and a fake document that records its listeners, calls `mounted()`, and drives the registered `keydown` handler with fake events. ArrowLeft and ArrowRight call `stepRange(-1)` and `stepRange(1)` for a plain target, and call nothing when the target is an input, a select, a textarea, a contenteditable element, or a `[role="tab"]`, or when Alt or Shift is held.
- `shell.html` has `id="app"` with `v-scope`, a host `<select>` with no `disabled` binding that mentions `store.loading` or `store.error`, seven `data-partial="panel-<name>"` slots in panel order, seven `role="tab"` buttons, and ids `pencil`, `rough`, `tip`.
- Each of the seven `panel-<name>.js` modules exports a function named `<Name>Panel`; the test never calls it, so it keeps passing when a panel replaces its stub; `shell.js` exports `PANELS` equal to the seven names in order; `createRoot(store, panels, fakeDoc).active` follows `store.panel`.
- Every token in the table above has, in `tokens.css`, exactly the table's light value on `:root` and the table's dark value inside the `[data-theme="dark"]` block (the test holds the table as data and compares each value after trimming and lower-casing), and the seven `--h-<name>`, `--f-ui`, `--f-num`, and `--sp1` … `--sp6` carry the values listed above on `:root`.
- `shell.css` contains a rule whose selector includes `.<class>` for every shared class listed under `shell.css` in this file, including `cell` with each `data-q` of `0`…`5` and `e`, and `stamp` with `flow` and `muted`.
- No panel partial contains `v-scope`.
- The two font files exist with sizes 34940 and 31340 bytes.

### `css-vars.test.ts`

Change its globs to recursive ones (`styles/**/*.css`, `modules/**/*.js`, `partials/**/*.html`) and keep `index.html`, `app.js`, and its one assertion. It reads every sheet on purpose: an undefined `var(--x)` anywhere under `dist/` fails it, the orphaned old sheets included, which still define their own variables.

## Acceptance criteria

- [ ] `dist/index.html` links exactly nine stylesheets, `tokens.css`, `shell.css`, then the seven `panel-<name>.css` in panel order, and no file under `dist/` created here uses `@import`.
- [ ] `dist/app.js` imports nothing from `dashboard-app.js`, `bloom-tracker.js`, or `hero-motion-settler.js`; it builds the store with `reactive(createStore(deps))`, wraps each panel with `reactive`, mounts on `#app`, and calls `store.start()` on the proxy.
- [ ] `shell.html` holds the margin, the controls leaf with the `24h` range button and a host select that stays usable while `store.loading` or `store.error` is set, seven slots, seven tabs, `#pencil`, `#rough`, and `#tip`; `#app` carries `v-scope` and no panel partial does.
- [ ] `tokens.css` declares every token of the table in both themes with the listed values, checked value by value by `dist-integrity.test.ts`, and both `@font-face` rules point at files that exist.
- [ ] `shell.css` defines every shared class named above (asserted by `dist-integrity.test.ts`), `rg --pcre2 -n '(^|[^&\w])#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\(|oklab\(|\blab\(|\blch\(' packages/monitor/skills/usage-dashboard/dashboard/dist/styles/panel-*.css` prints nothing, and `rg --pcre2 -n 'style="[^"]*(#[0-9a-fA-F]{3,8}\b|rgba?\((?!\s*var\()|hsla?\(|oklch\()' packages/monitor/skills/usage-dashboard/dashboard/dist/partials/` prints nothing.
- [ ] Each of the seven stubs exports its `<Name>Panel` returning `{ figure: "", caption: "" }`, with a one-section partial and an empty sheet.
- [ ] A test through a fake document proves that one key press after `mounted()` steps the range once, that `unmounted()` stops the store once and leaves no listener live (keydown, hashchange, tooltip), and that `mounted()` after an earlier `unmounted()` registers nothing.
- [ ] With the first stats fetch pending and then rejected, the shell shows the loading leaf and then the error leaf and nothing throws (a test on `createRoot` with fake deps).
- [ ] When the fetch of `shell.html` or of any partial fails, or 30 seconds pass, `bootShell` aborts the other fetches, shows a plain-text message and a "Reload" button in `#dashboard-root` whose click calls `doc.location.reload()`, and resolves `false`; when all succeed it resolves `true` (tests on `bootShell` with a fake fetch and fake timers).
- [ ] A test proves that ArrowLeft and ArrowRight step the range through the shell's one `keydown` listener, and do not when the target is a `[role="tab"]`, an input, a select, a textarea, or contenteditable, or when Alt or Shift is held.
- [ ] `dist-integrity.test.ts` and `css-vars.test.ts` pass, and the old `dashboard-app.test.ts` still passes untouched.
- [ ] (debrief) Serve the dashboard and open it beside `docs/token-atlas-redesign/design/mock.html`, in light and dark, at 1280 and 420 wide: the board colour per tab, margin, controls leaf, tab rail, leaf paper, loading, error, and empty leaves match the mock; a tab click and a hash edit both swap the board; the theme button switches instantly.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` succeeds. Another task may have landed a new golden file, and the contract suite must run against a binary built from this worktree; leave `COCKPIT_BIN` unset.
- [ ] `bun test packages/monitor/skills/usage-dashboard/contract/` passes.
- [ ] `cmp docs/token-atlas-redesign/design/fonts/archivo-latin.woff2 packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/archivo-latin.woff2 && cmp docs/token-atlas-redesign/design/fonts/jetbrains-mono-latin.woff2 packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/jetbrains-mono-latin.woff2` exits 0.
- [ ] `rg -n "dashboard-app|bloom-tracker|hero-motion-settler|@import" packages/monitor/skills/usage-dashboard/dashboard/dist/index.html packages/monitor/skills/usage-dashboard/dashboard/dist/app.js packages/monitor/skills/usage-dashboard/dashboard/dist/styles/tokens.css packages/monitor/skills/usage-dashboard/dashboard/dist/styles/shell.css` prints nothing.
- [ ] `git status --short -- packages/monitor/skills/usage-dashboard/dashboard/dist/partials/shell.html packages/monitor/skills/usage-dashboard/dashboard/dist/styles/tokens.css packages/monitor/skills/usage-dashboard/dashboard/dist/modules/shell.js packages/monitor/skills/usage-dashboard/dashboard/dist-integrity.test.ts` lists all four paths.
- [ ] (debrief) The side-by-side comparison with the mock described in the acceptance criteria.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                                          | 2–3 (below bar)                                                                                                                      | 4–5 (pass)                                                                                                                                                                                                                        |
| ----------------------- | ------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | The page does not boot, the raw store is used instead of the proxy, or tokens differ from the table | Boots and switches tabs, but a state leaf, the `24h` button, the hash listener, the 900px layout, or some shared classes are missing | Boot order, reactivity rules, all tokens in both themes, every shared class, all three state leaves, tab rail, tooltip, and responsive rules match the notes and the mock                                                         |
| Test coverage           | ×2     | No integrity test, or the old tests break                                                           | References are checked but `#id` and `data:` rules, token values per theme, shared-class rules, or stub exports are not              | `dist-integrity.test.ts` covers every listed check, `css-vars.test.ts` globs recursively, and both would fail on a missing file, an undefined variable, a missing dark token, a wrong token value, or a shared class with no rule |
| Interface & readability | ×1     | Panel markup or styles leak into the shell, or stubs differ in shape                                | Seam works, but class names or slot markup differ from the contract panels will code against                                         | `createRoot`, `PANELS`, slot markup, stub shape, and class names are exactly as specified; no indirection used once                                                                                                               |
| Assumptions & docs      | ×1     | Edits outside the file list, an old file deleted, or a network font                                 | Stray colour literals outside the allowed list, or values guessed where the mock has them                                            | Only declared files touched, old files left intact, values copied from the mock, any gap in the store reported and not patched                                                                                                    |

## Out of scope

- Any panel content, derive module, or chart — each panel's own work fills its three stub files later.
- Deleting the old modules, partials, sheets, assets, `chart.umd.js`, `fraunces-variable.woff2`, or `dashboard-app.test.ts` — Deferred. Reason: the old tests still import them; a later cleanup removes them and widens `dist-integrity.test.ts` to all of `dist/`.
- The mock's "mock only · state" select and `?demo=` parameter — not part of the product.
- Store or format changes, docs, version bumps, commits.

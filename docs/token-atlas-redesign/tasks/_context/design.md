---
name: Token Atlas
world: Clipped and stamped (loose leaves on a divider board), Clay palette
colors:
  leaf: "#F0EDE4"
  leaf-back: "#E7E3D8"
  ink: "#26241F"
  ink-2: "#5B564B"
  warn: "#A63F2C"
  caution: "#8F6510"
  good: "#3F6E3A"
  h-pulse: "#A8935F"
  h-spend: "#A57868"
  h-cache: "#7E9079"
  h-allocation: "#6C8791"
  h-sessions: "#74799A"
  h-rhythm: "#8A7186"
  h-system: "#857565"
typography:
  ui: Archivo (variable, 100-900), self-hosted
  numeric: JetBrains Mono (variable, 100-800), self-hosted
radius: { sheet: 3px, control: 4px, tab: 9px }
spacing: { sp1: 4px, sp2: 8px, sp3: 12px, sp4: 16px, sp5: 24px, sp6: 36px }
---

# Design: Token Atlas

> The approved mock is `docs/token-atlas-redesign/design/mock.html` (self-contained, synthetic data). This file inlines every value it uses. When the two disagree, the mock wins and this file has a defect.
> Open the mock in a browser: the tab rail switches panels, the Dark button switches theme, and the "mock only · state" select at the bottom left switches states (`normal`, `loading`, `error`, `empty`, `stale`, `cockpit-down`, `single-host`, `newer-rollup`, `over-budget`). The same choices work as URL parameters: `mock.html?theme=dark&demo=stale#pulse`.
> The "mock only" select and the `?demo=` parameter are not part of the product. Do not build them.

## Overview

A working binder lying open on a desk. Each of the seven panels is a coloured divider **board**. Usage data sits on off-white **leaves** (sheets) lying on the board, each with a punched hole, soft shadows, and paper grain. Seven die-cut **tabs** run down the right edge; picking one swaps the whole board. Chart lines look drawn in pencil. A small set of desk props carry state: a rubber **stamp**, a sticky **flag**, a paper **clip**, two metal **rings**.

Q's words for the bar: "bold and playful", "more skeuomorphic, refined, not too much like vector art", low-chroma Morandi colour, and "not like a usual dashboard". Black-with-neon is ruled out.

Mode: Operate. The world lends type, palette, density, and the props. Layout, navigation, and controls stay standard: tabs, segmented buttons, selects, tables with sortable headers.

## Colors

Every colour is a custom property in `dist/styles/tokens.css`, declared on `:root` (light) and again on `:root[data-theme="dark"]`. No other file contains a colour literal, except `#14130F` inside the two `color-mix` board formulas below and the tab label slip.

| Token         | Light       | Dark        | Use                                          |
| ------------- | ----------- | ----------- | -------------------------------------------- |
| `--leaf`      | `#F0EDE4`   | `#2B2823`   | sheet surface                                |
| `--leaf-back` | `#E7E3D8`   | `#24221E`   | a sheet lying under another                  |
| `--ink`       | `#26241F`   | `#ECE8DF`   | primary text, chart ink, pressed control     |
| `--ink-2`     | `#5B564B`   | `#B3AD9F`   | secondary text, axis labels                  |
| `--rule`      | `#26241F33` | `#ECE8DF30` | table and grid hairlines                     |
| `--warn`      | `#A63F2C`   | `#E8836B`   | forecast overrun, critical status, the stamp |
| `--caution`   | `#8F6510`   | `#D9A842`   | warning status                               |
| `--good`      | `#3F6E3A`   | `#7FB877`   | healthy status                               |
| `--metal`     | `#A9ABAD`   | `#7D7F82`   | rings and clip                               |
| `--shadow`    | `40 28 6`   | `0 0 0`     | rgb triplet used as `rgb(var(--shadow) / a)` |
| `--edge`      | `#FFFFFFCC` | `#FFFFFF1A` | top highlight of a sheet                     |
| `--board-mix` | `0%`        | `62%`       | how far a board hue is pulled to night       |

Board hues, the same in both themes: `--h-pulse #A8935F`, `--h-spend #A57868`, `--h-cache #7E9079`, `--h-allocation #6C8791`, `--h-sessions #74799A`, `--h-rhythm #8A7186`, `--h-system #857565`.

- `body[data-panel="<name>"]` sets `--hue: var(--h-<name>)`.
- `--board: color-mix(in oklab, var(--hue), #14130F var(--board-mix))`.
- Board background: a grain layer over `radial-gradient(120% 90% at 30% 10%, color-mix(in oklab, var(--board), white 9%), var(--board) 55%, color-mix(in oklab, var(--board), black 16%)) fixed`.
- Text printed on the board (brand, caption): `color-mix(in oklab, var(--board), var(--ink) 70%)`. The debossed figure: `color-mix(in oklab, var(--board), black 26%)` with `text-shadow: 0 1px 0 #FFFFFF40, 0 -1px 0 rgb(var(--shadow) / .35)`.

### Data colours

Categorical series, fixed order, validated with the dataviz palette validator on `--leaf` in each theme (adjacent CVD ΔE ≥ 10, normal-vision ΔE ≥ 15):

| Slot        | Light     | Dark      |
| ----------- | --------- | --------- |
| `--s1`      | `#2D6CA8` | `#4A8FD0` |
| `--s2`      | `#C2572E` | `#D46A3A` |
| `--s3`      | `#1F8A70` | `#27A283` |
| `--s4`      | `#C99414` | `#C4952A` |
| `--s5`      | `#8A4A9A` | `#9A5FC2` |
| `--s6`      | `#D0668A` | `#E0668F` |
| `--s-other` | `#8C877C` | `#7C776D` |

- Six slots, never cycled. A seventh entity folds into "other" (`--s-other`), labelled with its count ("3 more").
- A slot follows the entity, never its rank in the current filter. The store assigns slots once per loaded payload.
- The session scatter uses slots 1 to 3 plus other, because every pair of points can touch.
- `--s4` is under 3:1 on the light leaf, so every chart that uses it ships a legend and a tooltip.
- Text never wears a series colour. A coloured swatch beside the label carries identity.

One sequential ramp, used by the matrix, the heatmap, and the calendar:

| Step   | Light     | Dark      |
| ------ | --------- | --------- |
| `--q0` | `#E3DCCB` | `#39342B` |
| `--q1` | `#D0C09C` | `#584B33` |
| `--q2` | `#B79C69` | `#7C673D` |
| `--q3` | `#977842` | `#A3864B` |
| `--q4` | `#705226` | `#CAA862` |
| `--q5` | `#473212` | `#EDD493` |

A cell with no value is not `--q0`: it has no fill and `box-shadow: inset 0 0 0 1px var(--rule)`.

Status (`--good`, `--caution`, `--warn`) is reserved for state and always ships with a word beside it.

## Typography

- `--f-ui: "Archivo", system-ui, sans-serif`; `--f-num: "JetBrains Mono", ui-monospace, monospace`.
- Font files: copy `docs/token-atlas-redesign/design/fonts/archivo-latin.woff2` and `jetbrains-mono-latin.woff2` to `dist/fonts/`. Both are variable fonts under the SIL Open Font License. Declare `@font-face` with `font-weight: 100 900` (Archivo) and `100 800` (JetBrains Mono), `font-display: swap`.
- Root: `font: 500 14px/1.45 var(--f-ui)`, `font-variant-numeric: tabular-nums`.
- JetBrains Mono is for measured values only: table number cells, axis labels, clock times, paths, commands.

| Role                        | Rule                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Leaf title (`h2`)           | `700 12px`, `letter-spacing .14em`, uppercase, `--ink-2`, 10px below                                                                  |
| Body                        | `500 14px/1.45`                                                                                                                       |
| Secondary                   | body in `--ink-2`                                                                                                                     |
| Key figure (`.big`)         | `900 44px/1`, `letter-spacing -.03em`                                                                                                 |
| Front-leaf figure (`.huge`) | `900 84px/.9`, `letter-spacing -.04em`; 56px under 900px wide                                                                         |
| Key-value figure            | `900 28px/1`, `letter-spacing -.03em`                                                                                                 |
| Brand                       | `900 30px/.95`, `letter-spacing -.02em`; 20px under 900px wide                                                                        |
| Debossed figure             | `900`, `line-height .8`, `letter-spacing -.04em`; 132px for up to 2 characters, 96px for 3, 70px for 4 or more; 72px under 900px wide |
| Caption on the board        | `700 15px/1.3`, max-width 190px, `text-wrap: balance`                                                                                 |
| Table header                | `700 11px`, `letter-spacing .12em`, uppercase                                                                                         |
| Axis label                  | `500 11px var(--f-num)`, `--ink-2`                                                                                                    |
| Tab label                   | `700 12px`, `letter-spacing .12em`, uppercase                                                                                         |
| Stamp                       | `900 18px`, `letter-spacing .1em`, uppercase                                                                                          |

Never set letter-spacing below `-.04em`.

## Layout

- `.app`: grid `232px minmax(0, 1fr) 70px`, `min-height: 100vh`. Columns: board margin, board, tab rail.
- Board margin: `padding: 34px 0 24px 40px`, sticky, full viewport height. Brand at the top; the debossed figure and its caption at the bottom (`margin-top: auto`). Each panel supplies one figure of at most four characters and one sentence.
- Board: `padding: 26px 34px 60px 44px`, a 12-column grid, `gap: 22px 26px`. The controls leaf comes first and spans 12.
- A leaf spans 12 columns unless it carries `c4`, `c5`, `c6`, `c7`, or `c8`. Leaves use `align-self: start`.
- Secondary leaves may tilt: `tilt-a` is `rotate(.5deg)`, `tilt-b` is `rotate(-.4deg)`. The main leaf of a panel never tilts and carries `ringed`.
- Under 900px wide: one column. The tab rail becomes a sticky horizontal strip at the top that scrolls sideways. The margin becomes a normal block above the board. Leaves lose tilt, rings, flag, and clip. A stamp sits in the flow under its leaf's content. The Pulse cascade becomes three stacked leaves, each showing its chart.
- A wide table or matrix sits in a `.scroll` wrapper (`overflow-x: auto`) with `min-width: 520px` on the table, so the page never scrolls sideways at 420px.

### Leaves per panel (desktop)

| Panel      | Leaves, in order                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pulse      | cascade of three quota-window leaves (span 8); a column (span 4) with "Live now" and "Today"; "All windows" table (span 8)                                                         |
| spend      | "Daily cost by model" stacked bars with the previous period as a dashed line (span 8, ringed); "This period" key-values (span 4); "Budget" (span 4); "Unusual days" table (span 8) |
| cache      | "Cache hit rate" line (span 8, ringed); "Saved by cache" figure and per-model table (span 4); "Token composition" one stacked bar with legend (span 8)                             |
| allocation | "Project × model" matrix (span 8, ringed); "Project detail" (span 4); "Model cost" table (span 12)                                                                                 |
| sessions   | scatter (span 12, ringed); "Ledger" table (span 12)                                                                                                                                |
| rhythm     | "Weekday × hour" heatmap (span 7, ringed); "Last 26 weeks" calendar (span 5)                                                                                                       |
| system     | "Hosts" chips (span 12, ringed); "Data health" (span 6); "Pricing" (span 6)                                                                                                        |

## Elevation

Depth is physical and comes from three rules only.

- Leaf: `box-shadow: inset 0 1px 0 var(--edge), 0 1px 1px rgb(var(--shadow) / .25), 0 3px 6px rgb(var(--shadow) / .16), 0 18px 28px -14px rgb(var(--shadow) / .5)`.
- Leaf surface: a grain layer over `linear-gradient(178deg, color-mix(in oklab, var(--leaf), white 4%), var(--leaf))`, `border-radius: 3px`, `padding: 16px 22px 18px 46px`.
- Grain: an inline SVG data URI using `feTurbulence type="fractalNoise"` with `numOctaves="3"` and `stitchTiles="stitch"` on a 240px tile. Board: `baseFrequency=".9"`, alpha `.17`. Leaf: `baseFrequency="1.4"`, alpha `.05`. Copy the exact URI from the mock.
- Punched hole (`.leaf::before`): 15px circle at `left: 16px; top: 20px`, `background: color-mix(in oklab, var(--board), black 14%)`, `box-shadow: inset 0 2px 3px rgb(var(--shadow) / .6), 0 1px 0 var(--edge)`.
- Ring (`.leaf.ringed::after`): `left: -22px; top: 12px; width: 46px; height: 20px; border-radius: 12px; border: 5px solid var(--metal); border-right-color: transparent; filter: drop-shadow(0 2px 2px rgb(var(--shadow) / .45))`.

## Components

### Controls

- Segmented group (`.seg`): `border-radius: 4px`, `box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ink), transparent 45%)`. Buttons `padding: 5px 12px`. Pressed (`aria-pressed="true"`): `background: var(--ink); color: var(--leaf)`. Hover on an unpressed button: ink at 10%.
- Button (`.btn`): `border-radius: 4px`, `padding: 5px 12px`, `background: linear-gradient(color-mix(in oklab, var(--leaf), white 8%), color-mix(in oklab, var(--leaf), black 5%))`, `box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ink), transparent 60%), 0 1px 1px rgb(var(--shadow) / .2)`. Hover `filter: brightness(1.05)`. Active `translateY(1px)` and the drop shadow removed. Disabled `opacity: .45`.
- Select: a native `<select class="btn">` with a drawn caret. The host picker and the export menu are selects.
- Icons are inline SVG with `stroke="currentColor"`, `stroke-width="2"`, round caps. Never a Unicode arrow.
- Focus: `outline: 2px solid var(--ink); outline-offset: 2px`. Selection: ink background, leaf text.
- Controls leaf order: provider (`All`, `Claude`, `Codex`, `OpenCode`), range (`24h`, `7d`, `30d`, `90d`, `All`), previous and next period, spacer, host select, `Refresh`, `Export` (JSON, Models CSV, Projects CSV), theme button labelled with the theme it switches to. The mock omits `24h`; build it.

### Tab rail

- Seven `<button role="tab">` in a `role="tablist"`, flex heights `2.2, 2, 1.1, 1.8, 1.6, 1.2, 1` in panel order.
- Tab: `writing-mode: vertical-rl`, `margin-left: 16px`, `border-radius: 9px 0 0 9px`, `background: color-mix(in oklab, var(--h-<name>), #14130F calc(var(--board-mix) * .55))`, `box-shadow: inset 1px 1px 0 #FFFFFF55, inset 0 -8px 14px -8px rgb(var(--shadow) / .25), -2px 2px 4px rgb(var(--shadow) / .35)`.
- Label slip: `background: #FAFAF6E0; color: #26241F; padding: 10px 4px; border-radius: 2px` in both themes.
- Hover: `margin-left: 8px`. Selected (`aria-selected="true"`): `margin-left: 0`, `background: var(--board)`, so the tab joins the board.
- Motion: `transition: margin .09s steps(2)`. Nothing on the rail eases.

### Tables

- Header: bottom border `1.5px solid var(--ink)`. Rows: bottom border `1px solid var(--rule)`, `padding: 7px 10px 7px 0`.
- Number cells (`.n`): right-aligned, `--f-num`. A text cell that follows a number cell gets `padding-left: 26px`.
- A sortable header is a button inside the `th`; the sorted column carries `aria-sort` and a small arrow.
- A row that opens something: `cursor: pointer`, hover background ink at 6%, `tabindex="0"`. An inert row: `--ink-2` text, default cursor, no hover.

### Charts

- SVG with a `viewBox`, `width: 100%`, `height: auto`, `role="img"`, and an `aria-label`.
- Grid lines: `--ink` at 14% opacity. Baseline: `--ink`, 1.5px. Limit or threshold line: `--warn`, 1.5px, `stroke-dasharray: 2 4`.
- Data line: 2.5 to 3px, round joins and caps, with `filter: url(#pencil)`. Forecast and previous-period lines are dashed (`8 7` and `4 4`).
- Shared filters, defined once in the shell: `#pencil` = `feTurbulence fractalNoise baseFrequency 1.2 numOctaves 2` into `feDisplacementMap scale 1.6`; `#rough` = `baseFrequency .9 numOctaves 2` into `feDisplacementMap scale 3`.
- Area under the burn-down curve: `var(--hue)` at 45% opacity.
- Stacked bars: 2px gap between segments and between days, `rx="1"`.
- Scatter point: radius `3 + sqrt(toolCalls) / 2.2`, fill at 80% opacity, a 2px `--leaf` ring. Zero-cost sessions sit on a dotted floor row labelled `$0` below the axis.
- Matrix and heatmap cells: 22px tall, `border-radius: 2px`, 2px gap, a legend that reads "less … more" with the six ramp steps.
- Every mark has a tooltip (the `data-tip` attribute, shown by the shell near the pointer: ink background, leaf text, 12px). Hover outlines a cell or point with `2px solid var(--ink)`.
- A chart with two or more series has a legend (`.legend`: 12px, `--ink-2`, 10px square swatches).
- Progress bar (`.bar`): 14px tall, ink at 12% track, ink fill; fill is `--caution` over 80% and `--warn` over 100%.

### Desk props

Each prop means one thing. Do not use one as decoration.

| Prop  | Meaning                                                                                                                                                       | Rule                                                                                                                                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stamp | a state that needs attention: forecast overrun ("Out at 15:52"), over budget, load failure ("No answer"), newer rollup; muted (`--ink-2`) for a stale reading | `border: 3px solid`, `border-radius: 4px`, `padding: 5px 12px`, `rotate(-7deg)`, `opacity: .88`, `filter: url(#rough)`, `pointer-events: none`. Absolute at `right: 26px; bottom: 22px` when the leaf has free space there; otherwise `.flow` (static, inline-block, 16px above) |
| Flag  | the one quota window to watch                                                                                                                                 | `background: var(--h-rhythm)`, `color: #26241F`, `700 10px`, `padding: 3px 8px`, `rotate(2deg)`, hangs off the leaf's right edge at `top: 54px`                                                                                                                                  |
| Clip  | the front leaf of the Pulse cascade when it overruns                                                                                                          | inline SVG, stroke `--metal` 3.5px, `right: 60px; top: -26px`                                                                                                                                                                                                                    |
| Rings | the main leaf of each panel                                                                                                                                   | see Elevation                                                                                                                                                                                                                                                                    |

### Pulse cascade

- Three leaves, 86% of the cascade width, 500px tall, absolutely placed. Front: `left: 0; top: 60px`. Second: `left: 8%; top: 28px; rotate(-.9deg)`. Third: `left: 14%; top: 0; rotate(1.4deg)`. Back leaves use `--leaf-back` and show only their title and percentage.
- A back leaf is a button: click or Enter brings it to the front. Hover lifts it 8px (`transition: transform .18s cubic-bezier(.2, .9, .3, 1)`).
- The default front leaf is the window with the highest forecast, then the highest used percentage, then the first.

### States

| State                                     | Drawing                                                                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Loading                                   | leaves with skeleton bars (`.sk`: 12px tall, ink at 12%), no figure on the board, caption "Reading the ledger."            |
| Load error                                | one leaf: what failed, the command to check, a "Try again" button, stamp "No answer"                                       |
| Empty range (spend, cache, rhythm only)   | one leaf: the range in words, a button to widen it                                                                         |
| No quota window                           | one leaf in place of the cascade; the "All windows" leaf explains how readings arrive                                      |
| Percent only (no reset time)              | the percentage, no chart, one line: "No reset time in the last reading."                                                   |
| Stale window (reading over 5 minutes old) | chart at 45% opacity ending at the capture time, muted stamp "Stale · captured 3h ago", no crossing time, board figure "?" |
| Expired window (reset time has passed)    | no chart, one line: "Window has reset. Waiting for the next reading.", board figure "?"                                    |
| Cockpit down                              | live rows inert, leaf title says cockpit is not running, one line names the command                                        |
| Over budget                               | bar in `--warn`, stamp "Over budget"                                                                                       |
| Newer rollup                              | stamp on the Data health leaf, one sentence on what to do                                                                  |
| Host stale / unreachable                  | chip dot in `--caution` / `--warn`, the word "stale" or the error in the chip                                              |

### Motion

- A tab moves in two frames (`steps(2)`, 90ms). A cascade leaf lifts over 180ms. Buttons respond within one frame.
- Switching panel or theme is instant: no cross-fade, no entrance animation.
- `prefers-reduced-motion: reduce` removes every transition.

## Do's and Don'ts

- Do keep every chart, number, and table on a leaf. The board carries only the brand, one figure, and one sentence.
- Do write UI copy as plain sentences with the number in them ("On pace for $583 by month end.").
- Do use the props only for the states in the table above.
- Don't add a gradient, glow, or glass effect that is not listed here.
- Don't rotate a leaf more than 1.4 degrees, and never a leaf that holds a table.
- Don't use a modal. Project detail is a leaf beside the matrix.
- Don't put a series colour on text, or a status colour on a series.
- Don't use an em dash in UI copy.

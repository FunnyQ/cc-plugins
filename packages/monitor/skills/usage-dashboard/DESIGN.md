---
name: Token Atlas
description: Clipped and stamped uses the Clay palette for a local usage ledger.
colors:
  light: {"--leaf": "#f0ede4", "--leaf-back": "#e7e3d8", "--ink": "#26241f", "--ink-2": "#5b564b", "--rule": "#26241f33", "--warn": "#a63f2c", "--caution": "#8f6510", "--good": "#3f6e3a", "--metal": "#a9abad", "--shadow": "40 28 6", "--edge": "#ffffffcc", "--s1": "#2d6ca8", "--s2": "#c2572e", "--s3": "#1f8a70", "--s4": "#c99414", "--s5": "#8a4a9a", "--s6": "#d0668a", "--s-other": "#8c877c", "--q0": "#e3dccb", "--q1": "#d0c09c", "--q2": "#b79c69", "--q3": "#977842", "--q4": "#705226", "--q5": "#473212", "--board-mix": "0%"}
  dark: {"--leaf": "#2b2823", "--leaf-back": "#24221e", "--ink": "#ece8df", "--ink-2": "#b3ad9f", "--rule": "#ece8df30", "--warn": "#e8836b", "--caution": "#d9a842", "--good": "#7fb877", "--metal": "#7d7f82", "--shadow": "0 0 0", "--edge": "#ffffff1a", "--s1": "#4a8fd0", "--s2": "#d46a3a", "--s3": "#27a283", "--s4": "#c4952a", "--s5": "#9a5fc2", "--s6": "#e0668f", "--s-other": "#7c776d", "--q0": "#39342b", "--q1": "#584b33", "--q2": "#7c673d", "--q3": "#a3864b", "--q4": "#caa862", "--q5": "#edd493", "--board-mix": "62%"}
  boards: {"--h-overview": "#708d87", "--h-pulse": "#a8935f", "--h-spend": "#a57868", "--h-cache": "#7e9079", "--h-allocation": "#6c8791", "--h-sessions": "#74799a", "--h-rhythm": "#8a7186", "--h-system": "#857565"}
typography:
  --f-ui: "\"Archivo\", system-ui, sans-serif"
  --f-num: "\"JetBrains Mono\", ui-monospace, monospace"
  weights: {"Archivo": "100–900", "JetBrains Mono": "100–800"}
  sizesPx: {"badge": 10, "axis": 11, "tableHeader": 11, "heading": 12, "tab": 15, "legend": 12, "body": 14, "caption": 14, "stamp": 18, "keyValue": 28, "brand": 23, "big": 44, "huge": 84, "deboss": [94, 70, 54]}
rounded:
  --r-sheet: "3px"
  --r-ctl: "4px"
  --r-tab: "9px"
spacing:
  --sp1: "4px"
  --sp2: "8px"
  --sp3: "12px"
  --sp4: "16px"
  --sp5: "24px"
  --sp6: "36px"
components:
  leaf: {"padding": "16px 22px 18px 46px", "hole": "15px"}
  board: {"columns": 12, "gap": "22px 26px"}
  rail: {"side": "left", "width": "224px", "gap": "6px"}
---

# Clipped and stamped

Token Atlas uses the low-chroma Clay palette for eight divider boards.
Each tab reveals one board of punched paper leaves.
The sticky margin repeats the headline figure in debossed type.

## Theme and materials

The `[data-theme]` attribute on `<html>` selects light or dark.
First load follows `prefers-color-scheme`.
The browser saves the choice under `token-atlas:theme:v1`.
Define theme colours in both `:root` and `:root[data-theme="dark"]` in `dist/styles/tokens.css`.
Keep colour literals in that file and `dist/styles/shell.css`.

| Token | Light | Dark |
| --- | --- | --- |
| `--leaf` | `#f0ede4` | `#2b2823` |
| `--leaf-back` | `#e7e3d8` | `#24221e` |
| `--ink` | `#26241f` | `#ece8df` |
| `--ink-2` | `#5b564b` | `#b3ad9f` |
| `--rule` | `#26241f33` | `#ece8df30` |
| `--warn` | `#a63f2c` | `#e8836b` |
| `--caution` | `#8f6510` | `#d9a842` |
| `--good` | `#3f6e3a` | `#7fb877` |
| `--metal` | `#a9abad` | `#7d7f82` |
| `--shadow` | `40 28 6` | `0 0 0` |
| `--edge` | `#ffffffcc` | `#ffffff1a` |
| `--board-mix` | `0%` | `62%` |

Use secondary ink for captions and labels.
Pair status colours with explicit text.
The shadow token supplies RGB channels for elevation.

## Board hues and rail

The URL hash selects the panel.
Unknown hashes resolve to `pulse`.
The body’s `data-panel` selects a shared base hue.
The board mixes that hue with `#14130f` in Oklab at the theme’s `--board-mix` percentage.
Each tab icon uses its board hue mixed with 35% paper.

| Panel | Hue token | Base hue |
| --- | --- | --- |
| `overview` | `--h-overview` | `#708d87` |
| `pulse` | `--h-pulse` | `#a8935f` |
| `spend` | `--h-spend` | `#a57868` |
| `cache` | `--h-cache` | `#7e9079` |
| `allocation` | `--h-allocation` | `#6c8791` |
| `sessions` | `--h-sessions` | `#74799a` |
| `rhythm` | `--h-rhythm` | `#8a7186` |
| `system` | `--h-system` | `#857565` |

The sticky left rail stacks eight tabs with horizontal labels and 6px gaps.
The selected tab has a light paper background and a coloured edge in both themes.
Use a distinct icon and a two-digit index on each tab.
Keep the vertical keyboard order aligned with the visual order.

## Categorical series

| Token | Light | Dark |
| --- | --- | --- |
| `--s1` | `#2d6ca8` | `#4a8fd0` |
| `--s2` | `#c2572e` | `#d46a3a` |
| `--s3` | `#1f8a70` | `#27a283` |
| `--s4` | `#c99414` | `#c4952a` |
| `--s5` | `#8a4a9a` | `#9a5fc2` |
| `--s6` | `#d0668a` | `#e0668f` |
| `--s-other` | `#8c877c` | `#7c776d` |

Cap host series and the Allocation matrix columns at six slots plus other (`--s-other`).
The Sessions scatter uses three slots plus other.
Assign slots in fixed order without cycling.
A slot follows its model across range and provider changes regardless of rank.
A host pick loads a new payload that may reassign slots.

### Model colours

| Family | Tokens | Models |
| --- | --- | --- |
| Claude, orange | `--m-claude-a` to `--m-claude-b` | names starting with `claude-` |
| OpenAI, blue | `--m-openai-a` to `--m-openai-b` | `gpt`, `codex` and `o` series names |
| OpenCode and others, green | `--m-open-a` to `--m-open-b` | every other name |

Colour every model swatch, bar and dot with `store.modelColor()`.
The model name picks the family, so `gpt-5.6-sol` stays blue when Claude Code runs it.
Rank each family by cost over the last 30 days of the payload and spread the ranks across its ramp.
No two models share a shade, and a range or provider change never repaints one.
Similar shades are unavoidable once a family holds more than about five models, so keep the name beside every swatch.

Contrast for `--s4` is below 3:1 on the light leaf.
Legends and tooltips must identify the series by name.

## Sequential ramp

| Token | Light | Dark |
| --- | --- | --- |
| `--q0` | `#e3dccb` | `#39342b` |
| `--q1` | `#d0c09c` | `#584b33` |
| `--q2` | `#b79c69` | `#7c673d` |
| `--q3` | `#977842` | `#a3864b` |
| `--q4` | `#705226` | `#caa862` |
| `--q5` | `#473212` | `#edd493` |

Use the ramp from low to high for matrix and heatmap values.
An empty cell has a transparent interior and a 1px inset rule.
Keep empty cells distinct from the lowest bucket.

## Typography

Archivo sets interface text and display figures at weights 100–900.
JetBrains Mono sets numeric columns, chart labels and code at weights 100–800.
Both variable WOFF2 files are self-hosted in `dist/fonts/`.
Both carry the SIL OFL.
No font requires a network service.
Enable tabular numerals throughout.

| Role | Size in px | Weight | Treatment |
| --- | --- | --- | --- |
| Badge and flag | 10 | 700 | Compact labels |
| Axis text | 11 | 500 | Secondary ink |
| Table heading | 11 | 700 | Uppercase, 0.12em tracking |
| Leaf heading | 12 | 700 | Uppercase, 0.14em tracking |
| Tab | 15 | 600 | Selected labels use 800 |
| Legend and tooltip | 12 | 500 | Wrapping text |
| Body | 14 | 500 | 1.45 line height |
| Caption | 14 | 500 | 1.45 line height |
| Stamp | 18 | 900 | Uppercase, 0.1em tracking |
| Key value and state headline | 28 | 900 | −0.03em tracking |
| Brand | 23 | 900 | Single line |
| Large figure | 44 | 900 | 1 line height |
| Oversized figure | 84 | 900 | 0.9 line height |
| Debossed figure | 94, 70, 54 | 900 | Shrinks as the figure lengthens |

## Grid and paper

Spacing tokens `--sp1` through `--sp6` are 4, 8, 12, 16, 24 and 36px respectively.
The radii are 3px for sheets (`--r-sheet`), 4px for controls (`--r-ctl`) and 9px for tabs (`--r-tab`).

The 224px left sidebar holds the brand, tab rail and summary.
The board fills the remaining width with 12 equal columns up to 1440px.
Its padding is `28px 34px 54px 42px`.
Row and column gaps are 22px and 26px respectively.
A leaf spans 12 columns by default.
Smaller leaves span 4 to 8 columns.

Use `16px 22px 18px 46px` padding on a desktop leaf.
Punch a 15px hole 16px from the left and 20px from the top.
A 240px grain tile overlays the board and the off-white paper at different strengths.
An inset 1px highlight catches the upper edge.
Layer soft shadows at `0 1px 1px` (25%), `0 3px 6px` (16%) and `0 18px 28px -14px` (50%).
The two paper tilts are 0.5° and −0.4°.

At 1150px or narrower the sidebar shrinks to 184px.
At 1050px it becomes a 76px rail with labels under the icons and the summary above the board.
At 900px the rail narrows to 64px and leaves stack in one column with a 14px gap.
The summary and oversized figures use 38px and 56px respectively.
Tilts, rings, flags and clips disappear.
Stamps move into normal flow.

## Controls and tables

Desktop controls share a single row with a 10px gap. At 900px the host and actions move to a second row. At 630px the provider group gets its own row.
Provider and range segments invert ink and paper when pressed.
Period arrows, host selection, refresh, export and theme controls share the button style.
Toolbar buttons have a minimum height of 34px.
A press moves the button down 1px.
Disabled controls use 45% opacity.
Keyboard focus gets a 2px ink outline with a 2px offset.

Tables use a 1.5px ink rule below headings and 1px rules between rows.
Right-align numeric columns.
Use a 12px sort icon in sortable headings.
Clickable rows gain a faint ink wash on hover.
Inert rows use secondary ink and the default cursor.
Scrollable tables retain a minimum width of 520px.

## Chart marks

Draw charts in hand-written SVG with a fluid width.
Use the pencil filter on drawn lines.
Keep axes at 1.5 stroke width and grid lines at 14% ink opacity.
Pair 10px swatches with legend text.
Outline hovered cells and points with 2px of ink.
Show exact values in a fixed ink tooltip with paper text.

## Props and states

Metal rings anchor primary leaves with a 5px metal stroke.
Pulse gives available quota windows equal width. At 900px or narrower they stack with a small chart next to the usage figure.
A metal ring marks the window selected for the summary. Compact screens use a coloured edge.
A window projected to reach 100% before reset turns `--warn`, on stale readings too.
A 22 × 48px paper clip marks a projected quota crossing and a small tilted stamp marks zero remaining quota.
Pulse charts support pointer inspection and arrow keys. Distinguish reconstructed token-bucket estimates from the latest quota reading and forecast.
Spend gives its trend chart the full width and draws it at one unit per pixel. The legend names every model with its period total, one row per family. A receipt holds the totals in the row below. Hover a series to isolate it, or select a peak time to keep its column marked while inspecting other bars.
The host split sets each period's hosts side by side in a tray whose top line marks their sum. Hover a tray to slide its hosts into one stack that fills it, with each host's swatch standing beside its share.
Respect reduced motion for the curve, columns and ink illustrations.
A stale reading shows its age in the heading and the curve ends at the captured value.
A rough rubber stamp rotates −7° for a budget overrun, newer rollup or failed request.

Show skeleton lines while loading.
Give a failed request a retry action.
Offer a wider range on an empty leaf.
Keep project detail beside its matrix without opening a modal.

## Motion and usage rules

Theme and panel switches are instant.
There is no View Transitions cross-fade.
Tab background changes take 0.12s. The board background-colour transition takes 0.09s in two steps.
Reduced motion disables transitions.

- Put each measurement on a leaf before repeating a headline in the margin.
- Give every desk prop a purpose.
- Never rely on hue alone for identity.
- Keep panel styles free of literal colours.
- Link all 9 sheets directly in `index.html` in token, shell and rail order.
- Add a new sheet as a `<link>`.
- Avoid `@import` because a chained import waits for its parent to download.

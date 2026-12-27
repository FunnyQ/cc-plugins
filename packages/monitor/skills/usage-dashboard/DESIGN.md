---
name: Token Atlas
description: Solid is what you have now; its shadow is what it is measured against.
---

# Solid and Shadow

Token Atlas draws every comparison the same way.
The solid shape is the present value.
Its shadow, offset down and to the right, is the reference value.

| Place                | Solid               | Shadow                     |
| -------------------- | ------------------- | -------------------------- |
| Quota bar (Now)      | Quota left          | Time left until reset      |
| Today by hour (Now)  | Today               | Average of the last 7 days |
| Trend chart (Spend)  | This period         | Previous period            |
| Budget gauge (Spend) | Spent this month    | Projected month            |
| Lists (Trace)        | Matches the filters | Whole period               |

A quota lasts to its reset exactly when its bar covers its shadow, because the forecast is linear.
`DESIGN.json` holds every token value.

## Colour

Define every colour in `dist/styles/tokens.css`, in both `:root` and `:root[data-theme="dark"]`.
The surfaces are a cool violet-grey, so quotas and models carry the colour.

| Token          | Light                    | Dark                     |
| -------------- | ------------------------ | ------------------------ |
| `--ground`     | `oklch(0.935 0.006 285)` | `oklch(0.255 0.016 285)` |
| `--raised`     | `oklch(0.985 0.003 285)` | `oklch(0.335 0.02 285)`  |
| `--sunken`     | `oklch(0.895 0.009 285)` | `oklch(0.215 0.015 285)` |
| `--ink`        | `oklch(0.23 0.025 285)`  | `oklch(0.95 0.006 285)`  |
| `--ink-2`      | `oklch(0.45 0.022 285)`  | `oklch(0.76 0.016 285)`  |
| `--shade`      | `oklch(0.76 0.022 285)`  | `oklch(0.15 0.014 285)`  |
| `--shade-edge` | `oklch(0.55 0.03 285)`   | `oklch(0.62 0.02 285)`   |
| `--solid`      | `oklch(0.38 0.045 285)`  | `oklch(0.8 0.03 285)`    |
| `--alarm`      | `oklch(0.51 0.2 15)`     | `oklch(0.74 0.16 14)`    |
| `--good`       | `oklch(0.47 0.1 160)`    | `oklch(0.8 0.12 160)`    |
| `--caution`    | `oklch(0.49 0.105 70)`   | `oklch(0.82 0.11 78)`    |

`--alarm` marks missing quota, a budget overrun or a failure.
Never use it for a rise in cost.
`dist-integrity.test.ts` checks that text colours hold 4.5:1 on all three surfaces.

| Token                  | Light                 | Dark                   |
| ---------------------- | --------------------- | ---------------------- |
| `--quota-claude-week`  | `oklch(0.66 0.19 42)` | `oklch(0.7 0.18 44)`   |
| `--quota-claude-short` | `oklch(0.75 0.15 72)` | `oklch(0.8 0.14 76)`   |
| `--quota-codex`        | `oklch(0.53 0.2 264)` | `oklch(0.63 0.18 262)` |

A quota keeps one tone in its bar and its plate.

Colour every model with `store.modelColor()`.
The model name picks the family: orange for Claude, blue for OpenAI, green for the rest.
Shades within a family are close, so keep the name beside every swatch.
Use `--q0` to `--q5` for the Rhythm maps, where a busier cell also stands higher.

## Depth

Light falls from the top left.

- Sunken: a track that holds choices (`--sunken` with `--press`).
- Ground: the page. Sections sit on it without a box.
- Raised: a control or the current choice (`--raised` with `--lift-1`).
- Lifted: the one selected thing or its detail card (`--lift-2`).

Do not raise a section that is not selected or interactive.

## Pace graph

The graph is the visual focus of Now, and the quota bars beside it stay thin.
Each quota is a plate that burns down from 100% to the share left, across the share of its window that has passed.
The picked quota stands in front in full colour, and the others fade toward the ground behind it.
The dotted diagonal is even pace, a dashed line is the forecast, and the `--alarm` bar at 0% is the time without quota.

`dist/modules/stage.js` paints the plates and the quota bars in WebGL with one shader, on one canvas each.

- A plate is a smooth solid that warms toward its edge at now.
- The front plate stands higher and casts a longer shadow when its provider burns faster than usual.
- The edge at now burns like paper only while a session of that provider is busy, on any host: the face toasts, browns and chars toward a finely frayed edge, embers glow along it in patches, and a few sparks rise, cool and turn to ash. The amount and speed of the sparks follow the tokens of the last hour.
- On the graph the fire is strongest at the top of the edge and dies out toward the baseline, because quota burns down from the top.
- Only the frontmost burning plate chars, whichever quota has the focus. The other burning plates keep a thin ember line, so two edges that sit close together stay readable.
- A quota bar is too thin for char, so its end only glows. It sits in a dark slot (`--slot`) in both themes, because a glow disappears on a light ground.
- Keep the fraying small and slow. A wavy or shaking edge reads as a rendering fault.
- The canvas stops drawing when no session is busy, when the page is hidden and when it is scrolled away.
- Reduced motion draws one still frame.

Keep the face of a plate plain, apart from a faint paper grain: no stripes or clouds.
The header button turns it off and stores the choice in `token-atlas:effects:v1`.
Without WebGL, or with the effect off, SVG and CSS draw the same plates and bars in flat colour.
Never put a value on the canvas alone.

## Typography

Archivo sets all text from one self-hosted variable file, with its licence in `dist/fonts/OFL.txt`.
Use tabular figures everywhere except headings.
Widen headings and headline figures to 106–112%.
Write headings in sentence case, without a label above them.

## Charts

Draw charts in hand-written SVG at one unit per pixel, and measure the width with `v-size`.
Do not bind `:viewBox`: HTML lowercases the attribute and SVG ignores it.
Read the pointer as `clientX` minus the SVG's own left edge, because `offsetX` differs between browsers on SVG children.
Give every chart arrow keys and an `aria-valuetext`.

## Motion

| Motion                           | Meaning                      |
| -------------------------------- | ---------------------------- |
| Digits roll                      | An amount changed            |
| The raised key slides            | The tab or filter moved      |
| Bars rise in order               | New data for this range      |
| The edge burns and throws sparks | That provider is burning now |
| Circular reveal                  | The theme changed            |

Countdowns change without rolling, because three rolling clocks pull the eye every second.
Reduced motion turns all of it off.

## Rules

- Keep panel styles free of literal colours.
- Identify every series with text as well as colour.
- Link all 7 sheets directly in `index.html`, in token, shell and tab order. Avoid `@import`, because a chained import waits for its parent to download.
- Give every inline SVG a width and height in CSS. WebKit stretches one without them.
- Keep long strings in the modules. The formatter wraps a long string inside a template expression, and the expression then fails to compile.

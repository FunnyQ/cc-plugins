---
name: Token Atlas
description: Pace shows whether each quota lasts to its reset, on a header tinted by the verdict.
colors:
  light:
    {
      "--ground": "oklch(0.985 0.003 220)",
      "--raised": "oklch(1 0 0)",
      "--sunken": "oklch(0.945 0.006 220)",
      "--ink": "oklch(0.24 0.03 225)",
      "--ink-2": "oklch(0.47 0.025 225)",
      "--rule": "oklch(0.89 0.008 220)",
      "--field-ok": "oklch(0.935 0.022 185)",
      "--field-ok-ink": "oklch(0.26 0.03 205)",
      "--field-over": "oklch(0.935 0.05 90)",
      "--field-over-ink": "oklch(0.27 0.03 65)",
      "--field-full": "oklch(0.915 0.035 32)",
      "--field-full-ink": "oklch(0.26 0.04 30)",
      "--tone-claude-weekly": "oklch(0.5 0.105 40)",
      "--tone-claude-short": "oklch(0.48 0.075 330)",
      "--tone-codex-weekly": "oklch(0.47 0.08 250)",
      "--tone-codex-short": "oklch(0.48 0.06 190)",
      "--alarm": "oklch(0.52 0.15 30)",
      "--good": "oklch(0.56 0.12 165)",
      "--wait": "oklch(0.7 0.14 75)",
      "--m-claude-a": "oklch(0.47 0.095 36)",
      "--m-claude-b": "oklch(0.82 0.085 74)",
      "--m-openai-a": "oklch(0.42 0.075 258)",
      "--m-openai-b": "oklch(0.75 0.065 228)",
      "--m-open-a": "oklch(0.38 0.08 165)",
      "--m-open-b": "oklch(0.79 0.13 135)",
      "--s1": "oklch(0.52 0.08 250)",
      "--s2": "oklch(0.6 0.1 45)",
      "--s3": "oklch(0.58 0.075 172)",
      "--s4": "oklch(0.72 0.095 80)",
      "--s5": "oklch(0.5 0.085 315)",
      "--s6": "oklch(0.63 0.09 0)",
      "--s-other": "oklch(0.6 0.01 220)",
      "--caution": "oklch(0.52 0.095 75)",
      "--q0": "oklch(0.93 0.018 195)",
      "--q1": "oklch(0.85 0.04 195)",
      "--q2": "oklch(0.74 0.06 198)",
      "--q3": "oklch(0.61 0.07 202)",
      "--q4": "oklch(0.47 0.065 208)",
      "--q5": "oklch(0.33 0.05 214)",
    }
  dark:
    {
      "--s1": "oklch(0.68 0.085 250)",
      "--s2": "oklch(0.72 0.1 45)",
      "--s3": "oklch(0.7 0.085 172)",
      "--s4": "oklch(0.8 0.09 80)",
      "--s5": "oklch(0.68 0.085 315)",
      "--s6": "oklch(0.72 0.09 0)",
      "--s-other": "oklch(0.68 0.01 220)",
      "--ground": "oklch(0.215 0.014 225)",
      "--raised": "oklch(0.31 0.018 225)",
      "--sunken": "oklch(0.262 0.016 225)",
      "--ink": "oklch(0.94 0.008 220)",
      "--ink-2": "oklch(0.74 0.018 220)",
      "--rule": "oklch(0.34 0.016 225)",
      "--field-ok": "oklch(0.27 0.024 195)",
      "--field-ok-ink": "oklch(0.94 0.035 182)",
      "--field-over": "oklch(0.28 0.026 75)",
      "--field-over-ink": "oklch(0.95 0.055 88)",
      "--field-full": "oklch(0.285 0.045 28)",
      "--field-full-ink": "oklch(0.95 0.03 40)",
      "--tone-claude-weekly": "oklch(0.77 0.095 48)",
      "--tone-claude-short": "oklch(0.78 0.065 330)",
      "--tone-codex-weekly": "oklch(0.77 0.07 245)",
      "--tone-codex-short": "oklch(0.79 0.055 190)",
      "--alarm": "oklch(0.74 0.13 32)",
      "--good": "oklch(0.76 0.13 165)",
      "--wait": "oklch(0.8 0.13 80)",
      "--m-claude-a": "oklch(0.56 0.105 36)",
      "--m-claude-b": "oklch(0.85 0.08 78)",
      "--m-openai-a": "oklch(0.56 0.085 258)",
      "--m-openai-b": "oklch(0.83 0.055 225)",
      "--m-open-a": "oklch(0.52 0.09 165)",
      "--m-open-b": "oklch(0.86 0.11 135)",
      "--caution": "oklch(0.81 0.1 80)",
      "--q0": "oklch(0.3 0.02 215)",
      "--q1": "oklch(0.39 0.035 210)",
      "--q2": "oklch(0.5 0.05 205)",
      "--q3": "oklch(0.62 0.065 200)",
      "--q4": "oklch(0.76 0.075 195)",
      "--q5": "oklch(0.9 0.06 190)",
    }
typography:
  --f-ui: '"Schibsted Grotesk", system-ui, sans-serif'
  weights: [400, 500, 700]
  sizesPx:
    {
      "hint": 13,
      "tableHeader": 14,
      "control": 14,
      "body": 15,
      "heading": 17,
      "keyValue": 24,
      "usageFigure": 30,
      "big": 40,
      "panelFigure": 52,
    }
rounded: { "control": "8px", "card": "10px", "bar": "4px" }
layout:
  {
    "maxWidth": "1480px",
    "columns": 12,
    "gap": "44px 48px",
    "breakpoints": [1240, 1180, 980, 640],
  }
---

# Pace

Token Atlas compares two speeds: how fast a quota is used and how fast its window passes.
A full-width header states the verdict in one sentence and takes its tint from it.
Everything below the header is plain: a quiet ground, thin rules and data in low-chroma colour.

## Verdict field

`.c-status-field` spans the page width and reads `data-state` from the quota closest to its limit.

| State  | Meaning                                            | Field          |
| ------ | -------------------------------------------------- | -------------- |
| `ok`   | Every quota lasts to its reset                     | `--field-ok`   |
| `over` | One quota is projected to run out before its reset | `--field-over` |
| `full` | One quota has nothing left                         | `--field-full` |
| `none` | No reading                                         | `--sunken`     |

Set text on a field in that field's own ink token.
State the verdict in words, so the tint never carries it alone.
The field stays on every panel, with the panel's headline figure on the left and the quota bars on the right.

## Colour

Define every colour in `dist/styles/tokens.css`, in both `:root` and `:root[data-theme="dark"]`.
Keep chroma low, so lines and labels stay readable next to each other.

| Token              | Light                    | Dark                     |
| ------------------ | ------------------------ | ------------------------ |
| `--ground`         | `oklch(0.985 0.003 220)` | `oklch(0.215 0.014 225)` |
| `--raised`         | `oklch(1 0 0)`           | `oklch(0.31 0.018 225)`  |
| `--sunken`         | `oklch(0.945 0.006 220)` | `oklch(0.262 0.016 225)` |
| `--ink`            | `oklch(0.24 0.03 225)`   | `oklch(0.94 0.008 220)`  |
| `--ink-2`          | `oklch(0.47 0.025 225)`  | `oklch(0.74 0.018 220)`  |
| `--rule`           | `oklch(0.89 0.008 220)`  | `oklch(0.34 0.016 225)`  |
| `--field-ok`       | `oklch(0.935 0.022 185)` | `oklch(0.27 0.024 195)`  |
| `--field-ok-ink`   | `oklch(0.26 0.03 205)`   | `oklch(0.94 0.035 182)`  |
| `--field-over`     | `oklch(0.935 0.05 90)`   | `oklch(0.28 0.026 75)`   |
| `--field-over-ink` | `oklch(0.27 0.03 65)`    | `oklch(0.95 0.055 88)`   |
| `--field-full`     | `oklch(0.915 0.035 32)`  | `oklch(0.285 0.045 28)`  |
| `--field-full-ink` | `oklch(0.26 0.04 30)`    | `oklch(0.95 0.03 40)`    |
| `--alarm`          | `oklch(0.52 0.15 30)`    | `oklch(0.74 0.13 32)`    |
| `--good`           | `oklch(0.56 0.12 165)`   | `oklch(0.76 0.13 165)`   |
| `--wait`           | `oklch(0.7 0.14 75)`     | `oklch(0.8 0.13 80)`     |
| `--caution`        | `oklch(0.52 0.095 75)`   | `oklch(0.81 0.1 80)`     |

`--alarm` marks time without quota, a failure or a price that fell back.
Never use it for a rise in cost.

### Quota tones

| Token                  | Light                   | Dark                    |
| ---------------------- | ----------------------- | ----------------------- |
| `--tone-claude-weekly` | `oklch(0.5 0.105 40)`   | `oklch(0.77 0.095 48)`  |
| `--tone-claude-short`  | `oklch(0.48 0.075 330)` | `oklch(0.78 0.065 330)` |
| `--tone-codex-weekly`  | `oklch(0.47 0.08 250)`  | `oklch(0.77 0.07 245)`  |
| `--tone-codex-short`   | `oklch(0.48 0.06 190)`  | `oklch(0.79 0.055 190)` |

A quota keeps one tone in its line, its bar and its runway.
Every tone and `--alarm` holds 4.5:1 against all three fields; `dist-integrity.test.ts` checks it.

### Series

| Token       | Light                   | Dark                    |
| ----------- | ----------------------- | ----------------------- |
| `--s1`      | `oklch(0.52 0.08 250)`  | `oklch(0.68 0.085 250)` |
| `--s2`      | `oklch(0.6 0.1 45)`     | `oklch(0.72 0.1 45)`    |
| `--s3`      | `oklch(0.58 0.075 172)` | `oklch(0.7 0.085 172)`  |
| `--s4`      | `oklch(0.72 0.095 80)`  | `oklch(0.8 0.09 80)`    |
| `--s5`      | `oklch(0.5 0.085 315)`  | `oklch(0.68 0.085 315)` |
| `--s6`      | `oklch(0.63 0.09 0)`    | `oklch(0.72 0.09 0)`    |
| `--s-other` | `oklch(0.6 0.01 220)`   | `oklch(0.68 0.01 220)`  |

Cap host series at six slots plus other (`--s-other`).
Assign slots in fixed order without cycling.
A host pick loads a new payload that may reassign slots.

### Models

| Token          | Light                   | Dark                    |
| -------------- | ----------------------- | ----------------------- |
| `--m-claude-a` | `oklch(0.47 0.095 36)`  | `oklch(0.56 0.105 36)`  |
| `--m-claude-b` | `oklch(0.82 0.085 74)`  | `oklch(0.85 0.08 78)`   |
| `--m-openai-a` | `oklch(0.42 0.075 258)` | `oklch(0.56 0.085 258)` |
| `--m-openai-b` | `oklch(0.75 0.065 228)` | `oklch(0.83 0.055 225)` |
| `--m-open-a`   | `oklch(0.38 0.08 165)`  | `oklch(0.52 0.09 165)`  |
| `--m-open-b`   | `oklch(0.79 0.13 135)`  | `oklch(0.86 0.11 135)`  |

Colour every model swatch, bar and dot with `store.modelColor()`.
The model name picks the family: orange for Claude, blue for OpenAI, green for the rest.
Rank each family by cost over the last 30 days of the payload and spread the ranks across its ramp.
Shades within a family are close, so keep the name beside every swatch.

### Ramp

| Token  | Light                   | Dark                    |
| ------ | ----------------------- | ----------------------- |
| `--q0` | `oklch(0.93 0.018 195)` | `oklch(0.3 0.02 215)`   |
| `--q1` | `oklch(0.85 0.04 195)`  | `oklch(0.39 0.035 210)` |
| `--q2` | `oklch(0.74 0.06 198)`  | `oklch(0.5 0.05 205)`   |
| `--q3` | `oklch(0.61 0.07 202)`  | `oklch(0.62 0.065 200)` |
| `--q4` | `oklch(0.47 0.065 208)` | `oklch(0.76 0.075 195)` |
| `--q5` | `oklch(0.33 0.05 214)`  | `oklch(0.9 0.06 190)`   |

Use the ramp from low to high for the Rhythm heatmaps, and draw their cells square.
Draw an empty cell as a 1px inset rule, distinct from the lowest step.

## Typography

Schibsted Grotesk sets all text, at 400, 500 and 700.
The three WOFF2 files are self-hosted in `dist/fonts/` with their SIL OFL text.
Separate levels by size and weight.
Write headings in sentence case, without tracking or a label above them.

## Layout

The top bar holds the brand, seven tabs, the read age, the host picker and the theme button.
The board below has 12 columns, up to 1480px wide.
Separate sections with space and one top rule; do not box them in cards.
At 980px and narrower, sections stack in one column and the tabs move to a second row that scrolls to the selected tab.

## Charts

Draw charts in hand-written SVG at one unit per pixel.
Measure the width with `v-size`; Spend keeps its own `ResizeObserver`.
Do not bind `:viewBox`: HTML lowercases the attribute and SVG ignores it.

- **Pace chart**: x is the share of the window that has passed and y is the share used, so every quota fits one plot. The dotted diagonal is even pace. A dashed line is the forecast. The thick bar at 100% is the time without quota.
- **Runway**: the strip runs from now to the reset. The solid part is covered; the hatched part is not.
- **Usage chart**: bars stack models, the dotted line is the previous period, and a card names the bar under the pointer or the arrow keys.
- **Project bars**: length is spend and each part is a model, named inside the part when it fits. The six models with the most spend keep one order in every bar, and the rest fold into a grey part.
- **Activity strip**: each live session shows its last five minutes, busy against idle, as this page observed them.

## Real time

The clock ticks each second and moves the countdowns, the pace markers and the runway.
The brand mark and the tab icon are a small pace chart, and the page title carries the reading.
The refresh button shows how old the last read is.
A quota's line pulses and marches while a local session of that provider is busy, or when any host used that provider this hour.
Another machine's usage arrives with its sync, so its motion can lag by minutes.
A stale reading says so and shows its age.

## Motion

| Motion                                       | Meaning                           |
| -------------------------------------------- | --------------------------------- |
| Digits roll                                  | A number changed                  |
| Selection slides                             | The filter or tab moved           |
| Bars grow                                    | New data for this range           |
| Ripple, marching dashes, light on the runway | The provider is burning quota now |
| Circular reveal                              | The theme changed                 |

Use `--ease` for every transition.
Reduced motion turns all of it off.

## Rules

- Keep panel styles free of literal colours.
- Never rely on colour alone for identity.
- Animate only what changed or what is live.
- Link all 9 sheets directly in `index.html`, in token, shell and tab order.
- Avoid `@import` because a chained import waits for its parent to download.

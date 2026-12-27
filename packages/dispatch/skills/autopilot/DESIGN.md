---
name: Flightdeck
description: A plan seen from above the clouds. Altitude shows each task's state, and the sky moves from night to dawn as the plan lands.
colors:
  light:
    ground: "oklch(0.905 0.024 232)"
    sheet: "oklch(0.993 0.002 232)"
    raised: "oklch(1 0 0)"
    sunken: "oklch(0.958 0.008 232)"
    ink: "oklch(0.255 0.03 245)"
    ink-2: "oklch(0.435 0.03 242)"
    ink-3: "oklch(0.52 0.026 240)"
    flight: "oklch(0.545 0.135 55)"
    done: "oklch(0.49 0.09 168)"
    ready: "oklch(0.5 0.115 246)"
    alert: "oklch(0.53 0.185 26)"
  dark:
    ground: "oklch(0.232 0.028 236)"
    sheet: "oklch(0.272 0.022 240)"
    raised: "oklch(0.325 0.024 240)"
    sunken: "oklch(0.236 0.021 240)"
    ink: "oklch(0.945 0.008 230)"
    ink-2: "oklch(0.79 0.016 232)"
    ink-3: "oklch(0.69 0.02 234)"
    flight: "oklch(0.82 0.125 74)"
    done: "oklch(0.79 0.095 168)"
    ready: "oklch(0.79 0.085 238)"
    alert: "oklch(0.755 0.135 26)"
typography:
  headline:
    fontFamily: "Mona Sans, Noto Sans TC, PingFang TC, system-ui, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 600
    lineHeight: 1.4
  prose:
    fontFamily: "Mona Sans, Noto Sans TC, PingFang TC, system-ui, sans-serif"
    fontSize: "0.9688rem"
    fontWeight: 400
    lineHeight: 1.65
  interface:
    fontFamily: "Mona Sans, Noto Sans TC, PingFang TC, system-ui, sans-serif"
    fontSize: "0.9063rem"
    fontWeight: 400
    lineHeight: 1.5
  code:
    fontFamily: "ui-monospace, SF Mono, JetBrains Mono, Menlo, Consolas, monospace"
    fontSize: "0.7813rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  badge: "0.5rem"
  control: "0.75rem"
  plate: "0.875rem"
  card: "1rem"
  sheet: "1.375rem"
components:
  task-plate:
    width: "188px"
    height: "94px"
    note: "State sets its altitude. See Elevation."
  state-badge:
    note: "An icon on a 15% wash of the state colour, always beside a word or a ref."
  reader-sheet:
    width: "clamp(27rem, 43vw, 42rem)"
    note: "Opaque, highest surface. F widens it over the map."
  recorder-strip:
    note: "One block per transcript chapter, one tick per tool call, failures full height in alert."
---

# Design System: Flightdeck

## 1. Overview

The page is a plan seen from above. Task plates sit over a sea of clouds on the left, and an opaque reader sheet sits on the right. One idea carries the look: **altitude is state**.

`dashboard/dist/style.css` holds every token. Read the stylesheet when this file disagrees with it.

## 2. Elevation

**The Altitude Rule.** Set a plate's height from its task's state, never by taste.

| State      | Altitude                         | Token                   |
| ---------- | -------------------------------- | ----------------------- |
| In flight  | Floats and drifts, longest shade | `--lift-3`              |
| Ready      | Raised, waiting                  | `--lift-2`              |
| Landed     | Lies flat                        | `--lift-1`              |
| Failed     | Lies flat, marked in `alert`     | `--lift-1`              |
| Unreadable | Lies flat, marked in `alert`     | `--lift-1`              |
| Blocked    | Pressed into the ground          | `--press` on `--sunken` |

Elsewhere the same tokens mean the same thing. Press in what holds content or input: code, search, tracks. Raise what can be picked up: cards, chips, the active segment. Keep `--lift-sheet` for the reader sheet alone.

Hover lifts a plate and tilts it toward the pointer. Pressing puts it down.

## 3. Colors

Neutrals are tinted toward the sky in both themes. Four colours carry state, and nothing else uses them for decoration.

- **`flight`**: work happening now, a live clock, a retry count.
- **`done`**: landed tasks, passed scores, added lines in a diff.
- **`ready`**: tasks that can start, and also links, focus and the current position in a transcript.
- **`alert`**: failed, unreadable or never reported back.

Blocked has no colour of its own. It uses `ink-3` and the pressed surface.

Put an icon or a word beside every state colour.

**Contrast.** Measured from the tokens, text and state colours reach 4.5:1 on `sheet` and `sunken` in both themes. On `raised` they do too, except dark `ink-3` at 4.49:1, which the plate footer uses. In light, `ink-3`, `flight` and `alert` fall below 4.5:1 on `ground`, so keep them on a surface. The plan title, gauges and state tally sit straight on the sky, where contrast has not been measured.

## 4. Themes

Three choices: `auto`, `light` and `dark`. `auto` is the default and follows the system. Every colour is one `light-dark()` token, so a theme needs no second rule set. The choice is stored in `localStorage` under `flightdeck:theme`.

## 5. Typography

Mona Sans is self-hosted under the OFL, so the page works offline. Chinese text falls back to the system face. Use mono for code and tool bodies only. Use tabular figures wherever a number changes or is compared. Write labels in sentence case.

## 6. The map

`modules/map.js` puts each task in a row by dependency depth and pulls it toward the tasks it depends on. A wide wave wraps. Rows follow the graph and never move as work lands.

Edges have no arrowheads, because the map always reads downward. An edge that another path already implies is not drawn. An edge into a task in flight runs as moving dashes.

Hovering a plate, or any row that names a task, lights the task's whole lineage and dims the rest. The state tally in the header filters the map to one state.

## 7. The reader

Three pages, each one step deeper: **Run log**, **Task**, **Agent**. The page lives in the URL hash, so Back works and a page can be linked. Going deeper slides in from the right, and going back slides in from the left and restores the scroll position.

An agent's transcript is a list of chapters. Each chapter is one thought or message with the tool calls that followed it.

- **Skim** shows one sentence per thought.
- **Read** shows full thoughts with tool calls folded. It is the default.
- **Trace** lists every tool call.

**The Failure Rule.** Failed steps show at every depth, even when their chapter is folded.

The recorder strip above the transcript shows the whole flight at once and jumps to any chapter. Keys: `/` search, `J` and `K` next and previous agent, `F` widen, `Esc` back.

## 8. The sky

`modules/sky.js` draws the cloud sea in WebGL, and it reads the plan:

- The light moves from night toward dawn as the share of landed tasks rises.
- Each task in flight warms the clouds under its plate, for up to eight tasks.
- A landing sends one ring outward.

It redraws at up to 30 frames per second, lowers its resolution when frames run slow, and stops while the tab is hidden. Under reduced motion it draws still frames only. The Sky switch turns it off, and a CSS gradient remains. Without WebGL the switch is disabled.

**The Echo Rule.** The sky repeats what the map already says. Never put a fact in the sky alone.

## 9. Motion

Motion answers an action or marks a change of state. Ease with `--out`. Only work in flight moves by itself: its plate, its edges and its live marks. Reduced motion cuts every animation and transition to 1ms.

## 10. Narrow screens

At 60rem and below, the map takes the top 44% and the reader the rest. The run gauges, the Sky switch and the theme control are hidden there.

## 11. Do and don't

- Do let depth, an icon and a word agree on a task's state.
- Do keep all reading text on an opaque surface.
- Don't add a shadow, a lift or a drift that does not mean something.
- Don't use `flight` for emphasis. It means an agent is working.
- Don't hide a failure behind a fold.
- Don't add arrowheads, drag handles, neon or emoji status marks.

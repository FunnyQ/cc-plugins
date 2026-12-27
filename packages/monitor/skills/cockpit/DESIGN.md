---
name: Above the Clouds
description: The view from an aircraft window. Height shows how much a thing needs you, and orange means it is your turn.
colors:
  air: "oklch(86% 0.045 236)"
  sheet: "oklch(99% 0.004 230)"
  card: "oklch(97.5% 0.008 230)"
  well: "oklch(95% 0.012 232)"
  ink: "oklch(25% 0.035 245)"
  ink-soft: "oklch(42% 0.032 243)"
  ink-faint: "oklch(49% 0.03 240)"
  course: "oklch(47% 0.115 240)"
  call: "oklch(65% 0.205 41)"
  call-wash: "oklch(95.5% 0.028 55)"
  good: "oklch(45% 0.1 160)"
  bad: "oklch(49% 0.185 12)"
  night-air: "oklch(20% 0.035 248)"
  night-sheet: "oklch(24.5% 0.022 245)"
  night-card: "oklch(27.5% 0.024 245)"
  night-well: "oklch(21% 0.022 246)"
  night-ink: "oklch(94% 0.01 230)"
  night-course: "oklch(79% 0.095 228)"
  night-call: "oklch(70% 0.185 43)"
typography:
  title:
    fontFamily: "Atkinson Hyperlegible Next, PingFang TC, Noto Sans CJK TC, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 650
    lineHeight: 1.25
  prose:
    fontFamily: "Atkinson Hyperlegible Next, PingFang TC, Noto Sans CJK TC, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.65
  interface:
    fontFamily: "Atkinson Hyperlegible Next, PingFang TC, Noto Sans CJK TC, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  code:
    fontFamily: "Atkinson Hyperlegible Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  control: "9px"
  card: "12px"
  sheet: "18px"
components:
  prompt:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    note: "Raised. What the person asked."
  reply:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    note: "Flat on the sheet. What the agent said."
  work:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink-soft}"
    note: "Pressed in. What the agent did."
  call:
    backgroundColor: "{colors.call-wash}"
    textColor: "{colors.ink}"
    note: "Highest, shifted out of line, with an orange edge."
---

# Design System: Above the Clouds

## 1. Overview

The page is a window above a cloud deck. The transcript is one large sheet in front of it, with the sessions on its left and the decisions on its right. `dashboard/dist/style.css` holds every token; this file explains how to use them.

## 2. Colors

Day and night share one set of token names under `data-theme`. The theme follows the device clock: day from 06:00 to 18:00, night otherwise. The Night switch overrides it until the next sunrise or sunset.

**The Your Turn Rule.** Use `call` only where the person must act: a call, a waiting session, a permission request. `course` marks links, selection, focus and working state.

**The Tint Rule.** Tint every neutral toward the sky. Never use `#000`, `#fff` or an untinted grey as a surface.

## 3. Typography

Atkinson Hyperlegible Next and Mono are self-hosted under the OFL, so the page works offline. Chinese text falls back to the system face. Use mono for code, paths and ids only. Write labels in sentence case.

## 4. Elevation

**The Height Rule.** Height encodes need. Pick a level by what the thing asks of the person, never by taste.

| Level   | Token      | Use                                     |
| ------- | ---------- | --------------------------------------- |
| Pressed | `--press`  | Tool work, code, inputs                 |
| Flat    | none       | Agent prose, ended sessions             |
| Low     | `--lift-1` | Prompts, idle sessions, decisions       |
| Raised  | `--lift-2` | Working sessions, sticky bars           |
| High    | `--lift-3` | Calls, side panels, permission requests |

## 5. Reading levels

- **Gist** shows the prompt, one line that sums up the work, and the last reply.
- **Steps** adds each message and one line per tool call.
- **Full** adds inputs, output and diffs in place.

A click on any step opens the side panel. The up and down arrows move between steps, and Esc closes it. The marks at the left edge of the sheet jump between turns.

## 6. Motion and sky

Motion answers an action or marks a change: a panel slides in from its side, a session rises when it needs the person, a new turn settles in. Nothing else moves, except the mark on a working step and the sky.

`modules/sky.js` draws the cloud deck in WebGL. Its light follows the device clock through night, dawn, day and dusk, with sunrise at 06:00 and sunset at 18:00. When the person overrides the theme, the hour stays and only the window dims or brightens.

Paint dawn and dusk in peach, rose and violet, never in orange, because orange means it is the person's turn. Keep the sky inside the brightness limits in the shader, because labels sit straight on it.

The clouds drift faster while agents work, and the horizon turns warm when a session needs the person. It stops while the tab is hidden, lowers its resolution when frames run slow, and holds one still frame under reduced motion. With the switch off, or without WebGL, a plain gradient remains.

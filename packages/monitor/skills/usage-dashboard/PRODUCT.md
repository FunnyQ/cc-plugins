# Token Atlas

Token Atlas is the local usage dashboard of the `monitor` plugin.
The URL hash picks one panel from the tab bar.
The tabs run from `now` through `spend`, `cache`, `allocation`, `sessions` and `rhythm` to `system`.
A missing or unknown hash opens `now`.

## Who uses it

One developer checks the dashboard in a desktop browser several times a day.
The first question is whether the remaining quota will last until reset.
Now answers it in one sentence, then shows the pace of the Claude 5-hour, Claude weekly and Codex weekly windows on one chart.
Period usage, live sessions and today’s totals sit below.
The other panels explain how much the work cost and where the tokens went.

The dashboard covers Claude Code, Codex and OpenCode.
The `hosts` field and the per-host daily and hourly cost and token fields let the developer compare imported machines with local usage.
The Rust server starts with `cockpit atlas serve` on `127.0.0.1:5938`.
It serves `packages/monitor/skills/usage-dashboard/dashboard/dist/` and the stats, live and pricing refresh APIs.

## Pace

Q wants the dashboard to look modern, refined and professional, and to feel live.
State is expressed by the data itself: a sentence, a tinted header, the pace chart and the runway.
Colours stay low in chroma so lines are easy to read.
Micro-interactions show that a number changed or that a session is burning quota now.

Q’s test is “not like a usual dashboard”.
Avoid black-with-neon styling, card grids and mascots.
“Clipped and stamped” and Sunrise Atlas are retired in full.

## Design principles

- Lead with the verdict, then the evidence.
- Show the age of every reading.
- Identify each series with text as well as colour.
- Animate only what changed or what is live.

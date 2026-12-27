# Token Atlas

Token Atlas is the local usage dashboard of the `monitor` plugin.
The URL hash picks one panel from the tab bar.
The tabs are `now`, `spend`, `trace`, `rhythm` and `system`.
A missing or unknown hash opens `now`.

## Who uses it

One developer checks the dashboard in a desktop browser several times a day.
The first question is whether the remaining quota will last until reset.
The second is what today cost.
Now answers both within three seconds: one sentence, one amount, and one graph of every quota.
Spend shows how a period compares with the one before it.
Trace finds the project, model, machine or session that used it.

The dashboard covers Claude Code, Codex and OpenCode.
The `hosts` field and the per-host daily and hourly cost and token fields let the developer compare imported machines with local usage.
The Rust server starts with `cockpit atlas serve` on `127.0.0.1:5938`.
It serves `packages/monitor/skills/usage-dashboard/dashboard/dist/` and the stats, live and pricing refresh APIs.

## Solid and Shadow

Q wants a modern, minimal dashboard that is easy to compare and precise to read, with depth and shadow as working parts of the design.
A solid shape is the present value and its shadow is the reference value, on every tab.
An optional WebGL effect lights the graph while a quota burns.

Q’s test is “not like a usual dashboard”.
Avoid black-with-neon styling, card grids and mascots.
“Clipped and stamped”, Sunrise Atlas and Pace are retired in full.

## Design principles

- Lead with the verdict, then the evidence.
- Show the age of every reading.
- Identify each series with text as well as colour.
- Animate only what changed or what is live.

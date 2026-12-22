# Token Atlas

Token Atlas is the local usage dashboard of the `monitor` plugin.
The URL hash picks one panel from the tab rail.
The rail starts with the `overview` preview and runs from `pulse` through `spend`, `cache`, `allocation`, `sessions` and `rhythm` to `system`.
A missing or unknown hash opens `pulse`.

## Who uses it

One developer checks the dashboard in a desktop browser several times a day.
The first question is whether the remaining quota will last until reset.
Pulse shows the burn rate for Claude 5h, Claude weekly and Codex weekly windows.
The burn-down estimate sits alongside live sessions and today’s usage.
The other panels explain how much the work cost and where the tokens went.

The dashboard covers Claude Code, Codex and OpenCode.
The `hosts` field and the per-host daily and hourly cost and token fields let the developer compare imported machines with local usage.
The Rust server starts with `cockpit atlas serve` on `127.0.0.1:5938`.
It serves `packages/monitor/skills/usage-dashboard/dashboard/dist/` and the stats, live and pricing refresh APIs.

## Clipped and stamped

Q wants the dashboard to feel “bold and playful” and “more skeuomorphic, refined, not too much like vector art”.
The Clay palette gives each panel a coloured divider board in low-chroma Morandi tones.
Off-white leaves have a punched hole, soft shadows and paper grain.
Hand-written SVG lines look drawn in pencil.
A rubber stamp marks a warning.
Pulse keeps the available quota windows visible together and marks a full window with a stamp.
A paper clip marks a projected limit crossing.
Metal rings anchor the main leaves.

Q’s test is “not like a usual dashboard”.
Avoid black-with-neon styling.
Sunrise Atlas is retired in full.

## Design principles

- Show one board at a time.
- Identify each series with text as well as hue.
- Put every number on a leaf.
- Use desk props only when they communicate state or hierarchy.

# Usage Dashboard Reference

Human-facing overview for the usage dashboard skill.

## Sections

- **Provider switch** — All / Claude / Codex / OpenCode, with All as the combined default
- **Overview cards** — sessions, interactions, tokens, estimated cost from local usage (filtered by date range)
- **Daily trend** — line chart per provider model with Tokens/Cost switch and multi-select toggle
- **Model distribution** — donut chart filtered by date range and provider
- **Per-model cost & tokens table** — provider, input/output/cache/reasoning breakdown with USD estimate, filtered by date range
- **Activity heatmap** — 7d × 24h grid plus GitHub-style daily activity wall built from local activity data
- **Top projects** — ranked by message count with % bar
- **Recent activity** — projects sorted by last seen

## Multiple machines

The dashboard can merge usage from several machines. Every command below runs the shim at `<plugin root>/skills/cockpit/bin/cockpit`, and each machine uses its own plugin root there.

1. On each machine that shares its usage, run `<plugin root>/skills/cockpit/bin/cockpit atlas host listen <addr>`. It prints a token, the `add` line for the other machines, and service samples (a systemd user unit and a launchd plist) with their paths quoted.
2. Run `<plugin root>/skills/cockpit/bin/cockpit atlas serve --no-open` on that machine, or install one of the printed service samples. When an atlas server is already running there, `listen` prints its pid: stop it, then start the unit, because a second `serve` finds the running one and exits 0, and neither `Restart=on-failure` nor `SuccessfulExit: false` restarts a clean exit.
3. On the viewing machine, run `<plugin root>/skills/cockpit/bin/cockpit atlas host add http://<addr> <token>`.
4. `<plugin root>/skills/cockpit/bin/cockpit atlas host list` shows each host and its last sync or error. `<plugin root>/skills/cockpit/bin/cockpit atlas host remove <id|url>` drops a remote and keeps its imported DB, renamed.

Bind `listen.addr` only to a VPN or Tailscale interface address, because the bearer token travels over plain HTTP.

Only token counts, hours, home-relative projects, model ids and session ids leave a machine. No prompt, title, rollout path or message text is exported. Export stays off until `listen` is set. The viewing machine pulls each remote on a dashboard load, at most once every 5 minutes.

## File layout

The engine and server are Rust: `packages/monitor/cockpit-rs/src/atlas/`, run as `cockpit atlas serve|stats|live|rollup-update|measure|push-usage`.

```
usage-dashboard/
├── SKILL.md
├── contract/               # black-box suite + golden/ fixtures for `cockpit atlas`
├── dashboard/dist/           # static frontend (no build step)
│   ├── index.html
│   ├── app.js
│   ├── styles/                # 12 sheets, linked individually from index.html
│   └── vendor/
│       ├── petite-vue.es.js
│       └── chart.umd.js
└── references/
    └── pricing-defaults.json
```

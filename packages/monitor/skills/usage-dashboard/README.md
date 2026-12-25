# Token Atlas

Token Atlas is the local usage dashboard of the `monitor` plugin.
The Rust command `cockpit atlas serve` listens on `127.0.0.1:5938`.
It serves `packages/monitor/skills/usage-dashboard/dashboard/dist/`, `GET /api/stats`, `GET /api/live` and `POST /api/pricing/refresh`.

The page opens on whether each quota lasts to its reset.
The URL hash selects one of seven tabs.
An absent or unknown hash opens `now`.

| Tab          | What to check                                                                 |
| ------------ | ----------------------------------------------------------------------------- |
| `now`        | Quota pace and forecast, period usage, live sessions, today and the month     |
| `spend`      | Period cost and tokens, change, budget, model or host trends and unusual days |
| `cache`      | Hit rate, savings and token composition                                       |
| `allocation` | All-history spend by project, split by model, and model costs                 |
| `sessions`   | Local session costs on a log scale and the ledger                             |
| `rhythm`     | Weekday × hour heatmap and calendar                                           |
| `system`     | Hosts, data health and pricing                                                |

Choose a host or all hosts.
Filter by Claude Code, Codex or OpenCode.
Step through periods with the range controls.
Export the view as JSON or the model or project table as CSV.
See [SHAPE.md](SHAPE.md) for limits on host and range coverage.

## Multiple machines

The dashboard can merge usage from several machines. Every command below runs the shim at `<plugin root>/skills/cockpit/bin/cockpit`, and each machine uses its own plugin root there.

1. On each machine that shares its usage, run `<plugin root>/skills/cockpit/bin/cockpit atlas host listen <addr>`. It prints a token, the `add` line for the other machines, and service samples (a systemd user unit and a launchd plist) with their paths quoted.
2. Run `<plugin root>/skills/cockpit/bin/cockpit atlas serve --no-open` on that machine, or install one of the printed service samples. When an atlas server is already running there, `listen` prints its pid: stop it, then start the unit, because a second `serve` finds the running one and exits 0, and neither `Restart=on-failure` nor `SuccessfulExit: false` restarts a clean exit.
3. On the viewing machine, run `<plugin root>/skills/cockpit/bin/cockpit atlas host add http://<addr> <token>`.
4. `<plugin root>/skills/cockpit/bin/cockpit atlas host list` shows each host and its last sync or error. `<plugin root>/skills/cockpit/bin/cockpit atlas host remove <id|url>` drops a remote and keeps its imported DB, renamed.

After a reboot or a plugin update, the next Claude Code session on a sharing machine starts the server again. Install the service sample only when the machine must share usage before that.

When a macOS viewer reports `cannot reach … No route to host` while `curl` from the same machine gets an answer, macOS Local Network privacy is blocking the server process. Stop that server and start it again from the terminal app you use now, because the permission belongs to the app that launched it.

Bind `listen.addr` only to a VPN or Tailscale interface address, because the bearer token travels over plain HTTP.

Only token counts, hours, home-relative projects, model ids, session ids and the status of running sessions leave a machine. No prompt, title, rollout path or message text is exported. Export stays off until `listen` is set. The viewing machine pulls each remote's usage on a dashboard load, at most once every 5 minutes.

While the dashboard tab is visible, the viewing machine also asks each remote for its running sessions every 3 seconds. A remote that stays silent for 15 seconds shows as offline, and is then asked every 15 seconds. A remote on an older monitor shares usage but no running sessions. A remote row names its host and does not open cockpit.

## File layout

The Rust engine and server live in `packages/monitor/cockpit-rs/src/atlas/`.
The browser loads plain ES modules and petite-vue with hand-written SVG charts.
The frontend needs no build step, bundler or runtime npm dependency.
The pure `chart-*` and `derive-*` functions turn data into geometry.
Run `bun test packages/monitor/skills/usage-dashboard/dashboard/` from the repository root to check them.

```text
usage-dashboard/
├── SKILL.md
├── PRODUCT.md
├── DESIGN.md
├── DESIGN.json
├── SHAPE.md
├── README.md
├── contract/                  # cockpit atlas black-box tests and golden fixtures
├── dashboard/
│   ├── *.test.ts
│   └── dist/
│       ├── index.html
│       ├── app.js
│       ├── modules/
│       │   ├── store.js
│       │   ├── format.js
│       │   ├── shell.js
│       │   ├── directives.js        # v-roll, v-slide, v-size
│       │   ├── tab-icon.js
│       │   ├── chart-scale.js
│       │   ├── chart-path.js
│       │   ├── chart-axis.js
│       │   ├── panel-<name>.js      # seven panel modules
│       │   └── derive-<name>.js     # seven data modules
│       ├── partials/
│       │   ├── shell.html
│       │   └── panel-<name>.html    # seven panels
│       ├── styles/                  # 9 sheets
│       │   ├── tokens.css
│       │   ├── shell.css
│       │   └── panel-<name>.css     # seven panel sheets
│       ├── fonts/
│       │   ├── OFL.txt
│       │   └── schibsted-<weight>.woff2  # 400, 500, 700
│       └── vendor/
│           └── petite-vue.es.js
└── references/
    ├── opencode.md
    └── pricing-defaults.json
```

Each panel `<name>` matches a tab in the table above. `derive-pulse.js` holds the quota forecast that `now` uses.
Keep modules, partials and styles in flat directories.
`index.html` links the 9 sheets directly in cascade order from tokens to shell to panels in tab order.
Add each new sheet as a `<link>`.
Avoid `@import` because the browser discovers a chained import only after downloading its parent.

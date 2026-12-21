# Token Atlas interaction guide

## Navigation and scope

The URL hash selects one of seven tabs on the “Clipped and stamped” rail.
An unknown or missing hash falls back to `pulse`.
Each tab immediately swaps the visible panel and its Clay divider colour.
The theme toggle switches instantly between light and dark.

The page fetches `/api/stats` at startup, on every host pick and every 60 seconds while the tab is visible.
Refresh requests fresh stats on demand.
All devices combines local and imported usage.
A single host pick loads a separate payload for that machine.
The browser filters that payload by provider and range.

- Choose All, Claude Code, Codex or OpenCode.
- Select `24h`, `7d`, `30d`, `90d` or `all`.
- Use Previous and Next to step through available periods.
- Export the view as JSON, models as CSV or projects as CSV.

The page polls `/api/live` every 3 seconds.
Polling pauses while the tab is hidden.

## Shared states

Loading shows skeleton lines on two leaves.
A stats error shows the failed request with a **Try again** button.
An empty range offers **Show all time**.
Choosing another provider can also reveal usage.

## Panels in rail order

### `pulse` — #pulse

Quota chips select Claude 5h, Claude weekly or Codex weekly.
The front leaf shows the selected window’s burn rate and remaining quota outlook.
The other leaves cover live sessions, today’s usage and all windows.

The burn-down forecast is labelled as an estimate.
It extrapolates linearly from one local `usedPercent` sample and elapsed window time.
The curve scales the picked host’s cumulative hourly tokens to that local percentage.
No quota history is stored.

A stale window with a capture time stops the curve at capture.
Its muted stamp gives the reading’s age.
An expired window waits for a new reading after reset.
A percent-only window shows usage without a forecast when timing information is insufficient.
Live rows are inert when cockpit is down.

### `spend` — #spend

This period shows cost, tokens and the delta from the previous period.
The daily cost trend uses host series when All devices and All providers have per-host daily data.
Otherwise it groups usage by model.
The budget leaf stamps **Over budget** when spending exceeds the limit.
Unusual days lists anomalies.

### `cache` — #cache

The three leaves show cache hit rate, dollars saved by caching and token composition.
The only payload addition is `cacheSavingsUSD` on each per-model usage row.
The browser treats a missing value as zero.

### `allocation` — #allocation

The project × model matrix shows how usage divides across projects.
Selecting a project opens its detail leaf beside the matrix.
There is no modal.
The model cost table breaks down spending by model.
Project rows carry no dates.
Allocation therefore shows all history regardless of the selected range.

### `sessions` — #sessions

The scatter plots session cost over time on a logarithmic cost axis.
Point size represents tool calls.
The ledger lists individual sessions.
Ledger rows carry no host.
Sessions and the 24h Rhythm heatmap therefore cover only the local machine even under All devices.
A remote host pick shows a message explaining that data is unavailable for this host on each affected leaf.

### `rhythm` — #rhythm

The weekday × hour heatmap shows when activity concentrates.
The calendar covers the last 26 weeks.
All-history and daily-range heatmaps include sessions in temporary directories.
The local 24h heatmap excludes those sessions.

### `system` — #system

Hosts shows the machines and their sync status.
Data health raises a **Newer rollup** alert when the rollup is newer than the reader supports.
Pricing shows the basis for cost estimates.
Its refresh action calls `POST /api/pricing/refresh`.

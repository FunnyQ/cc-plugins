# Token Atlas interaction guide

## Navigation and scope

The URL hash selects one of eight tabs on the “Clipped and stamped” rail.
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

### `overview` — #overview

This preview combines Pulse, Spend and Cache while keeping their original tabs for comparison.
Expand a quota for its reset and forecast. Select spend, tokens, cache hit rate or savings to switch the chart.
Changes compare the previous period. Cache hit changes use percentage points. Missing input leaves a gap.
Hover or pin a bucket to inspect its token mix. The budget follows the current calendar month.
The model table starts with the three highest costs in the selected period. Live sessions and quotas stay current.

### `pulse` — #pulse

Pulse shows Claude 5h, Claude weekly and Codex weekly side by side whenever readings are available.
Each window shows usage, remaining quota, the burn curve, estimated usage at reset, reset time and capture age.
Select a window heading to change the sidebar summary. The other windows stay visible.
Below them, Today shows cost, tokens and sessions alongside a scrollable list of live sessions.
With All devices, Today also shows a bar of each host’s share of the cost and lists the cost and tokens of each host used today.

The burn-down forecast is labelled as an estimate.
It extrapolates linearly from one local `usedPercent` sample and elapsed window time.
The curve scales the picked host’s cumulative hourly tokens to that local percentage.
No quota history is stored.

A stale window with a capture time stops the curve at capture.
The header marks its age and the estimate is labelled “Last estimate”.
An expired window waits for a new reading after reset.
A percent-only window shows usage without a forecast when timing information is insufficient.
Live rows are inert when cockpit is down.

### `spend` — #spend

This period shows cost, tokens and sessions with percentage changes from the previous period when a baseline exists.
The trend chart fills the first row and stacks every active model, grouped by family.
A Model / Host switch appears when All devices and All providers have per-host usage for the selected range and metric.
Host draws one bar per host side by side in each period, stacks each bar by model, and marks its foot in the host colour.
A tinted frame as tall as the highest bar wraps each period’s bars.
The previous-period line in Host is the total of all hosts, and the legend says so.
The budget leaf stamps **Over budget** when spending exceeds the limit.
The budget shows calendar-month spending and a projected total even without a configured limit.
The 24h view ranks the top five hours by the selected trend metric and shows their share of the period.
Daily ranges list unusual days when present and otherwise show the top five days.

### `cache` — #cache

The three leaves show cache hit rate, dollars saved by caching and token composition.
The chart fits its scale to active buckets by default. The full scale spans 0–100%. Missing input leaves a gap.
Hovering or pinning an hour or day updates the rate and token composition together. Arrow keys move the selection and Escape clears it.
Savings and model shares cover the entire selected range. Rank models by savings, cache reads or hit rate.
The only payload addition is `cacheSavingsUSD` on each per-model usage row.
The browser treats a missing value as zero.

### `allocation` — #allocation

The project × model matrix shows how usage divides across projects.
Selecting a project opens its detail leaf beside the matrix.
There is no modal.
The model cost table breaks down spending by model.
Project amounts cover all history. Search narrows the matrix and project picker by name or path.
The matrix uses cost or each model’s share of its row for intensity. Selecting a model header ranks matching projects by spending on that model before folding the remaining rows.
The model cost table follows the selected time window and sorts by cost or token count.

### `sessions` — #sessions

The scatter plots session cost over time on a logarithmic cost axis.
Point size represents tool calls.
The ledger lists individual sessions, including unpriced entries omitted from the scatter.
Search filters the plot and ledger by project, model or session ID. The detail card starts on the highest priced match.
Hover a point or row to preview it and select it to pin. Eligible sessions have an Open in Cockpit button in the card.
Ledger rows carry no host.
Sessions and the 24h Rhythm heatmap therefore cover only the local machine even under All devices.
A remote host pick shows a message explaining that data is unavailable for this host on each affected leaf.

### `rhythm` — #rhythm

The weekday × hour heatmap shows when activity concentrates.
The hourly profile sums the selected range by hour of day. Inspect a cell to see the profile for that weekday.
The calendar covers the last 26 weeks across all providers. Its daily interaction counts are independent of the hourly data.
Selecting a date shows its Monday-to-Sunday week and excludes future days from the total.
Both maps support preview, pinning, arrow keys and Escape to clear a pin.
All-history and daily-range heatmaps include sessions in temporary directories.
The local 24h heatmap excludes those sessions.

### `system` — #system

Hosts shows the machines and their sync status.
Data health separates ready sources, missing optional files and sources requiring review. Empty, unreadable and unknown sources require review, as do missing files without an explicit optional note.
The **Newer rollup** alert appears above the panels when the rollup is newer than the reader supports.
Pricing splits matched rates into live or override rates and bundled defaults. Models using fallback estimates appear separately.
Its refresh action calls `POST /api/pricing/refresh`.

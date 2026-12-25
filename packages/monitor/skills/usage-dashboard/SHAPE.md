# Token Atlas interaction guide

## Navigation and scope

The URL hash selects one of seven tabs in the top bar.
An unknown or missing hash falls back to `now`.
The header keeps the quota verdict's tint on every tab, and its quota bars open `now`.
The theme button reveals the other theme from the button outward.

The page fetches `/api/stats` at startup, on every host pick and every 60 seconds while the tab is visible.
Refresh requests fresh stats on demand.
All hosts combines local and imported usage.
A single host pick loads a separate payload for that machine.
The browser filters that payload by provider and range.

- Choose All, Claude Code, Codex or OpenCode.
- Select `24h`, `7d`, `30d`, `90d` or `all`.
- Use Previous and Next to step through available periods.
- Export the view as JSON, models as CSV or projects as CSV.

The page polls `/api/live` every 3 seconds.
Polling pauses while the tab is hidden.

## Shared states

Loading shows skeleton lines.
A stats error shows the failed request with a **Try again** button.
An empty range offers **Show all time**.
Choosing another provider can also reveal usage.

## Panels in tab order

### `now` — #now

The heading states whether every quota lasts to its reset, or which one runs out, when, and how long before its reset.
The runway shows how much of the time to the reset the selected quota covers.
The pace chart draws Claude 5-hour, Claude weekly and Codex weekly by share of window passed against share used.
Select a quota in the list or on the chart to put it in front. The heading keeps naming the quota closest to its limit.

The forecast extrapolates linearly from one local `usedPercent` sample and elapsed window time.
The curve scales the picked host’s cumulative hourly tokens to that local percentage.
No quota history is stored.

A stale window with a capture time stops the curve at capture and shows its age.
Once a stale forecast's run-out time has passed, the heading says it was due.
An expired window waits for a new reading after reset.
A window without a reset time shows usage without a forecast.

Below, select spend, tokens, cache hit rate or savings to switch the chart.
Changes compare the previous period. Cache hit changes use percentage points. Missing input leaves a gap.
Hover a bar or use the arrow keys to read it.
Live sessions show the last five minutes of status, recorded only while the page is open. Rows are inert when cockpit is down or the session runs on another host. A host pick filters the rows.
Today shows spend, tokens and sessions, and with All hosts the spend of each host used today.
The month figures follow the calendar month.

### `spend` — #spend

This period shows cost, tokens and sessions with percentage changes from the previous period when a baseline exists.
The trend chart fills the first row and stacks every active model, grouped by family.
A Model / Host switch appears when All hosts and All providers have per-host usage for the selected range and metric.
Host draws one bar per host side by side in each period, stacks each bar by model, and marks its foot in the host colour.
A tinted frame as tall as the highest bar wraps each period’s bars.
The previous-period line in Host is the total of all hosts, and the legend says so.
The budget shows **Over budget** when spending exceeds the limit.
The budget shows calendar-month spending and a projected total even without a configured limit.
The 24h view ranks the top five hours by the selected trend metric and shows their share of the period.
Daily ranges list unusual days when present and otherwise show the top five days.

### `cache` — #cache

The panel shows cache hit rate, dollars saved by caching and token composition.
The chart fits its scale to active buckets by default. The full scale spans 0–100%. Missing input leaves a gap.
Hovering or pinning an hour or day updates the rate and token composition together. Arrow keys move the selection and Escape clears it.
Savings and model shares cover the entire selected range. Rank models by savings, cache reads or hit rate.
The only payload addition is `cacheSavingsUSD` on each per-model usage row.
The browser treats a missing value as zero.

### `allocation` — #allocation

Each project is one bar, ranked by spend. The bar's length is the amount and its parts are the models.
Mix stretches every bar to full width to compare the split between projects.
Select a model to show and rank its spend alone. Hover a model to dim the others.
Select a project to open its totals and model list in place.
The list starts with ten projects. **Show more** adds twenty.
Project amounts cover all history. Search narrows the list by name or path and keeps shares of all spend.
The Spend by model table follows the selected time window and sorts by cost or token count.

### `sessions` — #sessions

The scatter plots session cost over time on a logarithmic cost axis.
Point size represents tool calls and colour represents the model.
The ledger lists individual sessions, including unpriced entries omitted from the scatter.
Search filters the plot and ledger by project, model, session ID or host name. The detail card starts on the highest priced match.
Hover a point or row to preview it and select it to pin. Eligible sessions have an Open in Cockpit button in the card.
Under All hosts each row names every host that holds the session, and a session on two hosts is one row.
Only a session this machine holds opens in cockpit.
A host on an older monitor version shares no sessions. All hosts names it as missing, and picking it shows a message to update it.

### `rhythm` — #rhythm

The weekday × hour heatmap shows when activity concentrates.
The hourly profile sums the selected range by hour of day. Inspect a cell to see the profile for that weekday.
The calendar covers the last 26 weeks across all providers. Its daily interaction counts are independent of the hourly data.
Selecting a date shows its Monday-to-Sunday week and excludes future days from the total.
Both maps support preview, pinning, arrow keys and Escape to clear a pin.
All-history and daily-range heatmaps include sessions in temporary directories.
The 24h heatmap excludes those sessions.
Every range covers all hosts under All hosts. A prompt on two synced hosts counts once.

### `system` — #system

Hosts shows the machines and their sync status.
Data health separates ready sources, missing optional files and sources requiring review. Empty, unreadable and unknown sources require review, as do missing files without an explicit optional note.
The **Newer rollup** alert appears above the panels when the rollup is newer than the reader supports.
Pricing splits matched rates into live or override rates and bundled defaults. Models using fallback estimates appear separately.
Its refresh action calls `POST /api/pricing/refresh`.

# Token Atlas interaction guide

## Navigation and scope

The URL hash selects one of five tabs in the top bar.
An unknown or missing hash falls back to `now`.
`#cache` opens `spend`. `#allocation` and `#sessions` open `trace`.
The brand mark and the tab icon draw the quota closest to its limit, and the mark opens `now`.
The theme button reveals the other theme from the button outward.
The effects button turns the graph effect on and off.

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
Today's spend sits beside it, compared with the 7-day average up to the same time.
The graph draws every quota burning down from 100% to the share left, against the share of its window that has passed. The thin bars list the same quotas, with the time left as a shadow.
Select a quota in the list or on the graph to put it in front. The heading keeps naming the quota closest to its limit.

The forecast extrapolates linearly from one local `usedPercent` sample and elapsed window time.
The curve scales the picked host’s cumulative hourly tokens to that local percentage.
No quota history is stored.
Hover the graph or use the arrow keys to read the quota left at any time.

A stale window with a capture time stops the curve at capture and shows its age.
Once a stale forecast's run-out time has passed, the heading says it was due.
An expired window waits for a new reading after reset.
A window without a reset time shows usage without a forecast.

Today by hour compares each hour with its 7-day average.
Live sessions show the last five minutes of status, recorded only while the page is open. Rows are inert when cockpit is down or the session runs on another host. A host pick filters the rows.
Today lists tokens and sessions, and with All hosts the spend of each host used today.
The month figures follow the calendar month.

### `spend` — #spend

Select spend, tokens, cache hit rate or savings to switch the chart.
Changes compare the previous period. Cache hit changes use percentage points. Missing input leaves a gap.
The chart stacks every active model, and its shadows are the previous period.
A Model / Host switch appears when All hosts and All providers have per-host usage for the selected range and metric.
Host gives each machine its own row on one shared scale, without previous-period shadows.
A range past 120 days groups by calendar week.
The cache hit chart fits its scale to active buckets by default. The full scale spans 0–100%.

Hover a bar or use the arrow keys to read its models and token mix. Select it to pin it, and press Escape to clear the pin.
**Trace this day** opens `trace` for that bar alone.
Hover a model in the list to dim the others in the chart.

The Models table sorts by spend, tokens, hit rate, cache reads or savings. Select a model to trace it.
The 24h view ranks the top five hours by the selected metric. Daily ranges list unusual days when present and otherwise the top five days.
The budget shows calendar-month spending and a projected total even without a configured limit.

### `trace` — #trace

Projects, Models and Machines list what the selected period cost.
Select a row to filter the other lists, the plot and the ledger. Each filter shows as a chip that removes it.
The list a filter belongs to keeps all its rows, so another pick is one click away.
Search matches a project, model, machine or session ID.
A model filter counts only that model's part of a session.
A project keeps one row across the home directories of different machines.
A session counts whole in the period it was last active, so totals can differ from Spend.

The scatter plots session cost over time on a logarithmic cost axis.
Point size represents tool calls and colour represents the model.
The ledger lists individual sessions, including unpriced entries omitted from the scatter.
The detail card starts on the highest priced match.
Hover a point or row to preview it and select it to pin. Eligible sessions have an Open in Cockpit button in the card.
Under All hosts each row names every host that holds the session, and a session on two hosts is one row.
Only a session this machine holds opens in cockpit.
A host on an older monitor version shares no sessions. All hosts names it as missing, and picking it shows a message to update it.

Every project, all time ignores the range, because it also counts usage whose sessions are gone.
Each project is one bar, ranked by spend. Mix stretches every bar to full width to compare the split between projects.
Select a model to show and rank its spend alone. Select a project to open its totals and model list in place.
The list starts with ten projects. **Show more** adds twenty.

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

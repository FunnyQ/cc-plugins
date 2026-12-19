# UI-01: Device picker and per-host dashboard

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/api-contract.md`
>
> **Depends on**: engine/03
> **Blocks**: review/01
> **Status**: todo

## Goal

When `/api/stats` reports more than one known host, the token atlas dashboard shows a device picker, stacks the daily chart by device, badges each remote's sync state, and labels the local-only panels. With one host it renders exactly what it renders today.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/dashboard-app.js` (modify) — host state, `?host=` fetch, stale computation, stacked-by-device trend datasets, persisted pick.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard/hero.html` (modify) — the device picker beside the provider switch and range select, plus the per-host sync badges.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard/trend-and-distribution.html` (modify) — a "by device" note/legend hook for the stacked daily chart only.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard/session-ledger.html` (modify) — "This machine only" label.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard/live.html` (modify) — "This machine only" label.
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/controls-and-charts.css` (modify) — picker and badge styles built from the existing `.segmented-control` / `select` rules and Sunrise Atlas tokens.
- `packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` (modify) — unit tests for the new `App()` behaviour (the existing Bun test that imports `./dist/modules/dashboard-app.js` with stubbed `window`, `document`, `localStorage`).

No new file, no new sheet (so `index.html` stays unchanged), no build step, no vendor change.

## Implementation notes

### Payload (from the stats API, already implemented server-side)

`GET /api/stats?host=<id|all>`, default `all`. Two keys exist **only when more than one host is known**; with one host both are absent and every other key is byte-identical to today:

```ts
type HostEntry = {
  id: string; // UUID, or "unattributed:<idA>,<idB>" for a pseudo-host
  name: string; // display name; pseudo-host: "Unattributed (<nameA>, <nameB>)"
  local: boolean; // true for this machine only
  lastSuccessMs: number | null; // last successful pull; null for local and never-synced
  error: string | null; // last pull error, if any
};
type StatsAdditions = {
  hosts?: HostEntry[];
  dailyByHost?: Record<
    string /* YYYY-MM-DD */,
    Record<string /* host id */, number /* costUSD */>
  >;
};
```

- The `host` parameter accepts exactly the ids in `hosts[]` (pseudo-hosts included) or `all`. Anything else answers 400 `{"error":"unknown host"}`.
- With `host=<id>`, every usage figure (summary, daily, models, projects, heatmap) is that host's only. `ledger`, `sessions` and `live` stay local regardless of `host`.
- `hosts[]` still lists every host when `host=<id>` is set, so the picker can be rebuilt from any response.
- The payload is cached server-side and carries no clock-derived field. **The dashboard computes stale itself** at render time: a non-local host is stale when `lastSuccessMs` is null or older than 15 minutes (`STALE_AFTER_MS = 15 * 60 * 1000`). The local host is never stale. Pseudo-hosts get no badge.

### State and fetch (`dashboard-app.js`)

- Add `hostKey` to `App()` state, initialised from `initialPrefs.hostKey ?? "all"`; include it in `normalizePrefs` / `savePrefs` the same way `providerKey` is.
- `refresh()` currently calls `fetchJsonWithTimeout("/api/stats", STATS_REFRESH_TIMEOUT_MS)`. Request `/api/stats` unchanged when `hostKey === "all"`; otherwise `/api/stats?host=${encodeURIComponent(hostKey)}`. Whenever `hostKey` is `"all"` the request URL is exactly `/api/stats`, which covers every single-host request. A saved non-`"all"` pick that the first payload does not list is reset to `"all"` before the next request.
- After a response: when it has no `hosts`, or `hostKey` is not `"all"` and not among `hosts[].id` (host removed), reset `hostKey` to `"all"`, save prefs, and (only in the second case) refetch once. A 400 `unknown host` response does the same reset and refetch instead of showing the error panel.
- Add an `onHostChange(id)` handler mirroring `onProviderChange`: set `hostKey`, `savePrefs()`, `refresh()`.
- `refresh()` returns early while `refreshInFlight` (`dist/modules/dashboard-app.js`), so a host change made during a request would otherwise be lost and the old host's data shown. Record the `hostKey` each request was made for. When a response lands for a `hostKey` other than the current one, discard it (do not assign `stats`, do not reset `hostKey`), and in the `finally` that clears `refreshInFlight`, call `refresh()` again for the current `hostKey`.
- Getters: `hasHosts` (`Array.isArray(stats?.hosts) && stats.hosts.length > 1`), `hostOptions` (`[]` when `!hasHosts`, else `[{ id: "all", name: "All devices" }, ...hosts]`, local first then the rest in payload order), `isHostStale(host)` per the rule above, `hostSyncLabel(host)` ("This machine", "Synced 3 min ago", "Never synced", or the error text truncated for the title attribute). Read the time from the existing `nowTick`; do not start a new interval. `startLiveClock` advances `nowTick` only while `liveSessions` is non-empty and the tab is visible, so with no live session it would stay at page load and every host would turn stale-looking forever: `refresh()` therefore sets `this.nowTick = Date.now()` whenever a response lands and is applied.

### Stacked daily chart

- In `renderTrend()` (Chart.js, already `stacked: true` on both axes), when `hasHosts && hostKey === "all"` and the trend is daily (not the `24h` hourly view) and in cost mode, build one dataset per host from `stats.dailyByHost` over the same day labels the chart already uses, instead of one per model. Missing day/host pairs are 0. Colours come from the existing palette the model datasets use, in `hostOptions` order; pseudo-hosts use the muted token.
- In token mode, the hourly view, or with a single host selected, the chart renders as today.
- `trend-and-distribution.html`: add a small "by device" caption beside `{{ trendChartTitle }}`, shown only under the stacked condition. Leave the donut alone.

### Picker and badges (`hero.html`, CSS)

- Inside `.controls`, between the `.provider-switch` and the range `<select>`, add `<select v-if="hasHosts" v-model="hostKey" @change="onHostChange(hostKey)" aria-label="Device">` with one `<option>` per `hostOptions` entry. A native select, like the range control, so keyboard and screen readers work unchanged.
- Under the controls (or in the hero metric area), a `v-if="hasHosts"` row of chips, one per non-pseudo host: name, `hostSyncLabel`, and a `.is-stale` modifier when `isHostStale`. The error text goes in `title`, never inline in full.
- CSS: style the picker by reusing the range `select` rules; chips and `.is-stale` use existing Sunrise Atlas tokens from `styles/base.css` (both `:root` and `[data-theme="dark"]` already define them). Define no new colour literal. Any new panel class does not need registering with the bloom tracker (chips are not panels).

### Local-only labels

- `session-ledger.html`: next to the existing `<span class="muted">{{ ledgerSummaryLabel }}</span>`, add `<span v-if="hasHosts" class="muted local-only">This machine only</span>`.
- `live.html`: the same span beside "Claude, Codex, and OpenCode sessions".

### The single-host rule

Every new element carries `v-if="hasHosts"` (or a getter that implies it). With one host no new element, class, attribute or text node is rendered, the fetch URL is `/api/stats`, and `renderTrend()` produces the same datasets as today. A saved `hostKey` from an earlier multi-host session must not change single-host behaviour (it is reset to `"all"` when `hosts` is absent).

## Acceptance criteria

- [ ] With a two-host stats fixture (local + one remote), `hostOptions` is All plus the two hosts, local first (test in `dashboard-app.test.ts`).
- [ ] With a fixture lacking `hosts`, `hasHosts` is false, `hostKey` resets to `"all"`, and `refresh()` fetches exactly `/api/stats` (test stubs `fetch` and records URLs).
- [ ] With `hostKey` set to a remote id, `refresh()` fetches `/api/stats?host=<encoded id>`; a pseudo-host id `unattributed:a,b` is URL-encoded (test).
- [ ] A response whose `hosts[]` no longer contains the saved `hostKey`, or a 400 `unknown host`, resets `hostKey` to `"all"` and refetches once, without setting `error` (test).
- [ ] `onHostChange` called while a request for the previous host is in flight ends with `stats` from the new host's response, and the stale response is never applied (test with a deferred `fetch` stub).
- [ ] `isHostStale`: local → false; `lastSuccessMs: null` → true; 14 min ago → false; 16 min ago → true (test with a fixed `Date.now`).
- [ ] With no live sessions, an applied `refresh()` response sets `nowTick` to the current `Date.now()` (test: advance the stubbed clock, refresh, read `nowTick`).
- [ ] The stacked trend builds one dataset per host from `dailyByHost` (missing pairs → 0) only when `hasHosts`, `hostKey === "all"`, cost mode and a daily range; otherwise the per-model datasets are unchanged (test the dataset builder, factored out of `renderTrend()` as a pure function on the app).
- [ ] `hostKey` round-trips through `savePrefs` / `normalizePrefs` (test).
- [ ] With a one-host payload (no `hosts`), `hasHosts` is false, `hostOptions` is empty, and no host-related getter (`hostSyncLabel`, the per-host dataset builder, the "This machine only" condition) produces output (test in `dashboard-app.test.ts`).
- [ ] (debrief) Every new element in the four partials under `dist/partials/dashboard/` sits inside an element carrying `v-if="hasHosts"` or a condition that includes it; with one host the rendered DOM holds no picker, chip or "This machine only" node.
- [ ] No new colour literal in `controls-and-charts.css`: `git diff -U0 -- packages/monitor/skills/usage-dashboard/dashboard/dist/styles/controls-and-charts.css | rg "^\+.*(:\s*#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(|color-mix\()"` prints nothing.
- [ ] (debrief) With a real two-or-three-host payload, in both light and dark themes, check the device picker, the host chips (stale badge included), the stacked daily chart and the "This machine only" labels: each renders legibly with no overlap or clipping; with one host the dashboard looks exactly as before.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` passes.
- [ ] `bun test packages/monitor/skills/usage-dashboard/contract/` passes (the golden suite pins the single-host payload; run `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` first if the release binary is stale).
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `cd packages/monitor/cockpit-rs && cargo test` passes (no Rust change expected; guards against an accidental one).
- [ ] `git diff --quiet -- packages/monitor/skills/usage-dashboard/dashboard/dist/index.html` exits 0 (no new sheet, no new link).
- [ ] (debrief) Open the dashboard against a two-host setup and toggle the theme; in light and dark, the device picker, the host chips, the stacked daily chart and the "This machine only" labels each render legibly with no overlap or clipping.

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                 | 2–3 (below bar)                                                                        | 4–5 (pass)                                                                                            |
| ----------------------- | ------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | Single-host DOM or fetch URL changes, or the picker sends ids the API 400s | Multi-host works but stale timing, removed-host reset or pseudo-host encoding is wrong | Single host identical to today; picker, stacked chart, badges and labels match the contract and edges |
| Test coverage           | ×2     | No new tests                                                               | Picker options tested; fetch URL, reset, stale boundaries or dataset builder untested  | Every acceptance item above pinned in `dashboard-app.test.ts`, boundaries and the 400 path included   |
| Interface & readability | ×1     | Host logic smeared through templates; new interval or global state         | Works, but getters duplicate the payload rule or names are vague                       | Few named getters (`hasHosts`, `hostOptions`, `isHostStale`), a pure dataset builder, existing clock  |
| Assumptions & docs      | ×1     | Unexplained 15-minute or colour literals                                   | Constants present but the stale rule's origin is not visible                           | `STALE_AFTER_MS` named once; tokens reused; no comments beyond a one-line why where needed            |

## Out of scope

- Server-side `hosts[]`, `dailyByHost` and the `host` filter — Deferred. Reason: the stats engine and merge layer already produce them; this task only consumes the payload.
- Exporting or merging the session ledger and live sessions — Deferred. Reason: they stay local by design; this task only labels them.
- A settings panel for adding remotes — Deferred. Reason: setup is the `cockpit atlas host` CLI plus the hand-editable config.
- Per-host colours configurable by the user — Deferred. Reason: no requirement; palette order is enough.
- New stylesheet files — Deferred. Reason: `index.html` links each sheet directly; reuse `controls-and-charts.css`.

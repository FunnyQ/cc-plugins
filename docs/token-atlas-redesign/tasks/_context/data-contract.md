# Data contract

## Endpoints (unchanged)

- `GET /api/stats` — whole history for all hosts. `GET /api/stats?host=<id>` for one host or pseudo-host. A 400 means unknown host.
- `GET /api/live` — `{ sessions: [...], cockpitPort, cockpitUp }`, each session `{ provider, id, projectName, cwd, status, statusSource, updatedAt, ageMs, isStale, transcriptPath, model, cockpit }` (`status` is `busy`, `idle`, `waiting`, `active-inferred`, or `recent`); poll every 3 seconds, pause while the tab is hidden.
- `POST /api/pricing/refresh`.

The page fetches `/api/stats` at start, on every host pick, and every 60 seconds while the tab is visible. It filters range and provider in the browser.

## `/api/stats` top-level keys

`period{from,to}`, `summary`, `byModel[]`, `pricingMeta`, `budget`, `usageLimits`, `codexUsageLimits`, `dataHealth`, `daily[]`, `ledger[]`, `hourlyUsage[]`, `activityDays[]`, `hourlyDistribution`, `weekHourMatrix`, `dailyHourCounts`, `projects[]`, `sessions[]`, `insights`, `meta`, `hosts[]`, `dailyByHost`.

```ts
type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  reasoningTokens: number;
  costUSD: number;
  cacheSavingsUSD: number; // cacheSavingsUSD is new in this plan
  provider: "claude" | "codex" | "opencode";
  isExternal: boolean;
};
type ModelRow = ModelUsage & { model: string }; // byModel[], projects[].models[]
type Summary = {
  totalSessions: number;
  totalMessages: number;
  totalTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalCacheCreationTokens: number;
  totalReasoningTokens: number;
  totalToolCalls: number;
  estimatedCostUSD: number;
  providers: Record<
    string,
    { totalSessions: number; totalMessages: number; totalToolCalls?: number }
  >;
};
type Daily = {
  date: string; // YYYY-MM-DD, local
  messages: number;
  sessions: number;
  toolCalls: number;
  tokens: number;
  tokensByModel: Record<string, number>;
  usageByModel: Record<string, ModelUsage>;
  costUSD?: number; // absent from a stale server
  providers: Record<
    string,
    { messages: number; sessions: number; toolCalls: number }
  >;
};
type Hourly = {
  timestampMs: number; // local hour start
  date: string;
  tokens: number;
  costUSD: number;
  tokensByModel: Record<string, number>;
  usageByModel: Record<string, ModelUsage>;
};
type LedgerRow = {
  id: string;
  provider: string;
  timestampMs: number;
  date: string;
  projectPath: string;
  projectName: string;
  model: string;
  interactions: number;
  toolCalls: number;
  tokens: number;
  costUSD: number | null; // null when costBasis is "unavailable"
  costBasis: string; // "usage" | "thread_tokens" | "unavailable"
  usageByModel: Record<string, ModelUsage>;
};
type Project = {
  name: string;
  path: string;
  messageCount: number;
  tokens: number;
  costUSD: number;
  providers: Record<
    string,
    {
      messages: number;
      sessions: number;
      toolCalls: number;
      tokens: number;
      costUSD: number;
    }
  >;
  models: ModelRow[];
  firstSeen: string;
  lastSeen: string;
  lastSeenMs: number;
};
type LimitWindow = {
  usedPercent: number | null;
  resetAt: string | null;
  elapsedPercent: number | null; // computed by the server when it built the payload, not now
  remainingMs: number | null;
  durationMs: number;
};
type UsageLimits = {
  source: string;
  path: string;
  capturedAt: string | null;
  stale: boolean;
  error: string | null;
  plan?: string;
  fiveHour: LimitWindow | null;
  weekly: LimitWindow | null;
};
type Host = {
  id: string;
  name: string;
  local: boolean;
  lastSuccessMs: number | null;
  error: string | null;
};
```

- `usageLimits` is Claude; `codexUsageLimits` is Codex. Either window may be `null`. Measured sample: `fiveHour { usedPercent: 13, elapsedPercent: 59.05, durationMs: 18000000 }`.
- `weekHourMatrix`: 7 arrays, one per weekday indexed by `Date#getDay()` (0 is Sunday), each holding 24 hourly counts. It covers all history, unfiltered.
- A capture with a percentage but no reset time yields a non-null window whose `resetAt`, `elapsedPercent`, and `remainingMs` are `null`. `usedPercent` can be `null` too.
- The server caches a payload by a file fingerprint, so a window can arrive with `resetAt` already in the past. Compare `resetAt` with the browser clock before drawing it.
- `activityDays`: `[{ date: "YYYY-MM-DD", messages, sessions, interactions }]`.
- A project's `firstSeen`, `lastSeen`, and `lastSeenMs` are two end points, not per-day data, so a project row cannot be cut to a range.
- A project row also carries `providers: { claude?, codex?, opencode? }`, and each entry of its `models` carries `provider` and `isExternal`.
- `dailyHourCounts`: `Record<YYYY-MM-DD, number[]>`, up to 24 entries, may be empty.
- `dailyByHost`: `Record<YYYY-MM-DD, Record<hostId, number>>` (cost per host per day).
- `budget`: `{ monthlyBudgetUSD: number | null, source, loaded, error }`.
- `pricingMeta`: `{ defaultsLoaded, openRouter{attempted,used,error}, userOverride{path,loaded,error}, models{priced,default,fallback,fallbackModels[]} }`.
- `dataHealth`: `{ sources[{name,path,status,modifiedAt,note}], counts{...}, rollupSchemaNewer? }`.
- Scale on Q's machine: 360 daily rows, 3,025 hourly buckets, 101 ledger rows, 23 projects, 9 models, 5 hosts.

## The new field

`cacheSavingsUSD` appears on every row the server builds through `SerializedModelUsage` (`daily[].usageByModel`, `hourlyUsage[].usageByModel`, `ledger[].usageByModel`) and `ModelRow` (`byModel[]`, `projects[].models[]`).

```rust
// pricing.rs
pub fn cache_savings(usage: &ModelUsage, model: &str, table: &PricingTable) -> f64
```

- `p = price_for(model, table)`. Take `read = p.cache_read` only when it is `Some` and finite.
- No finite `read` → `0.0`, because `calc_cost` then bills cache reads at the input rate.
- Otherwise `max(0.0, usage.cache_read_input_tokens as f64 * (p.input - read) / 1_000_000.0)`.
- Compute it from rates even when `usage.cost_usd` carries a precomputed cost.
- Existing fields keep their names, order, and values. `/api/export` is untouched: it carries tokens only.
- A browser that meets a payload without the field (a stale server) treats it as 0.

## Behaviours the old page has and the new page keeps

1. The live clock skips its 1Hz re-render while the tab is hidden or there are no live rows.
2. A daily row without `costUSD` gets a token-proportional share of `summary.estimatedCostUSD`; the store fills it, so every consumer sees a number.
3. Opening a live row does nothing while `cockpitUp` is false. Otherwise it opens `http://localhost:<cockpitPort>/?session=&provider=&project=` for that session; `cockpitPort` falls back to 5858.
4. A progress-bar fill and a plotted quota percentage clamp to 0–100 (`clampPercent`); the printed number is never clamped.
5. A delta carries exactly one state: up, down, or flat.
6. The newer-rollup alert shows only when `dataHealth.rollupSchemaNewer` is present.
7. The store's `ledger` getter, in every range including 24h, leaves out sessions whose path matches `/^(\/private)?\/(tmp|var\/folders)(\/|$)/`.
8. Host options are "All" plus every host, local first.
9. A payload without `hosts` resets a saved host pick and fetches exactly `/api/stats`.
10. A remote or pseudo-host pick fetches `/api/stats?host=<encodeURIComponent(id)>`.
11. A saved pick that the first payload lists is fetched next.
12. A removed host, or a 400, resets to all and refetches once, with no error shown.
13. A host change during a request discards the stale response and fetches the new host.
14. A remote is stale when unsynced for over 15 minutes.
15. The host sync label names the machine, the sync age, "never synced", or a truncated error; a chip title is never null (an error wins, else the sync label).
16. An applied response sets the clock tick to the current time even with no live session.
17. The cost trend stacks one series per host only for all devices, all providers, cost mode, a daily range, and a payload that carries `hosts` and `dailyByHost` (`dailyByHost` has no provider dimension, so any provider filter falls back to the model trend); its legend names every host with its colour, `seriesColor(hostSlot(id))`; from the seventh host on they share "other", listed in the legend as "`<n>` more hosts".
18. Preferences round-trip through `token-atlas:prefs:v1`, including `hostKey`, `rangeKey` (default `"24h"`), `providerKey` (default `"all"`); unknown values normalise away.
19. Range stepping: previous and next window, arrow keys unless the focus is in a typing target or Alt or Shift is held, disabled for "all", clamped to the data bounds.
20. A ledger row whose cost is unavailable prints `n/a`, sorts below every priced row, and is left out of the scatter; a cost of 0 is a real value and sits on the scatter floor.
21. Only one pricing refresh runs at a time, whatever host is picked (old guard: `dist/modules/dashboard-app.js:313-315`); when it succeeds the store refetches stats for the host picked at that moment.
22. Export: current view JSON, models CSV, projects CSV, respecting provider and range, except that the projects CSV is all-history because project rows carry no dates.
23. The live poll never overlaps itself and aborts on a timeout; read the guard and the timeout value at `dist/modules/dashboard-app.js:196-212` before that file is deleted, and keep both.
24. Budget progress uses the provider-filtered daily rows of the current calendar month through today, whatever range is picked (old code: `dist/modules/dashboard-app.js:1461-1469`).
25. The weekday × hour heatmap follows the range: all history reads `weekHourMatrix`, a bounded daily range sums `dailyHourCounts` over its days, and 24h builds the matrix from the ledger rows of that window (old code: `dist/modules/dashboard-app.js:1674`).

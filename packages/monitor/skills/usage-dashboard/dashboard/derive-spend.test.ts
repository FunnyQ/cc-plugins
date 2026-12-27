import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const {
  summarize,
  delta,
  budgetView,
  trendSeries,
  hostSeries,
  anomalies,
  headline,
  periodBuckets,
} = await import(modules + "derive-spend.js");
const { SpendPanel } = await import(modules + "panel-spend.js");
const { createStore } = await import(modules + "store.js");

const date = "2024-02-10";
const now = +new Date(2024, 1, 10, 12);
const row = {
  date, costUSD: 8, tokens: 400,
  usageByModel: { a: { costUSD: 6 }, b: { costUSD: 1 }, c: { costUSD: 1 } },
  tokensByModel: { a: 100, b: 250, c: 50 },
};

test("summary retains rows and ignores non-finite fields independently", () => {
  const rows = [{ tokens: 300, costUSD: 6 }, { tokens: 100, costUSD: 2 }];
  expect(summarize(rows)).toEqual({ costUSD: 8, tokens: 400, rows });
  expect(summarize(rows).rows).toBe(rows);
  expect(summarize([{ tokens: Infinity, costUSD: 2 }, { tokens: 4, costUSD: NaN }]))
    .toMatchObject({ tokens: 4, costUSD: 2 });
  expect(summarize([])).toEqual({ costUSD: 0, tokens: 0, rows: [] });
});

test("change requires a positive finite baseline", () => {
  for (const n of [0, -1, Infinity, NaN, null]) expect(delta(1, n)).toBeNull();
  expect(delta(5, 4)).toEqual({ sign: "up", pct: 25 });
  expect(delta(0, 4)).toEqual({ sign: "down", pct: 100 });
  expect(delta(4, 4)).toEqual({ sign: "flat", pct: 0 });
});

test("budget projects through leap day and leaves percentages unclamped", () => {
  const budget = { loaded: true, monthlyBudgetUSD: 100, source: "file", error: null };
  expect(budgetView(budget, [row, {}, { costUSD: 112 }], now)).toEqual({
    monthlyBudgetUSD: 100, source: "file", error: null, configured: true, monthToDateUSD: 120,
    remainingUSD: -20, projectedUSD: 348, usedPct: 120, projectedPct: 348, state: "over",
  });
  for (const [costUSD, state] of [[0, "low"], [50, "medium"], [80, "high"], [100, "over"]])
    expect(budgetView(budget, [{ costUSD }], now).state).toBe(state);
  for (const monthlyBudgetUSD of [0, -1])
    expect(budgetView({ ...budget, monthlyBudgetUSD }, [row], now))
      .toMatchObject({ usedPct: 0, projectedPct: 0, state: "low" });
  expect(budgetView(null, [], now)).toMatchObject({ configured: false, remainingUSD: null });
  expect(budgetView({ monthlyBudgetUSD: null }, [], now).configured).toBe(false);
  expect(budgetView({ ...budget, loaded: false, error: "bad" }, [], now))
    .toMatchObject({ configured: false, error: "bad" });
});

test("model series rank by the selected metric", () => {
  expect(trendSeries([], "cost")).toEqual({ keys: [], columns: [] });
  expect(trendSeries([row], "cost")).toEqual({
    keys: ["a", "b", "c"],
    columns: [
      {
        label: date,
        tMs: +new Date(2024, 1, 10),
        total: 8,
        parts: [
          { key: "a", value: 6 },
          { key: "b", value: 1 },
          { key: "c", value: 1 },
        ],
      },
    ],
  });
  const hourly = trendSeries([{ ...row, timestampMs: now }], "tokens");
  expect(hourly.columns[0]).toMatchObject({
    tMs: now,
    total: 400,
    parts: [
      { key: "b", value: 250 },
      { key: "a", value: 100 },
      { key: "c", value: 50 },
    ],
  });
});

test("every active model is its own series, grouped by family and then by size", () => {
  const usageByModel = {
    "opencode:glm-5.3": { costUSD: 9 },
    "codex:gpt-6": { costUSD: 1 },
    "claude:gpt-5.6": { costUSD: 2 },
    "claude:claude-haiku-5": { costUSD: 1 },
    "claude:claude-opus-5": { costUSD: 4 },
    "claude:qwen3.7": { costUSD: 1 },
    "claude:claude-sonnet-5": { costUSD: 0 },
  };
  expect(trendSeries([{ date, usageByModel }], "cost").keys).toEqual([
    "claude:claude-opus-5",
    "claude:claude-haiku-5",
    "claude:gpt-5.6",
    "codex:gpt-6",
    "opencode:glm-5.3",
    "claude:qwen3.7",
  ]);
});

test("host series group models under up to six active hosts", () => {
  const hosts = [..."abcdefgh"].map((id) => ({ id, name: id }));
  const totals = { [date]: { a: { x: 2, y: 5 }, g: { x: 3 }, h: { x: 4 } } };
  const series = hostSeries(totals, hosts, [{ date }, { date: "2024-02-11" }]);
  expect(series.keys).toEqual(["x", "y"]);
  expect(series.hosts).toEqual([
    hosts[0],
    { id: "other", name: "2 more hosts" },
  ]);
  const [first, empty] = series.columns;
  expect(first.total).toBe(14);
  expect(first.groups.map((group: { total: number }) => group.total)).toEqual([
    7, 7,
  ]);
  expect(first.groups[0].parts).toEqual([
    { key: "x", value: 2 },
    { key: "y", value: 5 },
  ]);
  expect(empty.groups.map((group: { total: number }) => group.total)).toEqual([
    0, 0,
  ]);
  expect(hostSeries({}, [], [])).toEqual({ keys: [], hosts: [], columns: [] });
  expect(
    hostSeries(
      { [now]: { a: { x: 5 } } },
      [hosts[0]],
      [{ date: "12:00", timestampMs: now }],
    ).columns[0],
  ).toMatchObject({ label: "12:00", tMs: now, total: 5 });
});

test("anomalies require five active days and both absolute and relative thresholds", () => {
  const base = Array(4).fill({ costUSD: 0.4, tokens: 20000 });
  expect(anomalies([])).toEqual([]);
  expect(anomalies([...base.slice(1), {}, row])).toEqual([]);
  expect(anomalies([...base, { costUSD: 0.99, tokens: 49999 }])).toEqual([]);
  expect(anomalies([...base, { ...row, costUSD: 1, tokens: 50000 }])).toEqual([
    { date, metric: "cost", ratio: 2.5, value: 1, topModel: "a" },
  ]);
  expect(anomalies([...base, { ...row, tokens: 50000, costUSD: 0 }])[0])
    .toMatchObject({ metric: "tokens", ratio: 2.5, topModel: "b" });
  expect(anomalies([1, 1, 2, 4, 5, 6].map(costUSD => ({ costUSD, tokens: 0 }))))
    .toEqual([{ date: undefined, metric: "cost", ratio: 2, value: 6, topModel: null }]);
  const ranked = anomalies([1,1,1,1,1,3,2,8,5].map(costUSD => ({ costUSD, tokens: 0 })));
  expect(ranked.map((r: { ratio: number }) => r.ratio)).toEqual([8, 5, 3]);
});

test("headline handles empty, unpaired and compared periods", () => {
  expect(headline(summarize([]), null, "in all")).toBe("");
  expect(headline(row, null, "in the last 7 days")).toBe(
    "Spent $8.00 in the last 7 days.",
  );
  expect(headline(row, delta(8, 4), "in the last 24 hours")).toBe(
    "Spent $8.00 in the last 24 hours, up 100% from the previous period.",
  );
});

function newStore() {
  return createStore({
    now: () => now,
    storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
  });
}

const next = "2024-02-11";
function sample(change = {}) {
  return {
    window: { isHourly: false, label: "2d" },
    periodPhrase: "in the last 2 days",
    nowTick: now,
    hostKey: "all",
    providerKey: "all",
    daily: [
      row,
      {
        date: next,
        costUSD: 3,
        tokens: 100,
        usageByModel: { a: { costUSD: 3 } },
        tokensByModel: { a: 100 },
      },
    ],
    byModel: [],
    summary: { cost: 11, tokens: 500, sessions: 2 },
    previous: null,
    modelColor: (key: string) => "color of " + key,
    ...change,
  };
}

test("every binding is safe before the first response", () => {
  const panel = SpendPanel(newStore());
  expect(() => ({ ...panel })).not.toThrow();
  expect(panel.caption).toBe("");
  expect(panel.plot).toMatchObject({
    count: 0,
    hasPrevious: false,
    labels: [],
  });
  expect(panel.plot.lanes[0].bars).toEqual([]);
  expect(panel.reading.parts).toEqual([]);
  expect(panel.models).toEqual({ rows: [], hidden: 0 });
});

test("only unfiltered usage can split by host, and only when picked", () => {
  const hosts = [{ id: "h", name: "Home" }];
  const store: any = sample({
    stats: { hosts },
    hostOptions: [{ id: "all" }, ...hosts],
  });
  const panel = SpendPanel(store);
  expect(panel.canSplit).toBe(false);
  store.stats.dailyByHost = { [date]: { h: { a: 6, b: 2 } } };
  expect(panel.canSplit).toBe(true);
  expect(panel.byHost).toBe(false);
  panel.split = "host";
  expect(panel.byHost).toBe(true);
  store.hostKey = "h";
  expect(panel.byHost).toBe(false);
  store.hostKey = "all";
  store.providerKey = "claude";
  expect(panel.byHost).toBe(false);
  store.providerKey = "all";
  panel.setMetric("tokens");
  expect(panel.byHost).toBe(false);
});

test("host lanes share one scale and name their own total", () => {
  const hosts = ["Local", "Remote"].map((name) => ({ id: name, name }));
  const panel = SpendPanel(
    sample({
      hostOptions: [{ id: "all" }, ...hosts],
      stats: {
        hosts,
        dailyByHost: {
          [date]: { Remote: { a: 2 }, Local: { a: 4, b: 1 } },
          [next]: { Remote: { a: 5 } },
        },
      },
    }),
  );
  panel.split = "host";
  const [local, remote] = panel.plot.lanes;
  expect([local.name, local.total, remote.name, remote.total]).toEqual([
    "Local",
    "$5.00",
    "Remote",
    "$7.00",
  ]);
  const height = (lane: any, i: number) =>
    lane.base -
    Math.min(
      ...lane.bars.filter((bar: any) => bar.i === i).map((bar: any) => bar.y),
    );
  expect(height(local, 0)).toBeCloseTo(height(remote, 1));
  expect(remote.base).toBeGreaterThan(local.base);
  expect(panel.plot.hasPrevious).toBe(false);
});

test("previous totals share the scale as shadows and sessions compare independently", () => {
  const panel = SpendPanel(
    sample({
      previous: {
        daily: [{ ...row, costUSD: 16, usageByModel: { a: { costUSD: 16 } } }],
        byModel: [],
        summary: { cost: 11, tokens: 500, sessions: 4 },
      },
    }),
  );
  expect(panel.change.sessions).toEqual({ sign: "down", pct: 50 });
  expect(panel.sessionsNote).toBe("2 sessions, down 50%.");
  expect(panel.metrics[0].change).toBe("0.0% vs previous");
  const { lanes, hasPrevious } = panel.plot;
  expect(hasPrevious).toBe(true);
  const [shade] = lanes[0].shades;
  const top = Math.min(...lanes[0].bars.map((bar: any) => bar.y));
  expect(shade.height).toBeCloseTo((lanes[0].base - top) * 2);
});

test("an anomaly reports only a metric that passed its own threshold", () => {
  const days = [1, 1, 1, 1, 3].map((costUSD, i) => ({
    date: "2024-02-0" + (i + 1),
    costUSD,
    tokens: i === 4 ? 9000 : 1000,
    usageByModel: { a: { costUSD } },
    tokensByModel: { a: i === 4 ? 9000 : 1000 },
  }));
  expect(anomalies(days)).toEqual([
    { date: "2024-02-05", metric: "cost", ratio: 3, value: 3, topModel: "a" },
  ]);
});

test("peaks follow the metric, share the whole period and keep calendar dates", () => {
  const hourly = [5, 1, 2, 2].map((costUSD, i) => ({
    timestampMs: now + i * 3600000,
    costUSD,
    tokens: i * 100,
  }));
  const hours = SpendPanel({ window: { isHourly: true }, hourly });
  expect(hours.peaks[0]).toEqual({
    key: now,
    label: "02-10 12:00",
    cost: "$5.00",
    tokens: "0",
    share: 50,
  });
  hours.metric = "tokens";
  expect(hours.peaks[0]).toMatchObject({
    key: now + 10800000,
    tokens: "300",
    share: 50,
  });
  expect(hours.peaksTitle).toBe("Peak hours");
  const days = SpendPanel(sample({ daily: [row, { costUSD: 0 }] }));
  expect(days.peaks).toEqual([
    { key: date, label: date, cost: "$8.00", tokens: "400", share: 100 },
  ]);
  expect(days.peaksTitle).toBe("Peak days");
});

test("the reading follows the pointer, then the pin, then the period", () => {
  const panel = SpendPanel(sample());
  expect(panel.reading).toMatchObject({
    label: "2d",
    value: "$11.0",
    isPinned: false,
  });
  panel.pin(0);
  expect(panel.reading).toMatchObject({
    label: "Sat " + date,
    value: "$8.00",
    isPinned: true,
  });
  panel.hover = 1;
  expect(panel.reading).toMatchObject({ value: "$3.00", isPinned: false });
  panel.hover = null;
  expect(panel.reading.parts[0]).toMatchObject({
    label: "Claude · a",
    value: "$6.00",
    share: 75,
  });
  panel.setMetric("tokens");
  expect(panel.reading.value).toBe("400");
  panel.pinKey(date);
  expect(panel.reading.label).toBe("2d");
});

test("chart keys walk the buckets and Escape clears the pin", () => {
  const panel = SpendPanel(sample());
  const press = (key: string) =>
    panel.step(panel.plot, { key, preventDefault() {} });
  press("ArrowLeft");
  expect(panel.pinned).toBe(next);
  press("ArrowLeft");
  press("ArrowLeft");
  expect(panel.pinned).toBe(date);
  press("End");
  expect(panel.plotText).toBe("Sun " + next + ", $3.00");
  press("Escape");
  expect(panel.active).toBe(-1);
});

test("the cache-hit line breaks where a bucket had no input", () => {
  const usage = (inputTokens: number, cacheReadTokens: number) => ({
    usageByModel: { a: { inputTokens, cacheReadTokens } },
  });
  const panel = SpendPanel(
    sample({
      daily: [usage(1, 99), usage(0, 0), usage(5, 95)].map((day, i) => ({
        date: "2024-02-0" + (i + 1),
        ...day,
      })),
    }),
  );
  panel.metric = "rate";
  const [lane] = panel.plot.lanes;
  expect(lane.rate.match(/M/g)).toHaveLength(2);
  expect(lane.dots).toHaveLength(2);
  expect(lane.ticks[0].label).toBe("94%");
  expect(panel.reading.value).toBe("97.0%");
  panel.fullScale = true;
  expect(panel.plot.lanes[0].ticks[0].label).toBe("0%");
});

test("metrics name a missing baseline apart from a missing period", () => {
  const store = sample({
    previous: {
      daily: [],
      byModel: [],
      summary: { cost: 0, tokens: 0, sessions: 0 },
    },
  });
  expect(SpendPanel(store).metrics.map((item: any) => item.change)).toEqual(
    Array(4).fill("No baseline"),
  );
  expect(SpendPanel(sample()).metrics[0].change).toBe("No earlier period");
});

test("long ranges group by calendar week, keep totals and mark the current one", () => {
  const daily = Array.from({ length: 140 }, (_, i) => {
    const day = new Date(2023, 8, 25 + i);
    const text = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    return {
      date: text,
      costUSD: 1,
      tokens: 2,
      usageByModel: { a: { costUSD: 1 } },
      tokensByModel: { a: 2 },
    };
  });
  const weeks = periodBuckets(daily, false, now);
  expect(weeks).toHaveLength(20);
  expect(weeks[0]).toMatchObject({
    label: "Week of 2023-09-25",
    row: { costUSD: 7, tokensByModel: { a: 14 } },
  });
  expect(
    weeks.filter((week: any) => week.isCurrent).map((week: any) => week.key),
  ).toEqual(["2024-02-05"]);
});

test("a selected day or model opens Trace with only that filter", () => {
  const calls: unknown[] = [];
  const trace = {
    model: null,
    clear: () => calls.push("clear"),
    setPeriod: (b: any) => calls.push(b.key),
  };
  const panel = SpendPanel(
    sample({ setPanel: (name: string) => calls.push(name) }),
    trace,
  );
  panel.pin(0);
  panel.traceReading();
  panel.traceModel("a");
  expect(calls).toEqual(["clear", date, "trace", "clear", "trace"]);
  expect(trace.model).toBe("a" as any);
});

test("the model table ranks by its sort key and names external rates", () => {
  const byModel = [
    {
      model: "claude:a",
      costUSD: 3,
      inputTokens: 1,
      cacheReadTokens: 99,
      cacheSavingsUSD: 2.25,
    },
    { model: "codex:b", costUSD: 1, inputTokens: 200, isExternal: true },
  ];
  const panel = SpendPanel(
    sample({
      byModel,
      stats: {
        pricingMeta: {
          openRouter: { used: true },
          userOverride: { loaded: true },
          models: { fallbackModels: ["codex:b"] },
        },
      },
    }),
  );
  expect(panel.models.rows[0]).toMatchObject({
    label: "Claude · a",
    share: 75,
    rate: "99.0%",
    saved: "$2.25",
  });
  panel.sortKey = "tokens";
  expect(panel.models.rows[0]).toMatchObject({
    label: "Codex · b",
    isExternal: true,
    share: 25,
  });
  expect(panel.pricingNote).toBe("OpenRouter prices and your overrides.");
  expect(panel.fallbackNote).toBe("Priced by a fallback rate: Codex · b.");
});

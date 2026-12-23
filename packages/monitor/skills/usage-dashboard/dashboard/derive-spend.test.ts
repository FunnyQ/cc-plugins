import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { summarize, delta, budgetView, trendSeries, hostSeries, anomalies, headline } =
  await import(modules + "derive-spend.js");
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
  expect(headline(summarize([]), null, "")).toEqual({ figure: "", caption: "" });
  expect(headline(row, null, "the last 7 days")).toEqual({
    figure: "$8", caption: "Spent $8.00 in the last 7 days.",
  });
  expect(headline(row, delta(8, 4), "24h").caption).toContain("up 100%");
});

function newStore() {
  return createStore({
    now: () => now, storage: { getItem: () => null }, matchMedia: () => ({ matches: false }),
  });
}

test("hidden panel evaluates every binding before start", () => {
  const panel = SpendPanel(newStore());
  expect(() => ({ ...panel })).not.toThrow();
  expect(panel.figure).toBe("");
  expect(panel.caption).toBe("");
  expect(panel.legend).toEqual([]);
  expect(panel.previousLine).toBe("");
  expect(panel.change).toEqual({ cost: null, tokens: null, sessions: null });
});

test("only unfiltered usage can split by host, and only when picked", () => {
  const store = newStore();
  store.rangeKey = "7d";
  store.stats = { daily: [row], byModel: [{ model: "a" }] };
  const panel = SpendPanel(store);
  expect(panel.byHost).toBe(false);
  store.stats.hosts = [{ id: "h", name: "Home" }];
  store.hosts = store.stats.hosts;
  expect(panel.byHost).toBe(false);
  store.stats.dailyByHost = { [date]: { h: { a: 6, b: 2 } } };
  expect(panel.byHost).toBe(false);
  expect(panel.title).toBe("Daily cost by model");
  panel.split = "host";
  expect(panel.byHost).toBe(true);
  expect(panel.trend.columns[0].total).toBe(8);
  expect(panel.trend.bars[0]).toMatchObject({
    host: "host-0",
    tip: date + " · Home · Claude · a · $6.00",
  });
  expect(panel.legendGroups[0].items[0]).toMatchObject({
    label: "Home",
    color: "var(--s1)",
    value: "$8.00",
  });
  expect(panel.figure.length).toBeLessThanOrEqual(4);
  store.hostKey = "h";
  expect(panel.byHost).toBe(false);
  store.hostKey = "all";
  store.providerKey = "claude";
  expect(panel.byHost).toBe(false);
  store.providerKey = "all";
  panel.mode = "tokens";
  expect(panel.byHost).toBe(false);
  store.stats.dailyTokensByHost = { [date]: { h: { a: 400 } } };
  expect(panel.byHost).toBe(true);
  expect(panel.title).toBe("Daily tokens by host");
  expect(panel.legendGroups[0].items[0]).toMatchObject({
    label: "Home",
    value: "400",
  });
  panel.setSplit("model");
  expect(panel.legend.map((item: { value: string }) => item.value)).toEqual([
    "250",
    "100",
    "50",
  ]);
  const [bottom, top] = panel.trend.bars;
  expect(bottom.y - (top.y + top.height)).toBeCloseTo(2);
  panel.mode = "cost";
  store.rangeKey = "24h";
  store.stats.hourlyUsage = [{ ...row, timestampMs: now - 3600000 }];
  panel.setSplit("host");
  expect(panel.byHost).toBe(false);
  store.stats.hourlyByHost = { [now - 3600000]: { h: { a: 8 } } };
  store.stats.hourlyTokensByHost = { [now - 3600000]: { h: { a: 400 } } };
  expect(panel.title).toBe("Hourly cost by host");
  expect(panel.trend.columns).toHaveLength(24);
  expect(panel.trend.bars).toHaveLength(1);
  expect(panel.trend.bars[0].tip).toBe(
    date + " 11:00 · Home · Claude · a · $8.00",
  );
  panel.mode = "tokens";
  expect(panel.legendGroups[0].items[0]).toMatchObject({
    label: "Home",
    value: "400",
  });
  panel.mode = "cost";
  panel.setSplit("model");
  expect(panel.summary.costUSD).toBe(8);
  expect(panel.title).toBe("Hourly cost by model");
  expect(panel.trend.columns).toHaveLength(24);
  expect(panel.trend.bars.at(-1).tip).toContain(date + " 11:00");
  expect(panel.unusual).toEqual([]);
});

test("previous totals share the chart scale and sessions compare independently", () => {
  const panel = SpendPanel({
    window: { isHourly: false },
    daily: [row, row],
    modelColor: () => "",
    summary: { sessions: 2 },
    previous: {
      daily: [row, row],
      summary: { cost: 16, tokens: 800, sessions: 4 },
    },
  });
  expect(panel.change.sessions).toEqual({ sign: "down", pct: 50 });
  expect(panel.change.cost.sign).toBe("flat");
  expect(panel.previousLine).toMatch(/^M[\d.,]+L[\d.,]+$/);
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

test("host bars sit side by side in the picker's local-first order, stacked by model", () => {
  const local = { id: "l", name: "Local", local: true };
  const remote = { id: "r", name: "Remote", local: false };
  const hostOptions = [{ id: "all", name: "All" }, local, remote];
  const panel = SpendPanel({
    hostKey: "all",
    providerKey: "all",
    window: { isHourly: false },
    daily: [{ date }],
    previous: { daily: [{ costUSD: 90 }] },
    stats: {
      hosts: [remote, local],
      dailyByHost: {
        [date]: {
          r: { "claude:claude-opus-5": 2 },
          l: { "claude:claude-opus-5": 4, "codex:gpt-6": 1 },
        },
      },
    },
    hostOptions,
    hostSlot: (id: string) => hostOptions.findIndex((host) => host.id === id),
    seriesColor: (slot: number) => "s" + slot,
    modelColor: (key: string) => key,
  });
  panel.split = "host";
  expect(panel.legendGroups).toEqual([
    {
      name: "Hosts",
      items: [
        { index: "host-0", color: "s1", label: "Local", value: "$5.00" },
        { index: "host-1", color: "s2", label: "Remote", value: "$2.00" },
      ],
    },
    {
      name: "Claude",
      items: [
        {
          index: 0,
          color: "claude:claude-opus-5",
          label: "Claude · opus-5",
          value: "$6.00",
        },
      ],
    },
    {
      name: "OpenAI",
      items: [
        {
          index: 1,
          color: "codex:gpt-6",
          label: "Codex · gpt-6",
          value: "$1.00",
        },
      ],
    },
  ]);
  const [opus, gpt, remoteOpus] = panel.trend.bars;
  expect(opus).toMatchObject({
    series: 0,
    host: "host-0",
    color: "claude:claude-opus-5",
    tip: date + " · Local · Claude · opus-5 · $4.00",
  });
  expect(gpt.x).toBe(opus.x);
  expect(remoteOpus.x).toBeGreaterThanOrEqual(opus.x + opus.width);
  expect(remoteOpus.y + remoteOpus.height).toBeCloseTo(panel.trend.baseline);
  expect(
    panel.trend.marks.map((mark: { color: string }) => mark.color),
  ).toEqual(["s1", "s2"]);
  const [frame] = panel.trend.frames;
  expect(panel.trend.frames).toHaveLength(1);
  expect(frame.tip).toBe(date + " · $7.00\nLocal · $5.00\nRemote · $2.00");
  expect(frame.x).toBeLessThan(opus.x);
  expect(frame.x + frame.width).toBeGreaterThan(
    remoteOpus.x + remoteOpus.width,
  );
  expect(frame.y + frame.height).toBeGreaterThan(panel.trend.marks[0].y + 4);
  panel.setSplit("model");
  expect(panel.trend.frames).toEqual([]);
  expect(
    panel.trend.bars.every(
      (bar: { stacked: object }) => !Object.keys(bar.stacked).length,
    ),
  ).toBe(true);
  panel.setSplit("host");
  expect(panel.previousLine).toMatch(/^M[\d.]+,8$/);
  expect(panel.previousLabel).toBe("previous period, all hosts");
});

test("a host frame is as tall as its members' sum and their stack fills it", () => {
  const hosts = ["a", "b", "c"].map((id) => ({ id, name: id }));
  const panel = SpendPanel({
    hostKey: "all",
    providerKey: "all",
    window: { isHourly: false },
    daily: [{ date }, { date: "2024-02-11" }],
    stats: {
      hosts,
      dailyByHost: {
        [date]: { a: { x: 30, y: 10 }, b: { x: 20 }, c: { x: 40 } },
        "2024-02-11": { b: { x: 50 } },
      },
    },
    hostOptions: [{ id: "all", name: "All" }, ...hosts],
    hostSlot: () => 0,
    seriesColor: () => "",
    modelColor: () => "",
  });
  panel.split = "host";
  const { frames, bars, marks, baseline } = panel.trend;
  const [sum, lone] = frames;
  expect(sum.y).toBeCloseTo(8);
  expect(baseline - lone.y).toBeCloseTo(((baseline - 8) * 50) / 100);
  expect(lone.tip).toBe("2024-02-11 · b · $50.0");

  type Box = { key: string; stacked: Record<string, string> };
  const edges = ({ stacked }: Box) => {
    const top = parseFloat(stacked["--y"]);
    return { top, bottom: top + parseFloat(stacked["--h"]) };
  };
  for (const boxes of [bars, marks]) {
    const column = boxes.filter((box: Box) => box.key === date).map(edges);
    expect(column[0].bottom).toBeCloseTo(baseline);
    expect(column.at(-1).top).toBeCloseTo(sum.y);
    for (let i = 1; i < column.length; i++)
      expect(column[i - 1].top - column[i].bottom).toBeCloseTo(2);
  }
});

test("peak hours use the whole period for shares and follow the trend metric", () => {
  const hourly = [5, 1, 2, 2].map((costUSD, i) => ({
    timestampMs: now + i * 3600000, costUSD, tokens: i * 100,
  }));
  const panel = SpendPanel({ window: { isHourly: true }, hourly });
  expect(panel.peaks).toHaveLength(4);
  expect(panel.peaks[0]).toEqual({ key: now, label: "02-10 12:00", cost: "$5.00", tokens: "0", share: 50 });
  panel.mode = "tokens";
  expect(panel.peaks[0]).toEqual({ key: now + 10800000, label: "02-10 15:00", cost: "$2.00", tokens: "300", share: 50 });
  expect(hourly.map(r => r.costUSD)).toEqual([5, 1, 2, 2]);
});

test("peak days exclude empty rows and keep calendar dates", () => {
  const panel = SpendPanel({ window: { isHourly: false }, daily: [row, { costUSD: 0 }] });
  expect(panel.peaks).toEqual([{ key: date, label: date, cost: "$8.00", tokens: "400", share: 100 }]);
  expect(SpendPanel(newStore()).peaks).toEqual([]);
});

test("preview a different column, restore the pinned day and reset on metric change", () => {
  const daily = [row, { ...row, date: "2024-02-11", costUSD: 3, usageByModel: { a: { costUSD: 3 } } }];
  const panel = SpendPanel({
    window: { isHourly: false },
    daily,
    modelColor: () => "",
  });
  expect(panel.markers[0].label).toBe("Peak · $8.00");
  panel.togglePeak(daily[1].date);
  expect(panel.markers[0].label).toBe("02-11 · $3.00");
  panel.preview = date;
  expect(panel.markers[0].label).toBe("02-10 · $8.00");
  panel.preview = null;
  expect(panel.markers[0].label).toBe("02-11 · $3.00");
  panel.togglePeak(daily[1].date);
  expect(panel.markers[0].label).toBe("Peak · $8.00");
  panel.togglePeak(date);
  panel.setMode("tokens");
  expect(panel.markers[0].label).toBe("Peak · 400");
  daily.length = 0;
  expect(panel.markers).toEqual([]);
});

test("legend groups families and the chart follows its measured width", () => {
  const usageByModel = {
    "claude:claude-opus-5": { costUSD: 4 },
    "codex:gpt-6": { costUSD: 1 },
  };
  const daily = [
    { date, costUSD: 5, usageByModel },
    {
      date: "2024-02-11",
      costUSD: 4,
      usageByModel: { "claude:claude-opus-5": { costUSD: 4 } },
    },
  ];
  const panel = SpendPanel({
    window: { isHourly: false },
    daily,
    modelColor: (key: string) => key,
  });
  expect(panel.legendGroups).toEqual([
    {
      name: "Claude",
      items: [
        {
          index: 0,
          color: "claude:claude-opus-5",
          label: "Claude · opus-5",
          value: "$8.00",
        },
      ],
    },
    {
      name: "OpenAI",
      items: [
        {
          index: 1,
          color: "codex:gpt-6",
          label: "Codex · gpt-6",
          value: "$1.00",
        },
      ],
    },
  ]);
  expect(panel.trend.bars).toHaveLength(3);
  panel.width = 360;
  const right = Math.max(
    ...panel.trend.bars.map(
      (bar: { x: number; width: number }) => bar.x + bar.width,
    ),
  );
  expect(right).toBeLessThanOrEqual(360);
});

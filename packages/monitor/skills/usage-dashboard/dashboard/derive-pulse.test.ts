import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { forecast, burnCurve, windowView, defaultFront, headline } =
  await import(modules + "derive-pulse.js");
const { PulsePanel } = await import(modules + "panel-pulse.js");
const { createStore } = await import(modules + "store.js");

const hour = 3600000;
const now = +new Date(2026, 0, 10, 12);
const iso = (ms: number) => new Date(ms).toISOString();
const start = now - 3 * hour;
const reset = now + 2 * hour;
const limit = {
  usedPercent: 60, resetAt: iso(reset), durationMs: 5 * hour,
  elapsedPercent: 0, remainingMs: 0,
};
const entry = {
  id: "claude-5h", provider: "claude", label: "Claude 5hr",
  window: limit, stale: false, capturedAt: iso(now),
  buckets: [
    { tMs: start + hour, tokens: 1 },
    { tMs: now - hour, tokens: 2 },
    { tMs: now, tokens: 3 },
    { tMs: reset, tokens: 6 },
  ],
};

test("forecast uses elapsed wall time and includes a crossing exactly at reset", () => {
  expect(forecast(limit, now)).toEqual({
    state: "forecast", ratePerMs: 60 / (3 * hour),
    projectedPercentAtReset: 100, crossesAtMs: reset,
  });
  for (const usedPercent of [0, 30]) {
    expect(forecast({ ...limit, usedPercent }, now)).toEqual({
      state: "forecast", ratePerMs: usedPercent / (3 * hour),
      projectedPercentAtReset: usedPercent ? 50 : 0, crossesAtMs: null,
    });
  }
});

test("non-forecast states take precedence over staleness and have no numbers or curve", () => {
  for (const [change, tick, state] of [
    [{ usedPercent: null }, reset, "unavailable"],
    [{}, reset, "expired"],
    [{}, reset + 1, "expired"],
    [{ resetAt: null }, now, "percent-only"],
    [{ resetAt: "invalid" }, now, "percent-only"],
    [{}, start, "percent-only"],
    [{}, start - 1, "percent-only"],
  ] as const) {
    const window = { ...limit, ...change };
    const reading = { ...entry, window, stale: true };
    const f = forecast(window, tick);
    expect(f).toEqual({ state, ratePerMs: null, projectedPercentAtReset: null, crossesAtMs: null });
    expect(burnCurve(reading, tick)).toEqual([]);
    expect(windowView(reading, tick)).toEqual({ state, forecast: f, curve: [] });
  }
});

test("curve scales cumulative tokens through now without clamping", () => {
  const reading = { ...entry, window: { ...limit, usedPercent: 120 } };
  const curve = [
    { tMs: start, percent: 0 },
    { tMs: start + hour, percent: 20 },
    { tMs: now - hour, percent: 60 },
    { tMs: now, percent: 120 },
  ];
  expect(burnCurve(reading, now)).toEqual(curve);
  expect(windowView(reading, now)).toEqual({
    state: "forecast", forecast: forecast(reading.window, now), curve,
  });
  for (const tokens of [null, 0, Infinity, NaN]) {
    const buckets = tokens === null ? [] : [{ tMs: now - hour, tokens }];
    expect(burnCurve({ ...entry, buckets }, now)).toEqual([
      { tMs: start, percent: 0 }, { tMs: now, percent: 60 },
    ]);
  }
});

test("stale curves and rates stop at capture, or disappear without a capture", () => {
  const stale = { ...entry, stale: true };
  const capture = now - hour;
  expect(windowView({ ...stale, capturedAt: iso(capture) }, now)).toEqual({
    state: "stale",
    forecast: { ...forecast(limit, capture), crossesAtMs: null },
    curve: [
      { tMs: start, percent: 0 }, { tMs: start + hour, percent: 20 },
      { tMs: capture, percent: 60 },
    ],
  });
  expect(windowView({ ...stale, capturedAt: null }, now)).toMatchObject({
    state: "percent-only", curve: [], forecast: { crossesAtMs: null },
  });
});

test("default front ranks by projection, usage, then input order", () => {
  const view = (projectedPercentAtReset: number | null, usedPercent: number) =>
    ({ forecast: { projectedPercentAtReset }, usedPercent });
  expect(defaultFront([])).toBe(-1);
  expect(defaultFront([view(null, 80), view(0, 0)])).toBe(1);
  expect(defaultFront([view(70, 60), view(80, 20), view(80, 30), view(80, 30)])).toBe(2);
  expect(defaultFront([view(null, 30), view(null, 40)])).toBe(1);
});

test("headline uses the selected reading and formatted crossing", () => {
  const view = { ...windowView(entry, now), label: entry.label, usedPercent: 60, crossing: "14:00" };
  expect(headline([], -1)).toEqual({ figure: "", caption: "" });
  expect(headline([view], 0)).toEqual({
    figure: "60%", caption: "Claude 5hr runs out at 14:00, before it resets.",
  });
  const low = { ...view, usedPercent: 30, forecast: forecast({ ...limit, usedPercent: 30 }, now) };
  expect(headline([view, low], 1)).toEqual({
    figure: "30%", caption: "Claude 5hr lands at 50% by reset.",
  });
});

test("plain store headlines cover every state and cap figures at four characters", () => {
  expect(PulsePanel({ quotaWindows: [] })).toMatchObject({ figure: "", caption: "" });
  for (const [change, stale, figure, caption] of [
    [{}, false, "60%", "runs out at 14:00"],
    [{ usedPercent: 1234 }, false, "1K%", "runs out"],
    [{}, true, "?", "Stale"],
    [{ resetAt: iso(now) }, true, "?", "Window has reset."],
    [{ usedPercent: null }, false, "?", "No usage figure"],
    [{ resetAt: null }, true, "?", "No reset time"],
    [{ resetAt: null }, false, "60%", "No reset time"],
  ] as const) {
    const panel = PulsePanel({ nowTick: now, quotaWindows: [
      { ...entry, stale, window: { ...limit, ...change } },
    ] });
    expect(panel.figure).toBe(figure);
    expect(panel.figure.length).toBeLessThanOrEqual(4);
    expect(panel.caption).toContain(caption);
  }
});

test("panel bindings are safe before the store starts", () => {
  const store = createStore({
    now: () => now, storage: { getItem: () => null }, matchMedia: () => ({ matches: false }),
  });
  expect(store.stats).toBeNull();
  const panel = PulsePanel(store);
  expect(() => Object.values(panel)).not.toThrow();
  expect(panel.figure).toBe("");
  expect(panel.caption).toBe("");
  expect(panel.frontIndex).toBe(-1);
  expect(panel.liveRows).toEqual([]);
});

test("picked window follows its id through reorder and falls back when removed", () => {
  const weekly = { ...entry, id: "claude-week", window: { ...limit, usedPercent: 30 } };
  const codex = { ...weekly, id: "codex-week" };
  const store = { nowTick: now, quotaWindows: [entry, weekly, codex] };
  const panel = PulsePanel(store);
  expect(panel.frontIndex).toBe(0);
  panel.setFront(1);
  store.quotaWindows = [weekly, codex, entry];
  expect(panel.front.id).toBe(weekly.id);
  expect(panel.frontIndex).toBe(0);
  store.quotaWindows = [codex, entry];
  expect(panel.frontIndex).toBe(defaultFront(panel.views));
  expect(panel.front.id).toBe(entry.id);
});

test("chart stops at the crossing and preserves the full reset estimate", () => {
  const window = { ...limit, usedPercent: 75 };
  const panel = PulsePanel({ nowTick: now, quotaWindows: [{ ...entry, window }] });
  const { chart, projected, crossing } = panel.front;
  expect(projected).toBe("125%");
  expect(crossing).toBe("13:00");
  expect(chart.end.y).toBeLessThan(chart.last.y);
  expect(chart.end.x).toBeGreaterThan(chart.last.x);
  expect(chart.end.tip).toContain("100%");
  expect(chart.end.tip).toStartWith("Forecast");
  expect(chart.last.tip).toStartWith("Latest");
  expect(chart.points[0].tip).toStartWith("Start");
  panel.step(entry.id, chart, { key: "End", preventDefault() {} });
  expect(chart.points[panel.pointIndex(entry.id, chart)]).toBe(chart.end);
  expect(chart.continuation).toStartWith("M");
  expect(chart.fill).toEndWith("Z");
  const stale = PulsePanel({ nowTick: now, quotaWindows: [
    { ...entry, window, stale: true, capturedAt: iso(now - hour) },
  ] }).front;
  expect(stale.chart.last.x).toBeLessThan(chart.last.x);
  expect(stale.chart.continuation).toStartWith("M");
  expect(stale.chart.end.x).toBeGreaterThan(stale.chart.last.x);
  expect(stale.chart.end.tip).toStartWith("Last forecast");
  expect(stale.chart.end.tip).toContain("100%");
  expect(panel.pointIndex(entry.id, stale.chart)).toBe(stale.chart.points.length - 1);
  expect(stale.age).toBe("1h ago");
});

test("a projection at or past the limit is over, stale or not", () => {
  for (const [usedPercent, stale, over] of [
    [75, false, true],
    [75, true, true],
    [60, false, true],
    [30, false, false],
    [30, true, false],
    [null, false, false],
  ] as const) {
    const panel = PulsePanel({
      nowTick: now,
      quotaWindows: [{ ...entry, stale, window: { ...limit, usedPercent } }],
    });
    expect(panel.front.over).toBe(over);
  }
  const expired = PulsePanel({
    nowTick: reset,
    quotaWindows: [
      { ...entry, stale: true, window: { ...limit, usedPercent: 75 } },
    ],
  });
  expect(expired.front.over).toBe(false);
});

test("Pulse compares all windows and never treats missing or expired data as unused", () => {
  const windows = [
    { ...entry, window: { ...limit, usedPercent: 99.5 } },
    { ...entry, id: "claude-week", window: { ...limit, usedPercent: 100 } },
    { ...entry, id: "codex-week", window: { ...limit, usedPercent: null } },
  ];
  const panel = PulsePanel({ nowTick: now, quotaWindows: windows });
  const [partial, full, unknown] = panel.views;
  expect(partial).toMatchObject({ used: "99.5%", left: "0.5%", fill: "99.5%", full: false });
  expect(full).toMatchObject({ left: "0%", fill: "100%", full: true, selected: true });
  expect(unknown).toMatchObject({ hasUsage: false, left: "n/a", full: false });
  panel.setFront(0);
  expect(panel.views.map((v: { selected: boolean }) => v.selected)).toEqual([true, false, false]);
  const expired = PulsePanel({ nowTick: reset, quotaWindows: windows }).views[1];
  expect(expired).toMatchObject({ hasUsage: false, full: false, left: "n/a", remainingLabel: "" });
});

test("a projected crossing on a later day includes the date", () => {
  const window = { ...limit, durationMs: 7 * 24 * hour, resetAt: iso(now + 5 * 24 * hour), usedPercent: 50 };
  const panel = PulsePanel({ nowTick: now, quotaWindows: [{ ...entry, window }] });
  expect(panel.front.crossing).toBe("1/12 12:00");
  expect(panel.front.resetLabel).toBe("1/15 12:00");
});

test("today splits cost and tokens by the hosts used today, only across all hosts", () => {
  const store = createStore({
    now: () => now,
    storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
  });
  const panel = PulsePanel(store);
  expect(panel.todayHosts).toEqual([]);
  store.hosts = [
    { id: "r", name: "Remote", local: false },
    { id: "idle", name: "Idle", local: false },
    { id: "l", name: "Local", local: true },
  ];
  store.stats = {
    dailyByHost: {
      "2026-01-10": { r: { a: 2 }, l: { a: 5, b: 1 } },
      "2026-01-09": { idle: { a: 9 } },
    },
    dailyTokensByHost: {
      "2026-01-10": { r: { a: 300 }, l: { a: 300, b: 100 } },
      "2026-01-09": { idle: { a: 900 } },
    },
  };
  expect(panel.todayHosts).toEqual([
    {
      id: "l",
      name: "Local",
      color: "var(--s1)",
      cost: "$6.00",
      tokens: "400",
      share: 75,
    },
    {
      id: "r",
      name: "Remote",
      color: "var(--s2)",
      cost: "$2.00",
      tokens: "300",
      share: 25,
    },
  ]);
  store.hostKey = "r";
  expect(panel.todayHosts).toEqual([]);
});

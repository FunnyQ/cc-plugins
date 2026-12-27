import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { burnRate, forecast, burnCurve, windowView } = await import(
  modules + "derive-pulse.js"
);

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

test("the burn rate covers the last hour of one provider against its typical hour", () => {
  const half = now + hour / 2;
  const at = (hoursAgo: number, tokens: number, model = "claude:a") => ({
    timestampMs: now - hoursAgo * hour,
    tokensByModel: { [model]: tokens },
  });
  const usage = [
    at(5, 100),
    at(4, 100),
    at(1, 60),
    at(0, 170),
    at(0, 9, "codex:b"),
  ];
  expect(burnRate(usage, "claude", half)).toEqual({
    tokensPerHour: 200,
    level: 2,
  });
  expect(burnRate(usage, "codex", half)).toEqual({
    tokensPerHour: 9,
    level: 1,
  });
  expect(burnRate([at(24 * 8, 50)], "claude", half)).toEqual({
    tokensPerHour: 0,
    level: 0,
  });
});

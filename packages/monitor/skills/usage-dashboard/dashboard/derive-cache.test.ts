import { expect, test } from "bun:test";

const modules = "./dist/modules/";
const { sumUsage, hitRate, hitRateSeries, savings, composition, headline } =
  await import(modules + "derive-cache.js");
const { CachePanel } = await import(modules + "panel-cache.js");
const { createStore } = await import(modules + "store.js");
const { formatFigure } = await import(modules + "format.js");

const empty = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
const usage = { inputTokens: 10, outputTokens: 10, cacheReadTokens: 70, cacheCreationTokens: 10 };

test("usage totals agree across model and time rows, ignoring invalid counts", () => {
  const a = { inputTokens: 10, outputTokens: NaN, cacheReadTokens: 30 };
  const b = { inputTokens: Infinity, outputTokens: 10, cacheReadTokens: 40, cacheCreationTokens: 10 };
  expect(sumUsage([])).toEqual(empty);
  expect(sumUsage([a, b])).toEqual(usage);
  expect(sumUsage([{ usageByModel: { a, b } }, { usageByModel: {} }])).toEqual(usage);
});

test("hit rate excludes writes and output, with gaps distinct from zero hits", () => {
  expect(hitRate(empty)).toBe(0);
  expect(hitRate({ ...usage, inputTokens: 250, cacheReadTokens: 750 })).toBe(0.75);
  expect(hitRate({ inputTokens: NaN, cacheReadTokens: 1 })).toBe(1);
  const rows = [
    { time: 3, usageByModel: { a: usage } },
    { time: 1, usageByModel: { a: { outputTokens: 8 } } },
    { time: 2, usageByModel: { a: { inputTokens: 6 } } },
  ];
  expect(hitRateSeries(rows, (row: { time: number }) => row.time)).toEqual([
    { tMs: 3, rate: 0.875, inputTokens: 10, cacheReadTokens: 70 },
    { tMs: 1, rate: null, inputTokens: 0, cacheReadTokens: 0 },
    { tMs: 2, rate: 0, inputTokens: 6, cacheReadTokens: 0 },
  ]);
});

test("savings use server dollars, breaking ties by reads and retaining unpriced reads", () => {
  expect(savings([])).toEqual({ totalUSD: 0, rows: [] });
  const rows = [
    { model: "a", cacheReadTokens: 5, inputTokens: 5 },
    { model: "b", cacheReadTokens: 9, cacheSavingsUSD: null },
    { model: "c", cacheReadTokens: 6, cacheSavingsUSD: Infinity },
    { model: "d", cacheReadTokens: 7, cacheSavingsUSD: NaN },
    { model: "e", cacheReadTokens: 1, cacheSavingsUSD: 1.125 },
    { model: "f", cacheReadTokens: 2, cacheSavingsUSD: 1.125 },
    { model: "g", cacheReadTokens: 0 },
  ];
  const saved = savings(rows);
  expect(saved.totalUSD).toBe(2.25);
  expect(saved.rows.map((r: { model: string }) => r.model)).toEqual(["f", "e", "b", "d", "c", "a"]);
  expect(saved.rows.at(-1)).toEqual({ model: "a", savedUSD: 0, cacheReadTokens: 5, hitRate: 0.5 });
});

test("composition keeps four ordered parts even without tokens", () => {
  expect(composition(usage)).toEqual([
    { key: "cacheRead", label: "Cache read", tokens: 70, share: 0.7 },
    { key: "cacheCreation", label: "Cache write", tokens: 10, share: 0.1 },
    { key: "input", label: "Input", tokens: 10, share: 0.1 },
    { key: "output", label: "Output", tokens: 10, share: 0.1 },
  ]);
  expect(composition(empty).map((p: { share: number }) => p.share)).toEqual([0, 0, 0, 0]);
});

test("headline uses the formatted amount and hides without input", () => {
  expect(headline(empty, "$0.00", formatFigure)).toEqual({ figure: "", caption: "" });
  expect(headline({ ...usage, inputTokens: 0 }, "$2.25", formatFigure)).toEqual({
    figure: "100%",
    caption: "100% of input came from cache, saving $2.25.",
  });
});

test("all bindings are safe before the first response", () => {
  const fakeDeps = { now: () => 0, storage: { getItem: () => null }, matchMedia: () => ({ matches: false }) };
  const store = createStore(fakeDeps);
  const panel = CachePanel(store);
  expect(store.stats).toBeNull();
  expect(panel.figure).toBe("");
  expect(panel.caption).toBe("");
  expect(panel.rows).toEqual([]);
  expect(panel.usage).toEqual(empty);
  expect(panel.rate.points).toEqual([]);
  expect(panel.saved.totalText).toBe("$0.00");
  expect(panel.parts).toHaveLength(4);
});

test("chart switches time sources and breaks the path at missing rates", () => {
  const fromMs = +new Date(2026, 0, 1);
  const store = {
    window: { isHourly: true, fromMs, toMs: fromMs + 86400000 },
    hourly: [usage, usage, empty, usage, usage].map((a, i) => ({
      timestampMs: fromMs + i * 3600000, usageByModel: { a },
    })),
    daily: [{ date: "2026-01-01", usageByModel: { a: { cacheReadTokens: 3 } } }],
    byModel: [{ model: "claude:a", ...usage, cacheSavingsUSD: 2.25 }],
    modelColor: (key: string) => "color of " + key,
    seriesColor: (slot: number) => "var(--s" + slot + ")",
  };
  const panel = CachePanel(store);
  expect(panel.rate.paths).toHaveLength(2);
  expect(panel.rate.points[1].tMs).toBe(fromMs + 3600000);
  expect(panel.saved.rows[0]).toMatchObject({ label: "Claude · a", color: "color of claude:a", savedText: "$2.25" });
  store.window.isHourly = false;
  expect(panel.rate.points[0].tMs).toBe(fromMs);
  expect(panel.figure).toBe("100%");
});

test("inspect a time bucket, pin it and return to weighted period totals", () => {
  const fromMs = +new Date(2026, 0, 1);
  const hourly = [usage, empty, { inputTokens: 20 }].map((row, i) => ({
    timestampMs: fromMs + i * 3600000, ...row,
  }));
  const panel = CachePanel({ window: { isHourly: true, fromMs, toMs: fromMs + 10800000 }, hourly });
  const chart = panel.rate;
  expect(panel.selection(chart).rateText).toBe("70.00%");
  panel.preview = fromMs;
  panel.toggle(chart);
  expect(panel.selection(chart).usage).toEqual(usage);
  panel.preview = hourly[1].timestampMs;
  expect(panel.selection(chart).rateText).toBe("—");
  expect(panel.selection(chart).usage).toEqual(empty);
  panel.preview = null;
  expect(panel.selection(chart).rateText).toBe("87.50%");
  panel.step(chart, { key: "End", preventDefault() {} });
  expect(panel.selection(chart).rateText).toBe("0.00%");
  panel.step(chart, { key: "Escape" });
  expect(panel.selection(chart)).toBe(chart.total);
});

test("auto fits close rates, full scale starts at zero and ranking preserves totals", () => {
  const byModel = [
    { model: "a", cacheSavingsUSD: 3, cacheReadTokens: 99, inputTokens: 1 },
    { model: "b", cacheSavingsUSD: 1, cacheReadTokens: 198, inputTokens: 2 },
  ];
  const panel = CachePanel({
    window: { isHourly: false }, daily: [{ date: "2026-01-01", usageByModel: { ...byModel } }],
    byModel, modelColor: () => "", seriesColor: () => "",
  });
  expect(panel.rate.ticks.at(-1).label).toBe("95%");
  panel.fullScale = true;
  expect(panel.rate.ticks.at(-1).label).toBe("0%");
  expect(panel.saved.rows[0].share).toBe(75);
  panel.sortKey = "cacheReadTokens";
  expect(panel.saved.rows[0].model).toBe("b");
  expect(panel.saved.totalUSD).toBe(4);
});

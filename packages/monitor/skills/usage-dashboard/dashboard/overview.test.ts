import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { OverviewPanel } = await import(modules + "panel-overview.js");
const { createStore } = await import(modules + "store.js");
const { CachePanel } = await import(modules + "panel-cache.js");
const { SpendPanel } = await import(modules + "panel-spend.js");

const model = "claude:test";
function bucket(date: string, inputTokens: number, cacheReadTokens: number, costUSD: number) {
  const usage = { inputTokens, cacheReadTokens, costUSD, cacheSavingsUSD: cacheReadTokens / 10 };
  return { date, tokens: inputTokens + cacheReadTokens, costUSD, usageByModel: { [model]: usage } };
}
function sample() {
  const daily = [bucket("2026-01-01", 1, 9, 1), bucket("2026-01-02", 0, 0, 0),
    bucket("2026-01-03", 49, 41, 4)];
  const byModel = [{ model, inputTokens: 50, cacheReadTokens: 50, costUSD: 5, cacheSavingsUSD: 5 }];
  return {
    daily,
    byModel,
    window: { isHourly: false, label: "3d" },
    previous: {
      daily: [bucket("2025-12-31", 6, 4, 2)],
      byModel: [],
      summary: { cost: 2, tokens: 10 },
    },
    seriesColor: () => "var(--s1)",
    slotOf: () => 1,
    modelColor: () => "",
  };
}

test("overview accepts an empty store before startup", () => {
  const panel = OverviewPanel(createStore({
    now: () => 0, storage: { getItem: () => null }, matchMedia: () => ({ matches: false }),
  }));
  expect(panel.plot.hasData).toBe(false);
  expect(panel.models).toEqual([]);
  expect(panel.plot.metrics[2].value).toBe("—");
});

test("KPIs agree with the individual panels and weight cache hits by input", () => {
  const store = sample();
  const panel = OverviewPanel(store);
  const spend = SpendPanel(store);
  const cache = CachePanel(store);
  const { metrics, total } = panel.plot;
  expect(total.cost).toBe(spend.summary.costUSD);
  expect(total.tokens).toBe(spend.summary.tokens);
  expect(total.saved).toBe(cache.saved.totalUSD);
  expect(total.usage).toEqual(cache.usage);
  expect(metrics[2]).toMatchObject({ value: "50%", change: "↑ 10 pp" });
  expect(metrics[0].change).toBe("↑ 150%");
  expect(panel.models[0]).toMatchObject({ rate: "50%", cost: "$5.00", saved: "$5.00", tokens: "100" });
  panel.choose("rate");
  expect(panel.plot.paths).toHaveLength(2);
  expect(panel.plot.points[1].y).toBeNull();
});

test("hour inspection keeps a pin across metric changes and restores period totals on Escape", () => {
  const store = sample();
  const hourly = store.daily.map((r, i) => ({ ...r, timestampMs: +new Date(2026, 0, 1, i) }));
  const panel = OverviewPanel({ ...store, hourly, window: { isHourly: true }, previous: null });
  panel.pinned = hourly[2]!.timestampMs;
  panel.hover = hourly[0]!.timestampMs;
  expect(panel.select(panel.plot).value).toBe("$1.00");
  panel.choose("saved");
  expect(panel.select(panel.plot).value).toBe("$4.10");
  panel.step(panel.plot, { key: "Escape", preventDefault() {}, stopPropagation() {} });
  expect(panel.select(panel.plot).key).toBeNull();
  expect(panel.plot.prior).toEqual([]);
});

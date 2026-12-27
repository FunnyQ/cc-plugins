import { expect, test } from "bun:test";

const modules = "./dist/modules/";
const { sumUsage, hitRate, savings, composition } = await import(
  modules + "derive-cache.js"
);

const empty = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
const usage = { inputTokens: 10, outputTokens: 10, cacheReadTokens: 70, cacheCreationTokens: 10 };

test("usage totals agree across model and time rows, ignoring invalid counts", () => {
  const a = { inputTokens: 10, outputTokens: NaN, cacheReadTokens: 30 };
  const b = { inputTokens: Infinity, outputTokens: 10, cacheReadTokens: 40, cacheCreationTokens: 10 };
  expect(sumUsage([])).toEqual(empty);
  expect(sumUsage([a, b])).toEqual(usage);
  expect(sumUsage([{ usageByModel: { a, b } }, { usageByModel: {} }])).toEqual(usage);
});

test("hit rate excludes writes and output", () => {
  expect(hitRate(empty)).toBe(0);
  expect(hitRate({ ...usage, inputTokens: 250, cacheReadTokens: 750 })).toBe(0.75);
  expect(hitRate({ inputTokens: NaN, cacheReadTokens: 1 })).toBe(1);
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

import { expect, test } from "bun:test";

const path: string = "./dist/modules/derive-today.js";
const { todayPace } = await import(path);

const now = +new Date(2026, 0, 10, 14, 30);
const at = (day: number, hour: number, costUSD: number) => ({
  timestampMs: +new Date(2026, 0, day, hour),
  costUSD,
});

test("usual spend averages the previous seven days, idle days included", () => {
  const pace = todayPace([at(9, 10, 7), at(8, 10, 7), at(1, 10, 99)], now);
  expect(pace.hours[10].usual).toBe(2);
  expect(pace.usualDay).toBe(2);
});

test("the current hour counts only for the part that has passed", () => {
  const pace = todayPace([at(9, 14, 70), at(9, 20, 70), at(10, 14, 6)], now);
  expect(pace.usualByNow).toBeCloseTo(5);
  expect(pace.usualDay).toBeCloseTo(20);
  expect(pace.hours[14]).toMatchObject({
    cost: 6,
    isNow: true,
    isAhead: false,
  });
  expect(pace.hours[15].isAhead).toBe(true);
});

test("no history reports no baseline instead of zero dollars", () => {
  expect(todayPace([at(10, 9, 3)], now).usualByNow).toBeNull();
});

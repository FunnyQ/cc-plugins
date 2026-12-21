import { expect, test } from "bun:test";

const scales: string = "./dist/modules/chart-scale.js";
const paths: string = "./dist/modules/chart-path.js";
const axis: string = "./dist/modules/chart-axis.js";
const { linear, log10, time, band, quantize } = await import(scales);
const { line, area, stack } = await import(paths);
const { niceTicks } = await import(axis);

test("chart modules expose only the panel primitives", async () => {
  expect(Object.keys(await import(scales)).sort()).toEqual(["band", "linear", "log10", "quantize", "time"]);
  expect(Object.keys(await import(paths)).sort()).toEqual(["area", "line", "stack"]);
  expect(Object.keys(await import(axis)).sort()).toEqual(["niceTicks"]);
});

test("linear interpolates, extrapolates and inverts", () => {
  const scale = linear([0, 100], [0, 200]);
  expect(scale(50)).toBe(100);
  expect(linear([0, 100], [200, 0])(25)).toBe(150);
  expect(scale(150)).toBe(300);
  expect(scale(NaN)).toBe(0);
  expect(scale.invert(100)).toBe(50);
  expect(scale.ticks(5)).toEqual([0, 20, 40, 60, 80, 100]);
  const flat = linear([5, 5], [0, 200]);
  expect(flat(5)).toBe(0);
  expect(flat(12)).toBe(0);
  expect(flat.invert(80)).toBe(5);
});

test("log10 floors costs and ticks only at powers of ten", () => {
  const scale = log10([0.01, 100], [300, 0], 0.01);
  for (const value of [0.01, 0, -5, NaN, Infinity]) expect(scale(value)).toBe(300);
  expect(scale(1)).toBe(150);
  expect(scale(100)).toBe(0);
  expect(scale(1000)).toBeCloseTo(-75);
  expect(log10([0, 100], [300, 0], 0.01)(0.001)).toBe(300);
  expect(log10([2, 100], [300, 0], 0.01)(1)).toBe(300);
  expect(log10([0, 1], [300, 0], 2)(10)).toBe(300);
  const ticks = scale.ticks();
  expect(ticks).toHaveLength(5);
  [0.01, 0.1, 1, 10, 100].forEach((value, i) => expect(ticks[i]).toBeCloseTo(value));
});

test("time thins local midnights starting at the first boundary", () => {
  const days = Array.from({ length: 8 }, (_, i) => new Date(2026, 0, 5 + i, 0, 0).getTime());
  const scale = time([days[0], days[7]], [0, 70]);
  expect(scale.ticks(8)).toEqual(days);
  expect(scale.ticks(4)).toEqual([days[0], days[2], days[4], days[6]]);
  expect(scale.ticks(0)).toEqual([]);
  expect(time([days[1], days[0]], [0, 70]).ticks(4)).toEqual([]);
  expect(time([days[0], days[0]], [0, 70]).ticks(4)).toEqual([]);
  expect(time([], [0, 70]).ticks(4)).toEqual([]);
});

test("time returns increasing whole local hours and thins after enumeration", () => {
  const start = new Date(2026, 0, 5, 9, 30).getTime();
  const end = new Date(2026, 0, 5, 15, 30).getTime();
  const scale = time([start, end], [0, 60]);
  expect(scale((start + end) / 2)).toBe(30);
  const hours = [10, 11, 12, 13, 14, 15].map(h => new Date(2026, 0, 5, h).getTime());
  const ticks: number[] = scale.ticks(10);
  expect(ticks).toEqual(hours);
  expect(scale.ticks(3)).toEqual([hours[0], hours[2], hours[4]]);
  for (const [i, ms] of ticks.entries()) {
    const date = new Date(ms);
    expect([date.getMinutes(), date.getSeconds(), date.getMilliseconds()]).toEqual([0, 0, 0]);
    if (i) {
      expect(ms).toBeGreaterThan(ticks[i - 1]);
      expect(ms - ticks[i - 1]).toBe(3_600_000);
    }
  }
});

test("time includes repeated hours and realigns after fractional offset changes", () => {
  for (const [month, day] of [[3, 5], [9, 4], [10, 1]]) {
    const start = new Date(2026, month, day).getTime();
    const end = new Date(2026, month, day, 6).getTime();
    const expected = [];
    for (let ms = start; ms <= end; ms += 60_000) {
      if (new Date(ms).getMinutes() === 0) expected.push(ms);
    }
    expect(time([start, end], [0, 1]).ticks(10)).toEqual(expected);
  }
});

test("band centers padded categories", () => {
  const scale = band(["a", "b", "c", "d"], [0, 400], 0.2);
  expect(scale.bandwidth).toBe(80);
  expect(scale("a")).toBe(10);
  expect(scale("c")).toBe(210);
  expect(band(["a", "b"], [0, 100], 0)("b")).toBe(50);
  expect(band(["a"], [0, 100], 0)("z")).toBeUndefined();
  expect(band([], [0, 100], 0.2).bandwidth).toBe(0);
});

test("quantize reserves -1 for absent levels and caps the ramp", () => {
  for (const level of [0, -1, NaN, Infinity]) expect(quantize(level, 6)).toBe(-1);
  expect(quantize(0.01, 6)).toBe(0);
  expect(quantize(0.5, 6)).toBe(3);
  expect(quantize(1, 6)).toBe(5);
  expect(quantize(1.7, 6)).toBe(5);
});

test("line joins finite points with compact coordinates", () => {
  expect(line([{ x: 0, y: 10 }, { x: 5, y: 2.5 }, { x: 10, y: 0 }])).toBe("M0,10L5,2.5L10,0");
  expect(line([{ x: 0, y: 1 }, { x: 5, y: NaN }, { x: 10, y: 3 }])).toBe("M0,1L10,3");
  expect(line([{ x: 1 / 3, y: 2 }])).toBe("M0.33,2");
  expect(line([{ x: Infinity, y: 2 }])).toBe("");
  expect(line([])).toBe("");
});

test("area closes at the first and last finite x coordinates", () => {
  expect(area([{ x: 0, y: 10 }, { x: 10, y: 4 }], 20)).toBe("M0,10L10,4L10,20L0,20Z");
  const gap = { x: 4, y: NaN };
  expect(area([gap, { x: 1 / 3, y: 2 }, gap, { x: 2 / 3, y: 3 }, gap], 4 / 3))
    .toBe("M0.33,2L0.67,3L0.67,1.33L0.33,1.33Z");
  expect(area([gap], 20)).toBe("");
  expect(area([], 20)).toBe("");
});

test("stack accumulates nonnegative finite values in key order per row", () => {
  expect(stack([{ a: 1, b: 2 }, { a: 3 }, { a: -4, b: NaN }], ["a", "b"])).toEqual({
    a: [{ y0: 0, y1: 1 }, { y0: 0, y1: 3 }, { y0: 0, y1: 0 }],
    b: [{ y0: 1, y1: 3 }, { y0: 3, y1: 3 }, { y0: 0, y1: 0 }],
  });
  expect(stack([], ["a"])).toEqual({ a: [] });
});

test("niceTicks selects readable steps and preserves decimal endpoints", () => {
  expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
  expect(niceTicks(0, 87, 4)).toEqual([0, 20, 40, 60, 80]);
  const unit = niceTicks(0, 1, 5);
  const tenths = niceTicks(0, 0.3, 3);
  expect(unit).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  expect(tenths).toEqual([0, 0.1, 0.2, 0.3]);
  for (const tick of [...unit, ...tenths]) expect(Number(tick.toFixed(2))).toBe(tick);
  expect(niceTicks(0.1, 0.3, 2)).toEqual([0.1, 0.2, 0.3]);
  expect(niceTicks(3, 47, 5)).toEqual([10, 20, 30, 40]);
  expect(niceTicks(-50, 50, 4)).toEqual([-40, -20, 0, 20, 40]);
  expect(niceTicks(7, 7, 5)).toEqual([7]);
  expect(niceTicks(0, 100, 0)).toEqual([]);
  expect(niceTicks(1, 0, 5)).toEqual([]);
  expect(niceTicks(NaN, 1, 5)).toEqual([]);
  expect(niceTicks(0, Infinity, 5)).toEqual([]);
  expect(niceTicks(0, 1, Infinity)).toEqual([]);
});

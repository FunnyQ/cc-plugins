import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { heatmap, calendar, headline } = await import(modules + "derive-rhythm.js");
const { RhythmPanel } = await import(modules + "panel-rhythm.js");
const { createStore } = await import(modules + "store.js");
const now = +new Date(2026, 11, 21, 0, 5);

function matrix() {
  return Array.from({ length: 7 }, () => Array(24).fill(0));
}

test("heatmap starts Monday and scales every hour against the same peak", () => {
  const counts = matrix();
  counts[2][14] = 8;
  counts[0][9] = 4;
  const heat = heatmap(counts);
  expect(heat.max).toBe(8);
  expect(heat.total).toBe(12);
  expect(heat.rows).toHaveLength(7);
  for (const row of heat.rows) expect(row.cells).toHaveLength(24);
  expect(heat.rows[0].day).toBe("Mon");
  expect(heat.rows[1].cells[14]).toEqual({
    day: "Tue", hour: 14, count: 8, level: 1, q: 5,
  });
  expect(heat.rows[6].cells[9]).toMatchObject({ day: "Sun", count: 4, level: 0.5 });
  expect(headline(heat)).toEqual({
    figure: "14h", caption: "Busiest around 14:00 on Tuesdays.",
  });
});

test("zero counts retain the grid while unavailable detail removes it", () => {
  const zero = heatmap(matrix());
  for (const row of zero.rows) {
    for (const cell of row.cells) {
      expect(cell).toMatchObject({ count: 0, level: 0, q: -1 });
    }
  }
  expect(heatmap(null)).toEqual({ rows: [], max: 0, total: 0 });
  for (const heat of [zero, heatmap(null)]) {
    expect(headline(heat)).toEqual({ figure: "", caption: "" });
  }
});

test("short and absent rows are padded with zeros", () => {
  const heat = heatmap([[3], [1, 2]]);
  expect(heat.total).toBe(6);
  expect(heat.rows[0].cells[23].count).toBe(0);
  expect(heat.rows[1].cells[0].q).toBe(-1);
});

test("headline takes the earliest tied hourly sum and the single peak weekday", () => {
  const counts = matrix();
  counts[3][18] = 7;
  counts[1][8] = 5;
  counts[0][8] = 3;
  counts[4][6] = 4;
  counts[5][6] = 4;
  expect(headline(heatmap(counts))).toEqual({
    figure: "06h", caption: "Peak hour 06:00. Busiest slot Wednesday 18:00.",
  });
});

test("calendar covers 26 Monday weeks and labels weeks containing a month start", () => {
  const view = calendar({}, [], now);
  expect(view.max).toBe(0);
  expect(view.weeks).toHaveLength(26);
  for (const week of view.weeks) expect(week.cells).toHaveLength(7);
  expect(view.weeks[0].cells[0].date).toBe("2026-06-29");
  expect(view.weeks[25].cells[0]).toMatchObject({
    date: "2026-12-21", future: false, level: 0, q: -1,
  });
  expect(view.weeks[25].cells[6].date).toBe("2026-12-27");
  expect(view.monthLabels).toEqual([
    { week: 0, label: "Jul" }, { week: 4, label: "Aug" },
    { week: 9, label: "Sep" }, { week: 13, label: "Oct" },
    { week: 17, label: "Nov" }, { week: 22, label: "Dec" },
  ]);
});

test("calendar prefers messages, sums hours for absent days and excludes future counts", () => {
  const view = calendar(
    { "2026-12-19": [8], "2026-12-20": [1, 2], "2026-12-21": [9] },
    [
      { date: "2026-12-19" },
      { date: "2026-12-21", messages: 6 },
      { date: "2026-12-22", messages: 99 },
    ],
    now,
  );
  expect(view.max).toBe(6);
  expect(view.weeks[24].cells[5].count).toBe(0);
  expect(view.weeks[24].cells[6]).toMatchObject({ count: 3, level: 0.5 });
  expect(view.weeks[25].cells[0]).toMatchObject({ count: 6, q: 5 });
  expect(view.weeks[25].cells[1]).toMatchObject({
    future: true, count: 0, level: 0, q: -1,
  });
});

test("cold store bindings and tooltips are safe before start", () => {
  const fakeDeps = {
    now: () => now,
    storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
  };
  const store = createStore(fakeDeps);
  const panel = RhythmPanel(store);
  expect(store.stats).toBeNull();
  expect(panel.figure).toBe("");
  expect(panel.caption).toBe("");
  expect(panel.heat.rows).toEqual([]);
  expect(panel.heatNote).toBe(
    "This host shares no hourly detail. Update monitor on it.",
  );
  expect(panel.cellTip({ day: "Tue", hour: 14, count: 8 })).toBe(
    "Tue 14:00 · 8 interactions",
  );
  const days = panel.weeks.weeks[25].cells;
  expect(panel.dayTip(days[0])).toBe("2026-12-21 · 0 interactions");
  expect(panel.dayTip(days[1])).toBe("");
});

test("provider note only appears for available daily or all-history data", () => {
  const store = { heatmapMatrix: matrix(), providerKey: "claude", rangeKey: "7d" };
  const panel = RhythmPanel(store);
  expect(panel.heatNote).toBe("all providers");
  store.rangeKey = "24h";
  expect(panel.heatNote).toBe("");
});

test("late Sunday stays in the Monday week across New Year", () => {
  const sunday = +new Date(2027, 0, 3, 23, 59);
  const view = calendar({}, [], sunday);
  const last = view.weeks[25];
  expect(last.key).toBe("2026-12-28");
  expect(last.cells[6]).toMatchObject({ date: "2027-01-03", future: false });
  expect(view.monthLabels.at(-1)).toEqual({ week: 25, label: "Jan" });
});

test("the calendar counts interactions, falling back to messages", () => {
  const view = calendar(
    {},
    [
      { date: "2026-12-20", messages: 6, interactions: 7 },
      { date: "2026-12-19", messages: 4 },
    ],
    now,
  );
  const cells = view.weeks.flatMap((week: any) => week.cells);
  expect(cells.find((cell: any) => cell.date === "2026-12-20").count).toBe(7);
  expect(cells.find((cell: any) => cell.date === "2026-12-19").count).toBe(4);
});

test("hour profile switches from a range sum to the inspected weekday and restores a pin", () => {
  const counts = matrix();
  counts[1][8] = 10;
  counts[2][8] = 9;
  counts[2][9] = 15;
  const panel = RhythmPanel({ heatmapMatrix: counts, rangeKey: "7d" });
  const heat = panel.heat;
  expect(panel.hourView(heat)).toMatchObject({ label: "Peak · 08:00", count: 19, total: 34 });
  panel.shiftHour(heat, 1);
  expect(panel.hourView(heat).label).toBe("Mon 09:00");
  panel.pinHour(8);
  panel.hoverHour = 33;
  expect(panel.hourView(heat)).toMatchObject({ label: "Tue 09:00", count: 15, total: 24 });
  panel.hoverHour = null;
  expect(panel.hourView(heat)).toMatchObject({ label: "Mon 08:00", total: 10 });
  panel.shiftHour(heat, -1);
  expect(panel.hourView(heat).count).toBe(0);
  panel.move({ key: "Escape" }, false);
  expect(panel.hourView(heat).count).toBe(19);
});

test("day profile follows the selected week without stepping into future dates", () => {
  const panel = RhythmPanel({ nowTick: now, stats: { activityDays: [
    { date: "2026-12-19", interactions: 4 }, { date: "2026-12-20", interactions: 3 },
    { date: "2026-12-21", interactions: 1 }, { date: "2026-12-22", interactions: 10 },
  ] } });
  const calendar = panel.weeks;
  expect(panel.dayView(calendar)).toMatchObject({ date: "2026-12-21", total: 1, last: true });
  panel.shiftDate(calendar, 1);
  expect(panel.pinnedDate).toBeNull();
  panel.shiftDate(calendar, -1);
  expect(panel.dayView(calendar)).toMatchObject({ date: "2026-12-20", count: 3, total: 7 });
  panel.hoverDate = "2026-12-19";
  expect(panel.dayView(calendar).count).toBe(4);
  panel.move({ key: "Escape" }, true);
  expect(panel.dayView(calendar).last).toBe(true);
});

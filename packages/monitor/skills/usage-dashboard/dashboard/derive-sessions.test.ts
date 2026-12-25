import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { FLOOR_USD, INITIAL_VISIBLE, PAGE_SIZE, points, sortLedger, costLabel, headline } =
  await import(modules + "derive-sessions.js");
const { SessionsPanel } = await import(modules + "panel-sessions.js");
const { createStore } = await import(modules + "store.js");

function row(timestampMs: number, costUSD: number | null, tokens = 100) {
  return {
    id: "claude:" + timestampMs,
    timestampMs,
    model: "claude:m" + timestampMs,
    projectName: "project" + timestampMs,
    costBasis: costUSD === null ? "unavailable" : "usage",
    costUSD,
    tokens,
    toolCalls: 0,
    interactions: 1,
  };
}

test("only finite prices plot, with zero below the minimum positive price", () => {
  expect(FLOOR_USD).toBe(0.01);
  expect(points([], FLOOR_USD)).toEqual([]);
  const zero = row(1, 0);
  const small = { ...row(3, 0.004), toolCalls: 16 };
  const marks = points([zero, row(2, null), small, row(4, NaN), row(5, Infinity)], FLOOR_USD);
  expect(marks).toHaveLength(2);
  expect(marks[0]).toMatchObject({ floor: true, y: 0, r: 3, tMs: 1 });
  expect(marks[0].row).toBe(zero);
  expect(marks[1]).toMatchObject({
    id: small.id, model: small.model, toolCalls: 16, costUSD: 0.004,
    floor: false, y: 0.01, r: 3 + 4 / 2.2,
  });
});

test("descending sorts break ties by newest and leave the ledger intact", () => {
  const a = row(1, 2, 20);
  const b = row(2, 0, 30);
  const c = row(3, 2, 20);
  const d = row(4, null, 10);
  const rows = Object.freeze([a, b, c, d]);
  expect(sortLedger(rows, "date")).toEqual([d, c, b, a]);
  expect(sortLedger(rows, "unknown")).toEqual([d, c, b, a]);
  expect(sortLedger(rows, "cost")).toEqual([c, a, b, d]);
  expect(sortLedger(rows, "tokens")).toEqual([b, c, a, d]);
  expect(sortLedger([], "date")).toEqual([]);
});

test("cost labels distinguish recorded, estimated and missing usage", () => {
  expect(costLabel(row(1, 2))).toBe("$2.00");
  expect(costLabel({ ...row(1, 2), costBasis: "thread_tokens" })).toBe("~$2.00");
  expect(costLabel({ ...row(1, 2), costBasis: "unavailable" })).toBe("n/a");
  expect(costLabel({ ...row(1, null), costBasis: "usage" })).toBe("n/a");
});

test("headline counts all sessions and identifies the costliest priced project", () => {
  expect(headline([])).toEqual({ figure: "", caption: "" });
  expect(headline([row(1, null), row(2, 3), row(3, 0)])).toEqual({
    figure: "3",
    caption: "3 sessions; the costliest was $3.00 in project2.",
  });
  expect(headline(Array(12345).fill(row(1, null))).figure.length).toBeLessThanOrEqual(4);
});

test("scatter colours every point by its model, with all-time bounds and an independent floor", () => {
  const ledger = [row(1, 0), row(2, 0.003), row(3, 1), row(4, 10), row(5, 2), row(6, null)];
  const opened: typeof ledger = [];
  const panel = SessionsPanel({
    ledger,
    ledgerAvailable: true,
    hostKey: "all",
    rangeKey: "all",
    hosts: [],
    hostsWithoutLedger: ["mac"],
    ledgerHostNames: () => "",
    window: { fromMs: 0, toMs: 10, label: "All time", isHourly: false },
    modelColor: (key: string) => "color of " + key,
    canOpenLedgerRow: (item: (typeof ledger)[number]) => item === ledger[0],
    openLedgerInCockpit: (item: (typeof ledger)[number]) => opened.push(item),
  });
  const chart = panel.chart;
  expect(chart.points.map((p: { fill: string }) => p.fill)).toEqual(
    ledger.slice(0, 5).map((item) => "color of " + item.model),
  );
  expect(chart.points[0].cx).toBe(chart.left);
  expect(chart.points[4].cx).toBe(chart.right);
  expect(chart.points[0].cy).toBe(chart.floorY);
  expect(chart.floorY - chart.points[1].cy).toBe(14);
  expect(chart.points[0].open).toBe(true);
  expect(chart.points[1].open).toBe(false);
  expect(panel.legend).toHaveLength(5);
  expect(panel.scopeLabel).toBe("without mac");
  expect(INITIAL_VISIBLE).toBe(5);
  expect(PAGE_SIZE).toBe(50);
  expect(panel.rows).toHaveLength(5);
  expect(panel.hiddenCount).toBe(1);
  panel.showMore();
  expect(panel.visibleCount).toBe(55);
  expect(panel.hasMore).toBe(false);
  expect(panel.hiddenCount).toBe(0);
  panel.setSort("cost");
  expect(panel.visibleCount).toBe(5);
  expect(panel.rows[0].id).toBe(ledger[3].id);
  panel.open(ledger[0]);
  expect(opened).toEqual([ledger[0]]);
});

test("hidden sessions bindings are safe before the first response", () => {
  const fakeDeps = {
    now: () => 0,
    storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
  };
  const store = createStore(fakeDeps);
  expect(store.stats).toBeNull();
  const panel = SessionsPanel(store);
  expect([
    panel.figure,
    panel.caption,
    panel.available,
    panel.scopeLabel,
  ]).toEqual(["", "", false, ""]);
  expect(panel.chart.points).toEqual([]);
  expect(panel.legend).toEqual([]);
  expect(panel.rows).toEqual([]);
  expect(panel.hasMore).toBe(false);
  expect(panel.hiddenCount).toBe(0);
});

test("preview overrides a pin temporarily, including sessions without a recorded cost", () => {
  const ledger = [row(1, 20), row(2, 4), row(3, null)];
  const opened: string[] = [];
  const panel = SessionsPanel({
    ledger,
    ledgerHostNames: () => "",
    window: { fromMs: 0, toMs: 5 },
    modelColor: () => "",
    canOpenLedgerRow: (r: { id: string }) => r.id === ledger[1].id,
    openLedgerInCockpit: (r: { id: string }) => opened.push(r.id),
  });
  const chart = panel.chart;
  expect(panel.selection(chart)[0].title).toBe("Highest cost");
  expect(panel.marker(chart)[0].id).toBe(ledger[0].id);
  panel.toggle(ledger[1].id);
  expect(panel.selection(chart)[0].title).toBe("Pinned session");
  panel.open(panel.selection(chart)[0]);
  panel.preview = ledger[2].id;
  expect(panel.marker(chart)).toEqual([]);
  expect(panel.selection(chart)[0].cost).toBe("n/a");
  panel.open(panel.selection(chart)[0]);
  expect(opened).toEqual([ledger[1].id]);
  panel.preview = null;
  expect(panel.marker(chart)[0].id).toBe(ledger[1].id);
  panel.toggle(ledger[1].id);
  expect(panel.selection(chart)[0].id).toBe(ledger[0].id);
});

test("search, tools order and paging apply to the same matches", () => {
  const ledger = Array.from({ length: 60 }, (_, i) => ({ ...row(i, i), toolCalls: 60 - i }));
  const panel = SessionsPanel({
    ledger,
    canOpenLedgerRow: () => false,
    ledgerHostNames: (item: (typeof ledger)[number]) =>
      item === ledger[8] ? "mac" : "here",
  });
  panel.setSort("tools");
  expect(panel.rows[0].id).toBe(ledger[0].id);
  expect(panel.nextCount).toBe(50);
  panel.showMore();
  expect(panel.nextCount).toBe(5);
  panel.search(" PROJECT5 ");
  expect(panel.matches).toHaveLength(11);
  expect(panel.rows).toHaveLength(5);
  expect(panel.hiddenCount).toBe(6);
  panel.search("claude:m27");
  expect(panel.matches).toEqual([ledger[27]]);
  panel.search("claude:31");
  expect(panel.matches).toEqual([ledger[31]]);
  panel.search("mac");
  expect(panel.matches).toEqual([ledger[8]]);
  panel.search("absent");
  expect(panel.rows).toEqual([]);
  expect(panel.hasMore).toBe(false);
});

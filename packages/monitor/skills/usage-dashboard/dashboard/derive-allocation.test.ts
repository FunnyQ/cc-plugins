import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { matrix, modelTable, projectDetail, headline } = await import(
  modules + "derive-allocation.js"
);
const { AllocationPanel } = await import(modules + "panel-allocation.js");
const { createStore } = await import(modules + "store.js");

function model(model: string, costUSD: number) {
  return {
    model, costUSD, provider: "claude", isExternal: false,
    inputTokens: 1, outputTokens: 2, cacheReadTokens: 4,
    cacheCreationTokens: 8, reasoningTokens: 16, cacheSavingsUSD: 0,
  };
}

function project(name: string, ...models: ReturnType<typeof model>[]) {
  return {
    name, path: "/p/" + name, models, providers: {},
    costUSD: models.reduce((sum, row) => sum + row.costUSD, 0),
    tokens: 31 * models.length, messageCount: 2,
    firstSeen: "2026-01-01", lastSeen: "2026-01-02", lastSeenMs: 0,
  };
}

const a = project("a", model("m1", 6), model("m9", 1));
const b = project("b", model("m2", 3));

test("matrix folds both dimensions and conserves model spend", () => {
  const keys = Array.from({ length: 9 }, (_, i) => "m" + i);
  const projects = Array.from({ length: 23 }, (_, i) =>
    project(String(i), ...keys.map((key, j) => model(key, i + j + 1))),
  );
  const { rows, cols, cells } = matrix(projects, keys.slice(0, 6), 10);
  expect(rows).toHaveLength(11);
  expect(rows.at(-1)).toMatchObject({ key: "other", label: "13 more" });
  expect(cols).toHaveLength(7);
  expect(cols.at(-1)).toEqual({ key: "other", label: "3 more" });
  expect(cells).toHaveLength(77);
  const sum = (items: { costUSD: number }[]) =>
    items.reduce((total, item) => total + item.costUSD, 0);
  expect(sum(cells)).toBe(sum(projects));
  expect(sum(rows)).toBe(sum(projects));
});

test("matrix uses active slots in order and normalizes against total and peak", () => {
  const { cells, cols } = matrix(
    [a, b, project("c", model("m1", 2))], ["m2", "m3", "m1"], 2,
  );
  expect(cols.map(({ key }: { key: string }) => key)).toEqual(["m2", "m1", "other"]);
  expect(cells).toContainEqual({ row: a.path, col: "m1", costUSD: 6, share: 0.5, level: 1 });
  expect(cells).toContainEqual({ row: "other", col: "m1", costUSD: 2, share: 2 / 12, level: 2 / 6 });
  expect(cells).toHaveLength(9);
});

test("empty, zero and unfurled matrices have no spurious folds", () => {
  expect(matrix([], [], 10)).toEqual({ rows: [], cols: [], cells: [] });
  const zero = project("z", model("m2", 0));
  expect(matrix([zero], ["m2"], 10)).toEqual({
    rows: [{ key: zero.path, label: "z", costUSD: 0 }], cols: [], cells: [],
  });
  const grid = matrix([zero, b], ["m2"], 10);
  expect(grid.rows).toHaveLength(2);
  expect(grid.cols).toHaveLength(1);
  expect(grid.cells[0]).toMatchObject({ costUSD: 0, level: 0, share: 0 });
});

test("model table counts all tokens and preserves external status", () => {
  const rows = modelTable([model("x", 1), { ...model("y", 3), isExternal: true }]);
  expect(rows[0]).toMatchObject({
    model: "y", tokens: 31, provider: "claude", isExternal: true, share: 0.75,
  });
  expect(rows[0].share + rows[1].share).toBe(1);
  expect(modelTable([model("x", 0)])[0].share).toBe(0);
});

test("detail orders both splits by cost and uses project totals", () => {
  const data = {
    ...a, costUSD: 10, models: [...a.models].reverse(),
    providers: {
      codex: { costUSD: 2, sessions: 1, tokens: 10 },
      claude: { costUSD: 5, sessions: 2, tokens: 20 },
    },
  };
  const detail = projectDetail(data);
  expect(detail.providers[0]).toEqual({
    provider: "claude", label: "Claude", costUSD: 5, sessions: 2, tokens: 20, share: 0.5,
  });
  expect(detail.models[0]).toMatchObject({ model: "m1", share: 0.6 });
  expect(projectDetail({ ...data, costUSD: 0 }).providers[0].share).toBe(0);
  expect(projectDetail(null)).toBeNull();
});

test("headline names the cost leader and fits the figure", () => {
  expect(headline([])).toEqual({ figure: "", caption: "" });
  expect(headline([b, a])).toEqual({ figure: "2", caption: "a took 70% of all spend." });
  expect(headline(Array(12345).fill(a)).figure.length).toBeLessThanOrEqual(4);
});

test("all bindings are safe before the first response", () => {
  const fakeDeps = {
    now: () => 0, storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }), location: { hash: "" }, document: {},
  };
  const store = createStore(fakeDeps);
  expect(store.stats).toBeNull();
  const panel = AllocationPanel(store);
  expect([panel.figure, panel.caption, panel.matrix, panel.modelRows,
    panel.effectivePath, panel.detail, panel.pricingNote, panel.fallbackModels])
    .toEqual(["", "", { rows: [], cols: [], cells: [] }, [], null, null,
      "Bundled default prices", []]);
});

test("matrix tips keep their model labels when a provider removes columns", () => {
  const store = { allProjects: [a, b], modelSlots: new Map([["m1", 1], ["m2", 2]]) };
  const panel = AllocationPanel(store);
  const before = panel.matrix;
  store.allProjects = [b];
  const after = panel.matrix;

  expect(after.cols).toHaveLength(1);
  expect(after.cells[0].tip).toStartWith("b · Claude · m2 · ");
  expect(before.cells[1].tip).toStartWith("a · Claude · m2 · ");
  expect(before.cells[2].tip).toStartWith("a · 1 more · ");
});

test("selection survives provider changes and folded row clicks", () => {
  const store = { allProjects: [a, b] };
  const panel = AllocationPanel(store);
  panel.pick("/p/b");
  panel.pick("other");
  for (const [projects, selected] of [
    [[a, b], b], [[a], a], [[a, b], b], [[], null],
  ] as const) {
    store.allProjects = [...projects];
    expect(panel.effectivePath).toBe(selected?.path ?? null);
    expect(panel.detail).toEqual(projectDetail(selected));
    expect(panel.pickedPath).toBe(b.path);
  }
});

test("pricing includes overrides and fallback models", () => {
  const panel = AllocationPanel({ stats: { pricingMeta: {
    openRouter: { used: true }, userOverride: { loaded: true },
    models: { fallbackModels: ["m1"] },
  } } });
  expect(panel.pricingNote).toBe("OpenRouter prices + your overrides");
  expect(panel.fallbackModels).toEqual(["m1"]);
});

test("ranking a model promotes projects before folding and keeps row shares separate", () => {
  const peers = Array.from({ length: 10 }, (_, i) => project("peer-" + i, model("m1", 12)));
  const specialist = project("specialist", model("m2", 3), model("m9", 1));
  const panel = AllocationPanel({
    allProjects: [...peers, specialist], modelSlots: new Map([["m1", 1], ["m2", 2]]),
  });
  expect(panel.matrix.rows.at(-1).key).toBe("other");
  panel.rank("m2");
  const grid = panel.matrix;
  expect(grid.rows[0]).toMatchObject({ key: specialist.path, costUSD: 4, rankedCost: 3 });
  expect(grid.cells[1]).toMatchObject({ fraction: 0.75, share: 3 / 124 });
  expect(grid.cells[1].tip).toContain("75% of row");
  panel.rank("other");
  expect(panel.matrix.rows[0].rankedCost).toBe(1);
  panel.rank("other");
  expect(panel.matrix.rows[0].key).toBe(peers[0].path);
});

test("search scopes project detail without losing a previous selection", () => {
  const panel = AllocationPanel({ allProjects: [a, b], modelSlots: new Map() });
  panel.pick(b.path);
  panel.query = " /P/A ";
  expect(panel.detail.path).toBe(a.path);
  expect(panel.matrix.rows).toHaveLength(1);
  panel.query = "absent";
  expect(panel.detail).toBeNull();
  expect(panel.matrix.cells).toEqual([]);
  panel.query = "";
  expect(panel.detail.path).toBe(b.path);
});

test("token ordering preserves cost shares", () => {
  const panel = AllocationPanel({ byModel: [model("first", 3), { ...model("second", 1), inputTokens: 99 }] });
  expect(panel.modelRows[0].model).toBe("first");
  panel.sortBy = "tokens";
  expect(panel.modelRows[0]).toMatchObject({ model: "second", share: 0.25 });
});

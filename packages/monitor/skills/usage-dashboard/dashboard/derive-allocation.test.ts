import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { projectBars, modelTable, projectDetail, headline } = await import(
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

test("headline names the project that took the most", () => {
  expect(headline([])).toEqual({ figure: "", caption: "" });
  expect(headline([b, a])).toEqual({
    figure: "70%",
    caption: "of all spend went to a, the largest of 2 projects.",
  });
  expect(headline([b]).caption).toBe(
    "of all spend went to b, the only project.",
  );
});

test("all bindings are safe before the first response", () => {
  const fakeDeps = {
    now: () => 0, storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }), location: { hash: "" }, document: {},
  };
  const store = createStore(fakeDeps);
  expect(store.stats).toBeNull();
  const panel = AllocationPanel(store);
  expect([
    panel.figure,
    panel.caption,
    panel.view.rows,
    panel.modelRows,
    panel.pricingNote,
    panel.fallbackModels,
  ]).toEqual(["", "", [], [], "Bundled default prices", []]);
});

test("pricing includes overrides and fallback models", () => {
  const panel = AllocationPanel({ stats: { pricingMeta: {
    openRouter: { used: true }, userOverride: { loaded: true },
    models: { fallbackModels: ["m1"] },
  } } });
  expect(panel.pricingNote).toBe("OpenRouter prices + your overrides");
  expect(panel.fallbackModels).toEqual(["m1"]);
});

test("token ordering preserves cost shares", () => {
  const panel = AllocationPanel({
    byModel: [model("first", 3), { ...model("second", 1), inputTokens: 99 }],
  });
  expect(panel.modelRows[0].model).toBe("first");
  panel.sortBy = "tokens";
  expect(panel.modelRows[0]).toMatchObject({ model: "second", share: 0.25 });
});

const all = { model: null, relative: false, limit: 10 };
const widths = (row: any) =>
  row.parts.map((part: any) => [part.key, part.width]);

test("bars scale to the largest project and keep one model order", () => {
  const { rows, hidden } = projectBars([a, b], [a, b], all);
  expect(rows.map((row: any) => [row.name, row.costUSD, row.share])).toEqual([
    ["a", 7, 0.7],
    ["b", 3, 0.3],
  ]);
  expect(widths(rows[0])).toEqual([
    ["m1", (6 / 7) * 100],
    ["m9", (1 / 7) * 100],
  ]);
  expect(widths(rows[1])).toEqual([["m2", (3 / 7) * 100]]);
  expect(hidden).toBeNull();
  expect(
    widths(projectBars([a, b], [a, b], { ...all, relative: true }).rows[1]),
  ).toEqual([["m2", 100]]);
});

test("models past the first six fold into one part and stay selectable", () => {
  const many = project(
    "many",
    ...[9, 8, 7, 6, 5, 4, 3, 2].map((cost, i) => model("m" + i, cost)),
  );
  const { rows, models, rest } = projectBars([many], [many], all);
  expect(models).toHaveLength(6);
  expect(rest.map((m: any) => m.key)).toEqual(["m6", "m7"]);
  expect(rows[0].parts.at(-1)).toMatchObject({
    key: "other",
    label: "2 more",
    costUSD: 5,
  });
});

test("one model ranks every project before the list is cut", () => {
  const peers = Array.from({ length: 10 }, (_, i) => project("peer-" + i, model("m1", 12)));
  const specialist = project("specialist", model("m2", 3), model("m9", 1));
  const projects = [...peers, specialist];
  expect(projectBars(projects, projects, all).hidden).toEqual({
    count: 1,
    costUSD: 4,
  });
  const { rows, hidden } = projectBars(projects, projects, {
    ...all,
    model: "m2",
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ name: "specialist", costUSD: 3, share: 1 });
  expect(widths(rows[0])).toEqual([["m2", 100]]);
  expect(hidden).toBeNull();
  const relative = projectBars(projects, projects, {
    ...all,
    model: "m2",
    relative: true,
  });
  expect(widths(relative.rows[0])).toEqual([["m2", 75]]);
});

test("projects without spend draw no parts", () => {
  const zero = project("z", model("m2", 0));
  const { rows, models } = projectBars([zero], [zero], all);
  expect(rows[0]).toMatchObject({ costUSD: 0, share: 0, parts: [] });
  expect(models).toEqual([]);
});

test("a search narrows the rows and keeps shares of all spend", () => {
  const panel = AllocationPanel({ allProjects: [a, b] });
  panel.query = " /P/B ";
  expect(panel.view.rows).toHaveLength(1);
  expect(panel.view.rows[0]).toMatchObject({ name: "b", share: 0.3 });
  panel.query = "absent";
  expect(panel.view.rows).toEqual([]);
});

test("a project opens in place, and a model a provider lacks is ignored", () => {
  const store = { allProjects: [a, b] };
  const panel = AllocationPanel(store);
  expect(panel.view.rows.every((row: any) => row.detail === null)).toBe(true);
  panel.pick(b.path);
  expect(panel.view.rows[1].detail).toEqual({
    ...projectDetail(b),
    folded: null,
  });
  panel.pick(b.path);
  expect(panel.view.rows[1].detail).toBeNull();
  panel.only("m1");
  expect(panel.view.rows.map((row: any) => row.name)).toEqual(["a"]);
  store.allProjects = [b];
  expect(panel.view.rows.map((row: any) => row.name)).toEqual(["b"]);
  expect(panel.view.model).toBeNull();
});

test("an opened project lists twelve models and sums the rest", () => {
  const many = project(
    "many",
    ...Array.from({ length: 14 }, (_, i) => model("m" + i, 20 - i)),
  );
  const panel = AllocationPanel({ allProjects: [many] });
  panel.pick(many.path);
  const { detail } = panel.view.rows[0];
  expect(detail.models).toHaveLength(12);
  expect(detail.folded).toEqual({ count: 2, costUSD: 15 });
});

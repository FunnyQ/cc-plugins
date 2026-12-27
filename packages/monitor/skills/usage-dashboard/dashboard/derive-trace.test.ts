import { expect, test } from "bun:test";

const path: string = "./dist/modules/derive-trace.js";
const { facet, projectKey, select, traceEntries } = await import(path);

const names: Record<string, string> = { a: "desk", b: "mac" };
const nameOf = (id: string) => names[id] ?? id;
const row = (id: string, change: object) => ({
  id,
  provider: "claude",
  model: "claude:big",
  projectPath: "/home/q/app",
  projectName: "app",
  timestampMs: 5,
  costUSD: 3,
  hosts: ["a"],
  ...change,
});
const ledger = [
  row("1", {
    usageByModel: {
      "claude:big": { costUSD: 2 },
      "claude:small": { costUSD: 1 },
    },
  }),
  row("2", { projectPath: "/Users/q/app", hosts: ["b"], costUSD: 4 }),
  row("3", {
    projectPath: "/home/q/site",
    projectName: "site",
    model: "codex:gpt",
    hosts: ["a", "b"],
    timestampMs: 50,
    costUSD: null,
  }),
];
const entries = traceEntries(ledger, nameOf);
const none = { project: null, model: null, machine: null, query: "" };
const rows = (dimension: string, filters: object) =>
  facet(entries, dimension, { ...none, ...filters }).map((item: any) => [
    item.label,
    item.cost,
    item.total,
  ]);

test("a project keeps one key across home directories", () => {
  expect(projectKey("/home/q/app")).toBe("~/app");
  expect(projectKey("/Users/q/app")).toBe("~/app");
  expect(projectKey("/srv/app")).toBe("/srv/app");
  expect(rows("project", {})).toEqual([
    ["app", 7, 7],
    ["site", 0, 0],
  ]);
});

test("a filter narrows the other dimensions and leaves its own open", () => {
  const filters = { machine: "mac" };
  expect(rows("project", filters)).toEqual([
    ["app", 4, 7],
    ["site", 0, 0],
  ]);
  expect(rows("machine", filters).slice(0, 2)).toEqual([
    ["mac", 4, 4],
    ["desk", 3, 3],
  ]);
});

test("a model filter counts only that model's part of a session", () => {
  expect(rows("machine", { model: "claude:small" })[0]).toEqual(["desk", 1, 3]);
  const picked = select(entries, { ...none, model: "claude:small" });
  expect(picked.rows.map((item: any) => item.id)).toEqual(["1"]);
  expect(picked.cost).toBe(1);
});

test("a session on two machines is one entry with both names", () => {
  expect(rows("machine", {}).at(-1)).toEqual(["desk + mac", 0, 0]);
});

test("search reads project, path, model, session ID and machine", () => {
  for (const query of ["SITE", "gpt", "3", "desk + mac"])
    expect(
      select(entries, { ...none, query }).rows.map((r: any) => r.id),
    ).toEqual(["3"]);
});

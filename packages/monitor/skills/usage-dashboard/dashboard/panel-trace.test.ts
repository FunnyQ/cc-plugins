import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { TracePanel } = await import(modules + "panel-trace.js");
const { createStore } = await import(modules + "store.js");

const hour = 3600000;
const session = (id: string, change: object) => ({
  id,
  provider: "claude",
  model: "claude:a",
  projectPath: "/srv/app",
  projectName: "app",
  timestampMs: 5 * hour,
  costUSD: 3,
  hosts: ["h"],
  ...change,
});

function sample(): any {
  return {
    nowTick: 0,
    hostKey: "all",
    providerKey: "all",
    rangeKey: "7d",
    rangeOffset: 0,
    stats: {},
    hosts: [{ id: "h", name: "desk" }],
    window: { fromMs: 0, toMs: 100 * hour, label: "7d", isHourly: false },
    ledger: [
      session("1", {}),
      session("2", {
        projectPath: "/srv/site",
        projectName: "site",
        timestampMs: 50 * hour,
        costUSD: 4,
      }),
    ],
    modelColor: () => "",
  };
}

test("every binding is safe before the first response", () => {
  const panel = TracePanel(
    createStore({
      now: () => 0,
      storage: { getItem: () => null },
      matchMedia: () => ({ matches: false }),
    }),
  );
  expect(() => ({ ...panel })).not.toThrow();
  expect(panel.ledger).toEqual([]);
});

test("a project pick narrows the sessions, shows as a chip and toggles off", () => {
  const panel = TracePanel(sample());
  expect(panel.caption).toBe("$7.00 across 2 sessions.");
  panel.toggle("project", "/srv/site");
  expect(panel.ledger.map((row: any) => row.id)).toEqual(["2"]);
  expect(panel.caption).toBe("$4.00 across 1 session.");
  const [chip] = panel.chips;
  panel.drop(chip.key);
  expect(panel.ledger).toHaveLength(2);
});

test("a period from Spend lasts until the range or a filter it was picked in changes", () => {
  const store = sample();
  const panel = TracePanel(store);
  panel.setPeriod({ fromMs: 0, toMs: 24 * hour, label: "Mon" });
  expect(panel.ledger.map((row: any) => row.id)).toEqual(["1"]);
  expect(panel.window.label).toBe("Mon");
  store.rangeKey = "30d";
  expect(panel.ledger).toHaveLength(2);
  expect(panel.window.label).toBe("7d");
});

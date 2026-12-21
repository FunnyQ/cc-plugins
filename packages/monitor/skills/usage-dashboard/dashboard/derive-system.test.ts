import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const {
  headline, healthCounts, healthStatus, hostState, hostSyncLabel, hostTitle,
  isHostStale, pricingBasis,
} = await import(modules + "derive-system.js");
const { SystemPanel } = await import(modules + "panel-system.js");
const { createStore } = await import(modules + "store.js");

const minute = 60_000;
const remote = { id: "r", name: "Remote", local: false, lastSuccessMs: 0, error: null };
const local = { ...remote, id: "l", name: "Local", local: true, lastSuccessMs: null };

test("only remotes with no sync or more than 15 minutes of lag are stale", () => {
  expect(isHostStale(remote, 15 * minute)).toBe(false);
  expect(isHostStale(remote, 15 * minute + 1)).toBe(true);
  const never = { ...remote, lastSuccessMs: null };
  expect(isHostStale(never, 0)).toBe(true);
  expect(isHostStale(local, 0)).toBe(false);
  expect(isHostStale({ ...never, id: "unattributed:old" }, 0)).toBe(false);
  expect(hostState(never, 0)).toBe("stale");
  expect(hostSyncLabel(never, 0)).toBe("Never synced");
  expect(hostTitle(never, 0)).toBe("Never synced");
});

test("sync ages use whole units and tolerate clock skew", () => {
  for (const [ms, age] of [
    [-minute, "just now"], [minute - 1, "just now"], [minute, "1 min ago"],
    [16 * minute, "16 min ago"], [60 * minute - 1, "59 min ago"],
    [60 * minute, "1 h ago"], [1440 * minute - 1, "23 h ago"],
    [1440 * minute, "1 d ago"], [3000 * minute, "2 d ago"],
  ] as const) {
    expect(hostSyncLabel(remote, ms)).toBe("Synced " + age);
    expect(hostTitle(remote, ms)).toBe("Synced " + age);
  }
});

test("errors take precedence over stale sync and stay complete in titles", () => {
  const error = "x".repeat(40);
  const failed = { ...remote, error: error + "!" };
  expect(hostSyncLabel({ ...remote, error }, 0)).toBe(error);
  expect(hostSyncLabel(failed, 0)).toBe("x".repeat(39) + "…");
  expect(hostTitle(failed, 0)).toBe(failed.error);
  expect(hostState(failed, 16 * minute)).toBe("error");
  expect(hostTitle({ ...remote, error: "" }, 0)).toBe("Synced just now");
  const here = { ...local, error };
  expect(hostSyncLabel(here, 0)).toBe("This machine");
  expect(hostState(here, 0)).toBe("ok");
  expect(hostTitle(here, 0)).toBe(error);
});

test("health recognizes only the four source statuses", () => {
  for (const status of ["ok", "missing", "empty", "unreadable"])
    expect(healthStatus({ status })).toBe(status);
  for (const status of ["", "OK", "other", null, undefined])
    expect(healthStatus({ status })).toBe("unknown");
});

test("counts stay ordered and zero-fill absent keys", () => {
  const labels = ["Claude transcripts", "Codex session files", "Codex thread rows",
    "OpenCode sessions", "OpenCode messages", "OpenCode DB sessions", "OpenCode DB messages"];
  expect(healthCounts({})).toEqual(labels.map(label => ({ label, value: 0 })));
  expect(healthCounts({
    openCodeMessageRows: 7, openCodeSessionRows: 6, openCodeMessageFiles: 5,
    openCodeSessionFiles: 4, codexThreadRows: 3, codexSessionFiles: 2, claudeTranscriptFiles: 1,
  })).toEqual(labels.map((label, i) => ({ label, value: i + 1 })));
});

const unavailable = {
  label: "estimate basis unavailable", state: "priced", rows: [], fallbackModels: [], warning: null,
};
const pricing = {
  openRouter: { used: false }, userOverride: { loaded: false, error: null },
  models: { default: 2, fallback: 0, fallbackModels: [] },
};

test("pricing combines the live and override flags independently", () => {
  expect(pricingBasis(undefined)).toEqual(unavailable);
  expect(pricingBasis(null)).toEqual(unavailable);
  expect(pricingBasis(pricing)).toEqual({
    label: "defaults only", state: "priced", warning: null, fallbackModels: [],
    rows: [
      { label: "OpenRouter", value: "defaults" }, { label: "Override", value: "none" },
      { label: "Default pricing", value: "2 models" }, { label: "Fallback pricing", value: "0 models" },
    ],
  });
  const live = { ...pricing, openRouter: { used: true } };
  const userOverride = { loaded: true, error: "partial" };
  expect(pricingBasis(live).label).toBe("live + defaults");
  expect(pricingBasis({ ...pricing, userOverride }).label).toBe("defaults only + override");
  expect(pricingBasis({
    ...live, userOverride, models: { default: 2, fallback: 1, fallbackModels: ["x"] },
  })).toEqual({
    label: "live + defaults + override", state: "fallback", warning: "Override warning: partial",
    fallbackModels: ["x"], rows: [
      { label: "OpenRouter", value: "used" }, { label: "Override", value: "loaded" },
      { label: "Default pricing", value: "2 models" }, { label: "Fallback pricing", value: "1 models" },
    ],
  });
});

test("headline counts troubled hosts unless the rollup is newer", () => {
  expect(headline([], undefined, 0)).toEqual({ figure: "OK", caption: "Every source answered." });
  for (const n of [0, 3, 12, 10000]) {
    const hosts = [local, ...Array(n).fill(remote)];
    const result = headline(hosts, null, 16 * minute);
    expect(result.figure.length).toBeLessThanOrEqual(4);
    if (n < 10000) expect(result.figure).toBe(n ? String(n) : "OK");
    if (n) expect(result.caption).toBe(`${n} of ${n + 1} hosts need a look.`);
  }
  expect(headline([remote], { rollupSchemaNewer: {} }, 16 * minute)).toEqual({
    figure: "!", caption: "Rollup database is newer than this build.",
  });
});

test("hidden panel is safe before start, on older servers and during host switches", () => {
  const fakeDeps = {
    now: () => 0, storage: { getItem: () => null }, matchMedia: () => ({ matches: false }),
  };
  const store = createStore(fakeDeps);
  const panel = SystemPanel(store);
  function checkEmpty() {
    expect(panel.figure).toBe("OK");
    expect(panel.caption).toBe("Every source answered.");
    expect(panel.hosts).toEqual([]);
    expect(panel.sources).toEqual([]);
    expect(panel.counts).toEqual(healthCounts({}));
    expect(panel.pricing).toEqual(unavailable);
    expect(panel.rollupNewer).toBe(false);
  }
  expect(store.stats).toBeNull();
  checkEmpty();
  store.stats = {};
  checkEmpty();
  const source = { name: "DB", path: "/db", status: "other", modifiedAt: null, note: null };
  store.stats = {
    hosts: Object.freeze([remote, local]), pricingMeta: pricing,
    dataHealth: { sources: [source], counts: { codexThreadRows: 8 } },
  };
  store.hostKey = remote.id;
  expect(panel.rollupNewer).toBe(false);
  expect(panel.hosts).toEqual([
    { id: "l", name: "Local", label: "This machine", title: "This machine", state: "ok", picked: false },
    { id: "r", name: "Remote", label: "Synced just now", title: "Synced just now", state: "ok", picked: true },
  ]);
  expect(panel.sources).toEqual([{ ...source, status: "unknown" }]);
  expect(panel.counts[2].value).toBe(8);
  expect(panel.pricing).toEqual(pricingBasis(pricing));
  store.nowTick = 16 * minute;
  expect(panel.figure).toBe("1");
  expect(panel.hosts[1].state).toBe("stale");
  store.stats.dataHealth.rollupSchemaNewer = {};
  expect(panel.rollupNewer).toBe(true);
  expect(panel.figure).toBe("!");
  store.stats = null;
  checkEmpty();
});

test("the board figure is the plain count of hosts needing a look", () => {
  const stale = Array.from({ length: 12 }, (_, i) => ({
    ...remote,
    id: "r" + i,
    lastSuccessMs: null,
  }));
  expect(headline(stale, null, 0).figure).toBe("12");
});

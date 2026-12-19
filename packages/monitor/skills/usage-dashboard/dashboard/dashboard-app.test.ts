import { beforeEach, expect, test } from "bun:test";

type Stub = Record<string, any>;
const g = globalThis as Stub;
let intervals: Array<() => void> = [];
let opened: unknown[][] = [];

beforeEach(() => {
  intervals = [];
  opened = [];
  g.window = {
    setInterval: (fn: () => void) => intervals.push(fn),
    clearInterval: () => {},
    open: (...args: unknown[]) => opened.push(args),
  };
  g.document = { hidden: false };
  g.localStorage = { getItem: () => null, setItem: () => {} };
});

const appModule: string = "./dist/modules/dashboard-app.js";
const { App } = await import(appModule);

test("the live clock skips the 1Hz re-render while the tab is hidden or has no rows", () => {
  const app = App();
  app.nowTick = 1;
  app.startLiveClock();
  const tick = intervals[0]!;

  app.liveSessions = [];
  tick();
  expect(app.nowTick).toBe(1);

  app.liveSessions = [{ id: "s" }];
  g.document.hidden = true;
  tick();
  expect(app.nowTick).toBe(1);

  g.document.hidden = false;
  tick();
  expect(app.nowTick).not.toBe(1);
});

test("daily rows without costUSD (a stale server) get a token-proportional share of the total cost", () => {
  const app = App();
  app.stats = {
    daily: [{ tokens: 100 }, { tokens: 300 }],
    summary: { estimatedCostUSD: 8 },
  };
  expect(app.summarizeDaily([{ tokens: 100 }]).cost).toBe(2);
});

test("opening a live row does nothing while the cockpit daemon is down, so no dead tab opens", () => {
  const app = App();
  const session = { id: "s", provider: "claude", cwd: "/x" };
  app.cockpitUp = false;
  app.openInCockpit(session);
  expect(opened).toHaveLength(0);

  app.cockpitUp = true;
  app.cockpitPort = 5999;
  app.openInCockpit(session);
  expect(String(opened[0]![0])).toStartWith("http://localhost:5999/?");
});

test("ring arcs are the clamped percent, since the template's r=15.9155 circle has circumference 100", () => {
  const app = App();
  const view = app.usageLimitWindowView("fiveHour", {
    usedPercent: 140,
    elapsedPercent: 33.333,
  });
  expect(view.usedArc).toBe(100);
  expect(view.elapsedArc).toBe(33.33);
});

test("deltaClass emits .compare-block plus the one state modifier the stylesheets select on", async () => {
  const app = App();
  const css = (
    await Promise.all(
      [...new Bun.Glob("styles/*.css").scanSync(`${import.meta.dir}/dist`)].map(
        (f) => Bun.file(`${import.meta.dir}/dist/${f}`).text(),
      ),
    )
  ).join("\n");
  expect(css).toContain(".hero-band .compare-block");
  for (const state of ["increase", "decrease", "neutral", "unavailable"]) {
    const on = Object.entries(
      app.deltaClass.call({ summaryDeltas: { cost: { state } } }, "cost"),
    )
      .filter(([, v]) => v)
      .map(([k]) => k);
    expect(on).toEqual(["compare-block", `compare-block--${state}`]);
    expect(css).toContain(`.compare-block--${state}`);
  }
});

test("the data-health panel shows the newer-rollup alert only when the payload carries rollupSchemaNewer", async () => {
  const app = App();
  app.stats = { dataHealth: { sources: [], counts: {} } };
  expect(app.dataHealthAlert).toBeNull();

  app.stats = {
    dataHealth: {
      sources: [],
      counts: {},
      rollupSchemaNewer: { database: 5, build: 4 },
    },
  };
  expect(app.dataHealthAlert).toBe(
    "Rollup database is newer than this monitor build — update monitor and restart the dashboard.",
  );

  const partial = await Bun.file(
    `${import.meta.dir}/dist/partials/dashboard/data-health.html`,
  ).text();
  const details = partial.indexOf("<details");
  const alert = partial.indexOf('v-if="dataHealthAlert"');
  expect(alert).toBeGreaterThan(-1);
  expect(alert).toBeLessThan(details);
  expect(partial).toContain("{{ dataHealthAlert }}");
});

test("the session ledger leaves out sessions run under a temp dir", () => {
  const app = App();
  app.rangeKey = "all";
  app.providerKey = "all";
  const row = (id: string, projectPath: string) => ({
    id,
    projectPath,
    provider: "claude",
    date: "2026-01-01",
    timestampMs: 1,
  });
  app.stats = {
    daily: [],
    ledger: [
      row("app", "/Users/q/app"),
      row("tmp", "/private/tmp/q-lab/oc-v2-smoke/repo10"),
      row("bare", "/tmp"),
      row("folders", "/var/folders/xy/T/repo"),
      row("lookalike", "/tmpfiles/app"),
    ],
  };
  const ids = app.filteredLedger.map((r: { id: string }) => r.id).sort();
  expect(ids).toEqual(["app", "lookalike"]);
});

test("the 24h session ledger leaves out temp-dir sessions too", () => {
  const app = App();
  app.rangeKey = "24h";
  app.rangeOffset = 0;
  app.providerKey = "all";
  const now = Date.now();
  app.stats = {
    ledger: [
      {
        id: "app",
        projectPath: "/Users/q/app",
        provider: "claude",
        timestampMs: now - 1000,
      },
      {
        id: "tmp",
        projectPath: "/private/tmp/x",
        provider: "claude",
        timestampMs: now - 1000,
      },
    ],
  };
  expect(app.filteredLedger.map((r: { id: string }) => r.id)).toEqual(["app"]);
  expect(app.rollingLedgerRows(1, 0)).toHaveLength(2);
});

const LOCAL = {
  id: "L",
  name: "Mac",
  local: true,
  lastSuccessMs: null,
  error: null,
};
const REMOTE = {
  id: "R",
  name: "Box",
  local: false,
  lastSuccessMs: 0,
  error: null,
};
const PSEUDO = {
  id: "unattributed:a,b",
  name: "Unattributed (A, B)",
  local: false,
  lastSuccessMs: null,
  error: null,
};

type Reply = { status?: number; body: unknown };
function stubFetch(reply: (url: string) => Reply | Promise<Reply>) {
  const urls: string[] = [];
  g.window.setTimeout = () => 0;
  g.window.clearTimeout = () => {};
  g.fetch = async (url: string) => {
    urls.push(url);
    const r = await reply(url);
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.body };
  };
  return urls;
}

function hostApp(prefs: Record<string, unknown> = {}) {
  let stored = JSON.stringify(prefs);
  g.localStorage = g.window.localStorage = {
    getItem: () => stored,
    setItem: (_k: string, v: string) => (stored = v),
  };
  const app = App();
  app.$nextTick = async () => {};
  return { app, saved: () => JSON.parse(stored) };
}

test("hostOptions is All plus every host, local first", () => {
  const { app } = hostApp();
  app.stats = { hosts: [REMOTE, LOCAL] };
  expect(app.hasHosts).toBe(true);
  expect(app.hostOptions.map((h: { id: string }) => h.id)).toEqual([
    "all",
    "L",
    "R",
  ]);
});

test("a payload without hosts resets a saved pick and fetches exactly /api/stats", async () => {
  const { app, saved } = hostApp({ hostKey: "R" });
  expect(app.hostKey).toBe("R");
  const urls = stubFetch(() => ({ body: { daily: [] } }));
  await app.refresh();
  expect(urls).toEqual(["/api/stats"]);
  expect(app.hasHosts).toBe(false);
  expect(app.hostKey).toBe("all");
  expect(saved().hostKey).toBe("all");
  expect(app.hostOptions).toEqual([]);
  expect(app.hostSyncLabel(REMOTE)).toBe("");
  expect(app.trendByDevice).toBe(false);
  app.trendMode = "cost";
  app.rangeKey = "30";
  expect(app.hostTrendDatasets(["2026-01-01"])).toBeNull();
});

test("a remote or pseudo-host pick fetches /api/stats?host=<encoded id>", async () => {
  const { app } = hostApp();
  const body = { hosts: [LOCAL, REMOTE, PSEUDO] };
  const urls = stubFetch(() => ({ body }));
  await app.refresh();
  await app.onHostChange("R");
  await app.onHostChange("unattributed:a,b");
  expect(urls).toEqual([
    "/api/stats",
    "/api/stats?host=R",
    "/api/stats?host=unattributed%3Aa%2Cb",
  ]);
});

test("a saved pick listed by the first payload is fetched next", async () => {
  const { app } = hostApp({ hostKey: "R" });
  const urls = stubFetch(() => ({ body: { hosts: [LOCAL, REMOTE] } }));
  await app.refresh();
  expect(urls).toEqual(["/api/stats", "/api/stats?host=R"]);
  expect(app.hostKey).toBe("R");
});

test("a removed host resets to all and refetches once without an error", async () => {
  const { app } = hostApp();
  let body: unknown = { hosts: [LOCAL, REMOTE] };
  const urls = stubFetch(() => ({ body }));
  await app.refresh();
  body = { hosts: [LOCAL, PSEUDO], marker: 1 };
  await app.onHostChange("R");
  expect(urls).toEqual(["/api/stats", "/api/stats?host=R", "/api/stats"]);
  expect(app.hostKey).toBe("all");
  expect(app.error).toBeNull();
  expect(app.stats.marker).toBe(1);
});

test("a 400 unknown host resets to all and refetches once without an error", async () => {
  const { app } = hostApp();
  const urls = stubFetch((url) =>
    url.includes("host=")
      ? { status: 400, body: { error: "unknown host" } }
      : { body: { hosts: [LOCAL, REMOTE] } },
  );
  await app.refresh();
  await app.onHostChange("R");
  expect(urls).toEqual(["/api/stats", "/api/stats?host=R", "/api/stats"]);
  expect(app.hostKey).toBe("all");
  expect(app.error).toBeNull();
});

test("a host change during a request discards the stale response and fetches the new host", async () => {
  const { app } = hostApp();
  const hosts = [LOCAL, REMOTE, PSEUDO];
  let release: () => void = () => {};
  const urls = stubFetch((url) => {
    if (url === "/api/stats?host=R") {
      return new Promise<Reply>((resolve) => {
        release = () => resolve({ body: { hosts, from: "R" } });
      });
    }
    return { body: { hosts, from: url } };
  });
  await app.refresh();
  const first = app.onHostChange("R");
  await app.onHostChange("unattributed:a,b");
  const seen: unknown[] = [];
  const watch = setInterval(() => seen.push(app.stats.from), 0);
  release();
  await first;
  clearInterval(watch);
  expect(seen).not.toContain("R");
  expect(app.stats.from).toBe("/api/stats?host=unattributed%3Aa%2Cb");
  expect(urls.at(-1)).toBe("/api/stats?host=unattributed%3Aa%2Cb");
  expect(app.hostKey).toBe("unattributed:a,b");
});

test("isHostStale flags remotes unsynced for over 15 minutes", () => {
  const { app } = hostApp();
  const now = 100 * 60_000;
  app.nowTick = now;
  expect(app.isHostStale(LOCAL)).toBe(false);
  expect(app.isHostStale({ ...REMOTE, lastSuccessMs: null })).toBe(true);
  expect(app.isHostStale({ ...REMOTE, lastSuccessMs: now - 14 * 60_000 })).toBe(
    false,
  );
  expect(app.isHostStale({ ...REMOTE, lastSuccessMs: now - 16 * 60_000 })).toBe(
    true,
  );
  expect(app.isHostStale(PSEUDO)).toBe(false);
});

test("hostSyncLabel names the machine, the sync age, never-synced and a truncated error", () => {
  const { app } = hostApp();
  app.stats = { hosts: [LOCAL, REMOTE] };
  app.nowTick = 10 * 60_000;
  expect(app.hostSyncLabel(LOCAL)).toBe("This machine");
  expect(app.hostSyncLabel({ ...REMOTE, lastSuccessMs: 7 * 60_000 })).toBe(
    "Synced 3 min ago",
  );
  expect(app.hostSyncLabel({ ...REMOTE, lastSuccessMs: null })).toBe(
    "Never synced",
  );
  const long = "x".repeat(80);
  expect(app.hostSyncLabel({ ...REMOTE, error: long }).length).toBe(40);
});

test("an applied response sets nowTick to the current time with no live session", async () => {
  const { app } = hostApp();
  stubFetch(() => ({ body: { daily: [] } }));
  const realNow = Date.now;
  try {
    Date.now = () => 1_000;
    app.nowTick = 0;
    app.liveSessions = [];
    Date.now = () => 5_000;
    await app.refresh();
    expect(app.nowTick).toBe(5_000);
  } finally {
    Date.now = realNow;
  }
});

test("the daily cost trend stacks one dataset per host only for all devices, cost and a daily range", () => {
  const { app } = hostApp();
  app.stats = {
    hosts: [REMOTE, LOCAL, PSEUDO],
    dailyByHost: {
      "2026-01-01": { L: 1, R: 2 },
      "2026-01-02": { "unattributed:a,b": 3 },
    },
  };
  app.trendMode = "cost";
  app.rangeKey = "30";
  const sets = app.hostTrendDatasets(["2026-01-01", "2026-01-02"]);
  expect(sets.map((s: { label: string }) => s.label)).toEqual([
    "Mac",
    "Box",
    "Unattributed (A, B)",
  ]);
  expect(sets.map((s: { data: number[] }) => s.data)).toEqual([
    [1, 0],
    [2, 0],
    [0, 3],
  ]);
  expect(new Set(sets.map((s: { colorVar: string }) => s.colorVar)).size).toBe(
    3,
  );

  app.trendMode = "tokens";
  expect(app.hostTrendDatasets(["2026-01-01"])).toBeNull();
  app.trendMode = "cost";
  app.rangeKey = "24h";
  expect(app.hostTrendDatasets(["2026-01-01"])).toBeNull();
  app.rangeKey = "30";
  app.hostKey = "R";
  expect(app.hostTrendDatasets(["2026-01-01"])).toBeNull();
});

test("a device legend names every host with its own colour token, matching the chart datasets", () => {
  const { app } = hostApp();
  app.stats = { hosts: [REMOTE, LOCAL, PSEUDO], dailyByHost: {} };
  const legend = app.hostSeries;
  expect(legend.map((h: { name: string }) => h.name)).toEqual([
    "Mac",
    "Box",
    "Unattributed (A, B)",
  ]);
  expect(
    new Set(legend.map((h: { colorVar: string }) => h.colorVar)).size,
  ).toBe(3);
  app.trendMode = "cost";
  app.rangeKey = "30";
  expect(
    app.hostTrendDatasets([]).map((s: { colorVar: string }) => s.colorVar),
  ).toEqual(legend.map((h: { colorVar: string }) => h.colorVar));
});

test("a host chip title is never null: an error wins, else the sync label", () => {
  const { app } = hostApp();
  app.stats = { hosts: [LOCAL, REMOTE] };
  app.nowTick = 10 * 60_000;
  expect(app.hostTitle(LOCAL)).toBe("This machine");
  expect(app.hostTitle({ ...REMOTE, lastSuccessMs: 7 * 60_000 })).toBe(
    "Synced 3 min ago",
  );
  expect(app.hostTitle({ ...REMOTE, error: "boom" })).toBe("boom");
});

test("hostKey round-trips through savePrefs and normalizePrefs", () => {
  const { app, saved } = hostApp();
  app.hostKey = "unattributed:a,b";
  app.savePrefs();
  expect(saved().hostKey).toBe("unattributed:a,b");
  expect(app.loadPrefs().hostKey).toBe("unattributed:a,b");
  expect(hostApp({ hostKey: 7 }).app.hostKey).toBe("all");
});

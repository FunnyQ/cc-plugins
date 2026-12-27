import { expect, test } from "bun:test";

const modulePath: string = "./dist/modules/store.js";
const { createStore } = await import(modulePath);
const hour = 3600000;
const now = +new Date(2026, 0, 10, 12, 30);
const prefs = "token-atlas:prefs:v1";
const hosts = [{ id: "B /?", local: false }, { id: "A", local: true }];
const remote = "/api/stats?host=B%20%2F%3F";
const stats = "/api/stats";
const live = "/api/live";
const pricing = "/api/pricing/refresh";
type Callback = () => unknown;
type RequestLog = {
  url: string;
  signal: AbortSignal;
  method: string;
  reply: (data: unknown, status?: number) => void;
  fail: (error: Error) => void;
};

async function settle() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

function harness(saved = {}, hash = "") {
  const storage = new Map([[prefs, JSON.stringify(saved)]]);
  const intervals = new Map<number, Callback>();
  const deadlines = new Map<Callback, number>();
  const listeners = new Map<string, Callback>();
  const requests: RequestLog[] = [];
  const opened: string[][] = [];
  const downloads: { name: string; blob: Blob }[] = [];
  let blob: Blob;
  const clock = { time: now, hash, writes: 0 };
  const document = {
    hidden: false,
    addEventListener: (event: string, fn: Callback) => listeners.set(event, fn),
    removeEventListener(event: string, fn: Callback) {
      if (listeners.get(event) === fn) listeners.delete(event);
    },
    defaultView: { Blob, URL: {
      createObjectURL(value: Blob) { blob = value; return "blob:test"; },
      revokeObjectURL() {},
    } },
    body: { appendChild() {} },
    createElement: () => ({
      download: "", href: "", remove() {},
      click() { downloads.push({ name: this.download, blob }); },
    }),
  };
  const deps = {
    document,
    now: () => clock.time,
    storage: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) },
    location: {
      get hash() { return clock.hash; },
      set hash(value) { clock.writes++; clock.hash = "#" + value.replace(/^#/, ""); },
    },
    matchMedia: (query: string) => ({ matches: query === "(prefers-color-scheme: dark)" }),
    open: (...args: string[]) => opened.push(args),
    setInterval(fn: Callback, ms: number) { intervals.set(ms, fn); return ms; },
    clearInterval: (id: number) => intervals.delete(id),
    setTimeout(fn: Callback, ms: number) { deadlines.set(fn, ms); return fn; },
    clearTimeout: (id: Callback) => deadlines.delete(id),
    fetch(url: string, { signal, method }: RequestLog) {
      return new Promise((resolve, fail) => requests.push({
        url, signal, method, fail,
        reply: (body, status = 200) => resolve({ status, ok: status === 200, json: async () => body }),
      }));
    },
  };
  const s = new Proxy(createStore(deps), {});
  return {
    s, clock, storage, document, requests, opened, downloads, deadlines, intervals, listeners,
    urls: () => requests.map(r => r.url),
    visible: () => listeners.get("visibilitychange")?.(),
    tick: (ms: number) => intervals.get(ms)!(),
    expire(ms: number) {
      const entry = [...deadlines].find(([, delay]) => delay === ms);
      expect(entry).toBeDefined();
      entry![0]();
    },
    async load(data: unknown = { hosts }) {
      const done = s.refresh();
      requests.at(-1)!.reply(data);
      await done;
    },
  };
}

function empty(h: ReturnType<typeof harness>, isHourly = true) {
  const { s } = h;
  expect(s.window).toEqual({ fromMs: 0, toMs: 0, label: "", isHourly });
  for (const key of ["daily", "hourly", "byModel", "ledger", "projects", "allProjects", "monthDaily", "quotaWindows"])
    expect(s[key]).toEqual([]);
  expect(s.previous).toBeNull();
  expect(s.heatmapMatrix).toBeNull();
  expect(s.summary).toEqual({
    cost: 0,
    tokens: 0,
    messages: 0,
    sessions: 0,
    toolCalls: 0,
  });
  expect(s.todayUsage).toEqual({ costUSD: 0, tokens: 0, sessions: 0 });
  for (const key of ["ledgerAvailable", "canStepBack", "canStepForward"]) expect(s[key]).toBe(false);
  s.exportJSON();
  s.exportModelsCSV();
  s.exportProjectsCSV();
  expect(h.downloads).toHaveLength(0);
}

test("empty store, preferences, theme and hash ownership", async () => {
  const h = harness({ rangeKey: "bad", providerKey: "bad", hostKey: 2 }, "#cache");
  const { s, clock } = h;
  empty(h);
  expect(s.theme).toBe("dark");
  s.toggleTheme();
  expect(h.storage.get("token-atlas:theme:v1")).toBe("light");
  expect([s.hostKey, s.providerKey, s.rangeKey]).toEqual(["all", "all", "24h"]);
  s.setRange("7d");
  empty(h, false);
  s.setProvider("codex");
  expect(JSON.parse(h.storage.get(prefs)!)).toEqual({ hostKey: "all", rangeKey: "7d", providerKey: "codex" });
  let calls = 0;
  const sync = s.syncPanel;
  s.syncPanel = () => { calls++; sync.call(s); };
  const done = s.start();
  expect(calls).toBe(1);
  expect(s.panel).toBe("spend");
  for (const [hash, panel] of [
    ["#allocation", "trace"],
    ["#sessions", "trace"],
    ["#cache", "spend"],
  ]) {
    clock.hash = hash!;
    s.syncPanel();
    expect(s.panel).toBe(panel);
  }
  for (const hash of ["", "#bad", "#spend"]) {
    clock.hash = hash;
    s.syncPanel();
    expect(s.panel).toBe(hash === "#spend" ? "spend" : "now");
  }
  s.setPanel("invalid");
  expect(s.panel).toBe("spend");
  s.setPanel("spend");
  expect(clock.writes).toBe(0);
  s.setPanel("system");
  expect(clock.hash).toBe("#system");
  expect(clock.writes).toBe(1);
  h.requests[0].reply({});
  await done;
  s.stop();
});

test("the live material choice survives a reload", () => {
  const { s, storage } = harness();
  expect(s.effects).toBe(true);
  s.toggleEffects();
  expect(s.effects).toBe(false);
  expect(storage.get("token-atlas:effects:v1")).toBe("off");
});

test("the period phrase reads as a sentence", async () => {
  const h = harness();
  await h.load({});
  expect(h.s.periodPhrase).toBe("in the last 24 hours");
  h.s.setRange("30d");
  expect(h.s.periodPhrase).toBe("in the last 30 days");
  h.s.setRange("all");
  expect(h.s.periodPhrase).toBe("in all");
});

test("a pseudo-host pick is URL-encoded and round-trips through preferences", async () => {
  const h = harness();
  const id = "unattributed:a,b";
  const data = { hosts: [...hosts, { id, local: false }] };
  await h.load(data);
  const pick = h.s.setHost(id);
  expect(h.urls()).toEqual([stats, stats + "?host=unattributed%3Aa%2Cb"]);
  h.requests[1].reply(data);
  await pick;
  const saved = JSON.parse(h.storage.get(prefs)!);
  expect(saved.hostKey).toBe(id);
  expect(harness(saved).s.hostKey).toBe(id);
});

test("saved picks are validated on the all-host payload", async () => {
  for (const listed of [true, false]) {
    const h = harness({ hostKey: hosts[0].id, providerKey: "claude", rangeKey: "30d" });
    const done = h.s.refresh();
    h.requests[0].reply(listed ? { hosts } : {});
    await settle();
    expect(h.urls()).toEqual(listed ? [stats, remote] : [stats]);
    if (listed) h.requests[1].reply({ hosts });
    await done;
    expect(h.s.hostKey).toBe(listed ? hosts[0].id : "all");
    expect(h.s.rangeKey).toBe("30d");
    expect(h.s.providerKey).toBe("claude");
  }
});

for (const status of [200, 400]) test("removed host fallback clears the view " + status, async () => {
  const h = harness();
  const { s, requests } = h;
  await h.load();
  const pick = s.setHost("A");
  requests[1].reply(payload());
  await pick;
  expect(s.summary.tokens).toBeGreaterThan(0);
  const done = s.refresh();
  requests[2].reply({ hosts: [hosts[0]] }, status);
  await settle();
  expect(h.urls()).toEqual([stats, stats + "?host=A", stats + "?host=A", stats]);
  expect([s.hostKey, s.loading, s.stats, s.error]).toEqual(["all", true, null, null]);
  empty(h);
  requests[3].reply({ hosts });
  await done;
  expect(s.error).toBeNull();
  expect(requests).toHaveLength(4);
});

test("timeout keeps host options and allows recovery", async () => {
  const h = harness();
  const { s } = h;
  await h.load();
  const a = s.setHost("A");
  h.requests[1].reply(payload());
  await a;
  const b = s.setHost(hosts[0].id);
  expect(s.loading).toBe(true);
  expect(s.stats).toBeNull();
  empty(h);
  h.expire(30000);
  await b;
  expect(h.requests[2].signal.aborted).toBe(true);
  expect(s.error).toBeTruthy();
  expect(s.loading).toBe(false);
  empty(h);
  expect(s.hostOptions).toEqual([{ id: "all", name: "All" }, hosts[1], hosts[0]]);
  const done = s.setHost("all");
  h.requests[3].reply({ hosts });
  await done;
  expect(s.stats.hosts).toEqual(hosts);
  expect(s.error).toBeNull();
});

test("stale settles cannot release the new request, visibility and stop own all timers", async () => {
  const h = harness();
  const { s, requests, clock, document } = h;
  const first = s.start();
  expect(h.urls()).toEqual([stats, live]);
  expect(h.intervals.size).toBe(3);
  h.tick(3000);
  h.tick(60000);
  expect(requests).toHaveLength(2);
  clock.time++;
  requests[0].reply({ hosts });
  await first;
  expect(s.nowTick).toBe(clock.time);
  clock.time++;
  h.tick(1000);
  expect(s.nowTick).toBe(now + 1);
  document.hidden = true;
  s.liveSessions = [{ id: "old" }];
  h.tick(1000);
  h.tick(60000);
  expect(s.nowTick).toBe(now + 1);
  expect(requests).toHaveLength(2);
  document.hidden = false;
  h.tick(1000);
  expect(s.nowTick).toBe(clock.time);
  h.tick(60000);
  const stale = s.refresh();
  const pick = s.setHost("A");
  requests[2].reply(payload());
  requests[3].fail(new Error("stale"));
  await stale;
  h.tick(60000);
  expect(requests).toHaveLength(5);
  expect(s.stats).toBeNull();
  expect(s.error).toBeNull();
  clock.time++;
  h.visible();
  expect(s.nowTick).toBe(clock.time);
  const post = s.refreshPricing();
  s.stop();
  expect(h.intervals.size + h.deadlines.size + h.listeners.size).toBe(0);
  for (const i of [1, 4, 5]) expect(requests[i].signal.aborted).toBe(true);
  const snapshot = JSON.stringify(s);
  clock.time++;
  h.visible();
  requests[1].reply({ sessions: [{ id: "late" }] });
  requests[4].reply(payload());
  requests[5].reply({ writtenCount: 1 });
  await Promise.all([pick, post]);
  expect(JSON.stringify(s)).toBe(snapshot);
  expect(requests).toHaveLength(6);
});

test("live deadline, hidden poll, cockpit links and id rules", async () => {
  const h = harness();
  const { s, requests, opened } = h;
  const ready = s.start();
  requests[0].reply({});
  await ready;
  h.expire(8000);
  await settle();
  expect(requests[1].signal.aborted).toBe(true);
  h.document.hidden = true;
  h.tick(3000);
  expect(requests).toHaveLength(2);
  h.document.hidden = false;
  h.tick(3000);
  requests[2].reply({ cockpitUp: false });
  await settle();
  s.openInCockpit({ id: "a" });
  expect(opened).toHaveLength(0);
  h.tick(3000);
  requests[3].reply({ cockpitUp: true, sessions: [{}] });
  await settle();
  s.openInCockpit({ id: "a", cwd: "/a b" });
  expect(opened[0]).toEqual(["http://localhost:5858/?session=a&provider=claude&project=%2Fa+b", "_blank", "noopener"]);
  const id = "ABCDEF12-1234-1234-1234-123456789012";
  for (const provider of ["claude", "codex"]) {
    s.openLedgerInCockpit({ provider, id: "x" });
    s.openLedgerInCockpit({ provider, id: provider + ":" + id, projectPath: "/x" });
  }
  expect(opened).toHaveLength(3);
  expect(opened[2][0]).toBe("http://localhost:5858/?session=" + id + "&provider=codex&project=%2Fx");
  expect(s.canOpenLedgerRow({ provider: "opencode", id: "opencode:" })).toBe(false);
  expect(s.canOpenLedgerRow({ provider: "opencode", id: "x" })).toBe(true);
  s.stop();
});

test("pricing releases on timeout and refetches the current host even on partial failures", async () => {
  const h = harness();
  const { s, requests } = h;
  await h.load();
  const failed = s.refreshPricing();
  h.expire(20000);
  await failed;
  expect(requests[1].signal.aborted).toBe(true);
  expect(s.pricingError).toBeTruthy();
  expect(s.pricingRefreshing).toBe(false);
  for (const [writtenCount, openRouterError, expected] of [
    [1, null, null], [2, "partial", "partial"], [0, "offline", "offline"],
    [0, null, "No matching prices were written"],
  ]) {
    const done = s.refreshPricing();
    const post = requests.at(-1)!;
    expect([post.url, post.method]).toEqual([pricing, "POST"]);
    if (writtenCount === 1) {
      const pick = s.setHost(hosts[0].id);
      requests.at(-1)!.reply({ hosts });
      await pick;
    }
    const count = requests.length;
    s.refreshPricing();
    expect(requests).toHaveLength(count);
    post.reply({ writtenCount, openRouterError });
    await settle();
    expect(requests).toHaveLength(count + 1);
    expect(requests.at(-1)!.url).toBe(remote);
    requests.at(-1)!.reply({ hosts });
    await done;
    expect(s.pricingError).toBe(expected);
    expect(s.pricingRefreshing).toBe(false);
    expect(h.deadlines.size).toBe(0);
  }
});

function payload() {
  const usage = {
    tokens: 30, costUSD: 6,
    tokensByModel: { "claude:a": 10, "codex:b": 20 },
    usageByModel: {
      "claude:a": { inputTokens: 10, costUSD: 2, cacheSavingsUSD: 3 },
      "codex:b": { outputTokens: 20, costUSD: 4 },
    },
  };
  const daily = Array.from({ length: 10 }, (_, i) => ({
    ...usage, date: "2026-01-" + String(i + 1).padStart(2, "0"),
    sessions: 4, providers: { claude: { sessions: 1, messages: 3 } },
    costUSD: i === 9 ? undefined : 6,
  }));
  const hourlyUsage = [25, 2, 1].map(age => ({
    ...usage, timestampMs: now - age * hour - hour / 2,
  }));
  const ledger = ["/tmp/x", "/private/tmp/x", "/var/folders/x", "/home", "/home", "/home"]
    .map((projectPath, i) => ({
      projectPath, id: String(i), provider: i === 5 ? "codex" : "claude",
      interactions: 2, date: i >= 4 ? "2026-01-09" : "2026-01-10",
      timestampMs: now - (i >= 4 ? 25 : 1) * hour, costUSD: null, costBasis: "unavailable",
    }));
  return { hosts, daily, hourlyUsage, ledger, summary: { estimatedCostUSD: 90 } };
}

test("hourly and daily comparisons, bounds, savings, costs and ledger availability", async () => {
  const h = harness();
  const { s } = h;
  const data = payload();
  await h.load(data);
  expect(s.todayUsage).toEqual({ costUSD: 9, tokens: 30, sessions: 4 });
  s.setProvider("claude");
  expect(s.daily).toEqual([]);
  expect(s.hourly).toHaveLength(24);
  expect(s.window.fromMs).toBe(now - 24 * hour);
  expect(s.summary.tokens).toBe(20);
  expect(s.previous.summary.tokens).toBe(10);
  expect(s.byModel[0].cacheSavingsUSD).toBe(6);
  expect(s.canStepBack).toBe(true);
  s.stepRange(-1);
  s.stepRange(-1);
  expect(s.rangeOffset).toBe(1);
  expect(s.canStepForward).toBe(true);
  expect(s.previous).toBeNull();
  s.stepRange(1);
  expect(s.canStepForward).toBe(false);
  for (const range of ["24h", "7d", "30d", "90d", "all"]) {
    s.setRange(range);
    expect(s.ledger.map((r: any) => r.id)).toEqual(range === "24h" ? ["3"] : ["3", "4"]);
    expect(s.ledger[0].costUSD).toBeNull();
  }
  s.stepRange(-1);
  expect(s.rangeOffset).toBe(0);
  expect(s.previous).toBeNull();
  expect(s.daily).toHaveLength(10);
  expect(s.summary.tokens).toBe(100);
  s.setRange("7d");
  expect(s.hourly).toEqual([]);
  expect(s.daily).toHaveLength(7);
  expect(s.daily.at(-1).costUSD).toBe(3);
  expect(s.summary).toMatchObject({ tokens: 70, cost: 15, sessions: 7, messages: 21 });
  expect(s.previous.summary.tokens).toBe(30);
  expect(s.byModel[0].cacheSavingsUSD).toBe(21);
  s.stats.daily[9].usageByModel["claude:a"].cacheSavingsUSD = Infinity;
  delete s.stats.daily[8].usageByModel["claude:a"].cacheSavingsUSD;
  expect(s.byModel[0].cacheSavingsUSD).toBe(15);
  s.stepRange(-1);
  expect(s.daily).toHaveLength(3);
  expect(s.canStepBack).toBe(false);
  s.resetRange();
  expect(s.rangeOffset).toBe(0);
  const pick = s.setHost(hosts[0].id);
  h.requests.at(-1)!.reply(data);
  await pick;
  expect(s.ledgerAvailable).toBe(false);
  expect(s.ledger).toEqual([]);
  s.setRange("24h");
  expect(s.heatmapMatrix).toBeNull();
});

test("a remote that shares its ledger opens Sessions but never cockpit", async () => {
  const h = harness();
  const { s } = h;
  const id = "33333333-3333-4333-8333-333333333333";
  const [remote, local] = hosts;
  const row = {
    id: "claude:" + id,
    provider: "claude",
    projectPath: "~/p",
    timestampMs: now - 1,
    interactions: 2,
  };
  await h.load({
    hosts: [
      { ...remote, name: "mac", sharesLedger: true },
      { ...local, name: "here" },
      { id: "C", name: "old", local: false },
      { id: "unattributed:A,C", name: "both", local: false },
    ],
    ledger: [
      { ...row, hosts: [remote.id] },
      { ...row, hosts: [local.id, remote.id] },
    ],
  });
  expect(s.ledger).toHaveLength(2);
  expect(s.hostsWithoutLedger).toEqual(["old"]);
  expect(s.ledgerHostNames(s.ledger[1])).toBe("here, mac");
  s.cockpitUp = true;
  expect(s.ledger.map((r: any) => s.canOpenLedgerRow(r))).toEqual([
    false,
    true,
  ]);
  const pick = s.setHost(remote.id);
  h.requests
    .at(-1)!
    .reply({ hosts: s.hosts, ledger: [{ ...row, hosts: [remote.id] }] });
  await pick;
  expect(s.ledgerAvailable).toBe(true);
  expect(s.hostsWithoutLedger).toEqual([]);
  expect(
    s.heatmapMatrix!.flat().reduce((a: number, b: number) => a + b, 0),
  ).toBe(2);
});

test("current quota and calendar ignore offset, heatmap follows it", async () => {
  const h = harness();
  const { s } = h;
  const weekly = { resetAt: null, durationMs: 168 * hour };
  const fiveHour = { resetAt: new Date(now + hour).toISOString(), durationMs: 5 * hour };
  const weekHourMatrix = Array.from({ length: 7 }, () => Array(24).fill(9));
  await h.load({
    ...payload(), weekHourMatrix, dailyHourCounts: { "2026-01-10": [7] },
    usageLimits: { weekly, fiveHour, capturedAt: new Date(now - 300000).toISOString() },
    codexUsageLimits: { weekly: fiveHour, capturedAt: null },
  });
  s.setProvider("claude");
  s.stepRange(-1);
  expect(s.rangeOffset).toBe(1);
  expect(s.todayUsage).toEqual({ costUSD: 9, tokens: 30, sessions: 4 });
  expect(s.monthDaily).toHaveLength(10);
  expect(s.monthDaily.at(-1).costUSD).toBe(3);
  const [five, week, codex] = s.quotaWindows;
  expect([five.id, week.id, codex.id]).toEqual(["claude-5h", "claude-week", "codex-week"]);
  expect(five.buckets.map((b: any) => b.tokens)).toEqual([10, 10]);
  expect(week.buckets).toEqual([]);
  expect(codex.buckets[0].tokens).toBe(20);
  expect(codex.stale).toBe(true);
  expect(five.stale).toBe(false);
  s.nowTick++;
  expect(s.quotaWindows[0].stale).toBe(true);
  expect(s.heatmapMatrix[5][11]).toBe(2);
  s.setRange("7d");
  expect(s.heatmapMatrix[6][0]).toBe(7);
  s.setRange("all");
  expect(s.heatmapMatrix).toEqual(weekHourMatrix);
});

test("provider projects ignore range", async () => {
  const h = harness();
  const { s } = h;
  const byModel = Array.from({ length: 7 }, (_, i) => ({ model: "codex:" + i, costUSD: i }));
  const models = [{ provider: "codex" }, { provider: "claude" }];
  await h.load({
    byModel, hosts: byModel.map(m => ({ id: m.model })),
    projects: [{ costUSD: 22 }, { models, providers: { claude: { costUSD: 3, messages: 2, tokens: 9 } } }],
  });
  expect(s.modelColor("codex:absent")).toBe("var(--s-other)");
  expect(s.projects[0].costUSD).toBe(22);
  s.setRange("7d");
  s.setProvider("claude");
  expect(s.projects).toEqual(s.allProjects);
  expect(s.projects).toHaveLength(1);
  expect(s.projects[0]).toMatchObject({ models: [models[1]], costUSD: 3, messageCount: 2, tokens: 9 });
});

test("model colours follow the vendor, never repeat and ignore the range", async () => {
  const h = harness();
  const { s } = h;
  const names = Array.from({ length: 26 }, (_, i) => "claude:claude-opus-" + i);
  const recent = "claude:claude-opus-25";
  await h.load({
    byModel: [...names, "claude:gpt-5.6", "codex:codex-auto-review", "opencode:glm-5.3", "claude:qwen3.7"]
      .map((model, i) => ({ model, costUSD: 100 - i })),
    daily: [{ date: "2026-01-01", usageByModel: { [recent]: { costUSD: 1 } } }],
  });
  const colors = names.map(name => s.modelColor(name));
  expect(new Set(colors).size).toBe(26);
  for (const color of colors) expect(color).toContain("--m-claude");
  expect(s.modelColor(recent)).toContain(" 50%");
  expect(s.modelColor("claude:gpt-5.6")).toContain("--m-openai");
  expect(s.modelColor("codex:codex-auto-review")).toContain("--m-openai");
  expect(s.modelColor("opencode:glm-5.3")).toContain("--m-open-");
  expect(s.modelColor("claude:qwen3.7")).toContain("--m-open-");
  expect(s.modelColor("mixed")).toBe("var(--s-other)");
  s.setRange("7d");
  expect(names.map(name => s.modelColor(name))).toEqual(colors);
});

test("both CSV exports protect text, preserve numbers and escape delimiters", async () => {
  const h = harness();
  const names = ["=1+1", "+x", "-x", "@x", "\tx", "\rx", 'x,"y"'];
  await h.load({
    byModel: names.map(model => ({ model, inputTokens: 5, costUSD: -1 })),
    projects: names.map(name => ({ name, tokens: 5, costUSD: -1 })),
  });
  h.s.setRange("all");
  h.s.exportModelsCSV();
  h.s.exportProjectsCSV();
  h.s.exportJSON();
  expect(h.downloads).toHaveLength(3);
  for (const file of h.downloads.slice(0, 2)) {
    const csv = await file.blob.text();
    for (const name of names.slice(0, 6)) expect(csv).toContain("'" + name);
    expect(csv).toContain('"x,""y"""');
    expect(csv).toContain(",5,-1,");
  }
  expect(h.downloads[2].name).toBe("token-atlas-all-all-current-view-2026-01-10.json");
  expect(JSON.parse(await h.downloads[2].blob.text()).models).toHaveLength(7);
});

test("a provider pick hides projects it never touched and scopes their provider split", async () => {
  const h = harness();
  const zero = {
    messages: 0,
    sessions: 0,
    toolCalls: 0,
    tokens: 0,
    costUSD: 0,
  };
  const both = {
    name: "both",
    path: "/both",
    costUSD: 3,
    models: [],
    providers: {
      claude: { ...zero, messages: 1, tokens: 10, costUSD: 1 },
      codex: { ...zero, tokens: 20, costUSD: 2 },
    },
  };
  const codexOnly = {
    name: "codex",
    path: "/codex",
    costUSD: 2,
    models: [],
    providers: { claude: zero, codex: { ...zero, costUSD: 2 } },
  };
  await h.load({ ...payload(), projects: [both, codexOnly] });
  expect(Object.isFrozen(h.s.stats)).toBe(true);
  h.s.setProvider("claude");
  expect(h.s.allProjects.map((p: any) => p.name)).toEqual(["both"]);
  expect(h.s.allProjects[0]).toMatchObject({
    costUSD: 1,
    providers: { claude: both.providers.claude },
  });
  expect(Object.keys(h.s.allProjects[0].providers)).toEqual(["claude"]);
});

import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { NowPanel } = await import(modules + "panel-now.js");
const { createStore } = await import(modules + "store.js");
const { CachePanel } = await import(modules + "panel-cache.js");
const { SpendPanel } = await import(modules + "panel-spend.js");
const { tabIcon } = await import(modules + "tab-icon.js");

const hour = 3600000;
const now = +new Date(2026, 0, 10, 12);
const iso = (ms: number) => new Date(ms).toISOString();
const limit = {
  usedPercent: 60 as number | null,
  resetAt: iso(now + 2 * hour) as string | null,
  durationMs: 5 * hour,
};
const entry = {
  id: "claude-5h",
  provider: "claude",
  label: "Claude 5hr",
  window: limit,
  stale: false,
  capturedAt: iso(now),
  buckets: [{ tMs: now - hour, tokens: 1 }],
};
type Change = Partial<typeof limit>;
function quota(change: Change = {}, extra: object = {}) {
  return { ...entry, ...extra, window: { ...limit, ...change } };
}
function panelFor(
  quotaWindows: object[],
  nowTick = now,
  liveSessions: object[] = [],
) {
  return NowPanel({ nowTick, quotaWindows, liveSessions });
}

const model = "claude:test";
function bucket(
  date: string,
  inputTokens: number,
  cacheReadTokens: number,
  costUSD: number,
) {
  const usage = {
    inputTokens,
    cacheReadTokens,
    costUSD,
    cacheSavingsUSD: cacheReadTokens / 10,
  };
  return {
    date,
    tokens: inputTokens + cacheReadTokens,
    costUSD,
    usageByModel: { [model]: usage },
  };
}
function sample() {
  const daily = [
    bucket("2026-01-01", 1, 9, 1),
    bucket("2026-01-02", 0, 0, 0),
    bucket("2026-01-03", 49, 41, 4),
  ];
  return {
    nowTick: now,
    daily,
    byModel: [
      {
        model,
        inputTokens: 50,
        cacheReadTokens: 50,
        costUSD: 5,
        cacheSavingsUSD: 5,
      },
    ],
    summary: { cost: 5, tokens: 100 },
    window: { isHourly: false, label: "3d" },
    previous: {
      daily: [bucket("2025-12-31", 6, 4, 2)],
      byModel: [],
      summary: { cost: 2, tokens: 10 },
    },
    rangeOffset: 0,
    seriesColor: () => "",
    modelColor: () => "",
  };
}

test("every binding is safe before the first response", () => {
  const panel = NowPanel(
    createStore({
      now: () => now,
      storage: { getItem: () => null },
      matchMedia: () => ({ matches: false }),
    }),
  );
  expect(() => Object.values(panel)).not.toThrow();
  expect(panel.state).toBe("none");
  expect(panel.runway).toBeNull();
  expect(panel.usage.hasData).toBe(false);
  expect(panel.verdict.lead).toBe("No quota reading yet.");
});

test("the verdict names the quota that runs out first and the gap before its reset", () => {
  const calm = quota(
    { usedPercent: 10 },
    { id: "codex-week", provider: "codex", label: "Codex Weekly" },
  );
  const over = panelFor([calm, quota({ usedPercent: 75 })]);
  expect(over.state).toBe("over");
  expect(over.focus.id).toBe("claude-5h");
  expect(over.verdict).toEqual({
    lead: "Claude 5-hour runs out today at 13:00,",
    rest: "1 hour before it resets.",
  });
  expect(over.runway).toMatchObject({ covered: 50, gap: true });
  expect(over.pace.dry.text).toBe("1 hour without quota");

  const full = panelFor([calm, quota({ usedPercent: 100 })]);
  expect(full.state).toBe("full");
  expect(full.verdict.lead).toBe("Claude 5-hour is used up.");
  expect(full.runway).toMatchObject({ covered: 0, gap: true });

  const ok = panelFor([calm]);
  expect(ok.state).toBe("ok");
  expect(ok.verdict.lead).toBe("Every quota lasts to its reset.");
  expect(ok.runway).toMatchObject({ covered: 100, gap: false });
  expect(ok.pace.dry).toBeNull();
});

test("missing, expired and undated readings are never shown as unused quota", () => {
  const [unknown, expired, undated] = [
    panelFor([quota({ usedPercent: null })]).views[0],
    panelFor([quota({ usedPercent: 100 })], now + 2 * hour).views[0],
    panelFor([quota({ resetAt: null })]).views[0],
  ];
  expect(unknown).toMatchObject({
    used: "–",
    full: false,
    over: false,
    pace: "Waiting for a reading",
  });
  expect(expired).toMatchObject({
    used: "–",
    full: false,
    over: false,
    left: "Window has reset",
  });
  expect(undated).toMatchObject({
    used: "60%",
    over: false,
    left: "Reset time unknown",
  });
  expect(panelFor([quota({ resetAt: null })]).verdict.lead).toBe(
    "No forecast yet.",
  );
  expect(panelFor([quota({ resetAt: null })]).pace.ticks).toEqual([]);
});

test("a stale forecast whose crossing has passed says so instead of predicting it", () => {
  const capturedAt = iso(now - hour);
  const panel = panelFor([
    quota({ usedPercent: 75 }, { stale: true, capturedAt }),
  ]);
  expect(panel.views[0].crossMs).toBeLessThan(now);
  expect(panel.verdict).toEqual({
    lead: "Claude 5-hour was due to run out at 11:40.",
    rest: "The last reading came 1h ago.",
  });
  expect(panel.runway.captured).toBe("Stale, read 1h ago");
});

test("the clock moves the countdown and the pace marker between readings", () => {
  const panel = panelFor([quota()]);
  expect(panel.views[0]).toMatchObject({
    elapsed: 60,
    left: "Resets in 02:00:00",
    pace: "On even pace",
  });
  panel.tick(now + hour);
  expect(panel.views[0]).toMatchObject({
    elapsed: 80,
    left: "Resets in 01:00:00",
  });
  expect(panel.views[0].pace).toBe("20 points under even pace");
});

test("a picked quota survives reordering and falls back when it is gone", () => {
  const weekly = quota(
    { usedPercent: 10 },
    { id: "claude-week", label: "Claude Weekly" },
  );
  const store = {
    nowTick: now,
    liveSessions: [],
    quotaWindows: [quota(), weekly],
  };
  const panel = NowPanel(store);
  panel.pick("claude-week");
  store.quotaWindows = [weekly, quota()];
  expect(panel.focus.id).toBe("claude-week");
  store.quotaWindows = [quota()];
  expect(panel.focus.id).toBe("claude-5h");
});

test("live history starts a span on each status change and drops what left the strip", () => {
  const session = {
    id: "a",
    provider: "claude",
    projectName: "p",
    status: "busy",
    updatedAt: iso(now),
  };
  const store = {
    nowTick: now,
    quotaWindows: [quota()],
    liveSessions: [session],
  };
  const panel = NowPanel(store);
  panel.tick(now + 60000);
  expect(panel.views[0].burning).toBe(true);
  store.liveSessions = [
    { ...session, status: "idle", updatedAt: iso(now + 60000) },
  ];
  panel.tick(now + 120000);
  expect(panel.live[0].spans).toMatchObject([
    { status: "busy", x: 180, width: 60 },
    { status: "idle", x: 240, width: 60 },
  ]);
  panel.tick(now + 420000);
  expect(panel.live[0].spans).toMatchObject([
    { status: "idle", x: 0, width: 300 },
  ]);
});

test("metrics agree with Spend and Cache, and cache hits are weighted by input", () => {
  const store = sample();
  const panel = NowPanel(store);
  const [cost, tokens, rate, saved] = panel.metrics;
  expect(cost).toMatchObject({ value: "$5.00", change: "+150.0% vs previous" });
  expect(SpendPanel(store).summary.costUSD).toBe(5);
  expect(tokens.value).toBe("100");
  expect(rate).toMatchObject({
    value: "50.0%",
    change: "+10.0 points vs previous",
  });
  expect(saved.value).toBe(CachePanel(store).saved.totalText);
  expect(panel.modelRows[0]).toMatchObject({
    cost: "$5.00",
    tokens: "100",
    rate: "50.0%",
    share: 100,
  });
});

test("the cache-hit line breaks where a bucket had no input", () => {
  const panel = NowPanel(sample());
  panel.metric = "rate";
  expect(panel.usage.line.match(/M/g)).toHaveLength(2);
  expect(panel.usage.dots).toHaveLength(2);
});

test("chart keys walk the buckets, keep the reading across metrics and clear on Escape", () => {
  const panel = NowPanel(sample());
  const press = (key: string) =>
    panel.key(panel.usage, { key, preventDefault() {} });
  press("End");
  expect(panel.reading(panel.usage)).toMatchObject({
    label: "2026-01-03",
    value: "$4.00",
  });
  panel.metric = "saved";
  expect(panel.reading(panel.usage).value).toBe("$4.10");
  press("Home");
  press("ArrowLeft");
  expect(panel.reading(panel.usage).label).toBe("2026-01-01");
  expect(panel.hoverText(panel.usage)).toBe("2026-01-01 · $0.90");
  press("Escape");
  expect(panel.hoverText(panel.usage)).toBe("All of 3d");
  expect(panel.reading(panel.usage)).toBeNull();
});

test("today lists the hosts used today, only across all hosts", () => {
  const store = createStore({
    now: () => now,
    storage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
  });
  const panel = NowPanel(store);
  store.hosts = [
    { id: "r", name: "Remote", local: false },
    { id: "idle", name: "Idle", local: false },
    { id: "l", name: "Local", local: true },
  ];
  store.stats = {
    dailyByHost: {
      "2026-01-10": { r: { a: 2 }, l: { a: 5, b: 1 } },
      "2026-01-09": { idle: { a: 9 } },
    },
    dailyTokensByHost: { "2026-01-10": { idle: { a: 5 } } },
  };
  expect(panel.todayHosts).toEqual([
    { id: "l", name: "Local", cost: "$6.00" },
    { id: "r", name: "Remote", cost: "$2.00" },
    { id: "idle", name: "Idle", cost: "$0" },
  ]);
  store.hostKey = "r";
  expect(panel.todayHosts).toEqual([]);
});

test("the tab icon draws the needle at the reading", () => {
  const svg = decodeURIComponent(
    tabIcon("full", { x: 10, y: 6 }).split(",")[1]!,
  );
  expect(svg).toContain('d="M4 24 10.0 6.0"');
  expect(svg).toContain('cx="10.0" cy="6.0"');
});

const week = { durationMs: 7 * 24 * hour, resetAt: iso(now + 3 * 24 * hour) };
const weekly = { id: "claude-week", label: "Claude Weekly" };

test("the quota that runs out soonest leads, not the one with the largest projection", () => {
  const soon = quota({ usedPercent: 88, resetAt: iso(now + hour) });
  const later = quota({ ...week, usedPercent: 90 }, weekly);
  expect(panelFor([later, soon]).focus.id).toBe("claude-5h");
  const passed = quota(
    { usedPercent: 75 },
    { stale: true, capturedAt: iso(now - hour) },
  );
  expect(panelFor([passed, later]).focus.id).toBe("claude-week");
  expect(
    panelFor([soon, quota({ ...week, usedPercent: 100 }, weekly)]).focus.id,
  ).toBe("claude-week");
});

test("a full quota without a reset time prints no date", () => {
  expect(
    panelFor([quota({ usedPercent: 100, resetAt: null })]).verdict,
  ).toEqual({
    lead: "Claude 5-hour is used up.",
    rest: "The reading has no reset time.",
  });
});

test("the verdict vouches only for quotas with a forecast", () => {
  const calm = quota({ usedPercent: 10 });
  expect(
    panelFor([calm, quota({ usedPercent: null }, weekly)]).verdict.lead,
  ).toBe("Every quota with a reading lasts to its reset.");
});

test("a stale reading is paced at its capture and shows its age", () => {
  const panel = panelFor([
    quota({ usedPercent: 50 }, { stale: true, capturedAt: iso(now - hour) }),
  ]);
  expect(panel.views[0].pace).toBe("10 points over even pace, read 1h ago");
});

test("a window that resets between reads turns expired at once", () => {
  const panel = panelFor([quota()]);
  panel.tick(now + 2 * hour);
  expect(panel.views[0]).toMatchObject({ used: "–", left: "Window has reset" });
});

test("an inferred Codex session burns its quota", () => {
  const codex = quota({}, { id: "codex-week", provider: "codex" });
  const session = { id: "c", provider: "codex", status: "active-inferred" };
  expect(panelFor([codex], now, [session]).views[0].burning).toBe(true);
  expect(
    panelFor([codex], now, [{ ...session, status: "recent" }]).views[0].burning,
  ).toBe(false);
});

test("long ranges group by calendar week even when days are missing", () => {
  const daily = [];
  for (let i = 0; i < 140; i++) {
    const day = new Date(2025, 7, 4 + i);
    if (i % 9 === 4) continue;
    const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    daily.push(bucket(date, 1, 1, 1));
  }
  const { cols, live } = NowPanel({ ...sample(), daily }).usage;
  expect(cols).toHaveLength(20);
  expect(cols[1].label).toBe("Week of 2025-08-11");
  expect(live).toBeNull();
});

test("only a bucket that holds today is marked as now", () => {
  expect(NowPanel(sample()).usage.live).toBeNull();
  const store = sample();
  store.daily.push(bucket("2026-01-10", 1, 1, 1));
  expect(NowPanel(store).usage.live).not.toBeNull();
});

test("a zero metric is not reported as no usage, nor a zero baseline as no period", () => {
  const store = sample();
  store.daily = [bucket("2026-01-03", 10, 0, 1)];
  store.previous.daily = [bucket("2025-12-31", 0, 0, 0)];
  const panel = NowPanel(store);
  panel.metric = "saved";
  expect(panel.usage.hasData).toBe(true);
  expect(panel.metrics[2].change).toBe("No baseline");
  expect(NowPanel({ ...store, previous: null }).metrics[2].change).toBe(
    "No earlier period",
  );
});

test("quota errors and an unreadable budget are named", () => {
  const stats = {
    usageLimits: { error: null },
    codexUsageLimits: { error: "HTTP 401" },
    budget: { loaded: false, error: "bad JSON" },
  };
  const panel = NowPanel({ ...sample(), stats, monthDaily: [] });
  expect(panel.quotaErrors).toEqual(["Codex quota: HTTP 401"]);
  expect(panel.month.budget).toBe("Unavailable");
});

test("only a busy session, on any host, burns a quota", () => {
  const used = quota({}, { buckets: [{ tMs: now, tokens: 5 }] });
  const burning = (sessions: object[]) =>
    panelFor([used], now + 60000, sessions).views[0].burning;
  const remote = { provider: "claude", id: "s1", host: "h2", status: "busy" };
  expect(burning([remote])).toBe(true);
  expect(burning([{ ...remote, status: "idle" }])).toBe(false);
  expect(burning([])).toBe(false);
});

test("a quota name near the floor stays clear of the axis labels", () => {
  const panel = panelFor([
    quota({ usedPercent: 90 }),
    quota({ usedPercent: 1 }, { id: "codex-week" }),
  ]);
  const { lines, b } = panel.pace;
  expect(lines.find((line: any) => !line.on).tag.y).toBeLessThan(b);
});

test("live rows from another host carry its name and stay out of this cockpit", () => {
  const session = {
    provider: "claude",
    id: "s1",
    projectName: "app",
    status: "busy",
    updatedAt: iso(now),
  };
  const remote = { ...session, status: "idle", host: "h2", hostName: "mac" };
  const store: any = {
    nowTick: now,
    quotaWindows: [],
    liveSessions: [session, remote],
    liveHosts: [
      { name: "mac", status: "online" },
      { name: "nas", status: "offline" },
      { name: "old", status: "outdated" },
    ],
    hosts: [{ id: "h1", local: true }, { id: "h2" }],
    hostKey: "all",
    cockpitUp: true,
  };
  const panel = NowPanel(store);
  panel.tick(now + 60000);
  const [mine, theirs] = panel.live;
  expect(mine).toMatchObject({ provider: "Claude", opens: true });
  expect(theirs).toMatchObject({ provider: "Claude on mac", opens: false });
  expect(mine.id).not.toBe(theirs.id);
  expect(mine.spans[0].status).toBe("busy");
  expect(theirs.spans[0].status).toBe("idle");
  expect(panel.hostNotes).toEqual([
    "nas is offline.",
    "old needs a monitor update to share live sessions.",
  ]);

  store.hostKey = "h2";
  expect(panel.live.map((row: any) => row.session.host)).toEqual(["h2"]);
  store.hostKey = "h1";
  expect(panel.live.map((row: any) => row.session.host)).toEqual([undefined]);
});

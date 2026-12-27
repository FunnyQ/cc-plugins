import { expect, test } from "bun:test";

const modules: string = "./dist/modules/";
const { NowPanel } = await import(modules + "panel-now.js");
const { createStore } = await import(modules + "store.js");
const { heightAt, scorchedId } = await import(modules + "stage.js");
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
  expect(panel.slabs).toEqual([]);
  expect(panel.graph).toBeNull();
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
  expect(over.slabs[1]).toMatchObject({
    left: 25,
    timeLeft: 40,
    outcome: {
      tone: "over",
      title: "Out Sat 13:00",
      note: "1 hour before reset",
    },
  });
  expect(over.graph.isOver).toBe(true);

  const full = panelFor([calm, quota({ usedPercent: 100 })]);
  expect(full.state).toBe("full");
  expect(full.verdict.lead).toBe("Claude 5-hour is used up.");
  expect(full.slabs[1].outcome).toEqual({
    tone: "full",
    title: "Used up",
    note: "Back in 2 hours",
  });
  expect(full.graph.lines.at(-1).ahead).toBe("");

  const ok = panelFor([calm]);
  expect(ok.state).toBe("ok");
  expect(ok.verdict.lead).toBe("Every quota lasts to its reset.");
  expect(ok.slabs[0].outcome).toMatchObject({
    tone: "ok",
    title: "Lasts",
    note: "83% spare at reset",
  });
});

test("missing, expired and undated readings are never shown as unused quota", () => {
  const [unknown, expired, undated] = [
    panelFor([quota({ usedPercent: null })]).views[0],
    panelFor([quota({ usedPercent: 100 })], now + 2 * hour).views[0],
    panelFor([quota({ resetAt: null })]).views[0],
  ];
  expect(unknown).toMatchObject({
    remaining: "–",
    full: false,
    over: false,
    pace: "Waiting for a reading",
  });
  expect(expired).toMatchObject({
    remaining: "–",
    full: false,
    over: false,
    countdown: "Window has reset",
  });
  expect(undated).toMatchObject({
    remaining: "40%",
    over: false,
    countdown: "Reset time unknown",
  });
  expect(panelFor([quota({ resetAt: null })]).verdict.lead).toBe(
    "No forecast yet.",
  );
  expect(panelFor([quota({ resetAt: null })]).graph).toBeNull();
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
  expect(panel.slabs[0].outcome).toEqual({
    tone: "over",
    title: "Due out 11:40",
    note: "Last read 1h ago",
  });
});

test("the clock moves the countdown and the pace marker between readings", () => {
  const panel = panelFor([quota()]);
  expect(panel.views[0]).toMatchObject({
    elapsed: 60,
    countdown: "Resets in 02:00:00",
    pace: "On even pace",
  });
  panel.tick(now + hour);
  expect(panel.views[0]).toMatchObject({
    elapsed: 80,
    countdown: "Resets in 01:00:00",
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
  expect(panel.views[0]).toMatchObject({
    remaining: "–",
    countdown: "Window has reset",
  });
});

test("an inferred Codex session burns its quota", () => {
  const codex = quota({}, { id: "codex-week", provider: "codex" });
  const session = { id: "c", provider: "codex", status: "active-inferred" };
  expect(panelFor([codex], now, [session]).views[0].burning).toBe(true);
  expect(
    panelFor([codex], now, [{ ...session, status: "recent" }]).views[0].burning,
  ).toBe(false);
});

test("quota errors and an unreadable budget are named", () => {
  const stats = {
    usageLimits: { error: null },
    codexUsageLimits: { error: "HTTP 401" },
    budget: { loaded: false, error: "bad JSON" },
  };
  const panel = NowPanel({
    nowTick: now,
    quotaWindows: [],
    liveSessions: [],
    stats,
    monthDaily: [],
  });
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

test("a bar covers its shadow exactly when the quota lasts", () => {
  for (const usedPercent of [20, 59, 61, 90]) {
    const [slab] = panelFor([quota({ usedPercent })]).slabs;
    expect(slab.left > slab.timeLeft).toBe(slab.outcome.tone === "ok");
  }
});

test("the graph reads history before now and the forecast after it", () => {
  const panel = panelFor([quota({ usedPercent: 75 })]);
  const { l, r } = panel.graph;
  panel.hoverX = l;
  expect(panel.graph.reading.left).toBe("100% left");
  panel.hoverX = l + (r - l) * 0.7;
  expect(panel.graph.reading).toMatchObject({
    time: "Sat 12:30",
    left: "13% left, forecast",
  });
  panel.stepGraph({ key: "Escape" });
  expect(panel.graph.reading).toBeNull();
});

test("the graph draws every quota, with the picked one in front", () => {
  const weekly = quota(
    { usedPercent: 10 },
    { id: "claude-week", label: "Claude Weekly" },
  );
  const panel = panelFor([quota({ usedPercent: 75 }), weekly]);
  expect(panel.graph.lines.map((line: any) => line.id)).toEqual([
    "claude-week",
    "claude-5h",
  ]);
  panel.pick("claude-week");
  expect(panel.graph.lines.at(-1)).toMatchObject({
    id: "claude-week",
    on: true,
  });
  expect(panel.graph.dry).toBeNull();
});

test("the graph burns down from full to the quota left", () => {
  const { t, b, lines } = panelFor([quota({ usedPercent: 75 })]).graph;
  const [line] = lines;
  expect(line.points[0].y).toBe(t);
  expect(line.head.y).toBeCloseTo(b - (b - t) * 0.25);
  expect(line.end.y).toBe(b);
});

test("a curve reads its height between points and holds it past the end", () => {
  const curve = [
    { x: 0, y: 40 },
    { x: 10, y: 80 },
  ];
  expect(heightAt(curve, 5)).toBe(60);
  expect(heightAt(curve, 40)).toBe(80);
});

test("the tab icon draws the block and its shadow to scale", () => {
  const svg = decodeURIComponent(
    tabIcon("over", { left: 25, time: 50 }).split(",")[1]!,
  );
  const widths = [...svg.matchAll(/width="([\d.]+)"/g)].map((m) =>
    Number(m[1]),
  );
  const [shade, solid] = widths.slice(-2);
  expect(shade! / solid!).toBeCloseTo(2, 0);
});

test("only the frontmost burning plate chars, wherever the focus is", () => {
  const weekly = { id: "weekly", burning: true };
  const fiveHour = { id: "five-hour", burning: true };
  const codex = { id: "codex", burning: false };
  expect(scorchedId([fiveHour, weekly, codex])).toBe("weekly");
  expect(scorchedId([codex, weekly, fiveHour])).toBe("five-hour");
  expect(scorchedId([codex])).toBeUndefined();
});

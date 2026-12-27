import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";

type Stub = Record<string, any>;
const g = globalThis as Stub;
const dist = `${import.meta.dir}/../dashboard/dist`;

const store: Stub = {
  selectedSessionId: null,
  selectedProject: null,
  selectedProvider: "claude",
  awaitingCall: false,
  subscribe() {},
};
mock.module(`${dist}/app.js`, () => ({ store }));
mock.module(`${dist}/modules/attention.js`, () => ({
  raiseAttention() {},
  clearAttention() {},
}));
mock.module(`${dist}/modules/latest-indicator.js`, () => ({
  createLatestIndicator: (root: Stub) => ({
    atBottom: () =>
      root.scrollHeight - root.scrollTop - (root.clientHeight ?? 0) < 64,
    notify() {},
    reset() {},
    setEnabled() {},
    scrollToBottom() {},
  }),
}));
mock.module(`${dist}/vendor/purify.es.mjs`, () => ({
  default: { addHook() {}, sanitize: (s: string) => s },
}));

const { initPermissionModal } = await import(
  `${dist}/modules/permission-modal.js`
);
const { initTranscript } = await import(`${dist}/modules/transcript.js`);
const { formatAnswer, initDecisionLog, splitAnswer } = await import(
  `${dist}/modules/decision-log.js`
);

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

let resized: Array<() => void> = [];
let eventSources: FakeEventSource[] = [];
let rafQueue: Array<() => void> = [];
let timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
let fetches: string[] = [];
let fetchImpl: (url: string, init?: Stub) => Promise<Stub>;

class FakeEventSource {
  listeners: Record<string, (e: Stub) => void> = {};
  onmessage: ((e: Stub) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    eventSources.push(this);
  }
  addEventListener(type: string, fn: (e: Stub) => void) {
    this.listeners[type] = fn;
  }
  close() {
    this.closed = true;
  }
  send(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

const fakeEl = (): Stub => {
  const el: Stub = {
    hidden: false,
    textContent: "",
    children: [] as Stub[],
    dataset: {},
    classes: new Set<string>(),
    listeners: {} as Record<string, () => void>,
    scrollTop: 0,
    scrollHeight: 0,
    classList: {
      add: (c: string) => el.classes.add(c),
      remove: (c: string) => el.classes.delete(c),
      toggle: (c: string, on: boolean) =>
        on ? el.classes.add(c) : el.classes.delete(c),
    },
    setAttribute() {},
    addEventListener(type: string, fn: () => void) {
      el.listeners[type] = fn;
    },
    appendChild: (c: Stub) => el.children.push(c),
    insertBefore: (c: Stub) => el.children.push(c),
    remove() {},
    querySelectorAll: () => el.children,
  };
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => html,
    set: (v: string) => {
      html = v;
      if (v === "") el.children = [];
    },
  });
  return el;
};

const fakeRoot = (): Stub => {
  const parts: Record<string, Stub> = {};
  const root = fakeEl();
  root.querySelector = (sel: string) => (parts[sel] ??= fakeEl());
  root.parts = parts;
  return root;
};

const GLOBALS = [
  "EventSource",
  "ResizeObserver",
  "requestAnimationFrame",
  "setTimeout",
  "clearTimeout",
  "fetch",
  "document",
  "window",
  "setInterval",
];
const saved = new Map(GLOBALS.map((k) => [k, g[k]]));
afterEach(() => {
  for (const [k, v] of saved) {
    if (v === undefined) delete g[k];
    else g[k] = v;
  }
});

beforeEach(() => {
  eventSources = [];
  rafQueue = [];
  timers = [];
  fetches = [];
  store.selectedSessionId = null;
  store.awaitingCall = false;
  fetchImpl = async (url) => {
    if (url === "/api/token")
      return { ok: true, json: async () => ({ token: "tok" }) };
    return { ok: true, json: async () => ({}) };
  };
  resized = [];
  g.ResizeObserver = class {
    constructor(fn: () => void) {
      resized.push(fn);
    }
    observe() {}
  };
  g.EventSource = FakeEventSource;
  g.requestAnimationFrame = (fn: () => void) => rafQueue.push(fn);
  g.setTimeout = (fn: () => void, ms: number) => {
    timers.push({ fn, ms, live: true });
    return timers.length;
  };
  g.clearTimeout = (id: number) => {
    if (timers[id - 1]) timers[id - 1]!.live = false;
  };
  g.fetch = (url: string, init?: Stub) => {
    fetches.push(url);
    return fetchImpl(url, init);
  };
  g.document = {
    hidden: false,
    addEventListener() {},
    createElement: () => fakeEl(),
  };
});

const flushRaf = () => {
  for (const fn of rafQueue.splice(0)) fn();
};

describe("permission-modal.js", () => {
  const setup = async (session: string | null = null) => {
    store.selectedSessionId = session;
    const root = fakeRoot();
    const modal = initPermissionModal(root);
    await flush();
    return { root, modal, es: eventSources.at(-1)! };
  };
  const request = (id: string) => ({
    type: "request",
    request_id: id,
    tool_name: "Bash",
  });
  const note = (root: Stub) => root.parts[".perm-modal__note"];

  test("a deep-linked initial selection opens exactly one stream, since subscribe only fires on later changes", async () => {
    const { es } = await setup("sess-1");
    expect(eventSources).toHaveLength(1);
    expect(es.url).toContain("session=sess-1");
    expect(es.url).toContain("token=tok");
  });

  test("a resolved frame for a request the own verdict already closed does not touch the next request", async () => {
    const { root, modal, es } = await setup("sess-1");
    es.send(request("A"));
    const actions = root.parts[".perm-modal__actions"];
    const allow = actions.children.find((b: Stub) => b.textContent === "Allow");
    allow.listeners.click();
    await flush();
    expect(modal.activeRequestId).toBeNull();

    es.send(request("B"));
    es.send({ type: "resolved", request_id: "A", source: "elsewhere" });
    expect(modal.activeRequestId).toBe("B");
    expect(modal.overlay.isOpen).toBe(true);
    expect(root.classes.has("is-dimmed")).toBe(false);
    expect(note(root).hidden).toBe(true);
  });

  test("a resolved frame from elsewhere dims the card and closes it after the linger; a ui one closes at once; a stranger's is ignored", async () => {
    const { root, modal, es } = await setup("sess-1");

    es.send(request("A"));
    es.send({ type: "resolved", request_id: "other", source: "ui" });
    expect(modal.overlay.isOpen).toBe(true);

    es.send({ type: "resolved", request_id: "A", source: "elsewhere" });
    expect(root.classes.has("is-dimmed")).toBe(true);
    expect(note(root).textContent).toBe("已在別處處理");
    expect(modal.overlay.isOpen).toBe(true);
    const linger = timers.filter((t) => t.live).at(-1)!;
    expect(linger.ms).toBe(1_800);
    linger.fn();
    expect(modal.overlay.isOpen).toBe(false);

    es.send(request("B"));
    es.send({ type: "resolved", request_id: "B", source: "ui" });
    expect(modal.overlay.isOpen).toBe(false);
  });
});

describe("transcript.js", () => {
  test("loadingOlder clears one frame after the anchor-restore scroll, so that scroll cannot start a second fetch", async () => {
    store.selectedSessionId = "sess-1";
    const root = fakeRoot();
    root.scrollTop = 0;
    root.scrollHeight = 1000;
    let release = () => {};
    fetchImpl = async (url) => {
      if (url.startsWith("/api/transcript/history")) {
        await new Promise<void>((r) => (release = r));
        return {
          ok: true,
          json: async () => ({
            entries: [
              {
                uuid: `u${fetches.length}`,
                type: "user",
                message: { content: "Fix the login" },
              },
            ],
            historyStart: 50,
            hasMore: true,
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    };
    initTranscript(root);
    eventSources[0]!.listeners["backlog-done"]!({
      data: JSON.stringify({ historyStart: 100, hasMore: true }),
    });
    const history = () => fetches.filter((u) => u.includes("/history")).length;

    root.listeners.scroll!();
    expect(history()).toBe(1);
    root.listeners.scroll!();
    expect(history()).toBe(1);

    release();
    await flush();
    root.listeners.scroll!();
    expect(history()).toBe(1);

    flushRaf();
    root.listeners.scroll!();
    expect(history()).toBe(2);
  });
});

describe("transcript.js history cursor", () => {
  test("a page that cannot move the cursor is stepped over, or every older turn stays unreachable", async () => {
    store.selectedSessionId = "sess-1";
    const root = fakeRoot();
    fetchImpl = async () => ({
      ok: true,
      json: async () => ({
        entries: [],
        historyStart: 5_000_000,
        hasMore: true,
      }),
    });
    initTranscript(root);
    eventSources[0]!.listeners["backlog-done"]!({
      data: JSON.stringify({ historyStart: 5_000_000, hasMore: true }),
    });
    await flush();
    flushRaf();
    const cursors = fetches
      .map((u) => u.match(/before=(\d+)/)?.[1])
      .filter(Boolean);
    expect(cursors.slice(0, 2)).toEqual(["5000000", "2902848"]);
  });
});

describe("transcript.js older turns", () => {
  test("one request to go back reads on until it reaches a prompt, and then the button says so", async () => {
    store.selectedSessionId = "sess-1";
    const root = fakeRoot();
    const work = {
      type: "assistant",
      message: { content: [{ type: "text", text: "still on it" }] },
    };
    const ask = { type: "user", message: { content: "Fix the login" } };
    const pages = [
      { entries: [work], historyStart: 900, hasMore: true },
      { entries: [work], historyStart: 800, hasMore: true },
      { entries: [ask], historyStart: 700, hasMore: true },
    ];
    fetchImpl = async () => ({
      ok: true,
      json: async () => pages.shift() ?? { entries: [], hasMore: false },
    });
    initTranscript(root);
    eventSources[0]!.listeners["backlog-done"]!({
      data: JSON.stringify({ historyStart: 1000, hasMore: true }),
    });
    for (let i = 0; i < 8; i++) await flush();
    const cursors = fetches
      .map((u) => u.match(/before=(\d+)/)?.[1])
      .filter(Boolean);
    expect(cursors).toEqual(["1000", "900", "800"]);
  });
});

describe("transcript.js at the end", () => {
  test("a height change keeps the end in view, unless the person has scrolled away", () => {
    store.selectedSessionId = "sess-1";
    const root = fakeRoot();
    root.scrollHeight = 1000;
    root.clientHeight = 500;
    initTranscript(root);
    root.scrollTop = 500;
    root.listeners.scroll!();
    root.scrollHeight = 1040;
    for (const fn of resized) fn();
    expect(root.scrollTop).toBe(1040);

    root.scrollTop = 200;
    root.listeners.scroll!();
    root.scrollHeight = 1080;
    for (const fn of resized) fn();
    expect(root.scrollTop).toBe(200);
  });
});

describe("transcript.js first turn", () => {
  test("the top says it is the start once nothing older is left, or it reads as a failed load", () => {
    store.selectedSessionId = "sess-1";
    const root = fakeRoot();
    initTranscript(root);
    const shown = () =>
      Object.values(root.parts).some((el) =>
        String((el as Stub).innerHTML).includes("Start of this session"),
      );
    expect(shown()).toBe(false);
    eventSources[0]!.send({
      uuid: "a",
      type: "user",
      message: { content: "Fix the login" },
    });
    eventSources[0]!.listeners["backlog-done"]!({
      data: JSON.stringify({ historyStart: 0, hasMore: false }),
    });
    expect(shown()).toBe(true);
  });
});

describe("transcript.js scrolling back", () => {
  const stuckAtTop = async () => {
    store.selectedSessionId = "sess-1";
    const root = fakeRoot();
    root.scrollTop = 0;
    root.scrollHeight = 1000;
    root.clientHeight = 500;
    let cursor = 1000;
    fetchImpl = async () => ({
      ok: true,
      json: async () => ({
        entries: [
          {
            uuid: `u${cursor}`,
            type: "user",
            message: { content: "Fix the login" },
          },
        ],
        historyStart: (cursor -= 100),
        hasMore: true,
      }),
    });
    initTranscript(root);
    eventSources[0]!.listeners["backlog-done"]!({
      data: JSON.stringify({ historyStart: 1000, hasMore: true }),
    });
    for (let i = 0; i < 6; i++) {
      await flush();
      flushRaf();
    }
    return {
      root,
      history: () => fetches.filter((u) => u.includes("/history")).length,
    };
  };

  test("a page that adds no height keeps loading, since no further scroll event can come", async () => {
    const { root, history } = await stuckAtTop();
    const before = history();
    root.scrollTop = 0;
    root.listeners.scroll!();
    for (let i = 0; i < 3; i++) {
      await flush();
      flushRaf();
    }
    expect(history()).toBeGreaterThan(before + 1);
  });

  test("a wheel turn up loads older turns when the transcript is too short to scroll", async () => {
    const { root, history } = await stuckAtTop();
    root.scrollHeight = 500;
    root.scrollTop = 0;
    for (let i = 0; i < 3; i++) {
      await flush();
      flushRaf();
    }
    const before = history();
    root.listeners.wheel!({ deltaY: -100 });
    expect(history()).toBe(before + 1);
  });
});

describe("a hidden tab", () => {
  const visibility = () => {
    const fns: Array<() => void> = [];
    g.document.addEventListener = (type: string, fn: () => void) => {
      if (type === "visibilitychange") fns.push(fn);
    };
    return (hidden: boolean) => {
      g.document.hidden = hidden;
      for (const fn of fns) fn();
    };
  };
  const say = (uuid: string) => ({
    uuid,
    type: "assistant",
    message: { content: [{ type: "text", text: uuid }] },
  });
  const done = { data: JSON.stringify({ historyStart: 0, hasMore: false }) };

  test("the transcript frees its connection, or a third tab can load nothing", () => {
    const setHidden = visibility();
    store.selectedSessionId = "sess-1";
    initTranscript(fakeRoot());
    const first = eventSources[0]!;
    first.send(say("a"));
    first.listeners["backlog-done"]!(done);
    setHidden(true);
    expect(first.closed).toBe(true);

    setHidden(false);
    expect(eventSources).toHaveLength(2);
    eventSources[1]!.send(say("a"));
    eventSources[1]!.send(say("b"));
    eventSources[1]!.listeners["backlog-done"]!(done);
    expect(eventSources).toHaveLength(2);
  });

  test("a transcript that moved on past the replayed lines is read afresh, not joined over the gap", () => {
    const setHidden = visibility();
    store.selectedSessionId = "sess-1";
    initTranscript(fakeRoot());
    eventSources[0]!.send(say("a"));
    eventSources[0]!.listeners["backlog-done"]!(done);
    setHidden(true);
    setHidden(false);
    eventSources[1]!.send(say("z"));
    eventSources[1]!.listeners["backlog-done"]!(done);
    expect(eventSources[1]!.closed).toBe(true);
    expect(eventSources).toHaveLength(3);
  });

  test("the decision stream frees its connection and comes back", () => {
    const setHidden = visibility();
    store.selectedProject = "/repo";
    store.selectedSessionId = "s1";
    store.sessions = [];
    store.subscribeSessions = () => {};
    g.setInterval = () => 0;
    const root = fakeRoot();
    root.closest = () => null;
    initDecisionLog(root);
    setHidden(true);
    expect(eventSources[0]!.closed).toBe(true);
    setHidden(false);
    expect(eventSources).toHaveLength(2);
  });
});

describe("decision-log.js", () => {
  test("booting with a selected session opens its decision stream", () => {
    store.selectedProject = "/repo";
    store.selectedSessionId = "s1";
    store.sessions = [];
    store.subscribeSessions = () => {};
    g.window = {
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      addEventListener() {},
    };
    g.setInterval = () => 0;
    const root = fakeRoot();
    root.closest = () => null;
    initDecisionLog(root);
    expect(eventSources.map((es) => es.url)).toContain(
      "/api/log/stream?project=%2Frepo&session=s1",
    );
  });

  test("an answer composed from an option and a comment splits back into the same two parts", () => {
    const combined = formatAnswer("Use Postgres", "Keep it boring\nplease");
    expect(splitAnswer(combined)).toEqual({
      option: "Use Postgres",
      instructions: "Keep it boring\nplease",
    });
  });

  test("an option-only or comment-only answer is bare text, which splitAnswer leaves to the caller", () => {
    expect(formatAnswer("Use Postgres", "")).toBe("Use Postgres");
    expect(formatAnswer("", "just do it")).toBe("just do it");
    expect(splitAnswer("Use Postgres")).toBeNull();
  });
});

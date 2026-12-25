import { Glob } from "bun";
import { expect, test, mock, spyOn } from "bun:test";
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

const dist = join(import.meta.dir, "dist");
const read = (file: string) => readFileSync(join(dist, file), "utf8");
const names = [
  "now",
  "spend",
  "cache",
  "allocation",
  "sessions",
  "rhythm",
  "system",
];
const load = (name: string) => import("./dist/modules/" + name + ".js");
const { createRoot, bootShell, PANELS } = await load("shell");
const { createStore } = await load("store");
const html = read("partials/shell.html");
const index = read("index.html");

function references() {
  const refs: { file: string; url: string }[] = [];
  for (const file of new Glob("**/*.{html,js,css}").scanSync(dist)) {
    if (file.startsWith("vendor/")) continue;
    const source = read(file);
    const paths = [
      ...source.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/g),
      ...source.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]*?))\s*\)/g),
      ...source.matchAll(/\bimport\s+(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g),
    ];
    if (file.endsWith(".js"))
      paths.push(...source.matchAll(/["'`](\/partials\/[^"'`$]*)["'`]/g));
    const urls = paths.map((m) => m[1] ?? m[2] ?? m[3]!);
    for (const m of source.matchAll(/data-partial=["']([^"']+)["']/g))
      urls.push("/partials/" + m[1] + ".html");
    for (const url of urls) refs.push({ file, url });
  }
  return refs;
}

const refs = references();
const targets = new Set(
  refs
    .filter(({ url }) => !url.startsWith("data:") && !url.startsWith("#"))
    .map(({ file, url }) =>
      url.startsWith("/")
        ? resolve(dist, url.slice(1))
        : resolve(dist, dirname(file), url),
    ),
);

test("dist references resolve inside dist or to shell IDs", () => {
  for (const { url } of refs) {
    if (url === "#now") expect(PANELS).toContain("now");
    else if (url.startsWith("#"))
      expect(html).toContain('id="' + url.slice(1) + '"');
  }
  for (const file of targets) {
    const path = realpathSync(file);
    expect(path.startsWith(dist + sep)).toBe(true);
    expect(statSync(path).isFile()).toBe(true);
  }
  expect(refs.map(({ url }) => url)).toContain("/partials/shell.html");
  expect(refs).toContainEqual({ file: "app.js", url: "/vendor/petite-vue.es.js" });
});

test("every non-vendor file except index.html and the font licence is referenced", () => {
  const orphans = [...new Glob("**/*").scanSync({ cwd: dist, dot: true })]
    .filter(
      (file) =>
        file !== "index.html" &&
        file !== "fonts/OFL.txt" &&
        !file.startsWith("vendor/") &&
        !targets.has(join(dist, file)),
    )
    .sort();
  expect(orphans).toEqual([]);
});

test("ordered styles, mount scope, host picker, tabs and slots", () => {
  expect(
    [...index.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]),
  ).toEqual(
    ["tokens", "shell", ...names.map((n) => "panel-" + n)].map(
      (n) => "/styles/" + n + ".css",
    ),
  );
  expect(html).toMatch(/<div\b[^>]*id="app"[^>]*\bv-scope\b/);
  const host = html.match(/<select\b[^>]*store\.setHost[^>]*>/)?.[0];
  expect(host).toBeDefined();
  expect(host).not.toContain("disabled");
  expect(
    [...html.matchAll(/data-partial="panel-([^"]+)"/g)].map((m) => m[1]),
  ).toEqual(names);
  expect(html.match(/<button\b[^>]*role="tab"/g)).toHaveLength(names.length);
  expect(html).toContain('id="tip"');
});

test("the tab bar precedes the board and connects each tab to its panel", () => {
  expect(html.indexOf('class="tabs"')).toBeLessThan(
    html.indexOf('class="board"'),
  );
  expect(html).not.toContain("aria-orientation");
  for (const name of names) {
    const tab = html.match(new RegExp(`<button[^>]*id="tab-${name}"[^>]*>`))?.[0];
    const panel = html.match(new RegExp(`<div[^>]*id="panel-${name}"[^>]*>`))?.[0];
    expect(tab).toContain(`aria-controls="panel-${name}"`);
    expect(panel).toContain(`aria-labelledby="tab-${name}"`);
    expect(panel).toContain('role="tabpanel"');
  }
});

test("panel factories and active panel", async () => {
  expect(PANELS).toEqual(names);
  const panels = Object.fromEntries(names.map((n) => [n, { name: n }]));
  const store = { panel: "now" };
  const root = createRoot(store, panels, fakeDocument());
  for (const name of names) {
    expect(read("partials/panel-" + name + ".html")).not.toContain("v-scope");
    const factory = name[0]!.toUpperCase() + name.slice(1) + "Panel";
    expect(typeof (await load("panel-" + name))[factory]).toBe("function");
    store.panel = name;
    expect(root.active).toBe(panels[name]);
  }
});

function tokens(selector: RegExp) {
  const block = read("styles/tokens.css").match(selector)![1]!;
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([^;]+)/g)].map((m) => [m[1]!, m[2]!]),
  );
}
const light = tokens(/:root\s*\{([^}]+)\}/);
const dark = tokens(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/);

test("dark restates every colour token", () => {
  const colours = Object.keys(light).filter((key) =>
    light[key]!.startsWith("oklch("),
  );
  expect(colours.length).toBeGreaterThan(30);
  expect(colours.filter((key) => !dark[key])).toEqual([]);
});

function luminance(token: string) {
  const [L, C, h] = token.match(/[\d.]+/g)!.map(Number) as [
    number,
    number,
    number,
  ];
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (n: number) => Math.min(1, Math.max(0, n));
  return (
    0.2126 * clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) +
    0.7152 * clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) +
    0.0722 * clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  );
}
function contrast(one: string, two: string) {
  const [low, high] = [luminance(one), luminance(two)].sort((a, b) => a - b);
  return (high! + 0.05) / (low! + 0.05);
}

for (const [theme, set] of Object.entries({ light, dark }))
  test("text and quota tones stay readable in " + theme, () => {
    const pairs = [
      ["ink", "ground"],
      ["ink-2", "ground"],
      ["ink-2", "sunken"],
      ["alarm", "ground"],
      ["caution", "ground"],
      ...["ok", "over", "full"].flatMap((state) =>
        [
          "field-" + state + "-ink",
          "alarm",
          "tone-claude-weekly",
          "tone-claude-short",
          "tone-codex-weekly",
          "tone-codex-short",
        ].map((ink) => [ink, "field-" + state]),
      ),
    ];
    const low = pairs
      .map(
        ([ink, ground]) =>
          [ink, ground, contrast(set[ink!]!, set[ground!]!)] as const,
      )
      .filter(([, , ratio]) => ratio < 4.5);
    expect(low).toEqual([]);
  });

test("fonts are the three local Schibsted weights", () => {
  expect(readdirSync(join(dist, "fonts")).sort()).toEqual([
    "OFL.txt",
    "schibsted-400.woff2",
    "schibsted-500.woff2",
    "schibsted-700.woff2",
  ]);
  expect(existsSync(join(dist, "assets"))).toBe(false);
  expect(light["f-ui"]).toBe('"Schibsted Grotesk", system-ui, sans-serif');
});

test("shared selectors", () => {
  const selectors = [...read("styles/shell.css").matchAll(/([^{}]+)\{/g)]
    .map((m) => m[1])
    .join("\n");
  for (const name of "block c4 c5 c7 c8 big sub warn notice n kv seg btn scroll click sw legend badge chart grid axis bar cell chip sk".split(
    " ",
  ))
    expect(selectors).toMatch(new RegExp("\\." + name + "(?![\\w-])"));
  for (const q of "012345e")
    expect(selectors).toContain('.cell[data-q="' + q + '"]');
});

function target() {
  const listeners = new Map<string, Set<(event: object) => void>>();
  return {
    listeners,
    addEventListener(key: string, fn: (event: object) => void) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key)!.add(fn);
    },
    removeEventListener(key: string, fn: (event: object) => void) {
      const set = listeners.get(key);
      set?.delete(fn);
      if (!set?.size) listeners.delete(key);
    },
    fire(key: string, event = {}) {
      listeners.get(key)?.forEach((fn) => fn(event));
    },
  };
}
function fakeDocument() {
  return {
    ...target(),
    defaultView: target(),
    body: { dataset: {} },
    documentElement: { dataset: {} },
    getElementById: () => ({ hidden: true }),
  };
}
function cycle() {
  const doc = fakeDocument();
  const store = {
    panel: "now",
    theme: "dark",
    stop: mock(),
    syncPanel: mock(),
    setPanel: mock(),
    stepRange: mock(),
  };
  const root = createRoot(store, {}, doc);
  return { doc, store, root };
}
for (const early of [false, true])
  test(early ? "late mounted is inert" : "mount and teardown", () => {
    const { doc, store, root } = cycle();
    if (early) root.unmounted();
    root.mounted();
    expect(doc.body.dataset).toEqual(early ? {} : { panel: "now" });
    expect(doc.documentElement.dataset).toEqual(early ? {} : { theme: "dark" });
    if (!early) {
      expect([...doc.listeners.keys()].sort()).toEqual([
        "focusin",
        "focusout",
        "keydown",
        "pointerout",
        "pointerover",
      ]);
      doc.fire("keydown", { target: {}, key: "ArrowRight" });
      expect(store.stepRange.mock.calls).toEqual([[1]]);
      doc.defaultView.fire("hashchange");
      expect(store.syncPanel).toHaveBeenCalledTimes(1);
      doc.fire("hashchange");
      expect(store.syncPanel).toHaveBeenCalledTimes(1);
      root.unmounted();
    }
    expect(store.stop).toHaveBeenCalledTimes(1);
    expect(doc.listeners.size + doc.defaultView.listeners.size).toBe(0);
  });
test("range arrows skip editing and modifiers", () => {
  const { doc, store, root } = cycle();
  root.mounted();
  for (const key of ["ArrowLeft", "ArrowRight"]) {
    doc.fire("keydown", { key, target: {} });
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "SELECT" },
      { tagName: "TEXTAREA" },
      { isContentEditable: true },
    ])
      doc.fire("keydown", { key, target });
    for (const mod of ["shiftKey", "altKey"])
      doc.fire("keydown", { key, target: {}, [mod]: true });
  }
  expect(store.stepRange.mock.calls).toEqual([[-1], [1]]);
  root.unmounted();
});
test("range arrows leave keys a chart already used", () => {
  const { doc, store, root } = cycle();
  root.mounted();
  doc.fire("keydown", { key: "ArrowLeft", target: {}, defaultPrevented: true });
  expect(store.stepRange).not.toHaveBeenCalled();
  root.unmounted();
});
test("pending stats become a load error", async () => {
  const doc = fakeDocument();
  const pending = Promise.withResolvers<never>();
  const store = createStore({
    document: doc,
    storage: { getItem: () => null },
    now: Date.now,
    matchMedia: () => ({ matches: false }),
    fetch: () => pending.promise,
    setTimeout: mock(),
    clearTimeout: mock(),
  });
  const root = createRoot(store, {}, doc);
  const ready = store.refresh();
  expect(root.ready).toBe(false);
  expect(root.stateCaption).toBe("Reading the ledger.");
  expect(root.store.loading).toBe(true);
  expect(root.store.error).toBeNull();
  expect(root.store.summary.tokens).toBe(0);
  expect(root.store.window.label).toBe("");
  pending.reject(new Error("offline"));
  await ready;
  expect(root.store.loading).toBe(false);
  expect(root.store.error).toBe("offline");
  expect(root.ready).toBe(false);
  expect(root.stateCaption).toBe("Nothing to show until the server answers.");
  root.unmounted();
});

test("boot calls native timers with the global receiver required by browsers", async () => {
  const schedule = spyOn(globalThis, "setTimeout");
  const cancel = spyOn(globalThis, "clearTimeout");
  try {
    const root = { innerHTML: "", querySelectorAll: () => [] };
    const fetchShell = async () => ({ ok: true, text: async () => "<main/>" });
    expect(await bootShell(root, fetchShell, {})).toBe(true);
    expect(schedule.mock.contexts[0] === globalThis).toBe(true);
    expect(cancel.mock.contexts[0] === globalThis).toBe(true);
  } finally {
    schedule.mockRestore();
    cancel.mockRestore();
  }
});

for (const mode of ["success", "shell", "partial", "timeout"])
  test("boot " + mode, async () => {
    const slots = names.map((n) => ({
      dataset: { partial: "panel-" + n },
      innerHTML: "",
    }));
    const element = (tag: string) => ({
      tag,
      textContent: "",
      onclick: () => {},
    });
    const doc = { createElement: element, location: { reload: mock() } };
    const root = {
      innerHTML: "",
      children: [] as ReturnType<typeof element>[],
      querySelectorAll: (s: string) => (s === "[data-partial]" ? slots : []),
      replaceChildren(...children: ReturnType<typeof element>[]) {
        this.children = children;
        this.innerHTML = "";
      },
    };
    const timers = new Set<() => void>();
    const started = Promise.withResolvers<void>();
    const signals = new Set<AbortSignal>();
    const boot = bootShell(
      root,
      async (path: string, { signal }: { signal: AbortSignal }) => {
        signals.add(signal);
        if (path === "/partials/panel-spend.html" && mode === "timeout") {
          started.resolve();
          return new Promise(() => {});
        }
        const failed =
          (mode === "shell" && path === "/partials/shell.html") ||
          (mode === "partial" && path === "/partials/panel-spend.html");
        return {
          ok: !failed,
          status: failed ? 500 : 200,
          text: async () => path,
        };
      },
      doc,
      {
        setTimeout(fn: () => void, ms: number) {
          expect(ms).toBe(30000);
          timers.add(fn);
          return fn;
        },
        clearTimeout(fn: () => void) {
          timers.delete(fn);
        },
      },
    );
    if (mode === "timeout") {
      await started.promise;
      timers.forEach((fn) => fn());
    }
    expect(await boot).toBe(mode === "success");
    expect(timers.size).toBe(0);
    expect(signals.size).toBe(1);
    expect([...signals][0]!.aborted).toBe(mode !== "success");
    if (mode === "success") {
      expect(root.innerHTML).toBe("/partials/shell.html");
      expect(slots.map((s) => s.innerHTML)).toEqual(
        names.map((n) => "/partials/panel-" + n + ".html"),
      );
    } else {
      const [message, button] = root.children;
      expect(message!.textContent).toBeTruthy();
      if (mode !== "timeout")
        expect(message!.textContent).toContain(
          "Failed to load partial /partials/" +
            (mode === "shell" ? "shell" : "panel-spend") +
            ".html: HTTP 500",
        );
      expect(button!.tag).toBe("button");
      expect(button!.textContent).toBe("Reload");
      button!.onclick();
      expect(doc.location.reload).toHaveBeenCalledTimes(1);
    }
  });

test("empty usage replaces only range-bound panels", () => {
  const store = { panel: "now", summary: { tokens: 0 } };
  const root = createRoot(store, {}, fakeDocument());
  for (const name of names) {
    store.panel = name;
    const empty = ["spend", "cache", "rhythm"].includes(name);
    expect(root.empty).toBe(empty);
    expect(root.ready).toBe(!empty);
  }
  store.panel = "spend";
  store.summary.tokens = 10;
  expect(root.ready).toBe(true);
});

test("tab keys move focus and select together", () => {
  const { doc, store, root } = cycle();
  const tabs = names.map(() => ({ focus: mock() }));
  const parentElement = { querySelectorAll: () => tabs };
  root.mounted();
  for (const [key, index] of Object.entries({
    ArrowLeft: 1,
    ArrowRight: 3,
    Home: 0,
    End: names.length - 1,
  })) {
    const tab = Object.assign(tabs[2]!, { parentElement });
    const event = {
      key,
      target: { closest: () => tab },
      preventDefault: mock(),
      stopPropagation: mock(),
    };
    doc.fire("keydown", event);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(store.setPanel).toHaveBeenLastCalledWith(names[index]);
    expect(tabs[index]!.focus).toHaveBeenCalledTimes(1);
  }
  root.unmounted();
});

test("tooltip keeps plain text in bounds and hides on exit or Escape", () => {
  const { doc, root } = cycle();
  const tip = {
    hidden: true,
    style: {},
    textContent: "",
    offsetWidth: 30,
    offsetHeight: 20,
  };
  doc.getElementById = () => tip;
  Object.assign(doc.defaultView, { innerWidth: 420, innerHeight: 300 });
  const mark = {
    dataset: { tip: "<b>text</b>" },
    getBoundingClientRect: () => ({ left: 5, bottom: 20 }),
  };
  const target = { closest: () => mark };
  root.mounted();
  doc.fire("pointerover", { target, clientX: 418, clientY: 299 });
  expect(tip.hidden).toBe(false);
  expect(tip.textContent).toBe(mark.dataset.tip);
  expect(tip.style).toEqual({ left: "390px", top: "280px" });
  doc.fire("pointerout");
  expect(tip.hidden).toBe(true);
  doc.fire("focusin", { target });
  expect(tip.style).toEqual({ left: "17px", top: "32px" });
  doc.fire("keydown", { key: "Escape" });
  expect(tip.hidden).toBe(true);
  doc.fire("focusin", { target });
  doc.fire("focusout");
  expect(tip.hidden).toBe(true);
  root.unmounted();
});

test("refresh is inert while a request is in flight", () => {
  expect(html).toMatch(
    /<button\s+class="reading"\s+:disabled="store\.loading \|\| store\.refreshing"\s+@click="store\.refresh\(\)"/,
  );
});

test("composition hides empty parts and keeps the 2px floor for small ones", () => {
  expect(read("partials/panel-cache.html")).toContain(
    'v-show="part.tokens > 0"',
  );
  expect(read("styles/panel-cache.css")).toMatch(
    /\.cache-stack > i\s*\{[^}]*min-width:\s*2px/,
  );
});

test("app boot survives blocked storage", () => {
  expect(read("app.js")).toMatch(
    /try\s*\{\s*storage = localStorage;?\s*\}\s*catch/,
  );
});

test("Spend drops pending comparison bindings when a provider has no baseline", () => {
  const spend = read("partials/panel-spend.html");
  expect(spend).toContain('v-for="change in (metric.change ? [metric.change] : [])"');
  expect(spend).not.toMatch(/metric\.change\.(sign|pct)/);
  expect(spend).toContain("spend.formatPercent(change.pct)");
});

const partials = () =>
  readdirSync(join(dist, "partials")).map(
    (name) => [name, read("partials/" + name)] as const,
  );

test("every template expression compiles", () => {
  const broken: string[] = [];
  for (const [name, html] of partials()) {
    const expressions = [
      ...[...html.matchAll(/\{\{([\s\S]*?)\}\}/g)].map((m) => m[1]),
      ...[
        ...html.matchAll(
          /\s(?::[\w-]+|v-(?:if|else-if|show|roll|size|text|html))="([^"]*)"/g,
        ),
      ].map((m) => m[1]),
      ...[...html.matchAll(/\sv-for="[^"]*?\s(?:in|of)\s([^"]*)"/g)].map(
        (m) => m[1],
      ),
    ];
    for (const expression of expressions)
      try {
        new Function("return (" + expression.replaceAll("&amp;", "&") + ")");
      } catch (error) {
        broken.push(name + ": " + expression.trim() + " — " + error);
      }
  }
  expect(broken).toEqual([]);
});

// Petite Vue re-runs a block's inner effects before its v-if removes the block.
test("no v-if guards a value that its own block then reads into", () => {
  const unsafe: string[] = [];
  for (const [name, html] of partials())
    for (const [, path] of html.matchAll(/\sv-if="([\w.]+)"/g))
      if (html.includes(path + ".")) unsafe.push(name + ": " + path);
  expect(unsafe).toEqual([]);
});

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
  "overview",
  "pulse",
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
    if (url.startsWith("#")) expect(html).toContain('id="' + url.slice(1) + '"');
  }
  for (const file of targets) {
    const path = realpathSync(file);
    expect(path.startsWith(dist + sep)).toBe(true);
    expect(statSync(path).isFile()).toBe(true);
  }
  expect(refs.map(({ url }) => url)).toContain("/partials/shell.html");
  expect(refs).toContainEqual({ file: "app.js", url: "/vendor/petite-vue.es.js" });
});

test("every non-vendor file except index.html is referenced", () => {
  const orphans = [...new Glob("**/*").scanSync({ cwd: dist, dot: true })]
    .filter(
      (file) =>
        file !== "index.html" &&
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
  for (const id of ["pencil", "rough", "tip"])
    expect(html).toContain('id="' + id + '"');
});

test("the left rail precedes the board and connects each tab to its panel", () => {
  expect(html.indexOf('class="rail"')).toBeLessThan(html.indexOf('class="board"'));
  expect(html).toContain('aria-orientation="vertical"');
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
  const store = { panel: "pulse" };
  const root = createRoot(store, panels, fakeDocument());
  for (const name of names) {
    expect(read("partials/panel-" + name + ".html")).not.toContain("v-scope");
    const factory = name[0]!.toUpperCase() + name.slice(1) + "Panel";
    expect(typeof (await load("panel-" + name))[factory]).toBe("function");
    store.panel = name;
    expect(root.active).toBe(panels[name]);
  }
});

const palette = {
  leaf: ["#F0EDE4", "#2B2823"],
  "leaf-back": ["#E7E3D8", "#24221E"],
  ink: ["#26241F", "#ECE8DF"],
  "ink-2": ["#5B564B", "#B3AD9F"],
  rule: ["#26241F33", "#ECE8DF30"],
  warn: ["#A63F2C", "#E8836B"],
  caution: ["#8F6510", "#D9A842"],
  good: ["#3F6E3A", "#7FB877"],
  metal: ["#A9ABAD", "#7D7F82"],
  shadow: ["40 28 6", "0 0 0"],
  edge: ["#FFFFFFCC", "#FFFFFF1A"],
  "board-mix": ["0%", "62%"],
  s1: ["#2D6CA8", "#4A8FD0"],
  s2: ["#C2572E", "#D46A3A"],
  s3: ["#1F8A70", "#27A283"],
  s4: ["#C99414", "#C4952A"],
  s5: ["#8A4A9A", "#9A5FC2"],
  s6: ["#D0668A", "#E0668F"],
  "s-other": ["#8C877C", "#7C776D"],
  q0: ["#E3DCCB", "#39342B"],
  q1: ["#D0C09C", "#584B33"],
  q2: ["#B79C69", "#7C673D"],
  q3: ["#977842", "#A3864B"],
  q4: ["#705226", "#CAA862"],
  q5: ["#473212", "#EDD493"],
};
test("both palettes, panel hues, spacing and fonts", () => {
  expect(readdirSync(join(dist, "fonts")).sort()).toEqual([
    "archivo-latin.woff2",
    "jetbrains-mono-latin.woff2",
  ]);
  expect(existsSync(join(dist, "assets"))).toBe(false);
  const css = read("styles/tokens.css");
  function values(block: string) {
    return Object.fromEntries(
      [...block.matchAll(/--([\w-]+):([^;]+)/g)].map((m) => [
        m[1],
        m[2]!.trim().toLowerCase(),
      ]),
    );
  }
  const light = values(css.match(/:root\s*\{([^}]+)\}/)![1]!);
  const dark = values(
    css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)![1]!,
  );
  for (const [key, pair] of Object.entries(palette))
    expect([light[key], dark[key]]).toEqual(pair.map((v) => v.toLowerCase()));
  expect(names.map((n) => light["h-" + n])).toEqual([
    "#708d87",
    "#a8935f",
    "#a57868",
    "#7e9079",
    "#6c8791",
    "#74799a",
    "#8a7186",
    "#857565",
  ]);
  expect([1, 2, 3, 4, 5, 6].map((i) => light["sp" + i])).toEqual([
    "4px",
    "8px",
    "12px",
    "16px",
    "24px",
    "36px",
  ]);
  expect(light["f-ui"]).toBe('"archivo", system-ui, sans-serif');
  expect(light["f-num"]).toBe('"jetbrains mono", ui-monospace, monospace');
  for (const [name, size] of Object.entries({
    archivo: 34940,
    "jetbrains-mono": 31340,
  })) {
    const path = "fonts/" + name + "-latin.woff2";
    expect(css).toContain('url("/' + path + '")');
    expect(statSync(join(dist, path)).size).toBe(size);
  }
});
test("shared selectors", () => {
  const selectors = [...read("styles/shell.css").matchAll(/([^{}]+)\{/g)]
    .map((m) => m[1])
    .join("\n");
  for (const name of "leaf ringed tilt-a tilt-b c4 c5 c6 c7 c8 big huge sub warn num n row kv seg btn scroll click inert dot sw legend badge chart grid axis pencil bar cell mx chips chip sk stamp flag clip".split(
    " ",
  ))
    expect(selectors).toMatch(new RegExp("\\." + name + "(?![\\w-])"));
  for (const q of "012345e")
    expect(selectors).toContain('.cell[data-q="' + q + '"]');
  for (const state of ["flow", "muted"])
    expect(selectors).toContain(".stamp." + state);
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
    panel: "pulse",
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
    expect(doc.body.dataset).toEqual(early ? {} : { panel: "pulse" });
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
test("range arrows skip editing, tabs and modifiers", () => {
  const { doc, store, root } = cycle();
  root.mounted();
  for (const key of ["ArrowLeft", "ArrowRight"]) {
    doc.fire("keydown", { key, target: {} });
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "SELECT" },
      { tagName: "TEXTAREA" },
      { isContentEditable: true },
      { closest: (s: string) => (s === '[role="tab"]' ? {} : null) },
    ])
      doc.fire("keydown", { key, target });
    for (const mod of ["shiftKey", "altKey"])
      doc.fire("keydown", { key, target: {}, [mod]: true });
  }
  expect(store.stepRange.mock.calls).toEqual([[-1], [1]]);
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
  const store = { panel: "pulse", summary: { tokens: 0 } };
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
    ArrowUp: 1,
    ArrowDown: 3,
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
    /<button\s+class="btn"\s+:disabled="store\.loading \|\| store\.refreshing"\s+@click="store\.refresh\(\)"/,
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

test("Pulse drops the forecast marker when a quota reading goes stale", () => {
  const pulse = read("partials/panel-pulse.html");
  expect(pulse).toContain('v-for="end in (chart.end ? [chart.end] : [])"');
  expect(pulse).not.toMatch(/chart\.end\.(x|y|tip)/);
  expect(pulse).toContain(':data-tip="end.tip"');
});

test("Allocation uses the cell snapshot while provider columns change", () => {
  const allocation = read("partials/panel-allocation.html");
  expect(allocation).toContain(':data-tip="cell.tip"');
  expect(allocation).not.toContain("grid.cols[");
});

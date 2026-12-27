import { createApp, reactive } from "/vendor/petite-vue.es.js";
import { createStore } from "./modules/store.js";
import { bootShell, createRoot } from "./modules/shell.js";
import { installDirectives } from "./modules/directives.js";
import { tabIcon } from "./modules/tab-icon.js";
import { NowPanel } from "./modules/panel-now.js";
import { SpendPanel } from "./modules/panel-spend.js";
import { TracePanel } from "./modules/panel-trace.js";
import { AllocationPanel } from "./modules/panel-allocation.js";
import { SessionsPanel } from "./modules/panel-sessions.js";
import { RhythmPanel } from "./modules/panel-rhythm.js";
import { SystemPanel } from "./modules/panel-system.js";

if (await bootShell(document.getElementById("dashboard-root"), fetch)) {
  let storage = null;
  try {
    storage = localStorage;
  } catch {}
  const deps = {
    fetch: (...a) => fetch(...a),
    storage,
    now: () => Date.now(),
    setInterval: (...a) => setInterval(...a),
    clearInterval: (...a) => clearInterval(...a),
    setTimeout: (...a) => setTimeout(...a),
    clearTimeout: (...a) => clearTimeout(...a),
    document,
    open: (...a) => window.open(...a),
    location,
    matchMedia: (q) => matchMedia(q),
  };
  const store = reactive(createStore(deps));
  const trace = reactive(TracePanel(store));
  const panels = {
    now: reactive(NowPanel(store)),
    spend: reactive(SpendPanel(store, trace)),
    trace,
    allocation: reactive(AllocationPanel(store)),
    sessions: reactive(SessionsPanel(store, trace)),
    rhythm: reactive(RhythmPanel(store)),
    system: reactive(SystemPanel(store)),
  };
  const app = createApp(createRoot(store, panels));
  installDirectives(app);
  app.mount("#app");
  store.start();

  const { now } = panels;
  const icon = document.querySelector('link[rel="icon"]');
  setInterval(() => {
    if (document.hidden) return;
    now.tick(Date.now());
    if (!store.stats) return;
    const view = now.worst(now.views);
    const title = view
      ? `${view.remaining} left, ${view.label}`
      : "Token Atlas";
    const href = tabIcon(now.state, now.mark);
    if (document.title !== title) document.title = title;
    if (icon.href !== href) icon.href = href;
  }, 1000);
}

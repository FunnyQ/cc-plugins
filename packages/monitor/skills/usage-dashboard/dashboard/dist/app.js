import { createApp, reactive } from "/vendor/petite-vue.es.js";
import { createStore } from "./modules/store.js";
import { bootShell, createRoot } from "./modules/shell.js";
import { OverviewPanel } from "./modules/panel-overview.js";
import { PulsePanel } from "./modules/panel-pulse.js";
import { SpendPanel } from "./modules/panel-spend.js";
import { CachePanel } from "./modules/panel-cache.js";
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
  const panels = {
    overview: reactive(OverviewPanel(store)),
    pulse: reactive(PulsePanel(store)),
    spend: reactive(SpendPanel(store)),
    cache: reactive(CachePanel(store)),
    allocation: reactive(AllocationPanel(store)),
    sessions: reactive(SessionsPanel(store)),
    rhythm: reactive(RhythmPanel(store)),
    system: reactive(SystemPanel(store)),
  };
  createApp(createRoot(store, panels)).mount("#app");
  store.start();
}

import { createApp, reactive } from "/vendor/petite-vue.es.js";
import { createStore } from "./modules/store.js";
import { bootShell, createRoot, PANELS } from "./modules/shell.js";
import { PulsePanel } from "./modules/panel-pulse.js";
import { SpendPanel } from "./modules/panel-spend.js";
import { CachePanel } from "./modules/panel-cache.js";
import { AllocationPanel } from "./modules/panel-allocation.js";
import { SessionsPanel } from "./modules/panel-sessions.js";
import { RhythmPanel } from "./modules/panel-rhythm.js";
import { SystemPanel } from "./modules/panel-system.js";

if (await bootShell(document.getElementById("dashboard-root"), fetch)) {
  const deps = {
    fetch: (...a) => fetch(...a),
    storage: localStorage,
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
  const factories = {
    pulse: PulsePanel,
    spend: SpendPanel,
    cache: CachePanel,
    allocation: AllocationPanel,
    sessions: SessionsPanel,
    rhythm: RhythmPanel,
    system: SystemPanel,
  };
  const panels = Object.fromEntries(
    PANELS.map((name) => [name, reactive(factories[name](store))]),
  );
  createApp(createRoot(store, panels)).mount("#app");
  store.start();
}

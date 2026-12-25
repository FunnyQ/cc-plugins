export const PANELS = [
  "now",
  "spend",
  "cache",
  "allocation",
  "sessions",
  "rhythm",
  "system",
];

export async function bootShell(
  root,
  fetchFn,
  doc = document,
  timers = globalThis,
) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = timers.setTimeout(
      () => reject(new Error("Dashboard loading timed out.")),
      30000,
    );
  });
  async function load(path) {
    const response = await fetchFn(path, { signal: controller.signal });
    if (!response.ok)
      throw new Error(
        `Failed to load partial ${path}: HTTP ${response.status}`,
      );
    return response.text();
  }
  try {
    root.innerHTML = await Promise.race([
      load("/partials/shell.html"),
      deadline,
    ]);
    const slots = [...root.querySelectorAll("[data-partial]")];
    const partials = slots.map((slot) =>
      load(`/partials/${slot.dataset.partial}.html`),
    );
    const markup = await Promise.race([Promise.all(partials), deadline]);
    slots.forEach((slot, i) => {
      slot.innerHTML = markup[i];
    });
    return true;
  } catch (error) {
    controller.abort();
    const message = doc.createElement("p");
    message.textContent = error.message ?? String(error);
    const button = doc.createElement("button");
    button.textContent = "Reload";
    button.onclick = () => doc.location.reload();
    root.replaceChildren(message, button);
    return false;
  } finally {
    timers.clearTimeout(timer);
  }
}

export function createRoot(store, panels, doc = document) {
  let disposed = false;
  const view = doc.defaultView;
  function syncAppearance() {
    if (disposed) return;
    doc.body.dataset.panel = store.panel;
    doc.documentElement.dataset.theme = store.theme;
  }
  function syncPanel() {
    store.syncPanel();
  }
  function showTip(event) {
    const mark = event.target.closest("[data-tip]");
    if (!mark) return;
    const tip = doc.getElementById("tip");
    tip.textContent = mark.dataset.tip;
    tip.hidden = false;
    const box = mark.getBoundingClientRect();
    const x = event.clientX ?? box.left;
    const y = event.clientY ?? box.bottom;
    tip.style.left =
      Math.max(0, Math.min(x + 12, view.innerWidth - tip.offsetWidth)) + "px";
    tip.style.top =
      Math.max(0, Math.min(y + 12, view.innerHeight - tip.offsetHeight)) + "px";
  }
  function hideTip() {
    doc.getElementById("tip").hidden = true;
  }
  function keydown(event) {
    const { key, target } = event;
    if (key === "Escape") return hideTip();
    const tab = target.closest?.('[role="tab"]');
    if (tab) {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
      const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
      const index = tabs.indexOf(tab);
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[key];
      event.preventDefault();
      event.stopPropagation();
      store.setPanel(PANELS[next]);
      tabs[next].focus();
      return;
    }
    if (
      (key !== "ArrowLeft" && key !== "ArrowRight") ||
      event.defaultPrevented ||
      event.altKey ||
      event.shiftKey ||
      target.isContentEditable ||
      /^(input|select|textarea)$/i.test(target.tagName)
    )
      return;
    store.stepRange(key === "ArrowLeft" ? -1 : 1);
  }
  const listeners = {
    keydown,
    pointerover: showTip,
    pointerout: hideTip,
    focusin: showTip,
    focusout: hideTip,
  };
  return {
    store,
    ...panels,
    get active() {
      return panels[store.panel];
    },
    get empty() {
      return (
        !store.loading &&
        !store.error &&
        ["spend", "cache", "rhythm"].includes(store.panel) &&
        store.summary.tokens === 0
      );
    },
    get ready() {
      return !store.loading && !store.error && !this.empty;
    },
    get stateCaption() {
      if (store.loading) return "Reading the ledger.";
      if (store.error) return "Nothing to show until the server answers.";
      return "No usage in this range.";
    },
    syncAppearance,
    toggleTheme(event) {
      const flip = () => {
        store.toggleTheme();
        doc.documentElement.dataset.theme = store.theme;
      };
      const still = view.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!doc.startViewTransition || still) return flip();
      const box = event.currentTarget.getBoundingClientRect();
      const { style } = doc.documentElement;
      style.setProperty("--flip-x", box.x + box.width / 2 + "px");
      style.setProperty("--flip-y", box.y + box.height / 2 + "px");
      doc.startViewTransition(flip);
    },
    exportView(select) {
      const key = select.value;
      select.value = "";
      if (key === "json") store.exportJSON();
      if (key === "models") store.exportModelsCSV();
      if (key === "projects") store.exportProjectsCSV();
    },
    mounted() {
      if (disposed) return;
      syncAppearance();
      view.addEventListener("hashchange", syncPanel);
      for (const [type, listener] of Object.entries(listeners))
        doc.addEventListener(type, listener);
    },
    unmounted() {
      if (disposed) return;
      disposed = true;
      view.removeEventListener("hashchange", syncPanel);
      for (const [type, listener] of Object.entries(listeners))
        doc.removeEventListener(type, listener);
      store.stop();
    },
  };
}

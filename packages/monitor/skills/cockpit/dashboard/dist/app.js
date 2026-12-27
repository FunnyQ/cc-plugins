// petite-vue has no `watch`, so column modules subscribe to selection changes.
import { createApp, reactive } from "./vendor/petite-vue.es.js";
import {
  basename,
  groupSessionsByProject,
  needsYou,
  sessionTitle,
} from "./modules/project-rail.js";
import { readPref, writePref } from "./modules/prefs.js";
import { relTime } from "./modules/time.js";
import { initDecisionLog } from "./modules/decision-log.js";
import { initTranscript } from "./modules/transcript.js";
import { createSky } from "./modules/sky.js";
import { daylight, nextTurn, themeAt } from "./modules/daylight.js";
import { initDesignSystem } from "./modules/design-system.js";
import { initPermissionModal } from "./modules/permission-modal.js";

const POLL_MS = 3000;

let _tokenPromise = null;
function getToken(force = false) {
  if (force) _tokenPromise = null;
  if (!_tokenPromise) {
    _tokenPromise = fetch("/api/token")
      .then((r) => r.json())
      .then((j) => j.token)
      .catch(() => null);
  }
  return _tokenPromise;
}

const LEVELS = [
  { id: "gist", label: "Gist", hint: "What you asked and how it ended" },
  { id: "steps", label: "Steps", hint: "Every update and tool call" },
  { id: "full", label: "Full", hint: "Every call with its output" },
];
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const CONTROLS = {
  codex: {
    statusUrl: "/api/codex-control/status",
    sendUrl: "/api/send-codex-message",
    service: "Codex control",
    target: "Codex thread",
    retriesAuth: false,
  },
  opencode: {
    statusUrl: "/api/opencode-control/status",
    sendUrl: "/api/send-opencode-message",
    service: "OpenCode bridge",
    target: "OpenCode session",
    retriesAuth: true,
  },
};

// reactive() is idempotent, so `store` is the same proxy the template binds
// to — column modules import it to stay in sync.
export const store = reactive({
  sessions: [],
  selectedProject: null,
  selectedSessionId: null,
  selectedProvider: null,
  loaded: false,
  // Visibility cannot stand in for this switch: a browser window
  // behind the terminal still reports its tab visible.
  answerHere: false,
  scribe: false,
  scribeUser: false,
  scribeSource: "default",
  _subscribers: [],
  _sessionSubscribers: [],
  expandedOverrides: {},
  awaitingCall: false,
  callText: "",
  pane: "transcript",
  detailOpen: false,
  levels: LEVELS,
  level: readPref("level", "gist"),
  applyLevel: null,
  theme: document.documentElement.dataset.theme || "day",
  themeChoice: readPref("theme", ""),
  sky: readPref("sky", "on") === "on",
  skyAvailable: false,
  calm,
  _sky: null,
  designSystemOpen: false,
  designDocAvailable: false,
  _loadDesignSystem: null,
  _probeDesignSystem: null,
  channelMessage: "",
  channelSending: false,
  channelError: "",
  controls: {},
  relaunchCopied: false,

  get selectedProjectName() {
    return basename(this.selectedProject);
  },

  get selectedSession() {
    if (!this.selectedSessionId) return null;
    return (
      this.sessions.find(
        (x) =>
          x.sessionId === this.selectedSessionId &&
          (!this.selectedProvider || x.provider === this.selectedProvider),
      ) || null
    );
  },

  providerName(id) {
    return { codex: "Codex", opencode: "OpenCode" }[id] ?? "Claude";
  },

  get selectedLiveStatus() {
    return this.selectedSession?.liveStatus || "ended";
  },

  get statusPillLabel() {
    return this.legStatusLabel(this.selectedSession || {});
  },

  get selectedSubagents() {
    return this.selectedSession?.subagents || 0;
  },

  get canUseChannel() {
    const s = this.selectedSession;
    if (!s) return false;
    if (CONTROLS[s.provider]) {
      return s.status === "active" && this.selectedControl?.ready === true;
    }
    return s.provider === "claude" && s.channel === true;
  },

  get selectedControl() {
    const s = this.selectedSession;
    return (s && this.controls[this.controlKey(s)]) || null;
  },

  get channelDisabledTitle() {
    const s = this.selectedSession;
    if (!s) {
      return this.selectedSessionId
        ? "Session is not in cockpit manifest"
        : "Select a session";
    }
    const { service, target } = CONTROLS[s.provider] ?? {};
    if (service) {
      if (s.status !== "active") return `${target} is not active`;
      const control = this.selectedControl;
      if (!control || control.checking) return `Checking ${service}`;
      if (!control.ready) return control.error || `${service} unavailable`;
      return `Send to ${target}`;
    }
    if (!s.channel) return "This session is not polling the cockpit";
    return "Send to Claude session";
  },

  get channelPlaceholder() {
    const s = this.selectedSession;
    if (!this.canUseChannel) return this.channelDisabledTitle;
    return `Message this ${CONTROLS[s?.provider]?.target ?? "Claude session"}`;
  },

  get channelSendDisabled() {
    return (
      !this.canUseChannel ||
      this.channelSending ||
      this.channelMessage.trim() === ""
    );
  },

  // A Claude session whose monitor mod is not polling the inbox runs an older plugin; a mod loads only at session start.
  get channelNeedsRelaunch() {
    const s = this.selectedSession;
    return !!s && s.provider === "claude" && s.channel !== true;
  },

  get channelRelaunchCommand() {
    const s = this.selectedSession;
    return s ? `claude --resume ${s.sessionId}` : "";
  },

  get agentBadgeLabel() {
    const n = this.selectedSubagents;
    return n === 1 ? "1 subagent" : `${n} subagents`;
  },

  get sessionShortId() {
    return this.selectedSessionId
      ? this.selectedSessionId.split("-")[0]
      : "--------";
  },

  sessionTitle,
  relTime,
  needsYou,

  setLevel(id) {
    if (this.level === id) return;
    this.level = id;
    writePref("level", id);
    this.applyLevel?.();
  },

  toggleTheme() {
    const now = new Date();
    const theme = this.theme === "night" ? "day" : "night";
    this.themeChoice =
      theme === themeAt(now, "") ? "" : `${theme}@${nextTurn(now)}`;
    writePref("theme", this.themeChoice);
    this.setTheme(theme);
  },

  followClock() {
    const theme = themeAt(new Date(), this.themeChoice);
    if (theme === this.theme) this.syncSky();
    else this.setTheme(theme);
  },

  setTheme(theme) {
    this.theme = theme;
    const apply = () => {
      document.documentElement.dataset.theme = this.theme;
      this.syncSky();
      if (!this.calm) this._sky?.settle();
    };
    if (document.startViewTransition && !this.calm)
      document.startViewTransition(apply);
    else apply();
  },

  toggleSky() {
    this.sky = !this.sky;
    writePref("sky", this.sky ? "on" : "off");
    this._sky?.toggle(this.sky);
  },

  syncSky() {
    const working = this.sessions.filter((s) => s.liveStatus === "working");
    this._sky?.set({
      ...daylight(new Date()),
      night: this.theme === "night" ? 1 : 0,
      warm: this.waitingCount || this.awaitingCall ? 1 : 0,
      pace: 0.03 + Math.min(working.length, 4) * 0.07,
    });
  },

  get waitingCount() {
    return this.sessions.filter(needsYou).length;
  },

  get fleetLabel() {
    if (this.waitingCount)
      return this.waitingCount === 1
        ? "1 session needs you"
        : `${this.waitingCount} sessions need you`;
    const n = this.navTotal;
    return n ? `${n} active, none waiting` : "No active sessions";
  },

  get selectedTitle() {
    if (this.selectedSession) return sessionTitle(this.selectedSession);
    return this.selectedSessionId ? this.sessionShortId : "No session selected";
  },

  showDecisions() {
    this.pane = "decisions";
    requestAnimationFrame(() => {
      const card =
        document.querySelector(".decision-card.is-answerable") ??
        document.querySelector(".decision-card:last-child");
      card?.scrollIntoView({
        block: "nearest",
        behavior: this.calm ? "auto" : "smooth",
      });
    });
  },

  visibleSessions(group) {
    return group.sessions.filter(
      (s) =>
        s.status === "active" ||
        this.isSelected(s) ||
        this.isProjectExpanded(group),
    );
  },

  foldLabel(group) {
    const n = group.sessionCount - group.activeCount;
    return this.isProjectExpanded(group) ? "Hide ended" : `${n} ended`;
  },

  isSelected(s) {
    return (
      this.selectedSessionId === s.sessionId &&
      this.selectedProvider === (s.provider || "claude")
    );
  },

  get projectGroups() {
    return groupSessionsByProject(this.sessions);
  },

  isProjectExpanded(group) {
    return this.expandedOverrides[group.project] ?? false;
  },

  openDesignSystem() {
    this.designSystemOpen = true;
    if (this._loadDesignSystem) this._loadDesignSystem(this.selectedProject);
  },

  toggleDesignSystem() {
    if (this.designSystemOpen) this.closeDesignSystem();
    else this.openDesignSystem();
  },

  closeDesignSystem() {
    this.designSystemOpen = false;
  },

  async refreshDesignAvailability() {
    const project = this.selectedProject;
    const available = this._probeDesignSystem
      ? await this._probeDesignSystem(project)
      : false;
    if (project !== this.selectedProject) return;
    this.designDocAvailable = available;
    if (!available) {
      if (this.designSystemOpen) this.closeDesignSystem();
    } else if (this.designSystemOpen && this._loadDesignSystem) {
      this._loadDesignSystem(project);
    }
  },

  toggleProject(group) {
    this.expandedOverrides[group.project] = !this.isProjectExpanded(group);
  },

  legStatusLabel(s) {
    return (
      {
        working: "Working",
        waiting: "Waiting",
        "your-call": "Your call",
        idle: "Idle",
        shell: "Shell",
        ended: "Ended",
      }[s.liveStatus] ?? (s.status === "active" ? "Active" : "Ended")
    );
  },

  selectSession(s) {
    if (this.isSelected(s)) return;
    this.selectedSessionId = s.sessionId;
    this.selectedProvider = s.provider || "claude";
    this.selectedProject = s.project;
    this.pane = "transcript";
    this._notify();
    this.ensureControl(s);
  },

  controlKey(s) {
    return `${s.provider || "claude"}:${s.sessionId}`;
  },

  async ensureControl(s) {
    const config = CONTROLS[s?.provider];
    if (!config) return;
    const { statusUrl, service, retriesAuth } = config;
    const key = this.controlKey(s);
    const existing = this.controls[key];
    if (existing?.ready || existing?.checking) return;
    const set = (control) => {
      this.controls = { ...this.controls, [key]: control };
    };
    set({ ready: false, checking: true, error: "" });
    try {
      const token = await getToken();
      if (!token) throw new Error("token unavailable");
      const params = new URLSearchParams({ session: s.sessionId, token });
      let r = await fetch(`${statusUrl}?${params}`);
      if (r.status === 401 && retriesAuth) {
        const freshToken = await getToken(true);
        if (!freshToken) throw new Error("token unavailable");
        params.set("token", freshToken);
        r = await fetch(`${statusUrl}?${params}`);
      }
      if (!r.ok) throw new Error(`${service} check failed: ${r.status}`);
      const j = await r.json();
      const ready = j.ready === true;
      const error = Array.isArray(j.errors) ? j.errors.join("; ") : "";
      set({
        ready,
        checking: false,
        error: ready ? "" : error || `${service} unavailable`,
      });
    } catch (e) {
      set({
        ready: false,
        checking: false,
        error: (e && e.message) || `${service} unavailable`,
      });
    }
  },

  async sendChannelMessage() {
    if (this.channelSendDisabled) return;
    const text = this.channelMessage.trim();
    this.channelSending = true;
    this.channelError = "";
    try {
      let token = await getToken();
      if (!token) throw new Error("token unavailable");
      const endpoint =
        CONTROLS[this.selectedSession?.provider]?.sendUrl ?? "/api/send-message";
      const send = () =>
        fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            session: this.selectedSessionId,
            text,
            token,
          }),
        });
      let r = await send();
      if (r.status === 401) {
        token = await getToken(true);
        if (!token) throw new Error("token unavailable");
        r = await send();
      }
      if (!r.ok) throw new Error(`send failed: ${r.status}`);
      this.channelMessage = "";
    } catch (e) {
      this.channelError = (e && e.message) || "Send failed";
    } finally {
      this.channelSending = false;
    }
  },

  onChannelKeydown(e) {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    this.sendChannelMessage();
  },

  async copyRelaunchCommand() {
    const cmd = this.channelRelaunchCommand;
    if (!cmd) return;
    try {
      await navigator.clipboard.writeText(cmd);
      this.relaunchCopied = true;
      setTimeout(() => {
        this.relaunchCopied = false;
      }, 2000);
    } catch (e) {
      console.error("cockpit: copy relaunch command failed", e);
    }
  },

  get navSessions() {
    const out = [];
    for (const g of this.projectGroups) {
      for (const s of g.sessions) {
        if (s.status === "active") out.push(s);
      }
    }
    return out;
  },

  get navTotal() {
    return this.navSessions.length;
  },

  get navIndex() {
    return this.navSessions.findIndex((s) => this.isSelected(s));
  },

  get canNavigate() {
    return this.navTotal > 1;
  },

  stepSession(delta) {
    const list = this.navSessions;
    if (!list.length) return;
    const cur = this.navIndex;
    const next =
      cur < 0
        ? delta > 0
          ? 0
          : list.length - 1
        : (cur + delta + list.length) % list.length;
    this.selectSession(list[next]);
  },

  async fetchAnswerHere() {
    const token = await getToken();
    try {
      const r = await fetch(
        `/api/answer-here?token=${encodeURIComponent(token || "")}`,
      );
      if (!r.ok) return;
      this.answerHere = (await r.json()).answer_here === true;
    } catch {}
  },

  async toggleAnswerHere() {
    const next = !this.answerHere;
    this.answerHere = next; // optimistic; reconciled from the response below
    const token = await getToken();
    try {
      const r = await fetch("/api/answer-here", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: next, token }),
      });
      if (!r.ok) throw new Error(String(r.status));
      this.answerHere = (await r.json()).answer_here === true;
    } catch {
      this.answerHere = !next; // roll back a write the daemon never took
    }
  },

  get scribeOverride() {
    return ["session", "project"].includes(this.scribeSource)
      ? this.scribeSource
      : "";
  },

  get scribeHint() {
    const base =
      "Switch for every project. On: agents distill their work into this log after each turn. Off: nothing is logged automatically.";
    if (!this.scribeOverride) return base;
    return `This ${this.scribeOverride}'s own setting decides, so this switch does not change it. Run /monitor:scribe clear --scope ${this.scribeOverride} to follow the switch. ${base}`;
  },

  scribeTarget() {
    return {
      session: this.selectedSessionId || "",
      project: this.selectedProject || "",
    };
  },

  applyScribe(state) {
    this.scribe = state.scribe === true;
    this.scribeUser = state.user === true;
    this.scribeSource = state.source || "default";
  },

  async fetchScribe() {
    const token = await getToken();
    const query = new URLSearchParams({ ...this.scribeTarget(), token: token || "" });
    try {
      const r = await fetch(`/api/scribe?${query}`);
      if (!r.ok) return;
      this.applyScribe(await r.json());
    } catch {}
  },

  async toggleScribe() {
    const token = await getToken();
    try {
      const r = await fetch("/api/scribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: !this.scribeUser, token, ...this.scribeTarget() }),
      });
      if (!r.ok) return;
      this.applyScribe(await r.json());
    } catch {}
  },

  subscribe(fn) {
    this._subscribers.push(fn);
  },

  subscribeSessions(fn) {
    this._sessionSubscribers.push(fn);
  },

  _notify() {
    for (const fn of this._subscribers) {
      try {
        fn(this.selectedProject, this.selectedSessionId, this.selectedProvider);
      } catch (e) {
        console.error("cockpit: subscriber error", e);
      }
    }
  },

  _notifySessions() {
    for (const fn of this._sessionSubscribers) {
      try {
        fn(this.sessions);
      } catch (e) {
        console.error("cockpit: session subscriber error", e);
      }
    }
  },

  async fetchSessions() {
    try {
      const r = await fetch("/api/sessions");
      const j = await r.json();
      this.sessions = j.sessions || [];
      this.syncSky();
      this._notifySessions();
      this.ensureControl(this.selectedSession);
      if (!this.selectedSessionId && this.sessions.length) {
        this.selectSession(this.sessions[0]);
      }
      this.loaded = true;
    } catch (e) {
      console.error("cockpit: fetchSessions failed", e);
      this.loaded = true;
    }
  },
});

let pollTimer = null;
function startPolling() {
  stopPolling();
  pollTimer = setInterval(() => store.fetchSessions(), POLL_MS);
}
function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopPolling();
  } else {
    store.followClock();
    store.fetchSessions();
    startPolling();
  }
});

const deepLink = new URLSearchParams(location.search);
const deepLinkSession = deepLink.get("session");
const rawDeepLinkProvider = deepLink.get("provider") || "claude";
const deepLinkProvider = ["claude", "codex", "opencode"].includes(
  rawDeepLinkProvider,
)
  ? rawDeepLinkProvider
  : "claude";
const deepLinkSessionOk =
  deepLinkProvider === "opencode"
    ? /^[A-Za-z0-9_.:-]{1,160}$/.test(deepLinkSession || "")
    : /^[0-9a-f-]{36}$/i.test(deepLinkSession || "");
if (deepLinkSession && deepLinkSessionOk) {
  store.selectedSessionId = deepLinkSession;
  store.selectedProvider = deepLinkProvider;
  store.selectedProject = deepLink.get("project") || null;
}

await store.fetchSessions();
store.fetchAnswerHere();
store.fetchScribe();
store.subscribe(() => store.fetchScribe());
createApp(store).mount("#app");
startPolling();

store._sky = createSky(document.querySelector("#sky"), { still: calm });
store.skyAvailable = !!store._sky;
store.syncSky();
store._sky?.settle();
store._sky?.toggle(store.sky);
setInterval(() => store.followClock(), 60_000);

initTranscript(document.querySelector('[data-column="transcript"]'), {
  rail: document.querySelector("#turn-rail"),
  reading: document.querySelector("#reading"),
  inspectorEl: document.querySelector("#inspector"),
});
initDecisionLog(document.querySelector('[data-column="decision"]'));
const designSystem = initDesignSystem(
  document.querySelector('[data-column="design-system"]'),
);
store._loadDesignSystem = designSystem && designSystem.load;
store._probeDesignSystem = designSystem && designSystem.probe;
store.subscribe(() => store.refreshDesignAvailability());
store.refreshDesignAvailability();

initPermissionModal(document.querySelector("#permission-modal"));

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && store.designSystemOpen) {
    store.closeDesignSystem();
    return;
  }
  if (e.key === "Escape" && !e.defaultPrevented && !store.detailOpen)
    store.pane = "transcript";
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || e.target?.isContentEditable)
    return;
  if (e.key === "ArrowLeft") {
    store.stepSession(-1);
  } else if (e.key === "ArrowRight") {
    store.stepSession(1);
  }
});

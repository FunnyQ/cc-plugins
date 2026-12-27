import {
  formatDate,
  isTempPath,
  modelLabel,
  providerOf,
  tokenFields,
  tokenTotal,
} from "./format.js";
import { modelColors } from "./model-color.js";
import { MERGED, PANELS } from "./shell.js";

const PREFS = "token-atlas:prefs:v1";
const THEME = "token-atlas:theme:v1";
const EFFECTS = "token-atlas:effects:v1";
const ranges = ["24h", "7d", "30d", "90d", "all"];
const providers = ["all", "claude", "codex", "opencode"];
const hour = 3600000;
const day = 24 * hour;
const hourLabel = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});
const usageFields = [...tokenFields, "costUSD", "cacheSavingsUSD"];
const byCost = (a, b) => (b.costUSD ?? 0) - (a.costUSD ?? 0);
const matches = (provider, key) => key === "all" || provider === key;
const inWindow = (row, bounds) =>
  row.timestampMs >= bounds.fromMs && row.timestampMs < bounds.toMs;

function read(storage, key) {
  try {
    const value = storage.getItem(key);
    return key === PREFS ? JSON.parse(value) : value;
  } catch {
    return null;
  }
}

function write(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // Browsers can disable storage.
  }
}

function save(storage, { hostKey, rangeKey, providerKey }) {
  write(storage, PREFS, JSON.stringify({ hostKey, rangeKey, providerKey }));
}

function filterUsage(row, key) {
  if (key === "all") return row;
  const select = (entries) =>
    Object.fromEntries(
      Object.entries(entries ?? {}).filter(
        ([model]) => providerOf(model) === key,
      ),
    );
  const usageByModel = select(row.usageByModel);
  const tokensByModel = select(row.tokensByModel);
  const usage = Object.values(usageByModel);
  const activity = row.providers?.[key];
  return {
    ...row,
    usageByModel,
    tokensByModel,
    messages: activity?.messages ?? 0,
    sessions: activity?.sessions ?? 0,
    toolCalls: activity?.toolCalls ?? 0,
    tokens:
      usage.reduce((sum, u) => sum + tokenTotal(u), 0) ||
      Object.values(tokensByModel).reduce((sum, n) => sum + n, 0),
    costUSD: usage.reduce((sum, u) => sum + (u.costUSD ?? 0), 0),
  };
}

function normalizeDay(row) {
  const usageByModel = {};
  for (const [model, usage] of Object.entries(row.usageByModel ?? {})) {
    usageByModel[model] = {
      ...usage,
      cacheSavingsUSD: Number.isFinite(usage.cacheSavingsUSD)
        ? usage.cacheSavingsUSD
        : 0,
    };
  }
  return { ...row, usageByModel };
}

function dailyRows(stats, rows, key) {
  const total = stats.daily?.reduce((sum, row) => sum + (row.tokens ?? 0), 0);
  const rate = total ? (stats.summary?.estimatedCostUSD ?? 0) / total : 0;
  return rows.map((row) => {
    const filtered = filterUsage(row, key);
    return row.costUSD == null
      ? { ...filtered, costUSD: (filtered.tokens ?? 0) * rate }
      : filtered;
  });
}

function sliceDays(store, offset) {
  const rows = store.stats?.daily ?? [];
  if (store.rangeKey === "all") return rows;
  const count = parseInt(store.rangeKey, 10);
  const end = Math.max(0, rows.length - offset * count);
  return rows.slice(Math.max(0, end - count), end);
}

function bounds(store, offset) {
  const isHourly = store.rangeKey === "24h";
  const empty = { fromMs: 0, toMs: 0, label: "", isHourly };
  if (!store.stats) return empty;
  if (isHourly) {
    const toMs = store.nowTick - offset * day;
    const label = offset ? offset + 1 + "-" + offset + "d ago" : "24h";
    return { fromMs: toMs - day, toMs, label, isHourly };
  }
  const rows = sliceDays(store, offset);
  if (!rows.length) return empty;
  const first = rows[0].date;
  const last = rows.at(-1).date;
  const end = new Date(last + "T00:00:00");
  end.setDate(end.getDate() + 1);
  const label = store.rangeKey === "all" ? "All time" : first + " - " + last;
  return {
    fromMs: Date.parse(first + "T00:00:00"),
    toMs: +end,
    label,
    isHourly,
  };
}

function ledgerRows(store, period) {
  if (!store.ledgerAvailable) return [];
  return (store.stats.ledger ?? []).filter(
    (row) =>
      !isTempPath(row.projectPath) &&
      matches(row.provider, store.providerKey) &&
      (store.rangeKey === "all" || inWindow(row, period)),
  );
}

function hasWindow(store, offset) {
  if (!store.stats || store.rangeKey === "all") return false;
  if (store.rangeKey === "24h") {
    const end = store.nowTick - offset * day;
    return (
      (store.stats.hourlyUsage ?? []).some((row) => {
        if (row.timestampMs >= end) return false;
        const usage = filterUsage(row, store.providerKey);
        return usage.tokens > 0 || usage.costUSD > 0;
      }) || ledgerRows(store, { fromMs: -Infinity, toMs: end }).length > 0
    );
  }
  return sliceDays(store, offset).some((row) => {
    if (store.providerKey === "all") return true;
    const usage = filterUsage(row, store.providerKey);
    return (
      usage.tokens ||
      usage.costUSD ||
      usage.messages ||
      usage.sessions ||
      usage.toolCalls
    );
  });
}

function mergeUsage(rows) {
  const models = new Map();
  for (const row of rows) {
    for (const [model, usage] of Object.entries(row.usageByModel ?? {})) {
      const total = models.get(model) ?? {
        model,
        provider: usage.provider ?? providerOf(model),
        isExternal: false,
      };
      total.isExternal ||= !!usage.isExternal;
      for (const key of usageFields) {
        total[key] =
          (total[key] ?? 0) + (Number.isFinite(usage[key]) ? usage[key] : 0);
      }
      models.set(model, total);
    }
  }
  return [...models.values()];
}

function hourlyRows(store, period) {
  if (!store.stats || !period.isHourly) return [];
  const last = new Date(period.toMs - 1);
  last.setMinutes(0, 0, 0);
  const start = +last - 23 * hour;
  const buckets = Array.from({ length: 24 }, () => []);
  const source = store.stats.hourlyUsage ?? ledgerRows(store, period);
  for (const row of source) {
    if (!inWindow(row, period)) continue;
    const bucket = buckets[Math.floor((row.timestampMs - start) / hour)];
    if (!bucket) continue;
    if (!row.usageByModel && row.model) {
      const usage = {
        inputTokens: row.tokens,
        costUSD: row.costUSD,
        provider: row.provider,
      };
      bucket.push({ ...row, usageByModel: { [row.model]: usage } });
    } else {
      bucket.push(filterUsage(row, store.providerKey));
    }
  }
  return buckets.map((rows, i) => {
    const timestampMs = start + i * hour;
    const models = mergeUsage(rows);
    const tokensByModel = {};
    for (const row of rows) {
      for (const [key, value] of Object.entries(row.tokensByModel ?? {}))
        tokensByModel[key] = (tokensByModel[key] ?? 0) + value;
    }
    for (const model of models)
      tokensByModel[model.model] ??= tokenTotal(model);
    return {
      timestampMs,
      date: hourLabel.format(timestampMs),
      tokensByModel,
      usageByModel: Object.fromEntries(
        models.map(({ model, ...usage }) => [model, usage]),
      ),
      tokens: rows.reduce((sum, row) => sum + (row.tokens ?? 0), 0),
      costUSD: rows.reduce((sum, row) => sum + (row.costUSD ?? 0), 0),
    };
  });
}

function modelsFor(store, rows) {
  const models =
    store.rangeKey === "all" ? (store.stats?.byModel ?? []) : mergeUsage(rows);
  return models
    .filter(
      (row) =>
        matches(row.provider ?? providerOf(row.model), store.providerKey) &&
        tokenTotal(row) + (row.costUSD ?? 0) > 0,
    )
    .sort(byCost);
}

function summarize(rows, ledger) {
  const total = { messages: 0, sessions: 0, toolCalls: 0, tokens: 0, cost: 0 };
  for (const row of rows) {
    total.tokens += row.tokens ?? 0;
    total.cost += row.costUSD ?? 0;
    total.messages += row.messages ?? 0;
    total.sessions += row.sessions ?? 0;
    total.toolCalls += row.toolCalls ?? 0;
  }
  if (ledger) {
    total.sessions = new Set(ledger.map((row) => row.id)).size;
    for (const row of ledger) {
      total.messages += row.interactions ?? 0;
      total.toolCalls += row.toolCalls ?? 0;
    }
  }
  return total;
}

function ledgerId(row) {
  const prefix = row.provider + ":";
  const id = row.id ?? "";
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

export function createStore(deps) {
  const { storage, document, location } = deps;
  const prefs = read(storage, PREFS) ?? {};
  const theme = read(storage, THEME);
  const pending = new Set();
  let colors = {};
  let generation = 0;
  let run = 0;
  let outstanding = false;
  let validated = false;
  let polling = false;
  let visibility;
  let timers = [];

  async function request(url, timeout, options = {}) {
    const controller = new AbortController();
    const { signal } = controller;
    const deadline = deps.setTimeout(() => controller.abort(), timeout);
    const cancel = () => {
      deps.clearTimeout(deadline);
      controller.abort();
    };
    pending.add(cancel);
    const aborted = new Promise((_, reject) => {
      signal.addEventListener(
        "abort",
        () => reject(new Error("Request timed out")),
        { once: true },
      );
    });
    async function load() {
      const response = await deps.fetch(url, { ...options, signal });
      if (!response.ok)
        throw Object.assign(new Error("HTTP " + response.status), {
          status: response.status,
        });
      return response.json();
    }
    try {
      return await Promise.race([load(), aborted]);
    } finally {
      if (pending.delete(cancel)) deps.clearTimeout(deadline);
    }
  }

  async function poll(store) {
    if (polling || document.hidden) return;
    const started = run;
    polling = true;
    try {
      const data = await request("/api/live", 8000);
      if (started !== run) return;
      store.liveSessions = data.sessions ?? [];
      store.liveHosts = data.hosts ?? [];
      store.cockpitPort = data.cockpitPort || 5858;
      store.cockpitUp = data.cockpitUp !== false;
    } catch {
      // Keep the last live snapshot until the next poll.
    } finally {
      if (started === run) polling = false;
    }
  }

  function download(store, kind, content, extension = "csv") {
    const { Blob, URL } = document.defaultView;
    const type = extension === "csv" ? "text/csv" : "application/json";
    const url = URL.createObjectURL(
      new Blob([content], { type: type + ";charset=utf-8" }),
    );
    const link = document.createElement("a");
    const offset = store.rangeOffset ? "-" + store.rangeOffset + "back" : "";
    const date = formatDate(new Date(deps.now()));
    link.download =
      [
        "token-atlas",
        store.providerKey,
        store.rangeKey + offset,
        kind,
        date,
      ].join("-") +
      "." +
      extension;
    link.href = url;
    try {
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      URL.revokeObjectURL(url);
    }
  }

  return {
    stats: null,
    hosts: [],
    loading: false,
    refreshing: false,
    error: null,
    hostKey: (typeof prefs.hostKey === "string" && prefs.hostKey) || "all",
    rangeKey: ranges.includes(prefs.rangeKey) ? prefs.rangeKey : "24h",
    rangeOffset: 0,
    providerKey: providers.includes(prefs.providerKey)
      ? prefs.providerKey
      : "all",
    liveSessions: [],
    liveHosts: [],
    cockpitUp: true,
    cockpitPort: 5858,
    nowTick: deps.now(),
    theme: ["dark", "light"].includes(theme)
      ? theme
      : deps.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light",
    effects: read(storage, EFFECTS) !== "off",
    pricingRefreshing: false,
    pricingError: null,
    panel: "now",

    start() {
      if (timers.length) return;
      this.syncPanel();
      const refreshVisible = () => {
        if (!document.hidden && !outstanding) return this.refresh();
      };
      visibility = () => {
        if (document.hidden) return;
        this.nowTick = deps.now();
        refreshVisible();
        poll(this);
      };
      document.addEventListener("visibilitychange", visibility);
      timers = [
        deps.setInterval(refreshVisible, 60000),
        deps.setInterval(() => poll(this), 3000),
        deps.setInterval(() => {
          if (!document.hidden && this.liveSessions.length)
            this.nowTick = deps.now();
        }, 1000),
      ];
      const ready = this.refresh();
      poll(this);
      return ready;
    },

    stop() {
      run++;
      generation++;
      for (const timer of timers) deps.clearInterval(timer);
      timers = [];
      if (visibility)
        document.removeEventListener("visibilitychange", visibility);
      visibility = null;
      for (const cancel of pending) cancel();
      pending.clear();
      outstanding = polling = false;
      this.loading = this.refreshing = this.pricingRefreshing = false;
    },

    async refresh() {
      const current = ++generation;
      const host = validated ? this.hostKey : "all";
      outstanding = true;
      this.loading = !this.stats;
      this.refreshing = !!this.stats;
      this.error = null;
      try {
        const suffix =
          host === "all" ? "" : "?host=" + encodeURIComponent(host);
        const data = await request("/api/stats" + suffix, 30000);
        if (current !== generation) return;
        validated = true;
        this.hosts = Array.isArray(data.hosts) ? data.hosts : [];
        if (this.hostKey !== "all") {
          const listed = this.hosts.some((item) => item.id === this.hostKey);
          if (host !== "all" && !listed) return this.setHost("all");
          if (host === "all" && listed) return this.setHost(this.hostKey);
          if (!listed) {
            this.hostKey = "all";
            save(storage, this);
          }
        }
        this.stats = Object.freeze(
          data.daily
            ? { ...data, daily: data.daily.map(normalizeDay) }
            : { ...data },
        );
        this.nowTick = deps.now();
        while (this.rangeOffset && !hasWindow(this, this.rangeOffset))
          this.rangeOffset--;
      } catch (error) {
        if (current !== generation) return;
        if (host !== "all" && error.status === 400) return this.setHost("all");
        this.error = error.message ?? String(error);
      } finally {
        if (current === generation) {
          outstanding = false;
          this.loading = this.refreshing = false;
        }
      }
    },

    setHost(id) {
      generation++;
      this.stats = null;
      this.loading = true;
      this.hostKey =
        !validated || this.hosts.some((host) => host.id === id) ? id : "all";
      save(storage, this);
      return this.refresh();
    },

    async refreshPricing() {
      if (this.pricingRefreshing) return;
      const started = run;
      this.pricingRefreshing = true;
      this.pricingError = null;
      try {
        const models = (this.stats?.byModel ?? []).map((row) => row.model);
        const data = await request("/api/pricing/refresh", 20000, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ models }),
        });
        if (started !== run) return;
        if (data.error) throw new Error(data.error);
        if (data.openRouterError || data.writtenCount === 0)
          this.pricingError =
            data.openRouterError || "No matching prices were written";
        return this.refresh();
      } catch (error) {
        if (started === run) this.pricingError = error.message ?? String(error);
      } finally {
        if (started === run) this.pricingRefreshing = false;
      }
    },

    toggleTheme() {
      this.theme = this.theme === "dark" ? "light" : "dark";
      write(storage, THEME, this.theme);
    },

    toggleEffects() {
      this.effects = !this.effects;
      write(storage, EFFECTS, this.effects ? "on" : "off");
    },

    syncPanel() {
      const hash = location.hash.replace(/^#/, "");
      const name = MERGED[hash] ?? hash;
      this.panel = PANELS.includes(name) ? name : "now";
    },

    setPanel(name) {
      if (!PANELS.includes(name)) return;
      this.panel = name;
      if (location.hash.replace(/^#/, "") !== name) location.hash = name;
    },

    setRange(key) {
      this.rangeKey = ranges.includes(key) ? key : "24h";
      this.resetRange();
      save(storage, this);
    },

    setProvider(key) {
      this.providerKey = providers.includes(key) ? key : "all";
      this.resetRange();
      save(storage, this);
    },

    resetRange() {
      this.rangeOffset = 0;
    },

    stepRange(direction) {
      if (direction === -1 && this.canStepBack) this.rangeOffset++;
      else if (direction === 1 && this.canStepForward) this.rangeOffset--;
    },

    get canStepBack() {
      return hasWindow(this, this.rangeOffset + 1);
    },

    get canStepForward() {
      return !!this.stats && this.rangeKey !== "all" && this.rangeOffset > 0;
    },

    get window() {
      return bounds(this, this.rangeOffset);
    },

    get periodPhrase() {
      if (this.rangeKey === "all") return "in all";
      const { fromMs, toMs, isHourly } = this.window;
      if (!this.rangeOffset)
        return isHourly
          ? "in the last 24 hours"
          : "in the last " + parseInt(this.rangeKey) + " days";
      const at = (ms) =>
        new Date(ms).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          ...(isHourly && { hour: "2-digit", hour12: false }),
        });
      return "from " + at(fromMs) + " to " + at(isHourly ? toMs : toMs - 1);
    },

    get daily() {
      if (!this.stats || this.rangeKey === "24h") return [];
      return dailyRows(
        this.stats,
        sliceDays(this, this.rangeOffset),
        this.providerKey,
      );
    },

    get hourly() {
      return hourlyRows(this, this.window);
    },

    get ledgerAvailable() {
      return (
        !!this.stats &&
        (this.hostKey === "all" ||
          this.hosts.some(
            (host) =>
              host.id === this.hostKey && (host.local || host.sharesLedger),
          ))
      );
    },

    get hostsWithoutLedger() {
      if (this.hostKey !== "all") return [];
      return this.hosts
        .filter(
          (host) =>
            !host.local &&
            !host.sharesLedger &&
            !host.id.startsWith("unattributed:"),
        )
        .map((host) => host.name);
    },

    ledgerHostNames(row) {
      return (row.hosts ?? [])
        .map((id) => this.hosts.find((host) => host.id === id)?.name ?? id)
        .join(", ");
    },

    get ledger() {
      return ledgerRows(this, this.window);
    },

    get summary() {
      return this.rangeKey === "24h"
        ? summarize(this.hourly, this.ledger)
        : summarize(this.daily);
    },

    get byModel() {
      return modelsFor(
        this,
        this.rangeKey === "24h" ? this.hourly : this.daily,
      );
    },

    get previous() {
      if (!this.canStepBack) return null;
      const offset = this.rangeOffset + 1;
      const period = bounds(this, offset);
      const daily = period.isHourly
        ? []
        : dailyRows(this.stats, sliceDays(this, offset), this.providerKey);
      const hourly = hourlyRows(this, period);
      const ledger = ledgerRows(this, period);
      const rows = period.isHourly ? hourly : daily;
      return {
        window: period,
        daily,
        hourly,
        ledger,
        byModel: modelsFor(this, rows),
        summary: summarize(rows, period.isHourly ? ledger : null),
      };
    },

    get hostOptions() {
      return [
        { id: "all", name: "All" },
        ...this.hosts.filter((host) => host.local),
        ...this.hosts.filter((host) => !host.local),
      ];
    },

    get modelColors() {
      if (colors.stats !== this.stats)
        colors = {
          stats: this.stats,
          byModel: Object.preventExtensions(modelColors(this.stats)),
        };
      return colors.byModel;
    },

    modelColor(key) {
      return this.modelColors.get(key) ?? "var(--s-other)";
    },

    get allProjects() {
      const key = this.providerKey;
      const projects = this.stats?.projects ?? [];
      if (key === "all") return [...projects].sort(byCost);
      return projects
        .filter((p) => {
          const usage = p.providers?.[key];
          return (
            usage &&
            (usage.messages ||
              usage.sessions ||
              usage.toolCalls ||
              usage.tokens ||
              usage.costUSD)
          );
        })
        .map((p) => ({
          ...p,
          ...p.providers[key],
          providers: { [key]: p.providers[key] },
          messageCount: p.providers[key].messages,
          models: (p.models ?? []).filter((model) => model.provider === key),
        }))
        .sort(byCost);
    },

    get projects() {
      return this.allProjects;
    },

    get monthDaily() {
      if (!this.stats) return [];
      const today = formatDate(new Date(this.nowTick));
      const month = today.slice(0, 7);
      const rows = (this.stats.daily ?? []).filter(
        (row) => row.date.startsWith(month) && row.date <= today,
      );
      return dailyRows(this.stats, rows, this.providerKey);
    },

    get todayUsage() {
      const today = formatDate(new Date(this.nowTick));
      const row = this.stats?.daily?.find((item) => item.date === today);
      const usage = row && dailyRows(this.stats, [row], "all")[0];
      return {
        costUSD: usage?.costUSD ?? 0,
        tokens: usage?.tokens ?? 0,
        sessions: usage?.sessions ?? 0,
      };
    },

    get quotaWindows() {
      if (!this.stats) return [];
      const { usageLimits, codexUsageLimits, hourlyUsage = [] } = this.stats;
      const result = [];
      for (const [id, provider, label, limits, key] of [
        ["claude-5h", "claude", "Claude 5hr", usageLimits, "fiveHour"],
        ["claude-week", "claude", "Claude Weekly", usageLimits, "weekly"],
        ["codex-week", "codex", "Codex Weekly", codexUsageLimits, "weekly"],
      ]) {
        const window = limits?.[key];
        if (!window) continue;
        const capturedAt = limits.capturedAt ?? null;
        const stale =
          !!limits.stale ||
          !capturedAt ||
          this.nowTick - Date.parse(capturedAt) > 300000;
        const buckets = [];
        if (window.resetAt) {
          const start = Date.parse(window.resetAt) - window.durationMs;
          for (const row of hourlyUsage) {
            if (row.timestampMs < start || row.timestampMs > this.nowTick)
              continue;
            let tokens = 0;
            for (const [model, count] of Object.entries(
              row.tokensByModel ?? {},
            ))
              if (model.startsWith(provider + ":")) tokens += count;
            buckets.push({ tMs: row.timestampMs, tokens });
          }
        }
        result.push({
          id,
          provider,
          label,
          window,
          stale,
          capturedAt,
          buckets,
        });
      }
      return result;
    },

    get heatmapMatrix() {
      if (!this.stats) return null;
      if (this.rangeKey === "all") return this.stats.weekHourMatrix ?? null;
      const matrix = Array.from({ length: 7 }, () => Array(24).fill(0));
      if (this.rangeKey === "24h") {
        if (!this.ledgerAvailable) return null;
        for (const row of this.ledger) {
          const date = new Date(row.timestampMs);
          matrix[date.getDay()][date.getHours()] += row.interactions ?? 0;
        }
      } else {
        for (const row of sliceDays(this, this.rangeOffset)) {
          const counts = this.stats.dailyHourCounts?.[row.date];
          if (!counts) continue;
          const weekday = new Date(row.date + "T00:00:00").getDay();
          for (let i = 0; i < 24; i++) matrix[weekday][i] += counts[i] ?? 0;
        }
      }
      return matrix;
    },

    openInCockpit(session) {
      if (!this.cockpitUp) return;
      const params = new URLSearchParams({
        session: session.id,
        provider: session.provider || "claude",
        project: session.cwd || "",
      });
      deps.open(
        "http://localhost:" + this.cockpitPort + "/?" + params,
        "_blank",
        "noopener",
      );
    },

    canOpenLedgerRow(row) {
      if (!this.cockpitUp) return false;
      const local = this.hosts.find((host) => host.local);
      if (row.hosts && !row.hosts.includes(local?.id)) return false;
      const id = ledgerId(row);
      if (!["claude", "codex"].includes(row.provider)) return !!id;
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      );
    },

    openLedgerInCockpit(row) {
      if (this.canOpenLedgerRow(row))
        this.openInCockpit({
          id: ledgerId(row),
          provider: row.provider,
          cwd: row.projectPath,
        });
    },

    exportJSON() {
      if (!this.stats) return;
      const content = {
        exportedAt: new Date(deps.now()).toISOString(),
        filters: {
          provider: this.providerKey,
          range: this.rangeKey,
          rangeOffset: this.rangeOffset,
          dateRange: this.window.label,
        },
        summary: this.summary,
        daily: this.daily,
        hourly: this.hourly,
        models: this.byModel,
        projects: projectRows(this),
      };
      download(this, "current-view", JSON.stringify(content, null, 2), "json");
    },

    exportModelsCSV() {
      if (!this.stats) return;
      const rows = this.byModel.map((row) => ({
        model: row.model,
        label: modelLabel(row.model),
        provider: row.provider ?? providerOf(row.model),
        ...Object.fromEntries(tokenFields.map((key) => [key, row[key] ?? 0])),
        totalTokens: tokenTotal(row),
        costUSD: price(row.costUSD),
        isExternal: !!row.isExternal,
      }));
      download(this, "models", csv(modelHeaders, rows));
    },

    exportProjectsCSV() {
      if (!this.stats) return;
      download(this, "projects", csv(projectHeaders, projectRows(this)));
    },
  };
}

const modelHeaders = [
  "model",
  "label",
  "provider",
  ...tokenFields,
  "totalTokens",
  "costUSD",
  "isExternal",
];
const projectHeaders = [
  "name",
  "path",
  "provider",
  "range",
  "messages",
  "tokens",
  "costUSD",
  "claudeMessages",
  "codexMessages",
  "codexThreads",
  "codexToolCalls",
  "openCodeMessages",
  "openCodeSessions",
  "openCodeToolCalls",
  "claudeTokens",
  "codexTokens",
  "openCodeTokens",
  "claudeCostUSD",
  "codexCostUSD",
  "openCodeCostUSD",
  "firstSeen",
  "lastSeen",
];

function price(n) {
  return Number.isFinite(n) ? Number(n.toFixed(6)) : 0;
}

function projectRows(store) {
  return store.allProjects.map((p) => {
    const { claude, codex, opencode } = p.providers ?? {};
    return {
      name: p.name ?? "",
      path: p.path ?? "",
      provider: store.providerKey,
      range: "all-time-project-totals",
      messages: p.messageCount ?? 0,
      tokens: p.tokens ?? 0,
      costUSD: price(p.costUSD),
      claudeMessages: p.claudeMessages ?? claude?.messages ?? 0,
      codexMessages: p.codexMessages ?? codex?.messages ?? 0,
      codexThreads: p.codexThreads ?? codex?.sessions ?? 0,
      codexToolCalls: p.codexToolCalls ?? codex?.toolCalls ?? 0,
      openCodeMessages: p.openCodeMessages ?? opencode?.messages ?? 0,
      openCodeSessions: p.openCodeSessions ?? opencode?.sessions ?? 0,
      openCodeToolCalls: p.openCodeToolCalls ?? opencode?.toolCalls ?? 0,
      claudeTokens: p.claudeTokens ?? claude?.tokens ?? 0,
      codexTokens: p.codexTokens ?? codex?.tokens ?? 0,
      openCodeTokens: p.openCodeTokens ?? opencode?.tokens ?? 0,
      claudeCostUSD: price(p.claudeCostUSD ?? claude?.costUSD),
      codexCostUSD: price(p.codexCostUSD ?? codex?.costUSD),
      openCodeCostUSD: price(p.openCodeCostUSD ?? opencode?.costUSD),
      firstSeen: p.firstSeen ?? "",
      lastSeen: p.lastSeen ?? "",
    };
  });
}

function cell(value) {
  if (typeof value !== "string") return value;
  const text = /^[=+@\t\r-]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function csv(headers, rows) {
  return [
    headers.join(","),
    ...rows.map((row) => headers.map((key) => cell(row[key])).join(",")),
  ].join("\n");
}

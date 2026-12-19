import {
  ANOMALY_MIN_COST,
  ANOMALY_MIN_TOKENS,
  ANOMALY_MULTIPLIER,
  AUTO_REFRESH_MS,
  DAYS,
  LEDGER_INITIAL_VISIBLE,
  LEDGER_PAGE_SIZE,
  LIVE_POLL_MS,
  MODEL_EXPORT_HEADERS,
  MONTHS,
  PROJECT_EXPORT_HEADERS,
  TOKEN_BUCKETS,
  colorFor,
  cssVar,
  detectInitialTheme,
  enrichProjectRow,
  fmtNum,
  fmtTokens,
  fmtUSD,
  loadChartJs,
  loadStoredPrefs,
  modelMarkClass,
  normalizePrefs,
  providerBadgeClass,
  providerForModel,
  providerLabel,
  saveStoredPrefs,
  saveStoredTheme,
  shortModel,
} from "./dashboard-utils.js";

// Chart instances stay outside reactive scope because petite-vue 0.4 deep-reactivates
// any object property, but Chart.js stores Maps internally which crashes its
// reactive Proxy creation (`new Proxy(map, null)`).
const charts = { trend: null, donut: null };
const STATS_REFRESH_TIMEOUT_MS = 20_000;
const LIVE_REFRESH_TIMEOUT_MS = 8_000;
const ROLLING_24H_MS = 24 * 60 * 60 * 1000;
const TEMP_PATH = /^(\/private)?\/(tmp|var\/folders)(\/|$)/;
const RANGE_KEY_PULSE_HOLD_MS = 1_840;
const LOADER_EXIT_MS = 800;
const MIN_ELAPSED_PCT_FOR_PROJECTION = 5;
const STALE_AFTER_MS = 15 * 60 * 1000;
const PSEUDO_HOST_PREFIX = "unattributed:";
const DEVICE_COLOR_VARS = ["--cyan", "--green", "--violet", "--blue"];
const DEVICE_OTHER_VAR = "--chart-axis";

async function fetchJsonWithTimeout(path, timeoutMs) {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, { signal: ctrl.signal });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      err.body = await res.json().catch(() => null);
      throw err;
    }
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

export function App() {
  const initialPrefs = normalizePrefs(loadStoredPrefs());

  return {
    stats: null,
    ledgerEarliestByProvider: {},
    dailyUsageIndexesByProvider: {},
    loading: false,
    refreshInFlight: false,
    pricingRefreshing: false,
    pricingRefreshNote: null,
    pricingRefreshError: false,
    pricingNoteTimer: null,
    refreshTimer: null,
    error: null,
    rangeKey: initialPrefs.rangeKey ?? "24h",
    rangeOffset: 0,
    providerKey: initialPrefs.providerKey ?? "all",
    hostKey: initialPrefs.hostKey ?? "all",
    trendMode: initialPrefs.trendMode ?? "tokens",
    trendModelScope: initialPrefs.trendModelScope ?? "all",
    topProjectMode: initialPrefs.topProjectMode ?? "tokens",
    selectedModels: initialPrefs.selectedModels ?? {},
    selectedProjectPath: null,
    modalScrollY: 0,
    liveSessions: [],
    liveError: null,
    cockpitUp: true,
    cockpitPort: 5858,
    livePollTimer: null,
    liveTickTimer: null,
    liveVisibilityHandler: null,
    rangeKeydownHandler: null,
    rangeKeyPulse: null,
    rangeKeyPulseTimer: null,
    liveFetchInFlight: false,
    nowTick: Date.now(),
    ledgerSortKey: "date",
    ledgerVisibleCount: LEDGER_INITIAL_VISIBLE,
    themeMode: detectInitialTheme(),
    loaderVisible: true,
    loaderFading: false,
    loadingTitleChars: "Reading local traces".split(""),

    async mounted() {
      this.applyTheme(this.themeMode);
      this.loading = true;
      this.error = null;
      try {
        await loadChartJs();
      } catch (err) {
        this.error = err.message ?? String(err);
        this.loading = false;
        return;
      }
      await this.refresh();
      this.startAutoRefresh();
      this.startLivePolling();
      this.startLiveClock();
      this.liveVisibilityHandler = () => {
        if (document.hidden) return;
        this.refresh({ quiet: true });
        this.fetchLive();
      };
      document.addEventListener("visibilitychange", this.liveVisibilityHandler);
      this.rangeKeydownHandler = (event) => this.onRangeKeydown(event);
      window.addEventListener("keydown", this.rangeKeydownHandler);
    },

    unmounted() {
      if (this.refreshTimer) window.clearInterval(this.refreshTimer);
      if (this.livePollTimer) window.clearInterval(this.livePollTimer);
      if (this.liveTickTimer) window.clearInterval(this.liveTickTimer);
      if (this.rangeKeyPulseTimer) window.clearTimeout(this.rangeKeyPulseTimer);
      if (this.pricingNoteTimer) window.clearTimeout(this.pricingNoteTimer);
      if (this.liveVisibilityHandler) {
        document.removeEventListener(
          "visibilitychange",
          this.liveVisibilityHandler,
        );
      }
      if (this.rangeKeydownHandler) {
        window.removeEventListener("keydown", this.rangeKeydownHandler);
      }
      this.refreshTimer = null;
      this.livePollTimer = null;
      this.liveTickTimer = null;
      this.rangeKeyPulseTimer = null;
      this.pricingNoteTimer = null;
      this.liveVisibilityHandler = null;
      this.rangeKeydownHandler = null;
    },

    applyTheme(mode) {
      const resolved = mode === "dark" ? "dark" : "light";
      this.themeMode = resolved;
      document.documentElement.dataset.theme = resolved;
    },

    toggleTheme() {
      const next = this.themeMode === "dark" ? "light" : "dark";
      const apply = () => {
        this.applyTheme(next);
        saveStoredTheme(next);
        // Charts read cssVar at render time — redraw so tooltip/grid pick up new theme
        this.$nextTick(() => {
          this.renderTrend();
          this.renderDonut();
        });
      };
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (document.startViewTransition && !reduceMotion) {
        document.startViewTransition(apply);
      } else {
        apply();
      }
    },

    startAutoRefresh() {
      if (this.refreshTimer) window.clearInterval(this.refreshTimer);
      this.refreshTimer = window.setInterval(() => {
        if (document.hidden) return;
        this.refresh({ quiet: true });
      }, AUTO_REFRESH_MS);
    },

    async fetchLive() {
      if (document.hidden || this.liveFetchInFlight) return;
      this.liveFetchInFlight = true;
      try {
        const data = await fetchJsonWithTimeout(
          "/api/live",
          LIVE_REFRESH_TIMEOUT_MS,
        );
        this.liveSessions = data.sessions ?? [];
        // Missing field (older server) → assume up so we never nag wrongly.
        this.cockpitUp = data.cockpitUp !== false;
        this.cockpitPort = data.cockpitPort || 5858;
        this.liveError = null;
      } catch (err) {
        this.liveError = err.message ?? String(err);
      } finally {
        this.liveFetchInFlight = false;
      }
    },

    startLivePolling() {
      this.fetchLive();
      if (this.livePollTimer) window.clearInterval(this.livePollTimer);
      this.livePollTimer = window.setInterval(
        () => this.fetchLive(),
        LIVE_POLL_MS,
      );
    },

    startLiveClock() {
      if (this.liveTickTimer) window.clearInterval(this.liveTickTimer);
      this.liveTickTimer = window.setInterval(() => {
        if (document.hidden || !this.liveSessions.length) return;
        this.nowTick = Date.now();
      }, 1_000);
    },

    async refresh(options = {}) {
      if (this.refreshInFlight) return;
      const quiet = options.quiet === true && this.stats;
      const requestedHost = this.stats ? this.hostKey : "all";
      let refetch = false;
      this.refreshInFlight = true;
      if (!quiet) this.loading = true;
      if (!quiet) this.error = null;
      try {
        const data = await fetchJsonWithTimeout(
          requestedHost === "all"
            ? "/api/stats"
            : `/api/stats?host=${encodeURIComponent(requestedHost)}`,
          STATS_REFRESH_TIMEOUT_MS,
        );
        const listed =
          Array.isArray(data.hosts) &&
          data.hosts.some((host) => host.id === this.hostKey);
        if (this.hostKey !== "all" && !listed) {
          this.hostKey = "all";
          this.savePrefs();
          if (requestedHost !== "all") {
            refetch = true;
            return;
          }
        }
        if (requestedHost !== this.hostKey) {
          refetch = true;
          if (this.stats) return;
        }
        this.stats = data;
        this.nowTick = Date.now();
        this.ledgerEarliestByProvider = this.buildLedgerEarliestByProvider();
        this.dailyUsageIndexesByProvider =
          this.buildDailyUsageIndexesByProvider();
        this.clampRangeOffset();
        this.reconcileSelectedModels();
        this.reconcileSelectedProject();
        await this.$nextTick();
        this.renderTrend();
        this.renderDonut();
        if (this.loaderVisible && !this.loaderFading) {
          this.loaderFading = true;
          window.setTimeout(() => {
            this.loaderVisible = false;
          }, LOADER_EXIT_MS);
        }
      } catch (err) {
        if (
          requestedHost !== this.hostKey ||
          (err.status === 400 && err.body?.error === "unknown host")
        ) {
          if (requestedHost === this.hostKey) {
            this.hostKey = "all";
            this.savePrefs();
          }
          refetch = true;
        } else if (quiet) {
          console.warn("Auto refresh failed", err);
        } else {
          this.error = err.message ?? String(err);
        }
      } finally {
        this.refreshInFlight = false;
        if (!quiet) this.loading = false;
        if (refetch) await this.refresh(options);
      }
    },

    flashPricingNote(note, isError) {
      this.pricingRefreshNote = note;
      this.pricingRefreshError = isError;
      if (this.pricingNoteTimer) window.clearTimeout(this.pricingNoteTimer);
      this.pricingNoteTimer = window.setTimeout(() => {
        this.pricingRefreshNote = null;
        this.pricingRefreshError = false;
        this.pricingNoteTimer = null;
      }, 5_000);
    },

    async refreshPricing() {
      if (this.pricingRefreshing) return;
      this.pricingRefreshing = true;
      this.pricingRefreshError = false;
      this.pricingRefreshNote = null;
      if (this.pricingNoteTimer) {
        window.clearTimeout(this.pricingNoteTimer);
        this.pricingNoteTimer = null;
      }
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 20_000);
      try {
        const models = (this.stats?.byModel ?? []).map((m) => m.model);
        const res = await fetch("/api/pricing/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ models }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        await this.refresh({ quiet: true });
        const priced =
          data.writtenCount === 1
            ? "1 model priced"
            : `${data.writtenCount} models priced`;
        const missing = Array.isArray(data.unresolved)
          ? data.unresolved.length
          : 0;
        const missTail = missing ? ` · ${missing} not on OpenRouter` : "";
        const orTail = data.openRouterError
          ? ` · OpenRouter: ${data.openRouterError}`
          : "";
        const nothingLanded =
          Boolean(data.openRouterError) && data.writtenCount === 0;
        this.flashPricingNote(
          `Saved to ${data.overridePath} — ${priced}${missTail}${orTail}`,
          nothingLanded,
        );
      } catch (err) {
        this.flashPricingNote(
          `Pricing refresh failed: ${err?.message ?? err}`,
          true,
        );
      } finally {
        window.clearTimeout(timer);
        this.pricingRefreshing = false;
      }
    },

    onRangeChange() {
      this.rangeOffset = 0;
      this.ledgerVisibleCount = LEDGER_INITIAL_VISIBLE;
      this.savePrefs();
      this.$nextTick(() => {
        this.renderTrend();
        this.renderDonut();
      });
    },

    moveRangeWindow(direction) {
      if (this.rangeKey === "all") return;
      if (direction > 0 && !this.canShiftRangeBack) return;
      if (direction < 0 && !this.canShiftRangeForward) return;
      const next = Math.max(0, this.rangeOffset + direction);
      if (next === this.rangeOffset) return;
      this.rangeOffset = next;
      this.ledgerVisibleCount = LEDGER_INITIAL_VISIBLE;
      this.$nextTick(() => {
        this.renderTrend();
        this.renderDonut();
      });
    },

    resetRangeWindow() {
      if (this.rangeOffset === 0) return;
      this.rangeOffset = 0;
      this.ledgerVisibleCount = LEDGER_INITIAL_VISIBLE;
      this.$nextTick(() => {
        this.renderTrend();
        this.renderDonut();
      });
    },

    onRangeKeydown(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
      if (event.altKey || event.shiftKey || this.rangeKey === "all") return;
      const target = event.target;
      if (this.isTypingTarget(target)) return;
      if (event.key === "ArrowLeft" && this.canShiftRangeBack) {
        event.preventDefault();
        this.pulseRangeNavigator("prev");
        this.moveRangeWindow(1);
      } else if (event.key === "ArrowRight" && this.canShiftRangeForward) {
        event.preventDefault();
        this.pulseRangeNavigator("next");
        this.moveRangeWindow(-1);
      }
    },

    pulseRangeNavigator(direction) {
      this.rangeKeyPulse = direction;
      if (this.rangeKeyPulseTimer) window.clearTimeout(this.rangeKeyPulseTimer);
      this.rangeKeyPulseTimer = window.setTimeout(() => {
        this.rangeKeyPulse = null;
        this.rangeKeyPulseTimer = null;
      }, RANGE_KEY_PULSE_HOLD_MS);
    },

    onHostChange(id) {
      this.hostKey = id;
      this.savePrefs();
      return this.refresh();
    },

    get hasHosts() {
      return Array.isArray(this.stats?.hosts) && this.stats.hosts.length > 1;
    },

    get hostOptions() {
      if (!this.hasHosts) return [];
      const hosts = this.stats.hosts;
      return [
        { id: "all", name: "All devices" },
        ...hosts.filter((host) => host.local),
        ...hosts.filter((host) => !host.local),
      ];
    },

    get hostChips() {
      return this.hostOptions.filter(
        (host) => host.id !== "all" && !host.id.startsWith(PSEUDO_HOST_PREFIX),
      );
    },

    isHostStale(host) {
      if (host.local || host.id.startsWith(PSEUDO_HOST_PREFIX)) return false;
      return (
        host.lastSuccessMs == null ||
        this.nowTick - host.lastSuccessMs > STALE_AFTER_MS
      );
    },

    hostSyncLabel(host) {
      if (!this.hasHosts) return "";
      if (host.local) return "This machine";
      if (host.error) {
        return host.error.length > 40
          ? `${host.error.slice(0, 39)}…`
          : host.error;
      }
      if (host.lastSuccessMs == null) return "Never synced";
      const minutes = Math.max(
        0,
        Math.floor((this.nowTick - host.lastSuccessMs) / 60_000),
      );
      if (minutes < 1) return "Synced just now";
      if (minutes < 60) return `Synced ${minutes} min ago`;
      if (minutes < 1440) return `Synced ${Math.floor(minutes / 60)} h ago`;
      return `Synced ${Math.floor(minutes / 1440)} d ago`;
    },

    get trendByDevice() {
      return (
        this.hasHosts &&
        this.hostKey === "all" &&
        this.trendMode === "cost" &&
        this.rangeKey !== "24h"
      );
    },

    get hostSeries() {
      return this.hostOptions
        .filter((host) => host.id !== "all")
        .map((host, index) => ({
          id: host.id,
          name: host.name,
          colorVar: host.id.startsWith(PSEUDO_HOST_PREFIX)
            ? DEVICE_OTHER_VAR
            : DEVICE_COLOR_VARS[index % DEVICE_COLOR_VARS.length],
        }));
    },

    hostTitle(host) {
      return host.error || this.hostSyncLabel(host);
    },

    hostTrendDatasets(labels) {
      if (!this.trendByDevice) return null;
      const byDay = this.stats.dailyByHost ?? {};
      return this.hostSeries.map((host) => ({
        label: host.name,
        data: labels.map((day) => byDay[day]?.[host.id] ?? 0),
        colorVar: host.colorVar,
      }));
    },

    onProviderChange(provider) {
      this.providerKey = provider;
      this.rangeOffset = 0;
      this.ledgerVisibleCount = LEDGER_INITIAL_VISIBLE;
      this.reconcileSelectedModels();
      this.savePrefs();
      this.$nextTick(() => {
        this.renderTrend();
        this.renderDonut();
      });
    },

    onTrendModeChange(mode) {
      this.trendMode = mode;
      this.savePrefs();
      this.$nextTick(() => this.renderTrend());
    },

    onTrendModelScopeChange(scope) {
      this.trendModelScope = scope;
      this.savePrefs();
      this.$nextTick(() => this.renderTrend());
    },

    onTopProjectModeChange(mode) {
      this.topProjectMode = mode;
      this.savePrefs();
    },

    onLedgerSortChange(sortKey) {
      this.ledgerSortKey = sortKey;
    },

    onSelectedModelsChange() {
      this.savePrefs();
      this.renderTrend();
    },

    exportCurrentViewJSON() {
      const content = JSON.stringify(this.exportPayload(), null, 2);
      this.downloadBlob(
        this.exportFilename("current-view", "json"),
        content,
        "application/json;charset=utf-8",
      );
    },

    exportModelsCSV() {
      const rows = this.filteredByModel.map((model) => ({
        model: model.model,
        label: shortModel(model.model),
        provider: model.provider ?? providerForModel(model.model),
        inputTokens: model.inputTokens ?? 0,
        outputTokens: model.outputTokens ?? 0,
        cacheReadTokens: model.cacheReadTokens ?? 0,
        cacheCreationTokens: model.cacheCreationTokens ?? 0,
        reasoningTokens: model.reasoningTokens ?? 0,
        totalTokens: this.modelTokenTotal(model),
        costUSD: this.formatCSVNumber(model.costUSD ?? 0),
        isExternal: model.isExternal === true,
      }));
      this.downloadBlob(
        this.exportFilename("models", "csv"),
        this.toCSV(rows, MODEL_EXPORT_HEADERS),
        "text/csv;charset=utf-8",
      );
    },

    exportProjectsCSV() {
      this.downloadBlob(
        this.exportFilename("projects", "csv"),
        this.toCSV(this.exportProjectRows(), PROJECT_EXPORT_HEADERS),
        "text/csv;charset=utf-8",
      );
    },

    get allModels() {
      if (!this.stats) return [];
      const set = new Set();
      for (const d of this.stats.daily) {
        for (const m of Object.keys(d.tokensByModel ?? {})) set.add(m);
        for (const m of Object.keys(d.usageByModel ?? {})) set.add(m);
      }
      return [...set]
        .filter(
          (m) =>
            this.providerKey === "all" ||
            providerForModel(m) === this.providerKey,
        )
        .sort();
    },

    get providerOptions() {
      return ["all", "claude", "codex", "opencode"].map((key) => ({
        key,
        label: providerLabel(key),
      }));
    },

    get sourceProviderKeys() {
      return this.providerOptions
        .map((provider) => provider.key)
        .filter((key) => key !== "all");
    },

    get filteredDaily() {
      if (!this.stats) return [];
      if (this.rangeKey === "24h") {
        const { from, to } = this.hourlyWindowBounds(this.rangeOffset);
        return [
          this.hourlyWindowDay(
            this.hourlyWindowLabel(this.rangeOffset),
            from,
            to,
          ),
        ];
      }
      const all = this.stats.daily;
      const providerFiltered = all.map((d) => this.filterDayByProvider(d));
      if (this.rangeKey === "all") return providerFiltered;
      return this.dailyWindow(providerFiltered, this.rangeOffset);
    },

    get filtered() {
      return { summary: this.summarizeDaily(this.filteredDaily) };
    },

    get comparisonDaily() {
      if (!this.stats || this.rangeKey === "all") return [];
      if (this.rangeKey === "24h") {
        const previousOffset = this.rangeOffset + 1;
        const { from, to } = this.hourlyWindowBounds(previousOffset);
        return [
          this.hourlyWindowDay(
            this.hourlyWindowLabel(previousOffset),
            from,
            to,
          ),
        ];
      }
      const providerFiltered = this.stats.daily.map((d) =>
        this.filterDayByProvider(d),
      );
      return this.dailyWindow(providerFiltered, this.rangeOffset + 1);
    },

    get previousTrendAvailable() {
      return (
        this.rangeKey !== "all" &&
        this.activeTrendModels.length > 0 &&
        this.comparisonDaily.length === this.filteredDaily.length
      );
    },

    get previousTrendLabel() {
      if (this.rangeKey === "all") return "";
      if (this.rangeKey === "24h") return "Previous 24h";
      return `Previous ${this.rangeKey}d`;
    },

    get trendChartTitle() {
      return this.rangeKey === "24h" ? "Hourly trend" : "Daily trend";
    },

    get trendChartAriaLabel() {
      return this.rangeKey === "24h"
        ? "Hourly usage trend chart"
        : "Daily usage trend chart";
    },

    get comparisonSummary() {
      return this.summarizeDaily(this.comparisonDaily);
    },

    get summaryDeltas() {
      const current = this.filtered.summary;
      const previous = this.comparisonSummary;
      const currentDays = this.filteredDaily.length || 1;
      const previousDays = this.comparisonDaily.length || 1;
      return {
        cost: this.buildSummaryDelta("cost", current.cost, previous.cost),
        dailyBurn: this.buildSummaryDelta(
          "dailyBurn",
          current.cost / currentDays,
          this.comparisonDaily.length > 0 ? previous.cost / previousDays : 0,
        ),
        tokens: this.buildSummaryDelta(
          "tokens",
          current.tokens,
          previous.tokens,
        ),
        messages: this.buildSummaryDelta(
          "messages",
          current.messages,
          previous.messages,
        ),
        sessions: this.buildSummaryDelta(
          "sessions",
          current.sessions,
          previous.sessions,
        ),
        toolCalls: this.buildSummaryDelta(
          "toolCalls",
          current.toolCalls,
          previous.toolCalls,
        ),
      };
    },

    get dailyBurnUSD() {
      const days = this.filteredDaily.length || 0;
      if (!days) return 0;
      return this.filtered.summary.cost / days;
    },

    get costSparkSeries() {
      const series = this.filteredDaily.map((d) => d.costUSD || 0);
      if (!series.length) return { points: "", max: 0, hasData: false };
      const max = Math.max(...series);
      if (max <= 0) return { points: "", max, hasData: false };
      const W = 100;
      const H = 24;
      const lastIdx = Math.max(1, series.length - 1);
      const points = series
        .map((v, i) => {
          const x = (i / lastIdx) * W;
          const y = H - (v / max) * (H - 2) - 1;
          return `${x.toFixed(2)},${y.toFixed(2)}`;
        })
        .join(" ");
      return { points, max, hasData: true };
    },

    get canShiftRangeBack() {
      if (!this.stats || this.rangeKey === "all") return false;
      return this.rangeWindowWithinDataBounds(this.rangeOffset + 1);
    },

    get canShiftRangeForward() {
      return this.rangeKey !== "all" && this.rangeOffset > 0;
    },

    get rangeNavigationLabel() {
      if (this.rangeKey === "all") return "All time";
      if (this.rangeOffset === 0) return "Current window";
      return `${this.rangeOffset} window${this.rangeOffset === 1 ? "" : "s"} back`;
    },

    get floatingRangeLabel() {
      if (this.rangeKey === "all") return "All time";
      if (this.rangeKey === "24h") {
        if (this.rangeOffset === 0) return "Last 24 hours";
        return `${this.rangeOffset + 1} days ago · 24h`;
      }
      return this.activeDateRangeLabel || this.activeWindowLabel;
    },

    rangeDayCount() {
      return parseInt(this.rangeKey, 10);
    },

    dailyWindow(daily, offset = 0) {
      const days = this.rangeDayCount();
      if (!Number.isFinite(days) || days <= 0) return [];
      const end = Math.max(0, daily.length - days * offset);
      const start = Math.max(0, end - days);
      return daily.slice(start, end);
    },

    hourlyWindowBounds(offset = 0) {
      return {
        from: offset + 1,
        to: offset,
      };
    },

    hourlyWindowLabel(offset = 0) {
      return offset === 0 ? "24h" : `${offset + 1}-${offset}d ago`;
    },

    buildLedgerEarliestByProvider() {
      const earliestByProvider = { all: null };
      for (const row of this.stats?.ledger ?? []) {
        const ts = Number(row.timestampMs);
        if (!Number.isFinite(ts)) continue;
        const provider = row.provider ?? "unknown";
        earliestByProvider.all =
          earliestByProvider.all == null
            ? ts
            : Math.min(earliestByProvider.all, ts);
        earliestByProvider[provider] =
          earliestByProvider[provider] == null
            ? ts
            : Math.min(earliestByProvider[provider], ts);
      }
      return earliestByProvider;
    },

    buildDailyUsageIndexesByProvider() {
      const indexesByProvider = { all: [] };
      const daily = this.stats?.daily ?? [];
      daily.forEach((day, index) => {
        indexesByProvider.all.push(index);
        for (const provider of this.sourceProviderKeys) {
          if (!this.dayHasUsageForProvider(day, provider)) continue;
          indexesByProvider[provider] = indexesByProvider[provider] ?? [];
          indexesByProvider[provider].push(index);
        }
      });
      return indexesByProvider;
    },

    earliestLedgerTimestamp() {
      return this.ledgerEarliestByProvider[this.providerKey] ?? null;
    },

    clampRangeOffset() {
      if (this.rangeKey === "all") {
        this.rangeOffset = 0;
        return;
      }
      if (this.rangeKey === "24h") {
        this.rangeOffset = Math.min(
          this.rangeOffset,
          this.maxHourlyRangeOffset(),
        );
      } else {
        this.rangeOffset = this.nearestDailyRangeOffset(this.rangeOffset);
      }
    },

    rangeWindowWithinDataBounds(offset) {
      if (!this.stats) return true;
      if (this.rangeKey === "24h") {
        return offset <= this.maxHourlyRangeOffset();
      }
      return this.dailyWindowHasProviderUsage(offset);
    },

    maxHourlyRangeOffset() {
      const earliest = this.earliestLedgerTimestamp();
      if (earliest == null) return 0;
      const windowAge = (Date.now() - earliest) / ROLLING_24H_MS;
      return Math.max(0, Math.ceil(windowAge) - 1);
    },

    maxDailyRangeOffset() {
      const days = this.rangeDayCount();
      if (!Number.isFinite(days) || days <= 0) return 0;
      const daily = this.stats?.daily ?? [];
      if (!daily.length) return 0;
      const indexes =
        this.dailyUsageIndexesByProvider[this.providerKey] ??
        this.dailyUsageIndexesByProvider.all ??
        [];
      let maxOffset = 0;
      for (const index of indexes) {
        const windowsBack = Math.floor((daily.length - 1 - index) / days);
        maxOffset = Math.max(maxOffset, windowsBack);
      }
      return maxOffset;
    },

    nearestDailyRangeOffset(offset) {
      if (this.dailyWindowHasProviderUsage(offset)) return offset;
      const maxOffset = Math.min(offset, this.maxDailyRangeOffset());
      for (let candidate = maxOffset; candidate > 0; candidate -= 1) {
        if (this.dailyWindowHasProviderUsage(candidate)) return candidate;
      }
      return 0;
    },

    dailyWindowHasProviderUsage(offset) {
      const days = this.rangeDayCount();
      if (!Number.isFinite(days) || days <= 0) return false;
      const daily = this.stats?.daily ?? [];
      const end = Math.max(0, daily.length - days * offset);
      const start = Math.max(0, end - days);
      if (end <= start) return false;
      if (this.providerKey === "all") return true;
      const indexes = this.dailyUsageIndexesByProvider[this.providerKey] ?? [];
      return indexes.some((index) => index >= start && index < end);
    },

    dayHasUsageForProvider(day, providerKey) {
      const provider = day.providers?.[providerKey];
      const hasProviderActivity =
        (provider?.messages ?? 0) > 0 ||
        (provider?.sessions ?? 0) > 0 ||
        (provider?.toolCalls ?? 0) > 0;
      const keep = (model) => providerForModel(model) === providerKey;
      const hasModelUsage =
        Object.entries(day.tokensByModel ?? {}).some(
          ([model, tokens]) => keep(model) && (tokens ?? 0) > 0,
        ) ||
        Object.entries(day.usageByModel ?? {}).some(
          ([model, usage]) =>
            keep(model) &&
            ((usage.inputTokens ?? 0) +
              (usage.outputTokens ?? 0) +
              (usage.cacheReadTokens ?? 0) +
              (usage.cacheCreationTokens ?? 0) +
              (usage.reasoningTokens ?? 0) >
              0 ||
              (usage.costUSD ?? 0) > 0),
        );
      return hasProviderActivity || hasModelUsage;
    },

    summarizeDaily(daily) {
      let messages = 0,
        sessions = 0,
        toolCalls = 0,
        tokens = 0,
        cost = 0;
      for (const d of daily) {
        messages += d.messages || 0;
        sessions += d.sessions || 0;
        toolCalls += d.toolCalls || 0;
        tokens += d.tokens || 0;
        cost += d.costUSD || 0;
      }
      if (cost === 0 && this.stats) {
        let dailyTotal = 0;
        for (const d of this.stats.daily) dailyTotal += d.tokens || 0;
        if (dailyTotal > 0) {
          cost =
            (tokens / dailyTotal) * (this.stats.summary.estimatedCostUSD || 0);
        }
      }
      return { messages, sessions, toolCalls, tokens, cost };
    },

    rollingLedgerRows(fromHoursAgo = 1, toHoursAgo = 0) {
      if (!this.stats?.ledger) return [];
      const now = Date.now();
      const start = now - fromHoursAgo * ROLLING_24H_MS;
      const end = now - toHoursAgo * ROLLING_24H_MS;
      return this.stats.ledger.filter((row) => {
        if (this.providerKey !== "all" && row.provider !== this.providerKey) {
          return false;
        }
        const ts = Number(row.timestampMs);
        return Number.isFinite(ts) && ts >= start && ts < end;
      });
    },

    dayFromLedgerRows(date, fromHoursAgo = 1, toHoursAgo = 0) {
      const rows = this.rollingLedgerRows(fromHoursAgo, toHoursAgo);
      return this.aggregateLedgerRows(date, rows);
    },

    hourlyWindowDay(date, fromHoursAgo = 1, toHoursAgo = 0) {
      const hourly = this.aggregateLedgerRows(
        date,
        this.hourlyLedgerBuckets(fromHoursAgo, toHoursAgo),
      );
      const activity = this.dayFromLedgerRows(date, fromHoursAgo, toHoursAgo);
      return {
        ...hourly,
        messages: activity.messages,
        sessions: activity.sessions,
        toolCalls: activity.toolCalls,
        providers: activity.providers,
      };
    },

    aggregateLedgerRows(date, rows) {
      const usageByModel = {};
      const tokensByModel = {};
      const providers = Object.fromEntries(
        this.sourceProviderKeys.map((provider) => [
          provider,
          { messages: 0, sessions: 0, toolCalls: 0 },
        ]),
      );
      let messages = 0;
      let sessions = 0;
      let toolCalls = 0;
      let tokens = 0;
      let costUSD = 0;
      const seenSessions = new Set();

      for (const row of rows) {
        const provider = row.provider ?? providerForModel(row.model ?? "");
        const model = row.model || `${provider}:unknown`;
        const rowTokens = row.tokens ?? 0;
        const rowCost = row.costUSD ?? 0;
        const rowMessages = row.interactions ?? 0;
        const rowToolCalls = row.toolCalls ?? 0;
        messages += rowMessages;
        toolCalls += rowToolCalls;
        tokens += rowTokens;
        costUSD += rowCost;
        if (!seenSessions.has(row.id)) {
          seenSessions.add(row.id);
          sessions += 1;
        }
        if (providers[provider]) {
          providers[provider].messages += rowMessages;
          providers[provider].toolCalls += rowToolCalls;
          providers[provider].sessions += 1;
        }
        const sourceUsageByModel = row.usageByModel ?? {
          [model]: {
            inputTokens: rowTokens,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            reasoningTokens: 0,
            costUSD: rowCost,
            provider,
            isExternal: provider !== "claude",
          },
        };
        for (const [usageModel, sourceUsage] of Object.entries(
          sourceUsageByModel,
        )) {
          const usageProvider =
            sourceUsage.provider ?? providerForModel(usageModel);
          if (
            this.providerKey !== "all" &&
            usageProvider !== this.providerKey
          ) {
            continue;
          }
          const usage = usageByModel[usageModel] ?? {
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            reasoningTokens: 0,
            costUSD: 0,
            provider: usageProvider,
            isExternal: usageProvider !== "claude",
          };
          usage.inputTokens += sourceUsage.inputTokens ?? 0;
          usage.outputTokens += sourceUsage.outputTokens ?? 0;
          usage.cacheReadTokens += sourceUsage.cacheReadTokens ?? 0;
          usage.cacheCreationTokens += sourceUsage.cacheCreationTokens ?? 0;
          usage.reasoningTokens += sourceUsage.reasoningTokens ?? 0;
          usage.costUSD += sourceUsage.costUSD ?? 0;
          usage.isExternal = usage.isExternal || sourceUsage.isExternal;
          usageByModel[usageModel] = usage;
          tokensByModel[usageModel] =
            (tokensByModel[usageModel] ?? 0) +
            (sourceUsage.inputTokens ?? 0) +
            (sourceUsage.outputTokens ?? 0) +
            (sourceUsage.cacheReadTokens ?? 0) +
            (sourceUsage.cacheCreationTokens ?? 0) +
            (sourceUsage.reasoningTokens ?? 0);
        }
      }

      return {
        date,
        messages,
        sessions,
        toolCalls,
        tokens,
        tokensByModel,
        usageByModel,
        costUSD,
        providers,
      };
    },

    hourlyLedgerBuckets(fromHoursAgo = 1, toHoursAgo = 0) {
      const now = Date.now();
      const windowStart = now - fromHoursAgo * ROLLING_24H_MS;
      const windowEnd = now - toHoursAgo * ROLLING_24H_MS;
      const endHour = new Date(windowEnd);
      endHour.setMinutes(0, 0, 0);
      const endHourMs = endHour.getTime();
      const startHourMs = endHourMs - 23 * 60 * 60 * 1000;
      const buckets = Array.from({ length: 24 }, (_, index) => {
        const bucketMs = startHourMs + index * 60 * 60 * 1000;
        return {
          key: bucketMs,
          rows: [],
        };
      });
      const bucketByMs = new Map(buckets.map((bucket) => [bucket.key, bucket]));

      const rows =
        this.stats?.hourlyUsage ??
        this.rollingLedgerRows(fromHoursAgo, toHoursAgo);
      for (const row of rows) {
        const ts = Number(row.timestampMs);
        if (!Number.isFinite(ts)) continue;
        if (ts < windowStart || ts >= windowEnd) continue;
        const hour = new Date(ts);
        hour.setMinutes(0, 0, 0);
        const bucket = bucketByMs.get(hour.getTime());
        if (bucket) bucket.rows.push(row);
      }

      return buckets.map((bucket) =>
        this.aggregateLedgerRows(this.hourBucketLabel(bucket.key), bucket.rows),
      );
    },

    get filteredByModel() {
      if (!this.stats) return [];
      if (this.rangeKey === "all") {
        return this.stats.byModel
          .filter(
            (m) =>
              (this.providerKey === "all" ||
                (m.provider ?? providerForModel(m.model)) ===
                  this.providerKey) &&
              (m.inputTokens ?? 0) +
                (m.outputTokens ?? 0) +
                (m.cacheReadTokens ?? 0) +
                (m.cacheCreationTokens ?? 0) +
                (m.reasoningTokens ?? 0) +
                (m.costUSD ?? 0) >
                0,
          )
          .sort((a, b) => (b.costUSD ?? 0) - (a.costUSD ?? 0));
      }

      const byModel = new Map();
      for (const d of this.filteredDaily) {
        for (const [model, usage] of Object.entries(d.usageByModel ?? {})) {
          const current = byModel.get(model) ?? {
            model,
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            reasoningTokens: 0,
            costUSD: 0,
            provider: usage.provider ?? providerForModel(model),
            isExternal: usage.isExternal,
          };
          current.inputTokens += usage.inputTokens ?? 0;
          current.outputTokens += usage.outputTokens ?? 0;
          current.cacheReadTokens += usage.cacheReadTokens ?? 0;
          current.cacheCreationTokens += usage.cacheCreationTokens ?? 0;
          current.reasoningTokens += usage.reasoningTokens ?? 0;
          current.costUSD += usage.costUSD ?? 0;
          current.isExternal = current.isExternal || usage.isExternal;
          byModel.set(model, current);
        }
      }

      return Array.from(byModel.values())
        .filter(
          (m) =>
            m.inputTokens +
              m.outputTokens +
              m.cacheReadTokens +
              m.cacheCreationTokens +
              m.reasoningTokens +
              m.costUSD >
            0,
        )
        .sort((a, b) => b.costUSD - a.costUSD);
    },

    get defaultTrendModels() {
      if (!this.stats) return [];
      return [...this.stats.byModel]
        .sort((a, b) => this.modelTokenTotal(b) - this.modelTokenTotal(a))
        .slice(0, 5)
        .map((m) => m.model);
    },

    get trendModels() {
      const activeSet = new Set(this.filteredByModel.map((m) => m.model));
      if (this.trendModelScope === "top5") {
        const top = new Set(this.defaultTrendModels);
        return this.allModels.filter((m) => top.has(m) && activeSet.has(m));
      }
      return this.allModels.filter((m) => activeSet.has(m));
    },

    get activeTrendModels() {
      return this.trendModels.filter((m) => this.selectedModels[m]);
    },

    get maxModelCost() {
      return this.filteredByModel.reduce(
        (max, m) => Math.max(max, m.costUSD ?? 0),
        0,
      );
    },

    modelCostPct(model) {
      const max = this.maxModelCost || 0;
      if (max <= 0) return 0;
      return Math.max(0, Math.min(100, ((model.costUSD ?? 0) / max) * 100));
    },

    get tokenComposition() {
      const totals = Object.fromEntries(
        TOKEN_BUCKETS.map((bucket) => [bucket.key, 0]),
      );
      for (const model of this.filteredByModel) {
        for (const bucket of TOKEN_BUCKETS) {
          totals[bucket.key] += model[bucket.key] ?? 0;
        }
      }
      const total = Object.values(totals).reduce(
        (sum, value) => sum + value,
        0,
      );
      const rows = TOKEN_BUCKETS.map((bucket) => {
        const value = totals[bucket.key] ?? 0;
        const pct = this.compositionPct(value, total);
        return {
          ...bucket,
          value,
          pct,
          pctLabel: `${pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%`,
          valueLabel: fmtTokens(value),
          title: `${bucket.label}: ${fmtNum(value)} tokens (${pct.toFixed(1)}%)`,
        };
      });
      return { total, totalLabel: fmtTokens(total), rows };
    },

    get cacheEfficiency() {
      const buckets = this.tokenComposition;
      const cacheRead =
        buckets.rows.find((row) => row.key === "cacheReadTokens")?.value ?? 0;
      const cacheWrite =
        buckets.rows.find((row) => row.key === "cacheCreationTokens")?.value ??
        0;
      const freshInput =
        buckets.rows.find((row) => row.key === "inputTokens")?.value ?? 0;
      const total = buckets.total;
      return {
        cacheReadShare: this.compositionPct(cacheRead, total),
        cacheReadRatio: freshInput > 0 ? cacheRead / freshInput : null,
        cacheWriteShare: this.compositionPct(cacheWrite, total),
        cacheReadLabel: `${this.compositionPct(cacheRead, total).toFixed(1)}%`,
        cacheReadRatioLabel:
          freshInput > 0 ? `${(cacheRead / freshInput).toFixed(2)}x` : "n/a",
        cacheWriteLabel: `${this.compositionPct(cacheWrite, total).toFixed(
          1,
        )}%`,
      };
    },

    get topProjects() {
      if (!this.stats) return [];
      const isCost = this.topProjectMode === "cost";
      const key = isCost ? "costUSD" : "tokens";
      const fmt = isCost ? fmtUSD : fmtTokens;
      const projects = [...this.stats.projects]
        .sort((a, b) => (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0))
        .slice(0, 10);
      const total = projects.reduce((s, p) => s + (p[key] ?? 0), 0) || 1;
      return projects
        .filter((p) => (p[key] ?? 0) > 0)
        .map((p) => {
          const value = p[key] ?? 0;
          const claudeValue = isCost
            ? (p.claudeCostUSD ?? 0)
            : (p.claudeTokens ?? 0);
          const codexValue = isCost
            ? (p.codexCostUSD ?? 0)
            : (p.codexTokens ?? 0);
          return enrichProjectRow(
            p,
            value,
            claudeValue,
            codexValue,
            total,
            fmt,
          );
        });
    },

    get topCostProjects() {
      if (!this.stats) return [];
      const projects = [...this.stats.projects]
        .filter((p) => (p.costUSD ?? 0) > 0)
        .sort((a, b) => (b.costUSD ?? 0) - (a.costUSD ?? 0))
        .slice(0, 3);
      const total = projects.reduce((s, p) => s + (p.costUSD ?? 0), 0) || 1;
      return projects.map((p) => {
        const enriched = enrichProjectRow(
          p,
          p.costUSD ?? 0,
          p.claudeCostUSD ?? 0,
          p.codexCostUSD ?? 0,
          total,
          fmtUSD,
        );
        return { ...enriched, tokenLabel: fmtTokens(p.tokens ?? 0) };
      });
    },

    get selectedProject() {
      if (!this.stats || !this.selectedProjectPath) return null;
      return (
        this.stats.projects.find((p) => p.path === this.selectedProjectPath) ??
        null
      );
    },

    get selectedProjectModels() {
      const project = this.selectedProject;
      if (!project) return [];
      return [...(project.models ?? [])]
        .filter(
          (model) =>
            this.providerKey === "all" ||
            (model.provider ?? providerForModel(model.model)) ===
              this.providerKey,
        )
        .sort((a, b) => (b.costUSD ?? 0) - (a.costUSD ?? 0));
    },

    get selectedProjectProviderSummary() {
      const project = this.selectedProject;
      if (!project) return null;
      const providerTotals = project.providers?.[this.providerKey];
      if (providerTotals) {
        return {
          label: providerLabel(this.providerKey),
          messages: providerTotals.messages ?? 0,
          tokens: providerTotals.tokens ?? 0,
          costUSD: providerTotals.costUSD ?? 0,
        };
      }
      if (this.providerKey === "claude") {
        return {
          label: "Claude",
          messages: project.claudeMessages ?? 0,
          tokens: project.claudeTokens ?? 0,
          costUSD: project.claudeCostUSD ?? 0,
        };
      }
      if (this.providerKey === "codex") {
        return {
          label: "Codex",
          messages: project.codexMessages ?? 0,
          tokens: project.codexTokens ?? 0,
          costUSD: project.codexCostUSD ?? 0,
        };
      }
      if (this.providerKey === "opencode") {
        return {
          label: "OpenCode",
          messages: project.openCodeMessages ?? 0,
          tokens: project.openCodeTokens ?? 0,
          costUSD: project.openCodeCostUSD ?? 0,
        };
      }
      return {
        label: "All sources",
        messages: project.messageCount ?? 0,
        tokens: project.tokens ?? 0,
        costUSD: project.costUSD ?? 0,
      };
    },

    get activeProjectDetail() {
      const project = this.selectedProject ?? {};
      const summary = this.selectedProjectProviderSummary ?? {
        label: "All sources",
        messages: 0,
        tokens: 0,
        costUSD: 0,
      };
      return {
        project,
        summary,
        models: this.selectedProjectModels,
        modelTotalCost: this.selectedProjectModelTotalCost,
      };
    },

    get selectedProjectModelTotalCost() {
      return this.selectedProjectModels.reduce(
        (sum, model) => sum + (model.costUSD ?? 0),
        0,
      );
    },

    get maxSelectedProjectModelCost() {
      return this.selectedProjectModels.reduce(
        (max, model) => Math.max(max, model.costUSD ?? 0),
        0,
      );
    },

    get activeWindowLabel() {
      if (this.rangeKey === "all") return "all time";
      if (this.rangeOffset === 0) {
        if (this.rangeKey === "24h") return "last 24 hours";
        return `last ${this.rangeKey} days`;
      }
      return this.activeDateRangeLabel || this.rangeNavigationLabel;
    },

    get activeDateRangeLabel() {
      if (this.rangeKey === "24h") {
        const { from, to } = this.hourlyWindowBounds(this.rangeOffset);
        const end = new Date(Date.now() - to * ROLLING_24H_MS);
        const start = new Date(Date.now() - from * ROLLING_24H_MS);
        return this.formatDateTimeRange(start, end);
      }
      const daily = this.filteredDaily;
      if (!daily.length) return "";
      const first = this.parseDate(daily[0].date);
      const last = this.parseDate(daily[daily.length - 1].date);
      return this.formatDateRange(first, last);
    },

    get pricingMeta() {
      return this.stats?.pricingMeta ?? null;
    },

    get pricingBasisLabel() {
      const meta = this.pricingMeta;
      if (!meta) return "estimate basis unavailable";
      const basis = meta.openRouter?.used ? "live + defaults" : "defaults only";
      return meta.userOverride?.loaded ? `${basis} + override` : basis;
    },

    get fallbackPricingModels() {
      return (this.pricingMeta?.models?.fallbackModels ?? []).map((model) => ({
        model,
        label: shortModel(model),
      }));
    },

    get budgetConfig() {
      return this.stats?.budget ?? null;
    },

    get budgetView() {
      const config = this.budgetConfig;
      const monthlyBudgetUSD = config?.monthlyBudgetUSD ?? null;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const monthKey = `${today.getFullYear()}-${String(
        today.getMonth() + 1,
      ).padStart(2, "0")}`;
      const monthDays = new Date(
        today.getFullYear(),
        today.getMonth() + 1,
        0,
      ).getDate();
      const elapsedDays = Math.max(1, today.getDate());
      const monthDaily = (this.stats?.daily ?? [])
        .map((day) => this.filterDayByProvider(day))
        .filter((day) => {
          if (!day.date?.startsWith(monthKey)) return false;
          return this.parseDate(day.date) <= today;
        });
      const monthToDateCostUSD = monthDaily.reduce(
        (sum, day) => sum + (day.costUSD ?? 0),
        0,
      );
      const projectedMonthEndCostUSD =
        (monthToDateCostUSD / elapsedDays) * monthDays;
      const remainingBudgetUSD =
        typeof monthlyBudgetUSD === "number"
          ? monthlyBudgetUSD - monthToDateCostUSD
          : null;
      const usagePct =
        typeof monthlyBudgetUSD === "number" && monthlyBudgetUSD > 0
          ? (monthToDateCostUSD / monthlyBudgetUSD) * 100
          : 0;
      const projectedPct =
        typeof monthlyBudgetUSD === "number" && monthlyBudgetUSD > 0
          ? (projectedMonthEndCostUSD / monthlyBudgetUSD) * 100
          : 0;
      return {
        configured:
          config?.loaded === true && typeof monthlyBudgetUSD === "number",
        error: config?.error ?? null,
        source: config?.source ?? "~/.config/cc-dashboard/budget.json",
        providerLabel:
          this.providerKey === "all"
            ? "Claude + Codex + OpenCode"
            : providerLabel(this.providerKey),
        monthlyBudgetUSD,
        monthToDateCostUSD,
        projectedMonthEndCostUSD,
        remainingBudgetUSD,
        usagePct,
        projectedPct,
        usagePctLabel: `${Math.min(999, usagePct).toFixed(
          usagePct >= 10 ? 0 : 1,
        )}%`,
        projectedPctLabel: `${Math.min(999, projectedPct).toFixed(
          projectedPct >= 10 ? 0 : 1,
        )}%`,
        usageMeterWidth: `${Math.max(0, Math.min(100, usagePct)).toFixed(1)}%`,
        projectedMeterWidth: `${Math.max(
          0,
          Math.min(100, projectedPct),
        ).toFixed(1)}%`,
        state: this.budgetState(usagePct),
        projectedState: this.budgetState(projectedPct),
      };
    },

    get usageLimitsConfig() {
      return this.stats?.usageLimits ?? null;
    },

    get codexUsageLimitsConfig() {
      return this.stats?.codexUsageLimits ?? null;
    },

    get usageLimitsView() {
      const providers = [
        this.usageLimitProviderView(
          "claude",
          "Claude",
          this.usageLimitsConfig,
          "waiting for Claude Code",
          "~/.cache/token-atlas/rate-limits.json",
        ),
        this.usageLimitProviderView(
          "codex",
          "Codex",
          this.codexUsageLimitsConfig,
          "waiting for Codex login",
          "~/.cache/token-atlas/codex-usage-limits.json",
        ),
      ].filter(Boolean);
      return {
        available: providers.length > 0,
        providers,
        emptyLabel: "Usage window data is unavailable.",
      };
    },

    get dataHealth() {
      return this.stats?.dataHealth ?? null;
    },

    get dataHealthAlert() {
      return this.dataHealth?.rollupSchemaNewer
        ? "Rollup database is newer than this monitor build — update monitor and restart the dashboard."
        : null;
    },

    get dataHealthSources() {
      return this.dataHealth?.sources ?? [];
    },

    get dataHealthCounts() {
      const counts = this.dataHealth?.counts ?? {};
      return [
        {
          label: "Claude transcripts",
          value: counts.claudeTranscriptFiles ?? 0,
        },
        {
          label: "Codex session files",
          value: counts.codexSessionFiles ?? 0,
        },
        {
          label: "Codex thread rows",
          value: counts.codexThreadRows ?? 0,
        },
        {
          label: "OpenCode sessions",
          value: counts.openCodeSessionFiles ?? 0,
        },
        {
          label: "OpenCode messages",
          value: counts.openCodeMessageFiles ?? 0,
        },
        {
          label: "OpenCode DB sessions",
          value: counts.openCodeSessionRows ?? 0,
        },
        {
          label: "OpenCode DB messages",
          value: counts.openCodeMessageRows ?? 0,
        },
      ];
    },

    get filteredLedger() {
      if (!this.stats?.ledger) return [];
      if (this.rangeKey === "24h") {
        const { from, to } = this.hourlyWindowBounds(this.rangeOffset);
        return this.rollingLedgerRows(from, to)
          .filter((row) => !TEMP_PATH.test(row.projectPath ?? ""))
          .sort((a, b) => this.compareLedgerRows(a, b));
      }
      const dates = this.filteredDaily;
      const firstDate = this.rangeKey === "all" ? null : dates[0]?.date;
      const lastDate =
        this.rangeKey === "all" ? null : dates[dates.length - 1]?.date;
      return [...this.stats.ledger]
        .filter((row) => {
          if (this.providerKey !== "all" && row.provider !== this.providerKey) {
            return false;
          }
          if (TEMP_PATH.test(row.projectPath ?? "")) return false;
          if (!firstDate || !lastDate) return true;
          return row.date >= firstDate && row.date <= lastDate;
        })
        .sort((a, b) => this.compareLedgerRows(a, b));
    },

    get visibleLedgerRows() {
      return this.filteredLedger.slice(0, this.ledgerVisibleCount);
    },

    get hasMoreLedgerRows() {
      return this.filteredLedger.length > this.visibleLedgerRows.length;
    },

    get ledgerSummaryLabel() {
      const count = this.filteredLedger.length;
      return `${fmtNum(count)} rows · ${this.activeWindowLabel}`;
    },

    get usageAnomalyState() {
      const daily = this.filteredDaily.filter(
        (day) => (day.costUSD ?? 0) > 0 || (day.tokens ?? 0) > 0,
      );
      if (daily.length < 5) {
        return {
          ready: false,
          label: "Need at least 5 active days for a baseline.",
          anomalies: [],
        };
      }

      const costMedian = this.median(daily.map((day) => day.costUSD ?? 0));
      const tokenMedian = this.median(daily.map((day) => day.tokens ?? 0));
      if (costMedian <= 0 && tokenMedian <= 0) {
        return {
          ready: false,
          label: "No usage baseline in this window.",
          anomalies: [],
        };
      }

      const anomalies = daily
        .map((day) => this.anomalyForDay(day, costMedian, tokenMedian))
        .filter(Boolean)
        .sort((a, b) => b.ratio - a.ratio)
        .slice(0, 3);

      return {
        ready: true,
        label: anomalies.length
          ? `${anomalies.length} elevated day${anomalies.length === 1 ? "" : "s"}`
          : "No elevated days in this window.",
        anomalies,
      };
    },

    get usageAnomalies() {
      return this.usageAnomalyState.anomalies;
    },

    get heatmapCells() {
      if (!this.stats) return [];
      let matrix;
      if (this.rangeKey === "24h") {
        matrix = Array.from({ length: 7 }, () => new Array(24).fill(0));
        const { from, to } = this.hourlyWindowBounds(this.rangeOffset);
        for (const row of this.rollingLedgerRows(from, to)) {
          const ts = Number(row.timestampMs);
          if (!Number.isFinite(ts)) continue;
          const d = new Date(ts);
          matrix[d.getDay()][d.getHours()] += row.interactions ?? 0;
        }
      } else if (this.rangeKey === "all" || !this.stats.dailyHourCounts) {
        matrix = this.stats.weekHourMatrix;
      } else {
        matrix = Array.from({ length: 7 }, () => new Array(24).fill(0));
        const dailyHourCounts = this.stats.dailyHourCounts;
        for (const day of this.filteredDaily) {
          const counts = dailyHourCounts[day.date];
          if (!counts) continue;
          const dow = this.parseDate(day.date).getDay();
          for (let h = 0; h < 24; h++) {
            matrix[dow][h] += counts[h] ?? 0;
          }
        }
      }
      let max = 0;
      for (const row of matrix) for (const v of row) if (v > max) max = v;
      const cells = [];
      for (let dow = 0; dow < matrix.length; dow++) {
        cells.push({
          k: `d-${dow}`,
          cls: "heatmap-d-label",
          style: {},
          title: "",
          label: DAYS[dow],
        });
        for (let h = 0; h < matrix[dow].length; h++) {
          const v = matrix[dow][h];
          cells.push({
            k: `c-${dow}-${h}`,
            cls: "heatmap-cell",
            style: { background: this.heatColorFromMax(v, max) },
            title: `${DAYS[dow]} ${h}:00 · ${v} messages`,
            label: "",
          });
        }
      }
      return cells;
    },

    get activityWall() {
      const source = this.stats?.daily?.length
        ? this.stats.daily
        : this.stats?.activityDays;
      if (!source || source.length === 0) {
        return { cells: [], monthLabels: [], weekCount: 0 };
      }

      const byDate = new Map(source.map((d) => [d.date, d]));
      const minWeeks = 24;
      const last = this.parseDate(source[source.length - 1].date);
      const end = new Date(last);
      end.setDate(end.getDate() + (6 - end.getDay()));
      const start = new Date(end);
      start.setDate(start.getDate() - minWeeks * 7 + 1);

      let max = 0;
      for (const d of source) {
        if ((d.messages ?? 0) > max) max = d.messages;
      }

      const cells = [];
      const monthLabels = [];
      const seenMonths = new Set();
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      let week = 1;
      for (
        const cur = new Date(start);
        cur <= end;
        cur.setDate(cur.getDate() + 1)
      ) {
        const date = this.formatDate(cur);
        const day = byDate.get(date);
        const messages = day?.messages ?? 0;
        const dow = cur.getDay();
        const monthKey = `${cur.getFullYear()}-${cur.getMonth()}`;
        const isFuture = cur > today;

        if (!seenMonths.has(monthKey) && cur.getDate() <= 7) {
          seenMonths.add(monthKey);
          monthLabels.push({
            k: `m-${monthKey}`,
            label: MONTHS[cur.getMonth()],
            style: { gridColumn: `${week + 1} / span 4` },
          });
        }

        cells.push({
          k: date,
          style: {
            gridColumn: String(week + 1),
            gridRow: String(dow + 2),
            background: this.activityColorFromMax(messages, max),
            visibility: isFuture ? "hidden" : "visible",
          },
          title: isFuture ? "" : `${date} · ${messages} interactions`,
        });

        if (dow === 6) week += 1;
      }

      return { cells, monthLabels, weekCount: week - 1 };
    },

    fmtNum,
    fmtTokens,
    fmtUSD,
    shortModel,
    colorFor,
    modelMarkClass,
    providerBadgeClass,
    dayLabel: (i) => DAYS[i],

    isTypingTarget(target) {
      if (!(target instanceof Element)) return false;
      if (target.closest("input, textarea, select")) return true;
      return target.closest("[contenteditable='true']") !== null;
    },

    loadPrefs() {
      return normalizePrefs(loadStoredPrefs());
    },

    savePrefs() {
      saveStoredPrefs({
        providerKey: this.providerKey,
        hostKey: this.hostKey,
        rangeKey: this.rangeKey,
        trendMode: this.trendMode,
        trendModelScope: this.trendModelScope,
        topProjectMode: this.topProjectMode,
        selectedModels: this.selectedModels,
      });
    },

    reconcileSelectedModels() {
      const available = this.availableModelKeys();
      const next = {};
      for (const model of available) {
        next[model] = Object.prototype.hasOwnProperty.call(
          this.selectedModels,
          model,
        )
          ? this.selectedModels[model] === true
          : true;
      }
      this.selectedModels = next;
    },

    reconcileSelectedProject() {
      if (!this.selectedProjectPath || !this.stats) return;
      const exists = this.stats.projects?.some(
        (project) => project.path === this.selectedProjectPath,
      );
      if (!exists) this.clearSelectedProject();
    },

    selectProject(path) {
      this.lockPageScroll();
      this.selectedProjectPath = path;
      this.$nextTick(() => {
        this.$refs.projectDetailDialog?.focus();
      });
    },

    clearSelectedProject() {
      this.selectedProjectPath = null;
      this.unlockPageScroll();
    },

    isSelectedProject(path) {
      return this.selectedProjectPath === path;
    },

    liveAgo(updatedAt) {
      const ms = this.nowTick - new Date(updatedAt).getTime();
      const s = Math.max(0, Math.round(ms / 1000));
      if (s < 60) return `${s}s ago`;
      const m = Math.round(s / 60);
      if (m < 60) return `${m}m ago`;
      return `${Math.round(m / 60)}h ago`;
    },

    liveStatusClass(status) {
      const known = {
        busy: "is-busy",
        idle: "is-idle",
        waiting: "is-waiting",
        "active-inferred": "is-busy",
        recent: "is-recent",
      };
      return "live-dot " + (known[status] ?? "is-unknown");
    },

    openInCockpit(session) {
      if (!this.cockpitUp) return;
      const params = new URLSearchParams({
        session: session.id,
        provider: session.provider || "claude",
        project: session.cwd || "",
      });
      window.open(
        `http://localhost:${this.cockpitPort}/?${params}`,
        "_blank",
        "noopener",
      );
    },

    lockPageScroll() {
      this.modalScrollY = window.scrollY || 0;
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
      document.body.style.paddingRight = `${window.innerWidth - document.documentElement.clientWidth}px`;
    },

    unlockPageScroll() {
      const scrollY = this.modalScrollY || 0;
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
      window.scrollTo(0, scrollY);
    },

    showMoreLedgerRows() {
      this.ledgerVisibleCount += LEDGER_PAGE_SIZE;
    },

    availableModelKeys() {
      if (!this.stats) return [];
      const set = new Set();
      for (const d of this.stats.daily ?? []) {
        for (const m of Object.keys(d.tokensByModel ?? {})) set.add(m);
        for (const m of Object.keys(d.usageByModel ?? {})) set.add(m);
      }
      for (const m of this.stats.byModel ?? []) {
        if (m.model) set.add(m.model);
      }
      return [...set].sort();
    },

    modelTokenTotal(model) {
      return (
        (model.inputTokens ?? 0) +
        (model.outputTokens ?? 0) +
        (model.cacheReadTokens ?? 0) +
        (model.cacheCreationTokens ?? 0) +
        (model.reasoningTokens ?? 0)
      );
    },

    projectModelCostPct(model) {
      const max = this.maxSelectedProjectModelCost || 0;
      if (max <= 0) return 0;
      return Math.max(0, Math.min(100, ((model.costUSD ?? 0) / max) * 100));
    },

    compareLedgerRows(a, b) {
      if (this.ledgerSortKey === "tokens") {
        return (
          (b.tokens ?? 0) - (a.tokens ?? 0) ||
          (b.timestampMs ?? 0) - (a.timestampMs ?? 0)
        );
      }
      if (this.ledgerSortKey === "cost") {
        return (
          (b.costUSD ?? -1) - (a.costUSD ?? -1) ||
          (b.timestampMs ?? 0) - (a.timestampMs ?? 0)
        );
      }
      return (b.timestampMs ?? 0) - (a.timestampMs ?? 0);
    },

    ledgerSortLabel(sortKey) {
      return (
        {
          date: "Latest",
          tokens: "Tokens",
          cost: "Cost",
        }[sortKey] ?? sortKey
      );
    },

    ledgerModelLabel(model) {
      if (!model || model === "n/a") return "n/a";
      if (model === "mixed") return "mixed";
      return shortModel(model);
    },

    ledgerCostLabel(row) {
      if (row.costUSD == null) return "n/a";
      const prefix = row.costBasis === "thread_tokens" ? "~" : "";
      return `${prefix}${fmtUSD(row.costUSD)}`;
    },

    ledgerCostNote(row) {
      if (row.costUSD == null) return "unavailable";
      if (row.costBasis === "thread_tokens") return "approx";
      return "usage";
    },

    exportPayload() {
      return {
        exportedAt: new Date().toISOString(),
        filters: {
          provider: this.providerKey,
          range: this.rangeKey,
          rangeOffset: this.rangeOffset,
          dateRange: this.activeDateRangeLabel,
        },
        summary: this.filtered.summary,
        daily: this.filteredDaily,
        models: this.filteredByModel,
        projects: this.exportProjectRows(),
      };
    },

    exportProjectRows() {
      if (!this.stats) return [];
      return [...(this.stats.projects ?? [])]
        .map((project) => this.projectExportRow(project))
        .filter((project) => project.tokens > 0 || project.costUSD > 0)
        .sort((a, b) => {
          const key = this.topProjectMode === "cost" ? "costUSD" : "tokens";
          return (b[key] ?? 0) - (a[key] ?? 0);
        });
    },

    projectExportRow(project) {
      const provider = this.providerKey;
      const providerTotals = project.providers?.[provider];
      const messages = providerTotals
        ? (providerTotals.messages ?? 0)
        : provider === "claude"
          ? (project.claudeMessages ?? 0)
          : provider === "codex"
            ? (project.codexMessages ?? 0)
            : provider === "opencode"
              ? (project.openCodeMessages ?? 0)
              : (project.messageCount ?? 0);
      const tokens = providerTotals
        ? (providerTotals.tokens ?? 0)
        : provider === "claude"
          ? (project.claudeTokens ?? 0)
          : provider === "codex"
            ? (project.codexTokens ?? 0)
            : provider === "opencode"
              ? (project.openCodeTokens ?? 0)
              : (project.tokens ?? 0);
      const costUSD = providerTotals
        ? (providerTotals.costUSD ?? 0)
        : provider === "claude"
          ? (project.claudeCostUSD ?? 0)
          : provider === "codex"
            ? (project.codexCostUSD ?? 0)
            : provider === "opencode"
              ? (project.openCodeCostUSD ?? 0)
              : (project.costUSD ?? 0);
      return {
        name: project.name ?? "",
        path: project.path ?? "",
        provider,
        range: "all-time-project-totals",
        messages,
        tokens,
        costUSD: this.formatCSVNumber(costUSD),
        claudeMessages: project.claudeMessages ?? 0,
        codexMessages: project.codexMessages ?? 0,
        codexThreads: project.codexThreads ?? 0,
        codexToolCalls: project.codexToolCalls ?? 0,
        openCodeMessages: project.openCodeMessages ?? 0,
        openCodeSessions: project.openCodeSessions ?? 0,
        openCodeToolCalls: project.openCodeToolCalls ?? 0,
        claudeTokens: project.claudeTokens ?? 0,
        codexTokens: project.codexTokens ?? 0,
        openCodeTokens: project.openCodeTokens ?? 0,
        claudeCostUSD: this.formatCSVNumber(project.claudeCostUSD ?? 0),
        codexCostUSD: this.formatCSVNumber(project.codexCostUSD ?? 0),
        openCodeCostUSD: this.formatCSVNumber(project.openCodeCostUSD ?? 0),
        firstSeen: project.firstSeen ?? "",
        lastSeen: project.lastSeen ?? "",
      };
    },

    exportFilename(kind, extension) {
      const date = this.formatDate(new Date());
      const offset = this.rangeOffset > 0 ? `-${this.rangeOffset}back` : "";
      return `token-atlas-${this.providerKey}-${this.rangeKey}${offset}-${kind}-${date}.${extension}`;
    },

    downloadBlob(filename, content, mimeType) {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    },

    toCSV(rows, headers = null) {
      const activeHeaders = headers ?? Object.keys(rows[0] ?? {});
      if (!activeHeaders.length) return "";
      return [
        activeHeaders.map((header) => this.escapeCSVField(header)).join(","),
        ...rows.map((row) =>
          activeHeaders
            .map((header) => this.escapeCSVField(row[header]))
            .join(","),
        ),
      ].join("\n");
    },

    escapeCSVField(value) {
      if (value == null) return "";
      const text = String(value);
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    },

    formatCSVNumber(value) {
      return Number.isFinite(value) ? Number(value.toFixed(6)) : 0;
    },

    compositionPct(value, total) {
      if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
        return 0;
      }
      return Math.max(0, Math.min(100, (value / total) * 100));
    },

    median(values) {
      const sorted = values
        .filter((value) => Number.isFinite(value))
        .sort((a, b) => a - b);
      if (!sorted.length) return 0;
      const mid = Math.floor(sorted.length / 2);
      if (sorted.length % 2) return sorted[mid];
      return (sorted[mid - 1] + sorted[mid]) / 2;
    },

    anomalyForDay(day, costMedian, tokenMedian) {
      const cost = day.costUSD ?? 0;
      const tokens = day.tokens ?? 0;
      const costRatio = costMedian > 0 ? cost / costMedian : 0;
      const tokenRatio = tokenMedian > 0 ? tokens / tokenMedian : 0;
      const costElevated =
        costMedian > 0 &&
        cost >= ANOMALY_MIN_COST &&
        costRatio >= ANOMALY_MULTIPLIER;
      const tokenElevated =
        tokenMedian > 0 &&
        tokens >= ANOMALY_MIN_TOKENS &&
        tokenRatio >= ANOMALY_MULTIPLIER;
      if (!costElevated && !tokenElevated) return null;

      const metric =
        costElevated && costRatio >= tokenRatio ? "cost" : "tokens";
      const ratio = metric === "cost" ? costRatio : tokenRatio;
      const topModel = this.topModelForDay(day, metric);
      return {
        date: day.date,
        metric,
        ratio,
        value: metric === "cost" ? fmtUSD(cost) : fmtTokens(tokens),
        ratioLabel: `${ratio.toFixed(ratio >= 10 ? 0 : 1)}x`,
        baselineLabel: `${this.activeWindowLabel} median`,
        driverLabel: topModel
          ? `${shortModel(topModel.model)} · ${
              metric === "cost"
                ? fmtUSD(topModel.value)
                : fmtTokens(topModel.value)
            }`
          : "No model breakdown",
      };
    },

    topModelForDay(day, metric) {
      const rows = Object.entries(day.usageByModel ?? {}).map(
        ([model, usage]) => {
          const value =
            metric === "cost"
              ? (usage.costUSD ?? 0)
              : (usage.inputTokens ?? 0) +
                (usage.outputTokens ?? 0) +
                (usage.cacheReadTokens ?? 0) +
                (usage.cacheCreationTokens ?? 0) +
                (usage.reasoningTokens ?? 0);
          return { model, value };
        },
      );
      return rows.sort((a, b) => b.value - a.value)[0] ?? null;
    },

    buildSummaryDelta(metric, current, previous) {
      if (this.rangeKey === "all") {
        return {
          available: false,
          state: "unavailable",
          label: "No comparison for all time",
          valueLabel: "n/a",
          pctLabel: "all time",
          contextLabel: "No comparison",
        };
      }
      if (!this.comparisonDaily.length) {
        return {
          available: false,
          state: "unavailable",
          label: "No previous window",
          valueLabel: "n/a",
          pctLabel: "no baseline",
          contextLabel: "Previous window",
        };
      }

      const delta = current - previous;
      const windowLabel =
        this.rangeKey === "24h" ? "previous 24h" : `previous ${this.rangeKey}d`;
      if (previous === 0) {
        return {
          available: true,
          state: current === 0 ? "neutral" : "increase",
          label:
            current === 0
              ? `no change vs ${windowLabel}`
              : `new activity vs ${windowLabel}`,
          valueLabel:
            current === 0
              ? "no change"
              : `${this.formatDeltaSign(current)}${this.formatDeltaValue(
                  metric,
                  Math.abs(current),
                )}`,
          pctLabel: current === 0 ? "0%" : "new",
          contextLabel: `vs ${windowLabel}`,
        };
      }

      const pct = Math.abs((delta / previous) * 100);
      const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
      const formattedDelta = this.formatDeltaValue(metric, Math.abs(delta));
      const formattedPct = `${sign}${pct.toFixed(pct >= 10 ? 0 : 1)}%`;
      return {
        available: true,
        state: delta > 0 ? "increase" : delta < 0 ? "decrease" : "neutral",
        label:
          delta === 0
            ? `no change vs ${windowLabel}`
            : `${sign}${formattedDelta} (${formattedPct}) vs ${windowLabel}`,
        valueLabel: delta === 0 ? "no change" : `${sign}${formattedDelta}`,
        pctLabel: delta === 0 ? "0%" : formattedPct,
        contextLabel: `vs ${windowLabel}`,
      };
    },

    formatDeltaSign(value) {
      return value > 0 ? "+" : value < 0 ? "-" : "";
    },

    formatDeltaValue(metric, value) {
      if (metric === "cost" || metric === "dailyBurn") return fmtUSD(value);
      if (metric === "tokens") return fmtTokens(value);
      return fmtNum(Math.round(value));
    },

    deltaClass(metric) {
      return {
        "compare-block": true,
        "compare-block--increase":
          this.summaryDeltas[metric]?.state === "increase",
        "compare-block--decrease":
          this.summaryDeltas[metric]?.state === "decrease",
        "compare-block--neutral":
          this.summaryDeltas[metric]?.state === "neutral",
        "compare-block--unavailable":
          this.summaryDeltas[metric]?.state === "unavailable",
      };
    },

    filterDayByProvider(day) {
      if (this.providerKey === "all") return day;
      const keep = (model) => providerForModel(model) === this.providerKey;
      const tokensByModel = {};
      for (const [model, tokens] of Object.entries(day.tokensByModel ?? {})) {
        if (keep(model)) tokensByModel[model] = tokens;
      }
      const usageByModel = {};
      for (const [model, usage] of Object.entries(day.usageByModel ?? {})) {
        if (keep(model)) usageByModel[model] = usage;
      }
      let tokens = 0;
      let costUSD = 0;
      for (const usage of Object.values(usageByModel)) {
        tokens +=
          (usage.inputTokens ?? 0) +
          (usage.outputTokens ?? 0) +
          (usage.cacheReadTokens ?? 0) +
          (usage.cacheCreationTokens ?? 0) +
          (usage.reasoningTokens ?? 0);
        costUSD += usage.costUSD ?? 0;
      }
      if (tokens === 0) {
        tokens = Object.values(tokensByModel).reduce(
          (sum, value) => sum + value,
          0,
        );
      }
      const provider = day.providers?.[this.providerKey] ?? {};
      return {
        ...day,
        messages: provider.messages ?? 0,
        sessions: provider.sessions ?? 0,
        toolCalls: provider.toolCalls ?? 0,
        tokens,
        tokensByModel,
        usageByModel,
        costUSD,
      };
    },

    parseDate(date) {
      const [year, month, day] = date.split("-").map(Number);
      return new Date(year, month - 1, day);
    },

    formatDate(date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    },

    formatDateRange(first, last) {
      const fmt = new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      if (first.getTime() === last.getTime()) return fmt.format(first);
      return `${fmt.format(first)} - ${fmt.format(last)}`;
    },

    formatDateTimeRange(first, last) {
      const sameDay = this.formatDate(first) === this.formatDate(last);
      const dateFmt = new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const timeFmt = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
      });
      if (sameDay) {
        return `${dateFmt.format(first)}, ${timeFmt.format(first)} - ${timeFmt.format(
          last,
        )}`;
      }
      return `${dateFmt.format(first)}, ${timeFmt.format(first)} - ${dateFmt.format(
        last,
      )}, ${timeFmt.format(last)}`;
    },

    hourBucketLabel(timestampMs) {
      return new Date(timestampMs).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      });
    },

    formatDateTime(value) {
      if (!value) return "n/a";
      return new Date(value).toLocaleString();
    },

    usageLimitProviderView(key, label, limits, waitingLabel, fallbackPath) {
      const windows = [
        this.usageLimitWindowView("fiveHour", limits?.fiveHour),
        this.usageLimitWindowView("weekly", limits?.weekly),
      ].filter(Boolean);
      const error = limits?.error ?? null;
      const stale = limits?.stale === true;
      const state =
        error && windows.length === 0 ? "missing" : stale ? "stale" : "live";
      const sourceParts = [];
      if (limits?.capturedAt) {
        sourceParts.push(
          `captured ${this.formatUsageLimitCapture(limits.capturedAt)}`,
        );
      } else {
        sourceParts.push(waitingLabel);
      }
      if (limits?.plan) sourceParts.push(limits.plan);

      return {
        key,
        label,
        windows,
        state,
        sourceLabel: sourceParts.join(" / "),
        emptyLabel:
          error === "missing" || error === "missing-auth"
            ? "No live rate limit capture yet."
            : "Usage window data is unavailable.",
        path: limits?.path ?? fallbackPath,
      };
    },

    usageLimitWindowView(key, window) {
      if (!window) return null;

      const label = this.usageLimitWindowLabel(window.durationMs);

      const usedPercent =
        typeof window.usedPercent === "number" &&
        Number.isFinite(window.usedPercent)
          ? window.usedPercent
          : null;
      const elapsedPercent =
        typeof window.elapsedPercent === "number" &&
        Number.isFinite(window.elapsedPercent)
          ? window.elapsedPercent
          : null;
      const remainingMs =
        typeof window.remainingMs === "number" &&
        Number.isFinite(window.remainingMs)
          ? window.remainingMs
          : null;
      const usedClamped =
        usedPercent === null ? null : Math.max(0, Math.min(100, usedPercent));
      const elapsedClamped =
        elapsedPercent === null
          ? null
          : Math.max(0, Math.min(100, elapsedPercent));
      const usedLabel =
        usedPercent === null
          ? "n/a"
          : `${Math.min(999, Math.max(0, usedPercent)).toFixed(
              usedPercent >= 10 ? 0 : 1,
            )}%`;
      const elapsedLabel =
        elapsedClamped === null ? "n/a" : `${elapsedClamped.toFixed(1)}%`;
      const severity =
        usedClamped === null || usedClamped < 50
          ? "low"
          : usedClamped < 75
            ? "medium"
            : usedClamped < 90
              ? "high"
              : "critical";

      let projectedAngle = null;
      let projectedLevel = null;
      let projectedAria = null;
      if (
        usedClamped !== null &&
        elapsedClamped !== null &&
        elapsedClamped >= MIN_ELAPSED_PCT_FOR_PROJECTION
      ) {
        const projected = (usedClamped / elapsedClamped) * 100;
        projectedLevel =
          projected >= 100 ? "over" : projected >= 80 ? "warn" : "safe";
        projectedAngle = Math.min(100, projected) * 3.6;
        projectedAria =
          projectedLevel === "over"
            ? "Projected to hit the limit before reset"
            : `Projected ~${Math.round(projected)}% at reset`;
      }

      return {
        key,
        label,
        usedLabel,
        usedValueNow: usedClamped === null ? null : Math.round(usedClamped),
        severity,
        usedArc: usedClamped === null ? 0 : Number(usedClamped.toFixed(2)),
        elapsedArc:
          elapsedClamped === null ? 0 : Number(elapsedClamped.toFixed(2)),
        projectedAngle,
        projectedLevel,
        projectedAria,
        resetLabel: window.resetAt
          ? `resets ${this.formatUsageLimitReset(window.resetAt)}`
          : "reset unavailable",
        elapsedLabel,
        remainingLabel: this.formatUsageLimitDuration(remainingMs),
        meterLabel:
          usedPercent === null
            ? `${label} usage unavailable`
            : `${label}: ${usedLabel} used, ${elapsedLabel} of window elapsed`,
      };
    },

    formatUsageLimitCapture(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "n/a";
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    },

    formatUsageLimitReset(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "n/a";
      return date.toLocaleString([], {
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
    },

    // Names a window by its length, never by the slot it arrived in: Codex's
    // sole remaining window reports 7 days through the field that used to carry
    usageLimitWindowLabel(durationMs) {
      if (
        typeof durationMs !== "number" ||
        !Number.isFinite(durationMs) ||
        durationMs <= 0
      ) {
        return "Window";
      }
      if (durationMs === 5 * 60 * 60 * 1000) return "5hr";
      if (durationMs === 7 * 24 * 60 * 60 * 1000) return "Weekly";

      const minutes = Math.round(durationMs / 60000);
      if (minutes % 1440 === 0) return `${minutes / 1440}d`;
      if (minutes % 60 === 0) return `${minutes / 60}hr`;
      return `${minutes}m`;
    },

    formatUsageLimitDuration(value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return "n/a";

      const totalMinutes = Math.max(0, Math.floor(value / 60000));
      const days = Math.floor(totalMinutes / 1440);
      const hours = Math.floor((totalMinutes % 1440) / 60);
      const minutes = totalMinutes % 60;

      if (days > 0) return `${days}d ${hours}h`;
      if (hours > 0) return `${hours}h ${minutes}m`;
      return `${minutes}m`;
    },

    dataHealthStatusClass(status) {
      return {
        "data-health-status": true,
        "data-health-status--ok": status === "ok",
        "data-health-status--missing": status === "missing",
        "data-health-status--empty": status === "empty",
        "data-health-status--unreadable": status === "unreadable",
      };
    },

    budgetState(pct) {
      if (!Number.isFinite(pct)) return "low";
      if (pct >= 100) return "over";
      if (pct >= 80) return "high";
      if (pct >= 50) return "medium";
      return "low";
    },

    budgetStateLabel(state) {
      return (
        {
          low: "under 50%",
          medium: "50-80%",
          high: "80-100%",
          over: "over budget",
        }[state] ?? "under 50%"
      );
    },

    budgetMeterClass(state) {
      return {
        "budget-meter-fill": true,
        "budget-meter-fill--medium": state === "medium",
        "budget-meter-fill--high": state === "high",
        "budget-meter-fill--over": state === "over",
      };
    },

    heatColorFromMax(v, max) {
      if (!max) return "var(--bg-rail)";
      if (v === 0) return "var(--bg-rail)";
      const ratio = Math.pow(v / max, 0.5);
      const alpha = 0.15 + ratio * 0.85;
      return `oklch(60% 0.20 318 / ${alpha.toFixed(3)})`;
    },

    activityColorFromMax(v, max) {
      if (!max) return "var(--bg-rail)";
      if (v === 0) return "var(--bg-rail)";
      const ratio = Math.pow(v / max, 0.5);
      const alpha = 0.14 + ratio * 0.82;
      return `oklch(68% 0.18 32 / ${alpha.toFixed(3)})`;
    },

    trendDayValue(day, models, isCost) {
      return models.reduce(
        (sum, model) =>
          sum +
          (isCost
            ? (day.usageByModel?.[model]?.costUSD ?? 0)
            : (day.tokensByModel?.[model] ?? 0)),
        0,
      );
    },

    renderTrend() {
      if (!window.Chart || !this.stats) return;
      const ctx = this.$refs.trendCanvas?.getContext("2d");
      if (!ctx) return;
      const { from, to } = this.hourlyWindowBounds(this.rangeOffset);
      const previous = this.hourlyWindowBounds(this.rangeOffset + 1);
      const trendBuckets =
        this.rangeKey === "24h"
          ? this.hourlyLedgerBuckets(from, to)
          : this.filteredDaily;
      const labels = trendBuckets.map((d) => d.date);
      const isCost = this.trendMode === "cost";
      const activeModels = this.activeTrendModels;
      const previousBuckets = this.previousTrendAvailable
        ? this.rangeKey === "24h"
          ? this.hourlyLedgerBuckets(previous.from, previous.to)
          : this.comparisonDaily
        : [];

      if (charts.trend) {
        charts.trend.destroy();
        charts.trend = null;
      }
      if (activeModels.length === 0) return;

      const tooltipBg = cssVar("--chart-tooltip-bg");
      const tooltipText = cssVar("--chart-tooltip-text");
      const tooltipBorder = cssVar("--chart-tooltip-border");
      const chartGrid = cssVar("--chart-grid");
      const chartAxis = cssVar("--chart-axis");

      const series =
        this.hostTrendDatasets(labels) ??
        activeModels.map((m) => ({
          label: shortModel(m),
          provider: providerForModel(m),
          data: trendBuckets.map((d) =>
            isCost
              ? (d.usageByModel?.[m]?.costUSD ?? 0)
              : (d.tokensByModel?.[m] ?? 0),
          ),
          color: colorFor(m),
        }));
      const datasets = series.map(({ color, colorVar, ...set }) => ({
        ...set,
        borderColor: colorVar ? cssVar(colorVar) : color,
        backgroundColor: colorVar ? cssVar(colorVar) : color,
        borderWidth: 0,
        borderRadius: 3,
        borderSkipped: false,
        categoryPercentage: 0.72,
        barPercentage: 0.82,
      }));

      if (previousBuckets.length) {
        datasets.push({
          type: "line",
          label: this.previousTrendLabel,
          data: previousBuckets.map((d) =>
            this.trendDayValue(d, activeModels, isCost),
          ),
          borderColor: cssVar("--accent"),
          backgroundColor: cssVar("--accent"),
          borderDash: [7, 5],
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          fill: false,
          order: 0,
          yAxisID: "yPrevious",
        });
      }

      const maxTrendValue = Math.max(
        0,
        ...trendBuckets.map((d) => this.trendDayValue(d, activeModels, isCost)),
        ...previousBuckets.map((d) =>
          this.trendDayValue(d, activeModels, isCost),
        ),
      );
      const trendAxisMax = maxTrendValue > 0 ? maxTrendValue * 1.08 : undefined;

      charts.trend = new window.Chart(ctx, {
        type: "bar",
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: tooltipBg,
              titleColor: tooltipText,
              bodyColor: tooltipText,
              borderColor: tooltipBorder,
              borderWidth: 1.5,
              padding: 10,
              cornerRadius: 6,
              callbacks: {
                label: (ctx) =>
                  ctx.parsed.y === 0
                    ? null
                    : `${ctx.dataset.label}: ${
                        isCost ? fmtUSD(ctx.parsed.y) : fmtTokens(ctx.parsed.y)
                      }`,
              },
            },
          },
          scales: {
            x: {
              ticks: { color: chartAxis, maxTicksLimit: 10 },
              grid: { color: chartGrid },
              stacked: true,
            },
            y: {
              ticks: {
                color: chartAxis,
                callback: (v) => (isCost ? fmtUSD(v) : fmtTokens(v)),
              },
              grid: { color: chartGrid },
              stacked: true,
              beginAtZero: true,
              max: trendAxisMax,
            },
            yPrevious: {
              display: false,
              beginAtZero: true,
              max: trendAxisMax,
            },
          },
        },
      });
    },

    renderDonut() {
      if (!window.Chart || !this.stats) return;
      const ctx = this.$refs.donutCanvas?.getContext("2d");
      if (!ctx) return;

      const data = this.filteredByModel.map((m) => ({
        label: shortModel(m.model),
        full: m.model,
        value: this.modelTokenTotal(m),
      }));
      data.sort((a, b) => b.value - a.value);
      const donutData =
        data.length > 6
          ? [
              ...data.slice(0, 6),
              {
                label: "Other",
                full: "__other__",
                value: data.slice(6).reduce((sum, d) => sum + d.value, 0),
              },
            ].filter((d) => d.value > 0)
          : data;

      if (charts.donut) {
        charts.donut.destroy();
        charts.donut = null;
      }
      if (donutData.length === 0) return;

      const tooltipBg = cssVar("--chart-tooltip-bg");
      const tooltipText = cssVar("--chart-tooltip-text");
      const tooltipBorder = cssVar("--chart-tooltip-border");
      const surfaceText = cssVar("--text");

      charts.donut = new window.Chart(ctx, {
        type: "doughnut",
        data: {
          labels: donutData.map((d) => d.label),
          datasets: [
            {
              data: donutData.map((d) => d.value),
              backgroundColor: donutData.map((d) => colorFor(d.full)),
              borderColor: cssVar("--surface-2"),
              borderWidth: 2,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: "60%",
          plugins: {
            legend: {
              position: "bottom",
              labels: {
                color: surfaceText,
                font: { size: 11 },
                boxWidth: 10,
              },
            },
            tooltip: {
              backgroundColor: tooltipBg,
              titleColor: tooltipText,
              bodyColor: tooltipText,
              borderColor: tooltipBorder,
              borderWidth: 1.5,
              padding: 10,
              cornerRadius: 6,
              callbacks: {
                label: (ctx) => `${ctx.label}: ${fmtTokens(ctx.parsed)}`,
              },
            },
          },
        },
      });
    },
  };
}

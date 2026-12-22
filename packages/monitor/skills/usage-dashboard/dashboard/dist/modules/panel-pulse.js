import { defaultFront, headline, windowView } from "./derive-pulse.js";
import { linear, time } from "./chart-scale.js";
import { area, line } from "./chart-path.js";
import {
  clampPercent,
  formatAgo,
  formatDate,
  formatDateTime,
  formatDuration,
  formatPercent,
  formatTokens,
  formatUSD,
  providerLabel,
} from "./format.js";

function clock(ms) {
  return new Date(ms).toTimeString().slice(0, 5);
}

function shortDateTime(ms) {
  const date = new Date(ms);
  return (date.getMonth() + 1) + "/" + date.getDate() + " " + clock(ms);
}

function quotaPercent(value) {
  return Number.isFinite(value) ? Number(value.toFixed(1)) + "%" : "n/a";
}

function burnChart({ curve, state, forecast }, resetMs) {
  if (!curve.length) return null;
  const startMs = curve[0].tMs;
  const x = time([startMs, resetMs], [46, 452]);
  const y = linear([0, 100], [206, 16]);
  const point = ({ tMs, percent }) => ({
    x: x(tMs), y: y(clampPercent(percent)),
    tip: `${shortDateTime(tMs)} · ${quotaPercent(percent)}`,
  });
  const points = curve.map(point);
  const last = points.at(-1);
  // Historical percentages are reconstructed from token buckets.
  points.forEach((p, i) => {
    const label = i === 0 ? "Start" : p === last ? "Latest" : "Est.";
    p.tip = label + " · " + p.tip;
  });
  const { crossesAtMs, projectedPercentAtReset } = forecast;
  const crossMs = crossesAtMs ?? (projectedPercentAtReset >= 100
    ? startMs + (resetMs - startMs) * 100 / projectedPercentAtReset : null);
  const end = point({
    tMs: crossMs ?? resetMs,
    percent: crossMs === null ? projectedPercentAtReset : 100,
  });
  end.tip = (state === "stale" ? "Last forecast · " : "Forecast · ") + end.tip;
  return {
    path: line(points), fill: area(points, y(0)), continuation: line([last, end]), last, end, points: [...points, end],
    hours: x.ticks(4).map(ms => ({
      x: x(ms),
      label: resetMs - startMs > 86400000 ? new Date(ms).toLocaleDateString(undefined, { weekday: "short" }) : clock(ms),
    })),
    levels: y.ticks(3).map(percent => ({ y: y(percent), percent })),
  };
}

function reading(entry, now) {
  const view = windowView(entry, now);
  const { id, label, provider, capturedAt, stale } = entry;
  const { usedPercent, resetAt } = entry.window;
  const resetMs = Date.parse(resetAt);
  const { crossesAtMs, projectedPercentAtReset } = view.forecast;
  const hasUsage = Number.isFinite(usedPercent) && view.state !== "expired";
  const used = clampPercent(usedPercent);
  const sameDay = new Date(crossesAtMs).toDateString() === new Date(now).toDateString();
  const result = {
    hasUsage,
    full: hasUsage && usedPercent >= 100,
    over: projectedPercentAtReset >= 100,
    fill: used + "%",
    left: hasUsage ? quotaPercent(100 - used) : "n/a",
    resetLabel: Number.isFinite(resetMs) ? shortDateTime(resetMs) : "n/a",
    remainingLabel: resetMs > now ? formatDuration(resetMs - now) : "",
    ...view, resetMs, id, label, provider, capturedAt, stale, usedPercent,
    used: quotaPercent(usedPercent),
    projected: formatPercent(projectedPercentAtReset),
    crossing: crossesAtMs === null ? null : sameDay ? clock(crossesAtMs) : shortDateTime(crossesAtMs),
    age: capturedAt ? formatAgo(capturedAt, now) : "unknown",
    reset: Number.isFinite(resetMs) ? formatDateTime(resetMs) : "n/a",
  };
  result.board = headline([result], 0);
  return result;
}

function sumModels(models) {
  return Object.values(models ?? {}).reduce((sum, value) => sum + value, 0);
}

export function PulsePanel(store) {
  return {
    formatPercent,
    pickedFront: null,
    cursor: null,
    pointIndex(id, chart) {
      return this.cursor?.id === id
        ? Math.min(this.cursor.index, chart.points.length - 1)
        : chart.points.length - 2;
    },
    inspect(id, chart, event) {
      const matrix = event.currentTarget.getScreenCTM();
      if (!matrix) return;
      const x = (event.clientX - matrix.e) / matrix.a;
      const points = chart.points;
      let index = 0;
      for (let i = 1; i < points.length; i++) {
        if (Math.abs(points[i].x - x) <= Math.abs(points[index].x - x)) index = i;
      }
      if (this.cursor?.id !== id || this.cursor.index !== index) this.cursor = { id, index };
    },
    step(id, chart, event) {
      const index = this.pointIndex(id, chart);
      const last = chart.points.length - 1;
      const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1,
        ArrowUp: index + 1, Home: 0, End: last }[event.key];
      if (event.key === "Escape") this.cursor = null;
      if (next === undefined) return;
      event.preventDefault();
      this.cursor = { id, index: Math.min(last, Math.max(0, next)) };
    },
    get views() {
      const views = store.quotaWindows.map(entry => reading(entry, store.nowTick));
      const preferred = defaultFront(views);
      const picked = views.findIndex(view => view.id === this.pickedFront);
      const front = picked < 0 ? preferred : picked;
      return views.map((view, i) => ({
        ...view,
        selected: i === front,
        get chart() {
          return burnChart(view, view.resetMs);
        },
      }));
    },
    get frontIndex() {
      return this.views.findIndex(view => view.selected);
    },
    get front() {
      return this.views.find(view => view.selected) ?? null;
    },
    setFront(i) {
      this.pickedFront = this.views[i].id;
    },
    get figure() {
      return this.front?.board.figure ?? "";
    },
    get caption() {
      return this.front?.board.caption ?? "";
    },
    get liveRows() {
      return store.liveSessions.map(session => ({
        session,
        project: session.projectName || session.cwd,
        model: session.model || providerLabel(session.provider),
        duration: formatDuration(store.nowTick - Date.parse(session.updatedAt)),
      }));
    },
    get today() {
      const { costUSD, tokens, sessions } = store.todayUsage;
      return { cost: formatUSD(costUSD), tokens: formatTokens(tokens), sessions };
    },
    get todayHosts() {
      if (store.hostKey !== "all") return [];
      const today = formatDate(new Date(store.nowTick));
      const costs = store.stats?.dailyByHost?.[today] ?? {};
      const tokens = store.stats?.dailyTokensByHost?.[today] ?? {};
      const hosts = store.hostOptions
        .slice(1)
        .map(({ id, name }) => ({
          id,
          name,
          cost: sumModels(costs[id]),
          tokens: sumModels(tokens[id]),
        }))
        .filter((host) => host.cost > 0 || host.tokens > 0);
      const total = hosts.reduce((sum, host) => sum + host.cost, 0);
      return hosts.map((host) => ({
        ...host,
        color: store.seriesColor(store.hostSlot(host.id)),
        share: total && (host.cost / total) * 100,
        cost: formatUSD(host.cost),
        tokens: formatTokens(host.tokens),
      }));
    },
    get sources() {
      return [
        ["claude", store.stats?.usageLimits ?? null],
        ["codex", store.stats?.codexUsageLimits ?? null],
      ].filter(([, limits]) => limits).map(([provider, limits]) => ({
        label: providerLabel(provider), source: limits.source, error: limits.error,
      }));
    },
  };
}
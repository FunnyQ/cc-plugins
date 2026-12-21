import { defaultFront, headline, windowView } from "./derive-pulse.js";
import { linear, time } from "./chart-scale.js";
import { area, line } from "./chart-path.js";
import {
  clampPercent, formatAgo, formatDateTime, formatDuration, formatPercent,
  formatTokens, formatUSD, providerLabel,
} from "./format.js";

function clock(ms) {
  return new Date(ms).toTimeString().slice(0, 5);
}

function burnChart({ curve, state, forecast }, resetMs) {
  if (!curve.length) return null;
  const startMs = curve[0].tMs;
  const x = time([startMs, resetMs], [46, 452]);
  const y = linear([0, 100], [206, 16]);
  const point = ({ tMs, percent }) => ({
    x: x(tMs), y: y(clampPercent(percent)),
    tip: `${formatDateTime(tMs)} · ${formatPercent(percent)}`,
  });
  const points = curve.map(point);
  const last = points.at(-1);
  const { crossesAtMs, projectedPercentAtReset } = forecast;
  const end = state === "stale" ? null : point({
    tMs: crossesAtMs ?? resetMs,
    percent: crossesAtMs === null ? projectedPercentAtReset : 100,
  });
  const targets = points.slice(1).map((p, i) => ({
    path: line([points[i], p]), tip: p.tip,
  }));
  const continuation = end ? line([last, end]) : "";
  if (end) targets.push({ path: continuation, tip: end.tip });
  return {
    path: line(points), fill: area(points, y(0)), continuation, last, end, targets,
    hours: x.ticks(6).map(ms => ({
      x: x(ms),
      label: resetMs - startMs > 86400000 ? new Date(ms).toLocaleDateString(undefined, { weekday: "short" }) : clock(ms),
    })),
    levels: y.ticks(5).map(percent => ({ y: y(percent), percent })),
  };
}

function reading(entry, now) {
  const view = windowView(entry, now);
  const { id, label, provider, capturedAt, stale } = entry;
  const { usedPercent, resetAt } = entry.window;
  const resetMs = Date.parse(resetAt);
  const { crossesAtMs, projectedPercentAtReset } = view.forecast;
  const result = {
    ...view, resetMs, id, label, provider, capturedAt, stale, usedPercent,
    used: formatPercent(usedPercent),
    projected: formatPercent(projectedPercentAtReset),
    crossing: crossesAtMs === null ? null : clock(crossesAtMs),
    age: capturedAt ? formatAgo(capturedAt, now) : "unknown",
    reset: Number.isFinite(resetMs) ? formatDateTime(resetMs) : "n/a",
    remaining: formatDuration(resetMs - now),
  };
  result.board = headline([result], 0);
  return result;
}

export function PulsePanel(store) {
  return {
    pickedFront: null,
    get views() {
      const views = store.quotaWindows.map(entry => reading(entry, store.nowTick));
      const preferred = defaultFront(views);
      const picked = views.findIndex(view => view.id === this.pickedFront);
      const front = picked < 0 ? preferred : picked;
      return views.map((view, i) => ({
        ...view,
        position: i === front ? 0 : i < front ? i + 1 : i,
        watch: i === preferred && i !== front,
        get chart() {
          return burnChart(view, view.resetMs);
        },
      }));
    },
    get frontIndex() {
      return this.views.findIndex(view => view.position === 0);
    },
    get front() {
      return this.views.find(view => view.position === 0) ?? null;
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

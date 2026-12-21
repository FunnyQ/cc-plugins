import { hitRate, sumUsage, savings } from "./derive-cache.js";
import { summarize } from "./derive-spend.js";
import { formatDate, formatFigure, formatTokens, formatUSD, modelLabel } from "./format.js";
import { line } from "./chart-path.js";
import { niceTicks } from "./chart-axis.js";

const names = { cost: "Spend", tokens: "Tokens", rate: "Cache hit", saved: "Saved" };
const left = 76, right = 618, bottom = 151;

function rate(usage) {
  return usage.cacheReadTokens + usage.inputTokens ? hitRate(usage) * 100 : null;
}

function values(rows, models) {
  const usage = sumUsage(rows);
  const summary = summarize(rows);
  return {
    usage, cost: summary.costUSD, tokens: summary.tokens,
    rate: rate(usage), saved: savings(models).totalUSD,
  };
}

function display(key, value) {
  if (value == null) return "—";
  if (key === "rate") return Number(value.toFixed(2)) + "%";
  return key === "tokens" ? formatTokens(value) : formatUSD(value);
}

function comparison(key, current, previous) {
  if (previous == null || current == null || (!previous && key !== "rate")) return "";
  const diff = current - previous;
  const change = key === "rate" ? diff : diff / previous * 100;
  return (diff > 0 ? "↑ " : diff < 0 ? "↓ " : "") +
    Number(Math.abs(change).toFixed(2)) + (key === "rate" ? " pp" : "%");
}

function bucket(row, hourly) {
  const date = hourly ? formatDate(row.timestampMs) : row.date;
  const hour = hourly ? new Date(row.timestampMs).toTimeString().slice(0, 5) : "";
  return {
    ...values([row], Object.values(row.usageByModel ?? {})),
    key: hourly ? row.timestampMs : row.date,
    label: hourly ? date.slice(5) + " " + hour : date,
    short: hour || date.slice(5),
  };
}

// A missing input denominator is a gap, including in the comparison line.
function segments(points) {
  const paths = [];
  let run = [];
  for (const point of points) {
    if (point.y != null) run.push(point);
    else {
      if (run.length) paths.push(line(run));
      run = [];
    }
  }
  if (run.length) paths.push(line(run));
  return paths;
}

export function OverviewPanel(store) {
  return {
    metric: "cost",
    quota: null,
    hover: null,
    pinned: null,
    expanded: false,
    get figure() {
      return formatFigure(store.summary.sessions, "count");
    },
    get caption() {
      return "Sessions · " + store.window.label + " · " + store.liveSessions.length + " live now";
    },
    get plot() {
      const hourly = store.window.isHourly;
      const rows = hourly ? store.hourly : store.daily;
      const prior = store.previous;
      const before = (hourly ? prior?.hourly : prior?.daily) ?? [];
      const total = { ...values(rows, store.byModel), label: store.window.label, key: null };
      const previous = prior ? values(before, prior.byModel) : null;
      const metrics = Object.entries(names).map(([key, label]) => ({
        key, label, value: display(key, total[key]),
        change: comparison(key, total[key], previous?.[key]),
      }));
      const key = this.metric;
      const current = rows.map(row => bucket(row, hourly));
      const past = before.slice(0, current.length).map(row => bucket(row, hourly));
      const numbers = [...current, ...past].map(p => p[key]).filter(n => n != null);
      const high = key === "rate" ? 100 : Math.max(1, ...numbers);
      const low = key === "rate" ? Math.max(0, Math.min(96, ...numbers.map(n => Math.floor(n / 4) * 4))) : 0;
      const y = n => n == null ? null : bottom - (n - low) / (high - low) * 139;
      const step = (right - left) / Math.max(1, current.length);
      const point = (p, i) => ({
        ...p, x: left + (i + .5) * step, y: y(p[key]), value: display(key, p[key]),
      });
      const points = current.map(point);
      const stride = Math.ceil(points.length / 5);
      const ticks = key === "rate" ? [low, (low + high) / 2, high] : niceTicks(0, high, 3);
      const peak = points.reduce((best, p) => p[key] != null && p[key] > (best?.[key] ?? 0) ? p : best, null);
      return {
        key, metrics, total, points, peak, step, title: (hourly ? "Hourly " : "Daily ") + names[key].toLowerCase(),
        width: Math.max(.7, step * .8), labels: points.filter((p, i) => i % stride === 0),
        ticks: ticks.map(n => ({ label: display(key, n), y: y(n) })),
        paths: key === "rate" ? segments(points) : [],
        prior: segments(past.map(point)), hasData: points.some(p => p[key] != null && (p.tokens > 0 || p.cost > 0 || p.saved > 0)),
      };
    },
    choose(key) {
      this.metric = key;
      this.hover = null;
    },
    select(plot) {
      const key = this.hover ?? this.pinned;
      return plot.points.find(p => p.key === key) ?? plot.total;
    },
    inspect(plot, event, pin = false) {
      const m = event.currentTarget.getScreenCTM();
      if (!m || !plot.points.length) return;
      const index = Math.floor(((event.clientX - m.e) / m.a - left) / plot.step);
      const key = plot.points[Math.max(0, Math.min(index, plot.points.length - 1))].key;
      if (pin) {
        this.pinned = this.pinned === key ? null : key;
        this.hover = null;
      } else this.hover = key;
    },
    step(plot, event) {
      const index = plot.points.indexOf(this.select(plot));
      const last = plot.points.length - 1;
      const next = { ArrowLeft: index < 0 ? last : index - 1, ArrowRight: index + 1,
        ArrowUp: index + 1, ArrowDown: index - 1, Home: 0, End: last, Escape: -1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      this.hover = null;
      this.pinned = event.key === "Escape" ? null : plot.points[Math.max(0, Math.min(last, next))]?.key ?? null;
    },
    get models() {
      return store.byModel.map(row => ({
        model: row.model, label: modelLabel(row.model, row.provider),
        color: store.seriesColor(store.slotOf(row.model)),
        cost: formatUSD(row.costUSD), saved: formatUSD(row.cacheReadTokens ? row.cacheSavingsUSD : 0),
        rate: display("rate", rate(sumUsage([row]))),
        tokens: formatTokens(["inputTokens", "outputTokens", "cacheReadTokens", "cacheCreationTokens", "reasoningTokens"]
          .reduce((sum, field) => sum + (row[field] ?? 0), 0)),
      }));
    },
    formatUSD,
  };
}

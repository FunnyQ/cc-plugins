import { anomalies, budgetView, delta, headline, hostSeries, summarize, trendSeries } from "./derive-spend.js";
import { clampPercent, formatDate, formatPercent, formatTokens, formatUSD, modelLabel } from "./format.js";
import { band, linear } from "./chart-scale.js";
import { line, stack } from "./chart-path.js";
import { niceTicks } from "./chart-axis.js";

function hourLabel(timestamp) {
  return String(new Date(timestamp).getHours()).padStart(2, "0") + ":00";
}

function periodKey(row, hourly) {
  return hourly ? row.timestampMs : row.date;
}

function geometry(series, legend, previous, hourly, format) {
  const { columns, keys } = series;
  const indices = columns.map((_, i) => i);
  const left = 58, right = 468, baseline = 184, gap = 2;
  const x = band(indices, [left, right], Math.min(0.6, gap * columns.length / (right - left)));
  const center = i => x(i) + x.bandwidth / 2;
  const max = Math.max(1, ...previous, ...columns.map(column => column.total));
  const y = linear([0, max], [baseline, 8]);
  const ticks = niceTicks(0, max, 4).map(value => ({ y: y(value), label: format(value) }));
  const layers = stack(columns.map(column =>
    Object.fromEntries(column.parts.map(part => [part.key, part.value]))), keys);
  const labels = [];
  const bars = [];
  const stride = Math.ceil(columns.length / 6);
  columns.forEach(({ label, tMs, parts }, i) => {
    const hour = hourly ? hourLabel(tMs) : "";
    const date = hourly ? formatDate(tMs) + " " + hour : label;
    const start = x(i);
    if (i % stride === 0) {
      labels.push({ x: center(i), label: hourly ? hour : label.slice(5) });
    }
    parts.forEach(({ key, value }, j) => {
      const { y0, y1 } = layers[key][i];
      const height = y(y0) - y(y1);
      const inset = y0 ? Math.min(gap, height / 2) : 0;
      bars.push({
        series: j, key: hourly ? tMs : label, x: start, y: y(y1), width: x.bandwidth, height: height - inset,
        color: legend[j].color, tip: date + " · " + legend[j].label + " · " + format(value),
      });
    });
  });
  const previousLine = line(previous.map((value, i) => ({ x: center(i), y: y(value) })));
  return { ...series, ticks, labels, bars, previousLine, center, bandwidth: x.bandwidth };
}

export function SpendPanel(store) {
  return {
    mode: "cost",
    spotlight: null,
    preview: null,
    pinned: null,
    setMode(mode) {
      this.mode = mode;
      this.spotlight = this.pinned = this.preview = null;
    },
    togglePeak(key) {
      this.pinned = this.pinned === key ? null : key;
    },
    get markers() {
      const hourly = store.window.isHourly;
      const trend = this.trend;
      const peak = trend.columns.reduce((best, col) =>
        col.total > (best?.total ?? 0) ? col : best, null);
      if (!peak) return [];
      const picked = this.pinned !== null && !this.unusual.length &&
        this.peaks.some(row => row.key === this.pinned);
      const key = this.preview ?? (picked ? this.pinned : null);
      const column = trend.columns.find(col => (hourly ? col.tMs : col.label) === key) || peak;
      const x = trend.center(trend.columns.indexOf(column));
      const value = this.mode === "cost" ? formatUSD(column.total) : formatTokens(column.total);
      const label = column === peak && key === null ? "Peak" : hourly ? hourLabel(column.tMs) : column.label.slice(5);
      return [{ x, width: Math.max(6, trend.bandwidth + 3), direction: x > 260 ? -1 : 1,
        label: label + " · " + value }];
    },
    clampPercent, formatUSD, formatPercent, modelLabel,

    get rows() {
      return store.window.isHourly ? store.hourly : store.daily;
    },
    get summary() {
      return summarize(this.rows);
    },
    get change() {
      const previous = store.previous?.summary;
      const current = this.summary;
      return {
        cost: delta(current.costUSD, previous?.cost),
        tokens: delta(current.tokens, previous?.tokens),
        sessions: delta(store.summary.sessions, previous?.sessions),
      };
    },
    get metrics() {
      const { costUSD, tokens } = this.summary;
      const change = this.change;
      return [
        { name: "Cost", value: formatUSD(costUSD), change: change.cost },
        { name: "Tokens", value: formatTokens(tokens), change: change.tokens },
        { name: "Sessions", value: store.summary.sessions, change: change.sessions },
      ];
    },
    get byHost() {
      return store.hostKey === "all" && store.providerKey === "all" &&
        this.mode === "cost" && !store.window.isHourly &&
        !!store.stats?.hosts?.length && !!store.stats?.dailyByHost;
    },
    get series() {
      const rows = this.rows;
      return this.byHost
        ? hostSeries(
            store.stats?.dailyByHost ?? {},
            store.hostOptions.slice(1),
            rows.map((row) => row.date),
          )
        : trendSeries(rows, this.mode, store.modelSlots.keys());
    },
    get legend() {
      return this.legendFor(this.series.keys);
    },
    legendFor(keys) {
      const byHost = this.byHost;
      const hosts = byHost ? store.hostOptions.slice(1) : [];
      return keys.map(key => {
        if (key === "other") {
          if (byHost) return { color: store.seriesColor(0), label: (hosts.length - 6) + " more hosts" };
          const slots = store.modelSlots;
          const extra = new Set();
          for (const row of this.rows) {
            const values = this.mode === "cost" ? row.usageByModel : row.tokensByModel;
            for (const [model, usage] of Object.entries(values ?? {})) {
              const value = this.mode === "cost" ? usage.costUSD : usage;
              if (!slots.has(model) && value > 0) extra.add(model);
            }
          }
          return { color: store.seriesColor(0), label: extra.size + " more" };
        }
        return {
          color: store.seriesColor(byHost ? store.hostSlot(key) : store.slotOf(key)),
          label: byHost ? hosts.find(host => host.id === key).name : modelLabel(key),
        };
      });
    },
    get trend() {
      return this.drawTrend(store.previous);
    },
    drawTrend(previous) {
      const hourly = store.window.isHourly;
      const rows = (hourly ? previous?.hourly : previous?.daily) ?? [];
      const totals = rows.map(row => this.mode === "cost" ? row.costUSD : row.tokens);
      const series = this.series;
      return geometry(series, this.legendFor(series.keys), totals, hourly,
        this.mode === "cost" ? formatUSD : formatTokens);
    },
    get previousLine() {
      return this.trend.previousLine;
    },
    get title() {
      return (store.window.isHourly ? "Hourly " : "Daily ") + this.mode +
        (this.byHost ? " by host" : " by model");
    },
    get chartLabel() {
      const { costUSD, tokens } = this.summary;
      return this.title + ", " + store.window.label + ", total " +
        (this.mode === "cost" ? formatUSD(costUSD) : formatTokens(tokens));
    },
    get budget() {
      return budgetView(store.stats?.budget ?? null, store.monthDaily, store.nowTick);
    },
    get peaks() {
      const metric = this.mode === "cost" ? "costUSD" : "tokens";
      const summary = this.summary;
      if (summary[metric] <= 0) return [];
      return summary.rows
        .filter(row => Number.isFinite(row[metric]) && row[metric] > 0)
        .sort((a, b) => b[metric] - a[metric])
        .slice(0, 3)
        .map(row => ({
          key: periodKey(row, store.window.isHourly),
          label: store.window.isHourly
            ? formatDate(row.timestampMs).slice(5) + " " + hourLabel(row.timestampMs)
            : row.date,
          share: row[metric] / summary[metric] * 100,
          cost: formatUSD(row.costUSD),
          tokens: formatTokens(row.tokens),
        }));
    },
    get unusual() {
      return store.window.isHourly ? [] : anomalies(this.summary.rows);
    },
    get unusualMessage() {
      return this.rows.filter(row => row.costUSD > 0 || row.tokens > 0).length < 5
        ? "Need at least 5 active days for a baseline."
        : "Nothing unusual in this period.";
    },
    formatValue(day) {
      return day.metric === "cost" ? formatUSD(day.value) : formatTokens(day.value) + " tokens";
    },
    get figure() {
      return headline(this.summary, this.change.cost, store.window.label).figure;
    },
    get caption() {
      return headline(this.summary, this.change.cost, store.window.label).caption;
    },
  };
}

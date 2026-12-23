import {
  FAMILIES,
  anomalies,
  budgetView,
  delta,
  headline,
  hostSeries,
  summarize,
  trendSeries,
} from "./derive-spend.js";
import {
  clampPercent,
  formatDate,
  formatPercent,
  formatTokens,
  formatUSD,
  modelFamily,
  modelLabel,
} from "./format.js";
import { band, linear } from "./chart-scale.js";
import { line, stack } from "./chart-path.js";
import { niceTicks } from "./chart-axis.js";

function hourLabel(timestamp) {
  return String(new Date(timestamp).getHours()).padStart(2, "0") + ":00";
}

function periodKey(row, hourly) {
  return hourly ? row.timestampMs : row.date;
}

function geometry(series, models, hosts, previous, hourly, format, width) {
  const { columns, keys } = series;
  const indices = columns.map((_, i) => i);
  const slots = Math.max(1, hosts.length);
  const left = 58,
    right = width - 8,
    baseline = width < 600 ? 190 : 270,
    gap = 2,
    widest = slots > 1 ? 40 * slots : 64,
    spacing = slots > 1 ? 0.2 : 0;
  const step = (right - left) / Math.max(1, columns.length);
  const x = band(
    indices,
    [left, right],
    Math.max(spacing, Math.min(0.25, gap / step), 1 - widest / step),
  );
  const slotStep = x.bandwidth / slots;
  const barWidth = slotStep - (slots > 1 ? Math.min(1, slotStep * 0.15) : 0);
  const seam = step < 8 ? 0.5 : gap;
  const center = i => x(i) + x.bandwidth / 2;
  const stacks = columns.flatMap((column, i) => {
    let base = 0;
    return (column.groups ?? [column]).map((group, slot) => {
      const start = base;
      base += group.total;
      return { ...group, i, slot, base: start, x: x(i) + slot * slotStep };
    });
  });
  const max = Math.max(1, ...previous, ...columns.map(({ total }) => total));
  const y = linear([0, max], [baseline, 8]);
  const ticks = niceTicks(0, max, 4).map((value) => ({
    y: y(value),
    label: format(value),
  }));
  const layers = stack(
    stacks.map(({ parts }) =>
      Object.fromEntries(parts.map((part) => [part.key, part.value])),
    ),
    keys,
  );
  const stride = Math.ceil(
    columns.length / Math.max(4, Math.floor((right - left) / 90)),
  );
  const labels = columns.flatMap(({ label, tMs }, i) =>
    i % stride
      ? []
      : [{ x: center(i), label: hourly ? hourLabel(tMs) : label.slice(5) }],
  );
  const pad = Math.min(3, (step - x.bandwidth) * 0.3);
  const spine = Math.min(4, x.bandwidth * 0.2);
  const dateOf = ({ label, tMs }) =>
    hourly ? formatDate(tMs) + " " + hourLabel(tMs) : label;
  const frames = columns.flatMap((column, i) => {
    const { groups, total, label, tMs } = column;
    if (!groups || !total) return [];
    const top = y(total);
    const reach = Math.min(top, baseline - 24);
    const members = groups.flatMap((group, slot) =>
      group.total ? [hosts[slot].label + " · " + format(group.total)] : [],
    );
    const heading = dateOf(column) + " · ";
    return [
      {
        key: hourly ? tMs : label,
        x: x(i) - pad,
        y: top,
        width: x.bandwidth + pad * 2,
        height: baseline + 9 - top,
        hit: {
          x: center(i) - step / 2,
          y: reach,
          width: step,
          height: baseline + 9 - reach,
        },
        tip:
          members.length > 1
            ? [heading + format(total), ...members].join("\n")
            : heading + members[0],
      },
    ];
  });
  const restack = (slot, left, width, top, height) => ({
    "--slot": slot,
    "--x": left + "px",
    "--y": top + "px",
    "--w": width + "px",
    "--h": height + "px",
  });
  const bars = [];
  const marks = [];
  stacks.forEach((stacked, n) => {
    const { label, tMs, parts, total, i, slot, base, x: start } = stacked;
    const host = hosts[slot];
    const prefix = dateOf(stacked) + " · " + (host ? host.label + " · " : "");
    const key = hourly ? tMs : label;
    if (host && total) {
      const top = y(base + total);
      const height = y(base) - top;
      marks.push({
        host: host.index,
        key,
        x: start,
        y: baseline + 2,
        width: barWidth,
        color: host.color,
        stacked: restack(
          slot,
          x(i),
          spine,
          top,
          height - (base ? Math.min(seam, height / 2) : 0),
        ),
      });
    }
    parts.forEach(({ key: model, value }, j) => {
      if (!value) return;
      const { y0, y1 } = layers[model][n];
      const height = y(y0) - y(y1);
      const cut = Math.min(seam, height / 2);
      bars.push({
        series: j,
        host: host?.index,
        key,
        x: start,
        y: y(y1),
        width: barWidth,
        height: height - (y0 ? cut : 0),
        color: models[j].color,
        stacked: host
          ? restack(
              slot,
              x(i) + spine + 1,
              x.bandwidth - spine - 1,
              y(base + y1),
              height - (base || y0 ? cut : 0),
            )
          : {},
        tip: prefix + models[j].label + " · " + format(value),
      });
    });
  });
  const previousLine = line(
    previous.map((value, i) => ({ x: center(i), y: y(value) })),
  );
  return {
    ...series,
    ticks,
    labels,
    bars,
    marks,
    frames,
    previousLine,
    center,
    bandwidth: x.bandwidth,
    left,
    right,
    baseline,
  };
}

export function SpendPanel(store) {
  return {
    mode: "cost",
    split: "model",
    width: 1040,
    spotlight: null,
    preview: null,
    pinned: null,
    setMode(mode) {
      this.mode = mode;
      this.spotlight = this.pinned = this.preview = null;
    },
    setSplit(split) {
      this.split = split;
      this.spotlight = null;
    },
    measure(el) {
      new ResizeObserver(([{ contentRect }]) => {
        if (contentRect.width) this.width = Math.round(contentRect.width);
      }).observe(el);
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
      const value =
        this.mode === "cost"
          ? formatUSD(column.total)
          : formatTokens(column.total);
      const label =
        column === peak && key === null
          ? "Peak"
          : hourly
            ? hourLabel(column.tMs)
            : column.label.slice(5);
      return [
        {
          x,
          width: Math.max(6, trend.bandwidth + 3),
          direction: x > this.width / 2 ? -1 : 1,
          label: label + " · " + value,
        },
      ];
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
    get hostTotals() {
      const field =
        (store.window.isHourly ? "hourly" : "daily") +
        (this.mode === "cost" ? "ByHost" : "TokensByHost");
      return store.stats?.[field];
    },
    get canSplit() {
      return (
        store.hostKey === "all" &&
        store.providerKey === "all" &&
        !!store.stats?.hosts?.length &&
        !!this.hostTotals
      );
    },
    get byHost() {
      return this.split === "host" && this.canSplit;
    },
    get series() {
      const rows = this.rows;
      return this.byHost
        ? hostSeries(this.hostTotals, store.hostOptions.slice(1), rows)
        : trendSeries(rows, this.mode);
    },
    get legend() {
      return this.legendFor(this.series);
    },
    get legendGroups() {
      const series = this.series;
      const legend = this.legendFor(series);
      const families = FAMILIES.map(([id, name]) => ({
        name,
        items: legend.filter((_, i) => modelFamily(series.keys[i]) === id),
      }));
      return [
        { name: "Hosts", items: this.hostLegend(series) },
        ...families,
      ].filter((group) => group.items.length);
    },
    legendFor({ keys, columns }) {
      const format = this.mode === "cost" ? formatUSD : formatTokens;
      return keys.map((key, index) => ({
        index,
        color: store.modelColor(key),
        label: modelLabel(key),
        value: format(
          columns.reduce((sum, column) => sum + column.parts[index].value, 0),
        ),
      }));
    },
    hostLegend({ hosts = [], columns }) {
      const format = this.mode === "cost" ? formatUSD : formatTokens;
      return hosts.map(({ id, name }, slot) => ({
        index: "host-" + slot,
        color: store.seriesColor(store.hostSlot(id)),
        label: name,
        value: format(
          columns.reduce((sum, column) => sum + column.groups[slot].total, 0),
        ),
      }));
    },
    isMuted({ series, host, key }) {
      return this.spotlight !== null
        ? this.spotlight !== series && this.spotlight !== host
        : this.preview !== null && this.preview !== key;
    },
    get trend() {
      return this.drawTrend(store.previous);
    },
    drawTrend(previous) {
      const hourly = store.window.isHourly;
      const rows = (hourly ? previous?.hourly : previous?.daily) ?? [];
      const totals = rows.map((row) =>
        this.mode === "cost" ? row.costUSD : row.tokens,
      );
      const series = this.series;
      return geometry(
        series,
        this.legendFor(series),
        this.hostLegend(series),
        totals,
        hourly,
        this.mode === "cost" ? formatUSD : formatTokens,
        this.width,
      );
    },
    get previousLabel() {
      return "previous period" + (this.byHost ? ", all hosts" : "");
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
        .slice(0, 5)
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

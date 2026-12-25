import { area, line } from "./chart-path.js";
import { linear, time } from "./chart-scale.js";
import { composition, headline, hitRate, hitRateSeries, savings, sumUsage } from "./derive-cache.js";
import {
  formatDate, formatFigure, formatPercent, formatTokens,
  formatUSD, modelLabel,
} from "./format.js";

// Cache read, cache write, input, output.
export const PART_SLOTS = [3, 4, 1, 5];

export function CachePanel(store) {
  return {
    get rows() {
      return store.window.isHourly ? store.hourly : store.daily;
    },

    get usage() {
      return sumUsage(this.rows);
    },

    width: 600,
    fullScale: false,
    preview: null,
    pinned: null,
    sortKey: "savedUSD",
    get rate() {
      const { fromMs, toMs, isHourly } = store.window;
      const rows = this.rows;
      const series = hitRateSeries(rows, (row) =>
        isHourly ? row.timestampMs : Date.parse(row.date + "T00:00:00"),
      );
      const min = series.reduce((low, p) => Math.min(low, p.rate ?? 1), 1);
      const max = series.reduce((high, p) => Math.max(high, p.rate ?? 0), 0);
      const hasRate = series.some(p => p.rate !== null);
      // Keep four equal intervals and fit both extrema inside rounded bounds.
      const upper = step => Math.min(100, Math.max(4 * step, Math.ceil(max * 100 / step) * step));
      const step = this.fullScale || !hasRate ? 25 :
        [1, 2, 5, 10, 15, 20, 25].find(n => upper(n) - 4 * n <= min * 100) ?? 25;
      const top = upper(step);
      const x = time([fromMs, toMs], [54, this.width - 20]);
      const y = linear([top - 4 * step, top], [226, 12]);
      const ticks = Array.from({ length: 5 }, (_, i) => ({
        y: y(top - i * step), label: (top - i * step) + "%",
      }));
      const short = ms => isHourly ? new Date(ms).toTimeString().slice(0, 5) : formatDate(ms).slice(5);
      const labels = x.ticks(5).map(ms => ({ x: x(ms), label: short(ms) }));
      const points = [], paths = [], fills = [];
      let segment = [];
      function finish() {
        if (segment.length > 1) {
          paths.push(line(segment));
          fills.push(area(segment, 226));
        }
        segment = [];
      }
      const buckets = series.map((point, i) => {
        const label = isHourly ? formatDate(point.tMs).slice(5) + " " + short(point.tMs) : formatDate(point.tMs);
        const mark = {
          ...point, label, x: x(point.tMs), usage: sumUsage([rows[i]]),
          y: point.rate === null ? null : y(point.rate * 100),
          rateText: point.rate === null ? "—" : (point.rate * 100).toFixed(2) + "%",
        };
        if (point.rate === null) finish();
        else {
          points.push(mark);
          segment.push(mark);
        }
        return mark;
      });
      finish();
      const usage = sumUsage(rows);
      const total = {
        usage, label: store.rangeKey && !isHourly && store.rangeKey !== "all" ? store.rangeKey : store.window.label, tMs: null,
        rateText: hasRate ? (hitRate(usage) * 100).toFixed(2) + "%" : "—",
      };
      return { ticks, labels, points, paths, fills, buckets, total };
    },
    selection(chart) {
      const key = this.preview ?? this.pinned;
      return chart.buckets.find(p => p.tMs === key) ?? chart.total;
    },
    inspect(chart, event) {
      const matrix = event.currentTarget.getScreenCTM();
      if (!matrix || !chart.buckets.length) return;
      const x = (event.clientX - matrix.e) / matrix.a;
      const nearest = chart.buckets.reduce((a, b) =>
        Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b);
      this.preview = nearest.tMs;
    },
    toggle(chart) {
      const key = this.selection(chart).tMs;
      this.pinned = this.pinned === key ? null : key;
      this.preview = null;
    },
    step(chart, event) {
      const i = chart.buckets.indexOf(this.selection(chart));
      const last = chart.buckets.length - 1;
      if (event.key === "Escape") this.preview = this.pinned = null;
      if (last < 0) return;
      const next = { ArrowLeft: i < 0 ? last : i - 1, ArrowRight: i + 1,
        ArrowDown: i - 1, ArrowUp: i + 1, Home: 0, End: last }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      this.preview = null;
      this.pinned = chart.buckets[Math.min(last, Math.max(0, next))].tMs;
    },

    get saved() {
      const { totalUSD, rows } = savings(store.byModel);
      return {
        totalUSD,
        totalText: totalUSD === 0 ? "$0.00" : formatUSD(totalUSD),
        rows: rows.sort((a, b) => b[this.sortKey] - a[this.sortKey]).map((row) => ({
          share: totalUSD > 0 ? row.savedUSD / totalUSD * 100 : 0,
          ...row,
          label: modelLabel(row.model),
          color: store.modelColor(row.model),
          savedText: formatUSD(row.savedUSD),
          readText: formatTokens(row.cacheReadTokens),
          rateText: (row.hitRate * 100).toFixed(2) + "%",
        })),
      };
    },

    get parts() {
      return this.partsFor(this.usage);
    },
    partsFor(usage) {
      return composition(usage).map((part, i) => ({
        ...part,
        color: store.seriesColor(PART_SLOTS[i]),
        amount: formatTokens(part.tokens),
        percent: formatPercent(part.share * 100),
      }));
    },

    get figure() {
      return headline(this.usage, this.saved.totalText, formatFigure).figure;
    },

    get caption() {
      return headline(this.usage, this.saved.totalText, formatFigure).caption;
    },
  };
}

import { niceTicks } from "./chart-axis.js";
import { line } from "./chart-path.js";
import { linear, time } from "./chart-scale.js";
import { composition, headline, hitRateSeries, savings, sumUsage } from "./derive-cache.js";
import {
  formatDate, formatDateTime, formatFigure, formatPercent, formatTokens,
  formatUSD, modelLabel,
} from "./format.js";

export function CachePanel(store) {
  return {
    get rows() {
      return store.window.isHourly ? store.hourly : store.daily;
    },

    get usage() {
      return sumUsage(this.rows);
    },

    get rate() {
      const { fromMs, toMs, isHourly } = store.window;
      const x = time([fromMs, toMs], [44, 750]);
      const y = linear([0, 1], [198, 10]);
      const ticks = niceTicks(0, 4, 4).map((quarter) => ({
        y: y(quarter / 4),
        label: quarter * 25 + "%",
      }));
      const series = hitRateSeries(this.rows, (row) =>
        isHourly ? row.timestampMs : Date.parse(row.date + "T00:00:00"),
      );
      const points = [];
      const paths = [];
      let segment = [];
      for (const point of series) {
        if (point.rate === null) {
          if (segment.length) paths.push(line(segment));
          segment = [];
          continue;
        }
        const date = isHourly ? formatDateTime(point.tMs) : formatDate(point.tMs);
        const mark = {
          ...point,
          x: x(point.tMs),
          y: y(point.rate),
          tip: `${date}\n${formatPercent(point.rate * 100)} hit rate\nInput: ${formatTokens(point.inputTokens)}\nCache read: ${formatTokens(point.cacheReadTokens)}`,
        };
        points.push(mark);
        segment.push(mark);
      }
      if (segment.length) paths.push(line(segment));
      return { x, y, ticks, points, paths };
    },

    get saved() {
      const { totalUSD, rows } = savings(store.byModel);
      return {
        totalUSD,
        totalText: totalUSD === 0 ? "$0.00" : formatUSD(totalUSD),
        rows: rows.map((row) => ({
          ...row,
          label: modelLabel(row.model),
          color: store.seriesColor(store.slotOf(row.model)),
          savedText: formatUSD(row.savedUSD),
          readText: formatTokens(row.cacheReadTokens),
          rateText: formatPercent(row.hitRate * 100),
        })),
      };
    },

    get parts() {
      return composition(this.usage).map((part, i) => ({
        ...part,
        color: store.seriesColor(i + 1),
        text: `${part.label} ${formatTokens(part.tokens)} (${formatPercent(part.share * 100)})`,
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

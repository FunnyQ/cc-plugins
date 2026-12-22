import { log10, time } from "./chart-scale.js";
import {
  FLOOR_USD, INITIAL_VISIBLE, PAGE_SIZE, costLabel, headline, points, sortLedger,
} from "./derive-sessions.js";
import { formatDateTime, formatTokens, formatUSD, modelLabel } from "./format.js";

const left = 64;
const right = 614;
const top = 26;
const bottom = 212;
const floorY = bottom + 14;

function scatterSlot(store, model) {
  const slot = store.slotOf(model);
  return slot >= 1 && slot <= 3 ? slot : 0;
}

function displayRow(store, row) {
  return {
    ...row,
    when: formatDateTime(row.timestampMs),
    modelName: modelLabel(row.model, row.provider),
    tokenLabel: formatTokens(row.tokens),
    cost: costLabel(row),
    open: store.canOpenLedgerRow(row),
  };
}

export function SessionsPanel(store) {
  return {
    sortKey: "date",
    visibleCount: INITIAL_VISIBLE,

    query: "",
    preview: null,
    pinned: null,
    search(value) {
      this.query = value;
      this.preview = this.pinned = null;
      this.visibleCount = INITIAL_VISIBLE;
    },
    get matches() {
      const query = this.query.trim().toLowerCase();
      if (!query) return store.ledger;
      return store.ledger.filter(row =>
        [row.projectName, row.model, modelLabel(row.model, row.provider), row.id]
          .some(value => value?.toLowerCase().includes(query)));
    },
    toggle(id) {
      this.preview = null;
      this.pinned = id === this.pinned ? null : id;
    },
    selectedRow(chart) {
      const id = this.preview ?? this.pinned;
      return chart.ledger.find(item => item.id === id) ?? chart.peak;
    },
    selection(chart) {
      const row = this.selectedRow(chart);
      if (!row) return [];
      const title = row.id === this.pinned ? "Pinned session" : row.id === this.preview
        ? "Session preview" : Number.isFinite(row.costUSD) ? "Highest cost" : "Latest session";
      return [{ ...displayRow(store, row), title }];
    },
    marker(chart) {
      const key = this.selectedRow(chart)?.id;
      const point = chart.points.find(p => p.id === key);
      return point ? [point] : [];
    },

    get figure() {
      return headline(store.ledger).figure;
    },
    get caption() {
      return headline(store.ledger).caption;
    },
    get available() {
      return store.ledgerAvailable;
    },
    get scopeLabel() {
      return store.hostKey === "all" ? "this machine" : "";
    },

    get chart() {
      const ledger = this.matches;
      const data = points(ledger, FLOOR_USD);
      const peak = ledger.reduce((best, row) => {
        if (!best) return row;
        const cost = Number.isFinite(row.costUSD) ? row.costUSD : -Infinity;
        const max = Number.isFinite(best.costUSD) ? best.costUSD : -Infinity;
        return cost > max || (cost === max && row.timestampMs > best.timestampMs) ? row : best;
      }, null);
      const period = store.window;
      let { fromMs, toMs } = period;
      const all = store.rangeKey === "all";
      if (all && data.length) {
        fromMs = data[0].tMs;
        toMs = data[0].tMs;
      }
      let maxCost = 1;
      for (const point of data) {
        maxCost = Math.max(maxCost, point.y);
        if (all) {
          fromMs = Math.min(fromMs, point.tMs);
          toMs = Math.max(toMs, point.tMs);
        }
      }
      const x = time([fromMs, toMs], [left, right]);
      const y = log10([FLOOR_USD, maxCost], [bottom, top], FLOOR_USD);
      const hourly = period.isHourly || toMs - fromMs <= 48 * 3600000;
      const ticks = x.ticks(5);
      if (!ticks.length && data.length) ticks.push(fromMs);
      return {
        left, right, bottom, floorY, peak, ledger, hasZero: data.some(p => p.floor),
        xTicks: ticks.map(ms => ({
          x: x(ms),
          label: hourly
            ? new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
            : new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        })),
        yTicks: y.ticks().map(value => ({ y: y(value), label: value >= 1 ? "$" + value : formatUSD(value) })),
        points: data.map(point => ({
          ...point,
          cx: x(point.tMs),
          r: Math.min(point.r, 23),
          cy: point.floor ? floorY : y(point.y),
          fill: scatterSlot(store, point.model) ? store.modelColor(point.model) : store.seriesColor(0),
          open: store.canOpenLedgerRow(point.row),
        })),
      };
    },

    get legend() {
      const models = new Set(points(this.matches, FLOOR_USD).map(point => point.model));
      const entries = [];
      let other = 0;
      for (const model of models) {
        const slot = scatterSlot(store, model);
        if (slot) entries.push({ slot, label: modelLabel(model), fill: store.modelColor(model) });
        else other++;
      }
      entries.sort((a, b) => a.slot - b.slot);
      if (other) entries.push({ slot: 0, label: other + " more", fill: store.seriesColor(0) });
      return entries;
    },

    get rows() {
      return sortLedger(this.matches, this.sortKey)
        .slice(0, this.visibleCount)
        .map(row => displayRow(store, row));
    },
    get nextCount() {
      return Math.min(this.hiddenCount, PAGE_SIZE);
    },
    get hasMore() {
      return this.hiddenCount > 0;
    },
    get hiddenCount() {
      return Math.max(0, this.matches.length - this.visibleCount);
    },
    setSort(key) {
      this.sortKey = key;
      this.visibleCount = INITIAL_VISIBLE;
    },
    showMore() {
      this.visibleCount += PAGE_SIZE;
    },
    open(row) {
      if (store.canOpenLedgerRow(row)) store.openLedgerInCockpit(row);
    },
  };
}

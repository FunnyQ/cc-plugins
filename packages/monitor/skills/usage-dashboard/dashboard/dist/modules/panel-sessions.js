import { log10, time } from "./chart-scale.js";
import {
  FLOOR_USD, INITIAL_VISIBLE, PAGE_SIZE, costLabel, headline, points, sortLedger,
} from "./derive-sessions.js";
import { formatDateTime, formatTokens, formatUSD, modelLabel } from "./format.js";

const left = 64;
const right = 974;
const top = 16;
const bottom = 256;
const floorY = bottom + 14;

function scatterSlot(store, model) {
  const slot = store.slotOf(model);
  return slot >= 1 && slot <= 3 ? slot : 0;
}

export function SessionsPanel(store) {
  return {
    sortKey: "date",
    visibleCount: INITIAL_VISIBLE,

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
      const data = points(store.ledger, FLOOR_USD);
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
      const ticks = x.ticks(6);
      if (!ticks.length && data.length) ticks.push(fromMs);
      return {
        left, right, bottom, floorY,
        xTicks: ticks.map(ms => ({
          x: x(ms),
          label: hourly
            ? new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
            : new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        })),
        yTicks: y.ticks().map(value => ({ y: y(value), label: formatUSD(value) })),
        points: data.map(point => ({
          ...point,
          cx: x(point.tMs),
          cy: point.floor ? floorY : y(point.y),
          fill: store.seriesColor(scatterSlot(store, point.model)),
          tip: [
            point.row.projectName,
            modelLabel(point.model, point.row.provider),
            formatDateTime(point.tMs),
            costLabel(point.row),
            formatTokens(point.row.tokens) + " tokens",
            (point.toolCalls ?? 0) + " tool calls",
          ].join(" · "),
          open: store.canOpenLedgerRow(point.row),
        })),
      };
    },

    get legend() {
      const models = new Set(points(store.ledger, FLOOR_USD).map(point => point.model));
      const entries = [];
      let other = 0;
      for (const model of models) {
        const slot = scatterSlot(store, model);
        if (slot) entries.push({ slot, label: modelLabel(model), fill: store.seriesColor(slot) });
        else other++;
      }
      entries.sort((a, b) => a.slot - b.slot);
      if (other) entries.push({ slot: 0, label: other + " more", fill: store.seriesColor(0) });
      return entries;
    },

    get rows() {
      return sortLedger(store.ledger, this.sortKey)
        .slice(0, this.visibleCount)
        .map((row) => ({
          ...row,
          when: formatDateTime(row.timestampMs),
          modelName: modelLabel(row.model, row.provider),
          tokenLabel: formatTokens(row.tokens),
          cost: costLabel(row),
          open: store.canOpenLedgerRow(row),
        }));
    },
    get hasMore() {
      return this.hiddenCount > 0;
    },
    get hiddenCount() {
      return Math.max(0, store.ledger.length - this.visibleCount);
    },
    setSort(key) {
      this.sortKey = key;
      this.visibleCount = INITIAL_VISIBLE;
    },
    showMore() {
      this.visibleCount += PAGE_SIZE;
    },
    open(row) {
      store.openLedgerInCockpit(row);
    },
    activate(event) {
      const mark = event.target.closest(".click[data-session]");
      if (!mark) return;
      const row = store.ledger.find(item => item.id === mark.dataset.session);
      if (row) this.open(row);
    },
  };
}

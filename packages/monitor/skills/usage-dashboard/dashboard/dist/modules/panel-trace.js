import { DIMENSIONS, facet, select, traceEntries } from "./derive-trace.js";
import { formatUSD, modelLabel } from "./format.js";

const TOP_ROWS = 8;
const TITLES = { project: "Projects", model: "Models", machine: "Machines" };

export function TracePanel(store) {
  let memo = {};
  return {
    project: null,
    model: null,
    machine: null,
    query: "",
    picked: null,
    open: { project: false, model: false, machine: false },

    get scopeKey() {
      const { hostKey, providerKey, rangeKey, rangeOffset } = store;
      return [hostKey, providerKey, rangeKey, rangeOffset].join();
    },
    get period() {
      return this.picked?.scope === this.scopeKey ? this.picked : null;
    },
    setPeriod({ fromMs, toMs, label }) {
      this.picked = { fromMs, toMs, label, scope: this.scopeKey };
    },
    get window() {
      const period = this.period;
      if (!period) return store.window;
      return {
        ...period,
        isHourly: period.toMs - period.fromMs <= 48 * 3600000,
      };
    },
    get rangeKey() {
      return this.period ? "period" : store.rangeKey;
    },
    get filters() {
      const { project, model, machine } = this;
      return { project, model, machine, query: this.query.trim() };
    },
    get entries() {
      const period = this.period;
      const tick = store.rangeKey === "24h" ? store.nowTick : 0;
      const key = [this.scopeKey, period?.fromMs, period?.toMs, tick].join();
      if (memo.key !== key || memo.stats !== store.stats) {
        const rows = store.ledger.filter(
          ({ timestampMs }) =>
            !period ||
            (timestampMs >= period.fromMs && timestampMs < period.toMs),
        );
        const names = Object.fromEntries(
          store.hosts.map(({ id, name }) => [id, name]),
        );
        memo = {
          key,
          stats: store.stats,
          entries: traceEntries(rows, (id) => names[id] ?? id),
        };
      }
      return memo.entries;
    },
    get selection() {
      const { entries, filters } = this;
      const key = JSON.stringify(filters);
      if (memo.selected?.key !== key)
        memo.selected = { key, ...select(entries, filters) };
      return memo.selected;
    },
    get ledger() {
      return this.selection.rows;
    },
    get facets() {
      const { entries, filters } = this;
      return DIMENSIONS.map((dimension) => {
        const rows = facet(entries, dimension, filters);
        const max = Math.max(0.01, ...rows.map((row) => row.total));
        const picked = this[dimension];
        const shown = rows.filter((row) => row.count || row.key === picked);
        const limit = this.open[dimension] ? shown.length : TOP_ROWS;
        return {
          dimension,
          title: TITLES[dimension],
          count: shown.length,
          isOpen: this.open[dimension],
          hasMore: shown.length > TOP_ROWS,
          rows: shown
            .filter((row, i) => i < limit || row.key === picked)
            .map((row) => ({
              ...row,
              isPicked: row.key === picked,
              isMuted: picked !== null && row.key !== picked,
              color:
                dimension === "model"
                  ? store.modelColor(row.key)
                  : "var(--solid)",
              cost: formatUSD(row.cost),
              solid: (row.cost / max) * 100 + "%",
              shade: (row.total / max) * 100 + "%",
              tip:
                row.key +
                "\n" +
                formatUSD(row.cost) +
                " of " +
                formatUSD(row.total) +
                "\n" +
                row.count.toLocaleString() +
                (row.count === 1 ? " session" : " sessions"),
            })),
        };
      });
    },
    toggle(dimension, key) {
      this[dimension] = this[dimension] === key ? null : key;
    },
    get chips() {
      const chips = DIMENSIONS.filter((key) => this[key] !== null).map(
        (key) => ({
          key,
          label: key === "model" ? modelLabel(this.model) : this[key],
        }),
      );
      const period = this.period;
      return period
        ? [{ key: "picked", label: period.label }, ...chips]
        : chips;
    },
    drop(key) {
      this[key] = null;
    },
    clear() {
      this.project = this.model = this.machine = this.picked = null;
      this.query = "";
    },
    get caption() {
      const { rows, cost } = this.selection;
      const count = rows.length.toLocaleString();
      if (!rows.length) return "No session matches.";
      return (
        formatUSD(cost) +
        " across " +
        count +
        (rows.length === 1 ? " session." : " sessions.")
      );
    },
    get coverageNote() {
      const { cost } = select(this.entries, {
        project: null,
        model: null,
        machine: null,
        query: "",
      });
      const spent = store.summary.cost;
      if (!this.period && cost < spent * 0.95)
        return (
          "Session records hold " +
          formatUSD(cost) +
          " of the " +
          formatUSD(spent) +
          " spent. Older transcripts are gone; the all-time project list below still counts them."
        );
      return "A session counts whole in the period it was last active, so this total can differ from Spend.";
    },
  };
}

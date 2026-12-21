import {
  headline,
  healthCounts,
  healthStatus,
  hostState,
  hostSyncLabel,
  hostTitle,
  pricingBasis,
  priceCoverage,
  sourceGroup,
} from "./derive-system.js";

export function SystemPanel(store) {
  function summary() {
    return headline(store.stats?.hosts ?? [], store.stats?.dataHealth, store.nowTick);
  }

  return {
    filter: "all",
    highlight: null,
    get hostCount() {
      return this.hosts.filter(host => host.state === "ok").length;
    },
    get coverage() {
      return priceCoverage(store.stats?.pricingMeta?.models);
    },
    get health() {
      const rows = this.sources.map(source => ({
        ...source, group: sourceGroup(source),
      }));
      const filters = [
        { key: "all", label: "All" },
        { key: "review", label: "Review" },
        { key: "optional", label: "Optional missing" },
        { key: "ready", label: "Ready" },
      ].map(item => ({
        ...item, count: rows.filter(row => item.key === "all" || row.group === item.key).length,
      }));
      const visible = this.filter === "all"
        ? rows.sort((a, b) => Number(b.group === "review") - Number(a.group === "review"))
        : rows.filter(row => row.group === this.filter);
      return { filters, visible };
    },
    modified(value) {
      if (!value) return "—";
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return value;
      const pad = n => String(n).padStart(2, "0");
      return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate())
        + " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
    },
    get figure() {
      return summary().figure;
    },
    get caption() {
      return summary().caption;
    },
    get hosts() {
      const now = store.nowTick;
      return (store.stats?.hosts ?? [])
        .toSorted((a, b) => Number(b.local) - Number(a.local))
        .map((host) => ({
          id: host.id,
          name: host.name,
          label: hostSyncLabel(host, now),
          title: hostTitle(host, now),
          state: hostState(host, now),
          picked: host.id === store.hostKey,
        }));
    },
    get sources() {
      return (store.stats?.dataHealth?.sources ?? []).map((source) => ({
        ...source,
        status: healthStatus(source),
      }));
    },
    get counts() {
      return healthCounts(store.stats?.dataHealth?.counts ?? {});
    },
    get pricing() {
      return pricingBasis(store.stats?.pricingMeta ?? null);
    },
    get rollupNewer() {
      return store.stats?.dataHealth?.rollupSchemaNewer != null;
    },
  };
}

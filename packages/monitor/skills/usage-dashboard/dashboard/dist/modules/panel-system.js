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
import { formatDate } from "./format.js";

export function SystemPanel(store) {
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
    get emptyNote() {
      if (!this.sources.length) return "No source information reported.";
      return this.filter === "review"
        ? "No source needs review."
        : "No source in this group.";
    },
    modified(value) {
      if (!value) return "—";
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return value;
      return formatDate(date) + " " + date.toTimeString().slice(0, 5);
    },
    get caption() {
      return headline(
        store.stats?.hosts ?? [],
        store.stats?.dataHealth,
        store.nowTick,
      );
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

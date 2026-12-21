import {
  headline,
  healthCounts,
  healthStatus,
  hostState,
  hostSyncLabel,
  hostTitle,
  pricingBasis,
} from "./derive-system.js";

export function SystemPanel(store) {
  function summary() {
    return headline(store.stats?.hosts ?? [], store.stats?.dataHealth, store.nowTick);
  }

  return {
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

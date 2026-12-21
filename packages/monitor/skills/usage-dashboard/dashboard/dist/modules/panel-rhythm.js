import { heatmap, calendar, headline } from "./derive-rhythm.js";

export function RhythmPanel(store) {
  return {
    get heat() {
      return heatmap(store.heatmapMatrix);
    },
    get weeks() {
      return calendar(
        store.stats?.dailyHourCounts ?? {},
        store.stats?.activityDays ?? [],
        store.nowTick,
      );
    },
    get figure() {
      return headline(this.heat).figure;
    },
    get caption() {
      return headline(this.heat).caption;
    },
    get heatNote() {
      if (store.heatmapMatrix === null) return "Hourly detail is kept for this machine only.";
      if (store.providerKey !== "all" && store.rangeKey !== "24h") return "all providers";
      return "";
    },
    cellTip(cell) {
      return `${cell.day} ${String(cell.hour).padStart(2, "0")}:00 · ${cell.count} messages`;
    },
    dayTip(cell) {
      return cell.future ? "" : `${cell.date} · ${cell.count} interactions`;
    },
  };
}

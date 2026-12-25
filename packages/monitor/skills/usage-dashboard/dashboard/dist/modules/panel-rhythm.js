import { heatmap, calendar, headline } from "./derive-rhythm.js";
import { providerLabel } from "./format.js";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourLabel = hour => String(hour).padStart(2, "0") + ":00";

function bars(counts, selected) {
  const max = Math.max(1, ...counts);
  return counts.map((count, i) => ({
    count, height: count > 0 ? Math.max(3, count / max * 100) + "%" : "0%",
    active: i === selected,
  }));
}

export function RhythmPanel(store) {
  return {
    hoverHour: null,
    pinnedHour: null,
    hoverDate: null,
    pinnedDate: null,
    pinHour(key) {
      this.hoverHour = null;
      this.pinnedHour = this.pinnedHour === key ? null : key;
    },
    pinDate(date) {
      this.hoverDate = null;
      this.pinnedDate = this.pinnedDate === date ? null : date;
    },
    hourView(heat) {
      const index = this.hoverHour ?? this.pinnedHour;
      const row = index === null ? null : heat.rows[Math.floor(index / 24)];
      const counts = Array.from({ length: 24 }, (_, h) => row ? row.cells[h].count :
        heat.rows.reduce((sum, day) => sum + day.cells[h].count, 0));
      const peak = counts.indexOf(Math.max(...counts));
      const hour = row ? index % 24 : peak;
      return {
        hour,
        label: row ? row.day + " " + hourLabel(hour) : heat.total ? "Peak · " + hourLabel(hour) : "Peak hour",
        count: counts[hour], bars: bars(counts, hour),
        scope: row ? row.day + " total" : "Range total",
        total: counts.reduce((sum, n) => sum + n, 0),
        unit: store.rangeKey === "24h" ? "interactions" : "events",
      };
    },
    dayView(calendar) {
      const date = this.hoverDate ?? this.pinnedDate;
      const week = calendar.weeks.find(w => w.cells.some(c => c.date === date && !c.future))
        ?? calendar.weeks.at(-1);
      const elapsed = week.cells.filter(c => !c.future);
      const day = elapsed.find(c => c.date === date) ?? elapsed.at(-1);
      const selected = week.cells.indexOf(day);
      const counts = week.cells.map(c => c.count);
      return {
        first: day.date === calendar.weeks[0].key,
        last: week === calendar.weeks.at(-1) && selected === elapsed.length - 1,
        date: day.date, label: days[selected] + " · " + day.date, count: day.count,
        total: counts.reduce((sum, n) => sum + n, 0),
        bars: bars(counts, selected).map((bar, i) => ({
          ...bar, label: days[i], future: week.cells[i].future,
        })),
      };
    },
    shiftHour(heat, delta) {
      if (!heat.rows.length) return;
      let current = this.hoverHour ?? this.pinnedHour;
      if (current === null) {
        const { hour } = this.hourView(heat);
        const counts = heat.rows.map(row => row.cells[hour].count);
        current = counts.indexOf(Math.max(...counts)) * 24 + hour;
      }
      this.hoverHour = null;
      this.pinnedHour = (current + delta + 168) % 168;
    },
    shiftDate(calendar, delta) {
      const current = this.dayView(calendar).date;
      const dates = calendar.weeks.flatMap(w => w.cells).filter(c => !c.future);
      const next = dates[dates.findIndex(c => c.date === current) + delta];
      this.hoverDate = null;
      if (next) this.pinnedDate = next.date;
    },
    move(event, calendar) {
      if (event.key === "Escape") {
        if (calendar) this.pinDate(null);
        else this.pinHour(null);
        return;
      }
      // Hours run across each row. The calendar is stored one week per column.
      const cells = [...event.currentTarget.querySelectorAll("button.cell")];
      const start = cells.indexOf(event.target);
      if (start < 0) return;
      const across = calendar ? 7 : 1;
      const down = calendar ? 1 : 24;
      const offset = { ArrowRight: across, ArrowLeft: -across, ArrowUp: -down, ArrowDown: down }[event.key];
      if (offset === undefined) return;
      event.preventDefault();
      const next = start + offset;
      const size = calendar ? 7 : 24;
      if (Math.abs(offset) === 1 && Math.floor(start / size) !== Math.floor(next / size)) return;
      cells[next]?.focus();
    },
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
      if (store.heatmapMatrix === null)
        return "This host shares no hourly detail. Update monitor on it.";
      if (store.providerKey !== "all" && store.rangeKey !== "24h")
        return "all providers";
      return "";
    },
    get scope() {
      const providers =
        store.rangeKey === "24h" && store.providerKey !== "all"
          ? providerLabel(store.providerKey)
          : "All providers";
      const missing = store.hostsWithoutLedger;
      return (
        providers + (missing.length ? " · without " + missing.join(", ") : "")
      );
    },
    cellTip(cell) {
      const unit = store.rangeKey === "24h" ? "interactions" : "events";
      return `${cell.day} ${hourLabel(cell.hour)} · ${cell.count} ${unit}`;
    },
    dayTip(cell) {
      return cell.future ? "" : `${cell.date} · ${cell.count} interactions`;
    },
  };
}

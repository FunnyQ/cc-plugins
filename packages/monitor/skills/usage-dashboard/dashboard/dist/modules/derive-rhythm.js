import { quantize } from "./chart-scale.js";
import { formatDate } from "./format.js";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function scaleCells(groups, max) {
  for (const group of groups) {
    for (const cell of group.cells) {
      cell.level = max ? cell.count / max : 0;
      cell.q = quantize(cell.level, 6);
    }
  }
}

export function heatmap(matrix) {
  if (matrix === null) return { rows: [], max: 0, total: 0 };
  let max = 0;
  let total = 0;
  const rows = weekdays.map((name, index) => {
    const day = name.slice(0, 3);
    const counts = matrix[(index + 1) % 7];
    const cells = Array.from({ length: 24 }, (_, hour) => {
      const count = counts?.[hour] ?? 0;
      max = Math.max(max, count);
      total += count;
      return { day, hour, count };
    });
    return { day, cells };
  });
  scaleCells(rows, max);
  return { rows, max, total };
}

export function calendar(dailyHourCounts, activityDays, nowMs) {
  const interactions = new Map(
    activityDays.map((day) => [
      day.date,
      day.interactions ?? day.messages ?? 0,
    ]),
  );
  const cursor = new Date(nowMs);
  const today = formatDate(cursor);
  const weekCount = 26;
  const sinceMonday = (cursor.getDay() + 6) % 7;
  cursor.setHours(12, 0, 0, 0);
  cursor.setDate(cursor.getDate() - sinceMonday - (weekCount - 1) * 7);

  let max = 0;
  const monthLabels = [];
  const weeks = Array.from({ length: weekCount }, (_, week) => {
    const cells = Array.from({ length: 7 }, () => {
      if (cursor.getDate() === 1) {
        monthLabels.push({ week, label: months[cursor.getMonth()] });
      }
      const date = formatDate(cursor);
      const future = date > today;
      const count = future
        ? 0
        : (interactions.get(date) ??
          dailyHourCounts[date]?.reduce((sum, value) => sum + value, 0) ??
          0);
      max = Math.max(max, count);
      cursor.setDate(cursor.getDate() + 1);
      return { date, count, future };
    });
    return { key: cells[0].date, cells };
  });
  scaleCells(weeks, max);
  return { weeks, monthLabels, max };
}

export function headline(heat) {
  if (!heat.total) return { figure: "", caption: "" };
  const hours = Array(24).fill(0);
  let peak = 0;
  let weekday, peakHour;
  for (const [index, row] of heat.rows.entries()) {
    for (const cell of row.cells) {
      hours[cell.hour] += cell.count;
      if (cell.count > peak) {
        peak = cell.count;
        weekday = weekdays[index];
        peakHour = cell.hour;
      }
    }
  }
  const hour = String(hours.indexOf(Math.max(...hours))).padStart(2, "0");
  return {
    figure: `${hour}h`,
    caption: peakHour === Number(hour)
      ? `Busiest around ${hour}:00 on ${weekday}s.`
      : `Peak hour ${hour}:00. Busiest slot ${weekday} ${String(peakHour).padStart(2, "0")}:00.`,
  };
}

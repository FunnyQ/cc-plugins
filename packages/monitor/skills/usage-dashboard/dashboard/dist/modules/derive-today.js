const DAYS = 7;

const startOfDay = (ms, back = 0) => {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - back);
  return +day;
};

export function todayPace(hourlyUsage, nowMs) {
  const today = startOfDay(nowMs);
  const from = startOfDay(nowMs, DAYS);
  const nowHour = new Date(nowMs).getHours();
  const passed = new Date(nowMs).getMinutes() / 60;
  const cost = Array(24).fill(0);
  const usual = Array(24).fill(0);
  let hasHistory = false;
  for (const row of hourlyUsage) {
    if (row.timestampMs < from || row.timestampMs > nowMs) continue;
    const hour = new Date(row.timestampMs).getHours();
    if (row.timestampMs >= today) cost[hour] += row.costUSD ?? 0;
    else {
      usual[hour] += (row.costUSD ?? 0) / DAYS;
      hasHistory = true;
    }
  }
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  return {
    hours: cost.map((value, hour) => ({
      hour,
      cost: value,
      usual: usual[hour],
      isNow: hour === nowHour,
      isAhead: hour > nowHour,
    })),
    max: Math.max(...cost, ...usual),
    usualDay: hasHistory ? sum(usual) : null,
    usualByNow: hasHistory
      ? sum(usual.slice(0, nowHour)) + usual[nowHour] * passed
      : null,
  };
}

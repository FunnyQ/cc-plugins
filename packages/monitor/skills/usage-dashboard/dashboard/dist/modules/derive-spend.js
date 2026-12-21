import { formatFigure, formatPercent, formatUSD } from "./format.js";

const MIN_RATIO = 2;
const MIN_COST = 1;
const MIN_TOKENS = 50_000;

export function summarize(daily) {
  let costUSD = 0;
  let tokens = 0;
  for (const row of daily) {
    if (Number.isFinite(row.costUSD)) costUSD += row.costUSD;
    if (Number.isFinite(row.tokens)) tokens += row.tokens;
  }
  return { costUSD, tokens, rows: daily };
}

export function delta(current, previous) {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return {
    sign: current > previous ? "up" : current < previous ? "down" : "flat",
    pct: Math.abs(current - previous) / previous * 100,
  };
}

export function budgetView(budget, monthDaily, nowMs) {
  const configured = budget?.loaded === true && typeof budget.monthlyBudgetUSD === "number";
  const monthlyBudgetUSD = configured ? budget.monthlyBudgetUSD : null;
  const monthToDateUSD = monthDaily.reduce((sum, row) => sum + (row.costUSD ?? 0), 0);
  const now = new Date(nowMs);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const projectedUSD = monthToDateUSD / Math.max(1, now.getDate()) * days;
  const percent = value => monthlyBudgetUSD > 0 ? value / monthlyBudgetUSD * 100 : 0;
  const usedPct = percent(monthToDateUSD);
  let state = "low";
  if (Number.isFinite(usedPct)) {
    if (usedPct >= 100) state = "over";
    else if (usedPct >= 80) state = "high";
    else if (usedPct >= 50) state = "medium";
  }
  return {
    configured, error: budget?.error ?? null, source: budget?.source ?? null,
    monthlyBudgetUSD, monthToDateUSD, projectedUSD,
    remainingUSD: configured ? monthlyBudgetUSD - monthToDateUSD : null,
    usedPct, projectedPct: percent(projectedUSD), state,
  };
}

function modelValues(row, mode) {
  return mode === "cost"
    ? Object.entries(row.usageByModel ?? {}).map(([key, usage]) => [key, usage.costUSD])
    : Object.entries(row.tokensByModel ?? {});
}

function column(row, keys, values) {
  const parts = keys.map(key => ({ key, value: values.get(key) ?? 0 }));
  return {
    label: row.date,
    tMs: row.timestampMs ?? Date.parse(row.date + "T00:00:00"),
    total: parts.reduce((sum, part) => sum + part.value, 0),
    parts,
  };
}

export function trendSeries(rows, mode, slotKeys) {
  const slots = new Set(slotKeys);
  const active = new Set();
  const values = rows.map(row => {
    const sums = new Map();
    for (const [model, value] of modelValues(row, mode)) {
      if (!(value > 0)) continue;
      const key = slots.has(model) ? model : "other";
      active.add(key);
      sums.set(key, (sums.get(key) ?? 0) + value);
    }
    return sums;
  });
  const keys = [...slots, "other"].filter(key => active.has(key));
  return { keys, columns: rows.map((row, i) => column(row, keys, values[i])) };
}

export function hostSeries(dailyByHost, hosts, days) {
  const keys = hosts.slice(0, 6).map(host => host.id);
  if (hosts.length > 6) keys.push("other");
  const columns = days.map(date => {
    const costs = dailyByHost[date] ?? {};
    const values = new Map();
    hosts.forEach(({ id }, i) => {
      const key = i < 6 ? id : "other";
      values.set(key, (values.get(key) ?? 0) + (costs[id] ?? 0));
    });
    return column({ date }, keys, values);
  });
  return { keys, columns };
}

function median(values) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

export function anomalies(daily) {
  const active = daily.filter(row => row.costUSD > 0 || row.tokens > 0);
  if (active.length < 5) return [];
  const cost = median(active.map(row => row.costUSD ?? 0));
  const tokens = median(active.map(row => row.tokens ?? 0));
  if (cost <= 0 && tokens <= 0) return [];
  const results = [];
  for (const row of active) {
    const costRatio = cost > 0 ? row.costUSD / cost : 0;
    const tokenRatio = tokens > 0 ? row.tokens / tokens : 0;
    const highCost = row.costUSD >= MIN_COST && costRatio >= MIN_RATIO;
    const highTokens = row.tokens >= MIN_TOKENS && tokenRatio >= MIN_RATIO;
    if (!highCost && !highTokens) continue;
    const useCost = highCost && (!highTokens || costRatio >= tokenRatio);
    const metric = useCost ? "cost" : "tokens";
    const top = modelValues(row, metric).sort((a, b) => b[1] - a[1])[0];
    results.push({
      date: row.date, metric, ratio: useCost ? costRatio : tokenRatio,
      value: useCost ? row.costUSD : row.tokens, topModel: top?.[0] ?? null,
    });
  }
  return results.sort((a, b) => b.ratio - a.ratio).slice(0, 3);
}

export function headline(summary, change, windowLabel) {
  const { costUSD, tokens } = summary;
  if (!costUSD && !tokens) return { figure: "", caption: "" };
  const period = windowLabel === "24h" ? "the last 24 hours" :
    windowLabel === "All time" ? "total" : windowLabel;
  let caption = "Spent " + formatUSD(costUSD) + " in " + period;
  if (change) {
    const direction = change.sign === "flat" ? "unchanged" :
      change.sign + " " + formatPercent(change.pct);
    caption += ", " + direction + " from the previous period";
  }
  return { figure: formatFigure(costUSD, "usd"), caption: caption + "." };
}

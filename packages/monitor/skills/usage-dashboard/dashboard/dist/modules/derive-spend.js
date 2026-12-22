import {
  formatFigure,
  formatPercent,
  formatUSD,
  modelFamily,
} from "./format.js";

export const FAMILIES = [
  ["claude", "Claude"],
  ["openai", "OpenAI"],
  ["open", "OpenCode & others"],
];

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

function modelOrder(totals) {
  const order = FAMILIES.map(([id]) => id);
  const family = (key) => order.indexOf(modelFamily(key));
  return [...totals.keys()].sort(
    (a, b) => family(a) - family(b) || totals.get(b) - totals.get(a),
  );
}

function activeModels(entries, totals) {
  const active = new Map();
  for (const [model, value] of entries) {
    if (!(value > 0)) continue;
    active.set(model, (active.get(model) ?? 0) + value);
    totals.set(model, (totals.get(model) ?? 0) + value);
  }
  return active;
}

export function trendSeries(rows, mode) {
  const totals = new Map();
  const values = rows.map((row) =>
    activeModels(modelValues(row, mode), totals),
  );
  const keys = modelOrder(totals);
  return { keys, columns: rows.map((row, i) => column(row, keys, values[i])) };
}

export function hostSeries(periods, hosts, rows) {
  const slots = hosts.slice(0, 6).map((host) => ({ host, members: [host] }));
  if (hosts.length > 6) {
    const members = hosts.slice(6);
    slots.push({
      host: { id: "other", name: members.length + " more hosts" },
      members,
    });
  }
  const totals = new Map();
  const values = rows.map((row) => {
    const byHost = periods[row.timestampMs ?? row.date] ?? {};
    return slots.map(({ members }) =>
      activeModels(
        members.flatMap(({ id }) => Object.entries(byHost[id] ?? {})),
        totals,
      ),
    );
  });
  const keys = modelOrder(totals);
  const active = slots
    .map((_, slot) => slot)
    .filter((slot) => values.some((row) => row[slot].size));
  const columns = rows.map((row, i) => {
    const groups = active.map((slot) => column(row, keys, values[i][slot]));
    const merged = new Map(
      keys.map((key, k) => [
        key,
        groups.reduce((sum, group) => sum + group.parts[k].value, 0),
      ]),
    );
    return { ...column(row, keys, merged), groups };
  });
  return { keys, hosts: active.map((slot) => slots[slot].host), columns };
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

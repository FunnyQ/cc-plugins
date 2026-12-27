import { formatDate, formatPercent, formatUSD, modelFamily } from "./format.js";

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

const USAGE_FIELD = { cost: "costUSD", saved: "cacheSavingsUSD" };

function modelValues(row, mode) {
  const field = USAGE_FIELD[mode];
  return field
    ? Object.entries(row.usageByModel ?? {}).map(([key, usage]) => [
        key,
        usage[field],
      ])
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
    const spans = (row.dates ?? [row.timestampMs ?? row.date]).map(
      (key) => periods[key] ?? {},
    );
    return slots.map(({ members }) =>
      activeModels(
        members.flatMap(({ id }) =>
          spans.flatMap((byHost) => Object.entries(byHost[id] ?? {})),
        ),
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

export function headline(summary, change, period) {
  const { costUSD, tokens } = summary;
  if (!costUSD && !tokens) return "";
  const spent = "Spent " + formatUSD(costUSD) + " " + period;
  if (!change) return spent + ".";
  const direction =
    change.sign === "flat"
      ? "unchanged"
      : change.sign + " " + formatPercent(change.pct);
  return spent + ", " + direction + " from the previous period.";
}

const HOUR = 3600000;
const WEEKLY_AFTER = 120;
const pad = (n) => String(n).padStart(2, "0");
const midnight = (date) => Date.parse(date + "T00:00:00");

function addDays(date, days) {
  const day = new Date(date + "T00:00:00");
  day.setDate(day.getDate() + days);
  return formatDate(day);
}

function weekStart(date) {
  const day = new Date(date + "T00:00:00");
  return addDays(date, -((day.getDay() + 6) % 7));
}

function mergeRows(rows) {
  const merged = { dates: rows.map((row) => row.date), tokens: 0, costUSD: 0 };
  const usageByModel = {};
  const tokensByModel = {};
  for (const row of rows) {
    merged.tokens += row.tokens ?? 0;
    merged.costUSD += row.costUSD ?? 0;
    for (const [model, count] of Object.entries(row.tokensByModel ?? {}))
      tokensByModel[model] = (tokensByModel[model] ?? 0) + count;
    for (const [model, usage] of Object.entries(row.usageByModel ?? {})) {
      const total = (usageByModel[model] ??= {});
      for (const [field, value] of Object.entries(usage))
        if (Number.isFinite(value)) total[field] = (total[field] ?? 0) + value;
    }
  }
  return { ...merged, usageByModel, tokensByModel };
}

export function periodBuckets(rows, isHourly, nowMs) {
  if (isHourly)
    return rows.map((row) => {
      const start = row.timestampMs;
      const at = new Date(start);
      const short = pad(at.getHours()) + ":00";
      return {
        key: start,
        row,
        short,
        label: at.toLocaleDateString("en", { weekday: "short" }) + " " + short,
        noun: "hour",
        fromMs: start,
        toMs: start + HOUR,
        isCurrent: start + HOUR > nowMs,
      };
    });
  const today = formatDate(new Date(nowMs));
  if (rows.length <= WEEKLY_AFTER)
    return rows.map((row) => ({
      key: row.date,
      row,
      short: row.date.slice(5),
      label:
        new Date(midnight(row.date)).toLocaleDateString("en", {
          weekday: "short",
        }) +
        " " +
        row.date,
      noun: "day",
      fromMs: midnight(row.date),
      toMs: midnight(addDays(row.date, 1)),
      isCurrent: row.date === today,
    }));
  const weeks = new Map();
  for (const row of rows) {
    const start = weekStart(row.date);
    if (!weeks.has(start)) weeks.set(start, []);
    weeks.get(start).push(row);
  }
  return [...weeks].map(([start, days]) => ({
    key: start,
    row: { date: start, ...mergeRows(days) },
    short: start.slice(0, 7),
    label: "Week of " + start,
    noun: "week",
    fromMs: midnight(start),
    toMs: midnight(addDays(start, 7)),
    isCurrent: start === weekStart(today),
  }));
}

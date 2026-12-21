import { formatFigure, formatUSD } from "./format.js";

export const FLOOR_USD = 0.01;
export const INITIAL_VISIBLE = 5;
export const PAGE_SIZE = 50;

export function points(ledger, floorUSD) {
  return ledger.filter(row => Number.isFinite(row.costUSD)).map(row => ({
    id: row.id,
    row,
    tMs: row.timestampMs,
    costUSD: row.costUSD,
    y: row.costUSD > 0 ? Math.max(row.costUSD, floorUSD) : 0,
    floor: row.costUSD === 0,
    model: row.model,
    toolCalls: row.toolCalls,
    r: 3 + Math.sqrt(row.toolCalls ?? 0) / 2.2,
  }));
}

export function sortLedger(rows, key) {
  return [...rows].sort((a, b) => {
    const newest = b.timestampMs - a.timestampMs;
    if (key === "cost")
      return (b.costUSD ?? -Infinity) - (a.costUSD ?? -Infinity) || newest;
    if (key === "tools") return (b.toolCalls ?? 0) - (a.toolCalls ?? 0) || newest;
    if (key === "tokens") return b.tokens - a.tokens || newest;
    return newest;
  });
}

export function costLabel(row) {
  if (row.costBasis === "unavailable" || row.costUSD == null) return "n/a";
  return (row.costBasis === "thread_tokens" ? "~" : "") + formatUSD(row.costUSD);
}

export function headline(ledger) {
  if (!ledger.length) return { figure: "", caption: "" };
  let peak;
  for (const row of ledger) {
    if (Number.isFinite(row.costUSD) && (!peak || row.costUSD > peak.costUSD))
      peak = row;
  }
  const count = ledger.length + (ledger.length === 1 ? " session" : " sessions");
  return {
    figure: formatFigure(ledger.length, "count"),
    caption: peak
      ? count + "; the costliest was " + costLabel(peak) + " in " + peak.projectName + "."
      : count + " with no recorded cost.",
  };
}

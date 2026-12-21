import { formatFigure, formatPercent, modelLabel, providerLabel } from "./format.js";

const byCost = (a, b) => b.costUSD - a.costUSD;
const totalCost = (rows) => rows.reduce((sum, row) => sum + row.costUSD, 0);
const ratio = (cost, total) => total ? cost / total : 0;
const other = (count) => ({ key: "other", label: count + " more" });

export function matrix(projects, slotKeys, maxRows) {
  const rows = projects.slice(0, maxRows).map(({ path, name }) => ({
    key: path, label: name, costUSD: 0,
  }));
  if (projects.length > maxRows)
    rows.push({ ...other(projects.length - maxRows), costUSD: 0 });

  const active = new Set();
  for (const project of projects)
    for (const { model, costUSD } of project.models)
      if (costUSD > 0) active.add(model);

  const cols = slotKeys.filter((key) => active.has(key))
    .map((key) => ({ key, label: modelLabel(key) }));
  const slots = new Set(cols.map((col) => col.key));
  if (active.size > slots.size) cols.push(other(active.size - slots.size));

  const costs = rows.map(() => new Map());
  projects.forEach((project, index) => {
    const row = costs[Math.min(index, maxRows)];
    for (const { model, costUSD } of project.models) {
      if (!active.has(model)) continue;
      const key = slots.has(model) ? model : "other";
      row.set(key, (row.get(key) ?? 0) + costUSD);
    }
  });

  let peak = 0;
  const cells = rows.flatMap((row, index) => cols.map(({ key }) => {
    const costUSD = costs[index].get(key) ?? 0;
    row.costUSD += costUSD;
    peak = Math.max(peak, costUSD);
    return { row: row.key, col: key, costUSD };
  }));
  const total = totalCost(cells);
  for (const cell of cells) {
    cell.share = ratio(cell.costUSD, total);
    cell.level = ratio(cell.costUSD, peak);
  }
  return { rows, cols, cells };
}

function modelCost({ model, costUSD }, total) {
  return { model, label: modelLabel(model), costUSD, share: ratio(costUSD, total) };
}

export function modelTable(byModel) {
  const total = totalCost(byModel);
  return byModel.map((row) => ({
    ...modelCost(row, total),
    provider: row.provider,
    isExternal: row.isExternal,
    tokens: row.inputTokens + row.outputTokens + row.cacheReadTokens +
      row.cacheCreationTokens + row.reasoningTokens,
  })).sort(byCost);
}

export function projectDetail(project) {
  if (!project) return null;
  const { name, path, costUSD, tokens, messageCount, firstSeen, lastSeen } = project;
  const providers = Object.entries(project.providers).map(([provider, usage]) => ({
    provider, label: providerLabel(provider), costUSD: usage.costUSD,
    tokens: usage.tokens, sessions: usage.sessions, share: ratio(usage.costUSD, costUSD),
  })).sort(byCost);
  const models = project.models.map((row) => modelCost(row, costUSD)).sort(byCost);
  return { name, path, costUSD, tokens, messageCount, firstSeen, lastSeen, providers, models };
}

export function headline(projects) {
  if (!projects.length) return { figure: "", caption: "" };
  const leader = projects.reduce((a, b) => b.costUSD > a.costUSD ? b : a);
  const share = ratio(leader.costUSD, totalCost(projects));
  return {
    figure: formatFigure(projects.length, "count"),
    caption: leader.name + " took " + formatPercent(share * 100) + " of all spend.",
  };
}

import { formatPercent, modelLabel, providerLabel } from "./format.js";

const byCost = (a, b) => b.costUSD - a.costUSD;
const totalCost = (rows) => rows.reduce((sum, row) => sum + row.costUSD, 0);
const ratio = (cost, total) => total ? cost / total : 0;
const TOP_MODELS = 6;

function modelTotals(projects) {
  const totals = new Map();
  for (const { models } of projects)
    for (const { model, costUSD } of models)
      if (costUSD > 0) totals.set(model, (totals.get(model) ?? 0) + costUSD);
  return [...totals]
    .map(([key, costUSD]) => ({ key, label: modelLabel(key), costUSD }))
    .sort(byCost);
}

function projectParts(project, top, only) {
  const costs = new Map(project.models.map((row) => [row.model, row.costUSD]));
  if (only)
    return [{ ...only, costUSD: costs.get(only.key) ?? 0 }].filter(
      (p) => p.costUSD > 0,
    );
  const parts = top
    .map(({ key, label }) => ({ key, label, costUSD: costs.get(key) ?? 0 }))
    .filter((part) => part.costUSD > 0);
  const shown = new Set(top.map((m) => m.key));
  const folded = project.models.filter(
    (row) => row.costUSD > 0 && !shown.has(row.model),
  );
  if (folded.length === 1)
    parts.push({
      key: folded[0].model,
      label: modelLabel(folded[0].model),
      costUSD: folded[0].costUSD,
    });
  else if (folded.length)
    parts.push({
      key: "other",
      label: folded.length + " more",
      costUSD: totalCost(folded),
    });
  return parts;
}

export function projectBars(all, matches, { model, relative, limit }) {
  const totals = modelTotals(all);
  const only = totals.find((m) => m.key === model) ?? null;
  const models = totals.slice(0, TOP_MODELS);
  const spend = only ? only.costUSD : totalCost(all);
  const ranked = matches
    .map((project) => {
      const parts = projectParts(project, models, only);
      return {
        project,
        parts,
        costUSD: only ? totalCost(parts) : project.costUSD,
      };
    })
    .filter((row) => !only || row.costUSD > 0)
    .sort(byCost);
  const peak = ranked[0]?.costUSD ?? 0;
  const rows = ranked.slice(0, limit).map(({ project, parts, costUSD }) => ({
    path: project.path,
    name: project.name,
    costUSD,
    share: ratio(costUSD, spend),
    parts: parts.map((part) => ({
      ...part,
      width: ratio(part.costUSD, relative ? project.costUSD : peak) * 100,
    })),
  }));
  const hidden = ranked.slice(limit);
  return {
    model: only,
    models,
    rest: totals.slice(TOP_MODELS),
    rows,
    hidden: hidden.length
      ? { count: hidden.length, costUSD: totalCost(hidden) }
      : null,
  };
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
    figure: formatPercent(share * 100),
    caption:
      "of all spend went to " +
      leader.name +
      ", the " +
      (projects.length === 1
        ? "only project."
        : "largest of " + projects.length.toLocaleString() + " projects."),
  };
}

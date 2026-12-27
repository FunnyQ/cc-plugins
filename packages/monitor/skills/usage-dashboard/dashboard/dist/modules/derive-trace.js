import { modelLabel } from "./format.js";

export const DIMENSIONS = ["project", "model", "machine"];

export function projectKey(path) {
  return (path ?? "").replace(/^\/(home|Users)\/[^/]+/, "~");
}

export function traceEntries(ledger, nameOf) {
  return ledger.map((row) => {
    const usage = Object.entries(row.usageByModel ?? {});
    const parts = usage.length
      ? usage.map(([model, { costUSD }]) => ({ model, cost: costUSD ?? 0 }))
      : [{ model: row.model, cost: row.costUSD ?? 0 }];
    const project = projectKey(row.projectPath);
    const machine = (row.hosts ?? []).map(nameOf).join(" + ") || "Unknown";
    const labels = parts.map(({ model }) => modelLabel(model, row.provider));
    return {
      row,
      parts,
      project,
      machine,
      text: [row.projectName, project, row.id, machine, ...labels]
        .join("\n")
        .toLowerCase(),
    };
  });
}

function partsFor(entry, filters) {
  if (filters.project !== null && entry.project !== filters.project)
    return null;
  if (filters.machine !== null && entry.machine !== filters.machine)
    return null;
  if (filters.query && !entry.text.includes(filters.query.toLowerCase()))
    return null;
  const parts = entry.parts.filter(
    ({ model }) => filters.model === null || model === filters.model,
  );
  return parts.length ? parts : null;
}

const labelOf = {
  project: (entry) => entry.row.projectName || entry.project,
  machine: (entry) => entry.machine,
  model: (_, key) => modelLabel(key),
};

export function facet(entries, dimension, filters) {
  const open = { ...filters, [dimension]: null };
  const groups = new Map();
  const groupFor = (key, entry) => {
    if (!groups.has(key))
      groups.set(key, {
        key,
        label: labelOf[dimension](entry, key),
        cost: 0,
        total: 0,
        count: 0,
      });
    return groups.get(key);
  };
  for (const entry of entries) {
    const matched = partsFor(entry, open);
    const seen = new Set();
    for (const part of entry.parts) {
      const key = dimension === "model" ? part.model : entry[dimension];
      const group = groupFor(key, entry);
      group.total += part.cost;
      if (!matched?.includes(part)) continue;
      group.cost += part.cost;
      if (!seen.has(key)) group.count++;
      seen.add(key);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.cost - a.cost || b.count - a.count || b.total - a.total,
  );
}

export function select(entries, filters) {
  const rows = [];
  let cost = 0;
  for (const entry of entries) {
    const parts = partsFor(entry, filters);
    if (!parts) continue;
    rows.push(entry.row);
    for (const part of parts) cost += part.cost;
  }
  return { rows, cost };
}

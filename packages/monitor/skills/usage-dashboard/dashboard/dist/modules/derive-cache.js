const kinds = [
  ["cacheRead", "Cache read"],
  ["cacheCreation", "Cache write"],
  ["input", "Input"],
  ["output", "Output"],
];

function finite(value) {
  return Number.isFinite(value) ? value : 0;
}

export function sumUsage(rows) {
  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
  };
  const fields = Object.keys(totals);
  for (const row of rows) {
    const models = row.usageByModel ? Object.values(row.usageByModel) : [row];
    for (const model of models) {
      for (const field of fields)
        totals[field] = finite(totals[field] + finite(model[field]));
    }
  }
  return totals;
}

function denominator(usage) {
  return finite(usage.inputTokens) + finite(usage.cacheReadTokens);
}

export function hitRate(usage) {
  return finite(finite(usage.cacheReadTokens) / denominator(usage));
}

export function hitRateSeries(rows, timeOf) {
  return rows.map((row) => {
    const usage = sumUsage([row]);
    return {
      tMs: finite(timeOf(row)),
      rate: denominator(usage) ? hitRate(usage) : null,
      inputTokens: usage.inputTokens,
      cacheReadTokens: usage.cacheReadTokens,
    };
  });
}

export function savings(byModel) {
  const rows = [];
  let totalUSD = 0;
  for (const usage of byModel) {
    const cacheReadTokens = finite(usage.cacheReadTokens);
    if (!cacheReadTokens) continue;
    const savedUSD = finite(usage.cacheSavingsUSD);
    totalUSD = finite(totalUSD + savedUSD);
    rows.push({ model: usage.model, savedUSD, cacheReadTokens, hitRate: hitRate(usage) });
  }
  rows.sort((a, b) => b.savedUSD - a.savedUSD || b.cacheReadTokens - a.cacheReadTokens);
  return { totalUSD, rows };
}

export function composition(usage) {
  const parts = kinds.map(([key, label]) => ({
    key, label, tokens: finite(usage[key + "Tokens"]),
  }));
  const total = parts.reduce((sum, part) => sum + part.tokens, 0);
  return parts.map((part) => ({ ...part, share: finite(part.tokens / total) }));
}

export function headline(usage, amount, formatFigure) {
  if (!denominator(usage)) return { figure: "", caption: "" };
  const figure = formatFigure(hitRate(usage) * 100, "percent");
  return { figure, caption: `${figure} of input came from cache, saving ${amount}.` };
}

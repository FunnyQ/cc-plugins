import { modelFamily } from "./format.js";

const RECENT_DAYS = 30;

// Mid, both ends, then every remaining midpoint, so early ranks sit far apart and none repeats.
function shade(rank) {
  if (rank < 3) return [50, 0, 100][rank];
  const n = rank - 1;
  const steps = 2 ** (Math.floor(Math.log2(n)) + 1);
  return (2 * n - steps + 1) / steps * 100;
}

export function modelColors(stats) {
  const recent = new Map();
  for (const row of (stats?.daily ?? []).slice(-RECENT_DAYS)) {
    for (const [model, usage] of Object.entries(row.usageByModel ?? {})) {
      recent.set(model, (recent.get(model) ?? 0) + (usage.costUSD ?? 0));
    }
  }
  const cost = row => recent.get(row.model) ?? 0;
  const ranked = [...(stats?.byModel ?? [])]
    .sort((a, b) => cost(b) - cost(a) || (b.costUSD ?? 0) - (a.costUSD ?? 0));
  const used = { claude: 0, openai: 0, open: 0 };
  return new Map(ranked.map(({ model }) => {
    const family = modelFamily(model);
    return [model, "color-mix(in oklch, var(--m-" + family + "-b) " + shade(used[family]++) +
      "%, var(--m-" + family + "-a))"];
  }));
}

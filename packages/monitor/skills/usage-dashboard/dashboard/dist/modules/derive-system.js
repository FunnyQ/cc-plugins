const MINUTE_MS = 60_000;
const STALE_AFTER_MS = 15 * MINUTE_MS;
const ERROR_LIMIT = 40;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

export function isHostStale(host, nowMs) {
  if (host.local || host.id?.startsWith("unattributed:")) return false;
  return host.lastSuccessMs === null || nowMs - host.lastSuccessMs > STALE_AFTER_MS;
}

export function hostSyncLabel(host, nowMs) {
  if (host.local) return "This machine";
  if (host.error) {
    const chars = Array.from(host.error);
    return chars.length > ERROR_LIMIT
      ? chars.slice(0, ERROR_LIMIT - 1).join("") + "…"
      : host.error;
  }
  if (host.lastSuccessMs === null) return "Never synced";
  const minutes = Math.max(0, Math.floor((nowMs - host.lastSuccessMs) / MINUTE_MS));
  if (minutes < 1) return "Synced just now";
  if (minutes < MINUTES_PER_HOUR) return `Synced ${minutes} min ago`;
  if (minutes < MINUTES_PER_DAY)
    return `Synced ${Math.floor(minutes / MINUTES_PER_HOUR)} h ago`;
  return `Synced ${Math.floor(minutes / MINUTES_PER_DAY)} d ago`;
}

export function hostTitle(host, nowMs) {
  return host.error || hostSyncLabel(host, nowMs);
}

export function hostState(host, nowMs) {
  if (!host.local && host.error) return "error";
  return isHostStale(host, nowMs) ? "stale" : "ok";
}

const statuses = new Set(["ok", "missing", "empty", "unreadable"]);

export function healthStatus(source) {
  return statuses.has(source.status) ? source.status : "unknown";
}

const countLabels = [
  ["claudeTranscriptFiles", "Claude transcripts"],
  ["codexSessionFiles", "Codex session files"],
  ["codexThreadRows", "Codex thread rows"],
  ["openCodeSessionFiles", "OpenCode sessions"],
  ["openCodeMessageFiles", "OpenCode messages"],
  ["openCodeSessionRows", "OpenCode DB sessions"],
  ["openCodeMessageRows", "OpenCode DB messages"],
];

export function healthCounts(counts) {
  return countLabels.map(([key, label]) => ({ label, value: counts?.[key] ?? 0 }));
}

export function pricingBasis(pricingMeta) {
  if (!pricingMeta) {
    return {
      label: "estimate basis unavailable",
      state: "priced",
      rows: [],
      fallbackModels: [],
      warning: null,
    };
  }
  const { openRouter, userOverride, models } = pricingMeta;
  const basis = openRouter.used ? "live + defaults" : "defaults only";
  return {
    label: basis + (userOverride.loaded ? " + override" : ""),
    state: models.fallback > 0 ? "fallback" : "priced",
    rows: [
      { label: "OpenRouter", value: openRouter.used ? "used" : "defaults" },
      { label: "Override", value: userOverride.loaded ? "loaded" : "none" },
      { label: "Default pricing", value: `${models.default} models` },
      { label: "Fallback pricing", value: `${models.fallback} models` },
    ],
    fallbackModels: models.fallbackModels,
    warning: userOverride.error ? `Override warning: ${userOverride.error}` : null,
  };
}

export function headline(hosts, dataHealth, nowMs) {
  if (dataHealth?.rollupSchemaNewer != null)
    return { figure: "!", caption: "Rollup database is newer than this build." };
  const count = hosts.filter((host) => hostState(host, nowMs) !== "ok").length;
  if (!count) return { figure: "OK", caption: "Every source answered." };
  return {
    figure: count > 9999 ? "999+" : String(count),
    caption: `${count} of ${hosts.length} hosts need a look.`,
  };
}

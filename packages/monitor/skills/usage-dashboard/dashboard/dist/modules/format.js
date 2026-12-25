export const tokenFields = [
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheCreationTokens",
  "reasoningTokens",
];

export const tokenTotal = (usage) =>
  tokenFields.reduce((sum, key) => sum + (usage[key] ?? 0), 0);

export function formatUSD(n) {
  if (n == null || n === 0) return "$0";
  if (n >= 1000)
    return "$" + n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  return "$" + n.toFixed(n >= 10 ? 1 : 2);
}

export function formatTokens(n) {
  if (n == null) return "0";
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
}

export function formatPercent(n) {
  return Number.isFinite(n) ? n.toFixed(n >= 10 ? 0 : 1) + "%" : "n/a";
}

export function clampPercent(n) {
  return Math.min(100, Math.max(0, Number(n) || 0));
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return "n/a";
  const minutes = Math.max(0, Math.floor(ms / 60000));
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return Math.floor(hours / 24) + "d " + (hours % 24) + "h";
  if (hours) return hours + "h " + (minutes % 60) + "m";
  return minutes + "m";
}

export function formatDate(date) {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  date = new Date(date);
  if (!Number.isFinite(date.getTime())) return "n/a";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

export function formatDateTime(ms) {
  return ms == null ? "n/a" : new Date(ms).toLocaleString();
}

export function formatAgo(ms, now) {
  const seconds = Math.max(
    0,
    Math.round((now - new Date(ms).getTime()) / 1000),
  );
  if (seconds < 60) return seconds + "s ago";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + "m ago";
  return Math.round(minutes / 60) + "h ago";
}

export function providerOf(key) {
  return /^(claude|codex|opencode):/.exec(key)?.[1] ?? "claude";
}

export function providerLabel(key) {
  const labels = {
    all: "All",
    claude: "Claude",
    codex: "Codex",
    opencode: "OpenCode",
  };
  return Object.hasOwn(labels, key) ? labels[key] : key;
}

export function modelFamily(key) {
  const name = key.replace(/^(claude|codex|opencode):/, "");
  if (/(^|\/)claude-/.test(name)) return "claude";
  return /(^|\/)(gpt|codex|o\d)/.test(name) ? "openai" : "open";
}

export function modelLabel(key, provider = providerOf(key)) {
  const raw = key
    .replace(/^(claude|codex|opencode):/, "")
    .replace("anthropic/", "")
    .replace(/-\d{8}$/, "")
    .replace("claude-", "");
  return providerLabel(provider) + " · " + raw.split("/").at(-1);
}

export function isTempPath(path) {
  return /^(\/private)?\/(tmp|var\/folders)(\/|$)/.test(path);
}

export function formatFigure(n, kind) {
  if (!Number.isFinite(n)) return "?";
  const prefix = kind === "usd" ? "$" : "";
  const suffix = kind === "percent" ? "%" : "";
  for (const unit of ["", "K", "M", "B", "T"]) {
    if (Math.abs(Math.round(n)) < 1000) {
      const decimal = prefix + Number(n.toFixed(1)) + unit + suffix;
      if (unit && decimal.length <= 4) return decimal;
      const rounded = prefix + Math.round(n) + unit + suffix;
      if (rounded.length <= 4) return rounded;
    }
    n /= 1000;
  }
  return n < 0 ? "<-9T" : ">99T";
}

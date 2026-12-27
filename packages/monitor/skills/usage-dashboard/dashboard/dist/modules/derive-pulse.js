function noForecast(state) {
  return { state, ratePerMs: null, projectedPercentAtReset: null, crossesAtMs: null };
}

export function forecast({ usedPercent, resetAt, durationMs }, nowMs) {
  if (usedPercent === null) return noForecast("unavailable");
  const resetMs = Date.parse(resetAt);
  if (resetMs <= nowMs) return noForecast("expired");
  const startMs = resetMs - durationMs;
  const elapsedMs = nowMs - startMs;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return noForecast("percent-only");

  const ratePerMs = usedPercent / elapsedMs;
  const projectedPercentAtReset = ratePerMs * durationMs;
  if (!Number.isFinite(projectedPercentAtReset)) return noForecast("percent-only");
  const crossesAtMs = projectedPercentAtReset >= 100 ? startMs + 100 / ratePerMs : null;
  return { state: "forecast", ratePerMs, projectedPercentAtReset, crossesAtMs };
}

export function burnCurve({ window: limit, buckets }, nowMs) {
  if (forecast(limit, nowMs).state !== "forecast") return [];
  const startMs = Date.parse(limit.resetAt) - limit.durationMs;
  const points = [{ tMs: startMs, percent: 0 }];
  const end = { tMs: nowMs, percent: limit.usedPercent };
  const included = buckets.filter(b => b.tMs >= startMs && b.tMs <= nowMs);
  const total = included.reduce((sum, b) => sum + b.tokens, 0);
  if (!total || !Number.isFinite(total)) return [...points, end];

  let cumulative = 0;
  for (const { tMs, tokens } of included) {
    cumulative += tokens;
    if (tMs < nowMs) points.push({ tMs, percent: (cumulative / total) * limit.usedPercent });
  }
  points.push(end);
  return points;
}

export function windowView(entry, nowTick) {
  const f = forecast(entry.window, nowTick);
  if (f.state !== "forecast") return { state: f.state, forecast: f, curve: [] };
  if (!entry.stale) return { state: f.state, forecast: f, curve: burnCurve(entry, nowTick) };
  if (entry.capturedAt === null) {
    return { state: "percent-only", forecast: noForecast("percent-only"), curve: [] };
  }
  const capture = Date.parse(entry.capturedAt);
  return {
    state: "stale",
    forecast: { ...forecast(entry.window, capture), crossesAtMs: null },
    curve: burnCurve(entry, capture),
  };
}

const HOUR = 3600000;

export function burnRate(hourlyUsage, provider, nowMs) {
  const hours = new Map();
  for (const { timestampMs, tokensByModel } of hourlyUsage) {
    if (timestampMs <= nowMs - 7 * 24 * HOUR || timestampMs > nowMs) continue;
    let tokens = 0;
    for (const [model, count] of Object.entries(tokensByModel ?? {}))
      if (model.startsWith(provider + ":")) tokens += count;
    if (tokens) hours.set(timestampMs, tokens);
  }
  const current = new Date(nowMs).setMinutes(0, 0, 0);
  const passed = (nowMs - current) / HOUR;
  const tokensPerHour =
    (hours.get(current) ?? 0) + (hours.get(current - HOUR) ?? 0) * (1 - passed);
  const sorted = [...hours.values()].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return {
    tokensPerHour,
    level: typical ? Math.min(2, tokensPerHour / typical) : 0,
  };
}

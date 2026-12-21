import { formatFigure, formatPercent } from "./format.js";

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

export function defaultFront(views) {
  let best = -1;
  let highest = -Infinity;
  for (const [i, view] of views.entries()) {
    const projection = view.forecast.projectedPercentAtReset ?? -Infinity;
    if (best < 0 || projection > highest ||
        (projection === highest && (view.usedPercent ?? -Infinity) > (views[best].usedPercent ?? -Infinity))) {
      best = i;
      highest = projection;
    }
  }
  return best;
}

export function headline(views, frontIndex) {
  const view = views[frontIndex];
  if (!view) return { figure: "", caption: "" };
  const { state, label, usedPercent, forecast: f } = view;
  const figure = state === "forecast" || (state === "percent-only" && !view.stale)
    ? formatFigure(usedPercent, "percent") : "?";
  if (state === "forecast") {
    const caption =
      f.crossesAtMs !== null
        ? `${label} runs out at ${view.crossing}, before it resets.`
        : `${label} lands at ${formatPercent(f.projectedPercentAtReset)} by reset.`;
    return { figure, caption };
  }
  const caption = {
    "percent-only": "No reset time in the last reading.",
    expired: "Window has reset. Waiting for the next reading.",
    unavailable: "No usage figure in the last reading.",
    stale: `${label} · Stale · captured ${view.age}`,
  }[state];
  return { figure, caption };
}

export function niceTicks(min, max, count) {
  if (![min, max, count].every(Number.isFinite) || min > max || count < 1) return [];
  if (min === max) return [min];

  const raw = (max - min) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = pow * (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10);
  if (!Number.isFinite(step) || step === 0) return [];

  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);
  const places = Math.max(0, -Math.floor(Math.log10(step)));
  const ticks = [];
  for (let i = first; i <= last && Number.isSafeInteger(i); i++) {
    const value = i * step;
    if (Number.isFinite(value)) ticks.push(places <= 100 ? Number(value.toFixed(places)) : value);
  }
  return ticks;
}

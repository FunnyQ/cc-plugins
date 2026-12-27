// Sunrise at 06:00 and sunset at 18:00 all year; real times need the device's location.
export function daylight(date) {
  const hours = date.getHours() + date.getMinutes() / 60;
  const angle = ((hours - 6) / 12) * Math.PI;
  const height = Math.sin(angle);
  const rise = Math.min(1, Math.max(0, (height + 0.12) / 0.47));
  return {
    day: rise * rise * (3 - 2 * rise),
    glow: Math.exp(-((height / 0.28) ** 2)),
    dusk: hours >= 12 ? 1 : 0,
    sunX: -Math.cos(angle),
    sunY: height,
  };
}

const SUNRISE = 6;
const SUNSET = 18;

export function nextTurn(date) {
  const turn = new Date(date);
  const hour = date.getHours();
  if (hour < SUNRISE) turn.setHours(SUNRISE, 0, 0, 0);
  else if (hour < SUNSET) turn.setHours(SUNSET, 0, 0, 0);
  else turn.setHours(24 + SUNRISE, 0, 0, 0);
  return turn.getTime();
}

// index.html repeats this inline, because a module runs after the first paint.
export function themeAt(date, choice) {
  const [theme, until] = choice.split("@");
  if (date.getTime() < Number(until)) return theme;
  const hour = date.getHours();
  return hour >= SUNRISE && hour < SUNSET ? "day" : "night";
}

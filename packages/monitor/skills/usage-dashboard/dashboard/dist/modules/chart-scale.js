import { niceTicks } from "./chart-axis.js";

export function linear(domain, range) {
  const [min, max] = domain;
  const [start, end] = range;
  const scale = value => {
    const px = start + ((value - min) / (max - min)) * (end - start);
    return Number.isFinite(px) ? px : Number.isFinite(start) ? start : 0;
  };
  scale.invert = px => {
    const value = min + ((px - start) / (end - start)) * (max - min);
    return Number.isFinite(value) ? value : Number.isFinite(min) ? min : 0;
  };
  scale.ticks = count => niceTicks(min, max, count);
  return scale;
}

export function log10(domain, range, floor) {
  const min = Math.max(domain[0], floor);
  const max = domain[1];
  const project = linear([Math.log10(min), Math.log10(max)], range);
  const scale = value => project(Math.log10(min < max && value >= min ? value : min));
  scale.ticks = () => {
    const ticks = [];
    if (!(min > 0) || !Number.isFinite(max)) return ticks;
    for (let k = Math.ceil(Math.log10(min)); k <= Math.floor(Math.log10(max)); k++) {
      ticks.push(10 ** k);
    }
    return ticks;
  };
  return scale;
}

export function time(domainMs, range) {
  const [start, end] = domainMs;
  const project = linear(domainMs, range);
  const scale = ms => project(ms);
  scale.ticks = count => {
    if (![start, end, count].every(Number.isFinite) || count < 1 || start >= end) return [];
    const hour = 3_600_000;
    const ticks = [];
    if (end - start > 48 * hour) {
      const date = new Date(start);
      const y = date.getFullYear();
      const m = date.getMonth();
      for (let d = date.getDate(); ; d++) {
        const midnight = new Date(y, m, d);
        const ms = midnight.getTime();
        if (!Number.isFinite(ms) || ms > end) break;
        if (ms >= start && midnight.getHours() === 0 && midnight.getMinutes() === 0 && ms !== ticks.at(-1)) {
          ticks.push(ms);
        }
      }
    } else {
      let ms = start;
      while (ms <= end) {
        const date = new Date(ms);
        const elapsed = date.getMinutes() * 60_000 + date.getSeconds() * 1000 + date.getMilliseconds();
        if (elapsed === 0) ticks.push(ms);
        ms += hour - elapsed;
      }
    }
    const stride = Math.ceil(ticks.length / count);
    return ticks.filter((_, i) => i % stride === 0);
  };
  return scale;
}

export function band(keys, range, padding) {
  const [start, end] = range;
  const step = keys.length ? (end - start) / keys.length : 0;
  const scale = key => {
    const index = keys.indexOf(key);
    if (index < 0) return undefined;
    const x = start + index * step + (step * padding) / 2;
    return Number.isFinite(x) ? x : 0;
  };
  const width = step * (1 - padding);
  scale.bandwidth = Number.isFinite(width) ? width : 0;
  return scale;
}

export function quantize(level, steps) {
  if (!Number.isFinite(level) || level <= 0 || !Number.isFinite(steps)) return -1;
  return Math.min(steps - 1, Math.floor(level * steps));
}

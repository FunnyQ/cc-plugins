export function line(points) {
  let path = "";
  for (const { x, y } of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    path += `${path ? "L" : "M"}${Number(x.toFixed(2))},${Number(y.toFixed(2))}`;
  }
  return path;
}

export function area(points, baselineY) {
  const finite = points.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  if (!finite.length || !Number.isFinite(baselineY)) return "";
  finite.push({ x: finite.at(-1).x, y: baselineY }, { x: finite[0].x, y: baselineY });
  return line(finite) + "Z";
}

export function stack(rows, keys) {
  const layers = Object.fromEntries(keys.map(key => [key, []]));
  for (const row of rows) {
    let y0 = 0;
    for (const key of keys) {
      const value = row[key];
      const height = Number.isFinite(value) && value > 0 ? value : 0;
      const y1 = Math.min(Number.MAX_VALUE, y0 + height);
      layers[key].push({ y0, y1 });
      y0 = y1;
    }
  }
  return layers;
}

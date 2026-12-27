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

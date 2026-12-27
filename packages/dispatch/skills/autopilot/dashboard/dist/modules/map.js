import { compareTaskOrder } from "./format.js";

export const PLATE = { width: 188, height: 94 };
const GAP = { x: 22, wrap: 22, wave: 62 };

function reachable(start, next) {
  const seen = new Set();
  const stack = [...next(start)];
  while (stack.length) {
    const ref = stack.pop();
    if (seen.has(ref)) continue;
    seen.add(ref);
    stack.push(...next(ref));
  }
  return seen;
}

function linksOf(tasks) {
  const known = new Set(tasks.map(({ ref }) => ref));
  const parents = new Map(
    tasks.map(({ ref, dependsOn }) => [
      ref,
      (dependsOn ?? []).filter((dependency) => known.has(dependency)),
    ]),
  );
  const children = new Map(tasks.map(({ ref }) => [ref, []]));
  for (const [ref, dependencies] of parents)
    for (const dependency of dependencies) children.get(dependency).push(ref);
  return { parents, children };
}

export function lineage(tasks, ref) {
  const { parents, children } = linksOf(tasks);
  if (!parents.has(ref)) return new Set();
  return new Set([
    ref,
    ...reachable(ref, (at) => parents.get(at)),
    ...reachable(ref, (at) => children.get(at)),
  ]);
}

export function waitingOn(tasks, ref) {
  const { children } = linksOf(tasks);
  if (!children.has(ref)) return [];
  const states = new Map(tasks.map((task) => [task.ref, task.state]));
  return [...reachable(ref, (at) => children.get(at))].filter(
    (waiting) => states.get(waiting) !== "done",
  );
}

function depthsOf(tasks, parents) {
  const depths = new Map();
  let pending = tasks.map(({ ref }) => ref);
  while (pending.length) {
    const settled = pending.filter((ref) =>
      parents.get(ref).every((parent) => depths.has(parent)),
    );
    if (!settled.length) break;
    for (const ref of settled) {
      depths.set(
        ref,
        Math.max(-1, ...parents.get(ref).map((at) => depths.get(at))) + 1,
      );
    }
    pending = pending.filter((ref) => !depths.has(ref));
  }
  const last = Math.max(-1, ...depths.values()) + 1;
  for (const ref of pending) depths.set(ref, last);
  return { depths, cyclic: new Set(pending) };
}

function curve(from, to) {
  const x1 = from.x + PLATE.width / 2;
  const y1 = from.y + PLATE.height;
  const x2 = to.x + PLATE.width / 2;
  const y2 = to.y;
  const pull = Math.max(24, (y2 - y1) * 0.5);
  return `M ${x1} ${y1} C ${x1} ${y1 + pull} ${x2} ${y2 - pull} ${x2} ${y2}`;
}

export function layoutMap(tasks, available) {
  const ordered = [...tasks].sort(compareTaskOrder);
  const { parents } = linksOf(ordered);
  const { depths, cyclic } = depthsOf(ordered, parents);
  const step = PLATE.width + GAP.x;
  const perRow = Math.max(1, Math.floor((available + GAP.x) / step));
  const width = Math.max(available, PLATE.width);
  const places = new Map();
  let y = 0;

  const waves = Map.groupBy(ordered, ({ ref }) => depths.get(ref));
  for (const depth of [...waves.keys()].sort((a, b) => a - b)) {
    const pull = (ref) => {
      const above = parents.get(ref).flatMap((at) => places.get(at) ?? []);
      return above.length
        ? above.reduce((sum, { x }) => sum + x, 0) / above.length
        : width / 2;
    };
    const wave = waves
      .get(depth)
      .map((task) => ({ ref: task.ref, pull: pull(task.ref) }))
      .sort((a, b) => a.pull - b.pull);
    const rows = Math.ceil(wave.length / perRow);
    const perWrappedRow = Math.ceil(wave.length / rows);

    for (let row = 0; row < rows; row += 1) {
      const line = wave.slice(row * perWrappedRow, (row + 1) * perWrappedRow);
      const left = (width - (line.length * step - GAP.x)) / 2;
      line.forEach(({ ref }, index) =>
        places.set(ref, { x: Math.round(left + index * step), y }),
      );
      y += PLATE.height + (row === rows - 1 ? GAP.wave : GAP.wrap);
    }
  }

  const edges = [];
  for (const { ref } of ordered) {
    const direct = parents.get(ref);
    for (const from of direct) {
      const implied =
        !cyclic.has(ref) &&
        direct.some(
          (other) =>
            other !== from &&
            reachable(other, (at) => parents.get(at)).has(from),
        );
      if (implied) continue;
      edges.push({
        key: `${from}→${ref}`,
        from,
        to: ref,
        d: curve(places.get(from), places.get(ref)),
      });
    }
  }

  return { places, edges, cyclic, width, height: Math.max(0, y - GAP.wave) };
}

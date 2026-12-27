import { describe, expect, test } from "bun:test";
import { PLATE, layoutMap, lineage, waitingOn } from "./map.js";

const task = (ref, dependsOn = [], state = "blocked") => {
  const [bucket, nn] = ref.split("/");
  return { ref, bucket, nn, dependsOn, state };
};
const diamond = [
  task("a/01", [], "done"),
  task("b/01", ["a/01"]),
  task("b/02", ["a/01"]),
  task("c/01", ["b/01", "b/02", "a/01"]),
];

describe("layoutMap", () => {
  test("puts every dependency above its dependent", () => {
    const { places } = layoutMap(diamond, 800);
    for (const { ref, dependsOn } of diamond)
      for (const from of dependsOn)
        expect(places.get(from).y + PLATE.height).toBeLessThan(
          places.get(ref).y,
        );
  });

  test("wraps a wide wave inside the pane, and no two plates overlap", () => {
    const wide = Array.from({ length: 11 }, (_, index) =>
      task(`p/${String(index + 1).padStart(2, "0")}`),
    );
    const { places } = layoutMap(wide, 640);
    const spots = [...places.values()];
    for (const { x } of spots) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + PLATE.width).toBeLessThanOrEqual(640);
    }
    for (const [index, a] of spots.entries())
      for (const b of spots.slice(index + 1))
        expect(
          Math.abs(a.x - b.x) >= PLATE.width ||
            Math.abs(a.y - b.y) >= PLATE.height,
        ).toBe(true);
  });

  test("drops an edge another dependency already implies", () => {
    expect(layoutMap(diamond, 800).edges.map(({ key }) => key)).toEqual([
      "a/01→b/01",
      "a/01→b/02",
      "b/01→c/01",
      "b/02→c/01",
    ]);
  });

  test("places a cycle and names it instead of hanging", () => {
    const { places, cyclic } = layoutMap(
      [task("a/01", ["a/02"]), task("a/02", ["a/01"])],
      800,
    );
    expect(places.size).toBe(2);
    expect([...cyclic]).toEqual(["a/01", "a/02"]);
  });

  test("ignores a dependency on a task the tree does not hold", () => {
    expect(layoutMap([task("a/01", ["gone/09"])], 800).edges).toEqual([]);
  });

  test("survives an empty tree and a pane narrower than one plate", () => {
    expect(layoutMap([], 800).height).toBe(0);
    expect(layoutMap(diamond, 40).places.size).toBe(4);
  });
});

test("lineage reaches every ancestor and dependent, never a sibling", () => {
  expect([...lineage(diamond, "b/01")].sort()).toEqual([
    "a/01",
    "b/01",
    "c/01",
  ]);
  expect(lineage(diamond, "gone/09").size).toBe(0);
});

test("waitingOn counts unfinished dependents at any distance", () => {
  expect(waitingOn(diamond, "a/01").sort()).toEqual(["b/01", "b/02", "c/01"]);
});

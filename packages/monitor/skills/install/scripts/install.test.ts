import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { dashboardChecks } from "./install.ts";

const PLUGIN = resolve(import.meta.dir, "..", "..", "..");

test("every required check on a file the plugin ships passes in this checkout", () => {
  const bundled = dashboardChecks().filter(
    (c) => c.level === "required" && c.label.includes(PLUGIN),
  );
  expect(bundled.map((c) => c.label).length).toBeGreaterThan(0);
  expect(bundled.filter((c) => !c.ok).map((c) => c.label)).toEqual([]);
});

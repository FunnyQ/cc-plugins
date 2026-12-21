import { expect, test } from "bun:test";

const modulePath: string = "./dist/modules/format.js";
const {
  formatUSD, formatTokens, formatPercent, formatDuration, formatDate,
  formatDateTime, formatAgo, modelLabel, providerOf, providerLabel,
  isTempPath, clampPercent, formatFigure,
} = await import(modulePath);

test("money and token precision match the dashboard", () => {
  expect([null, 0, 1, 10, 1234].map(formatUSD)).toEqual([
    "$0", "$0", "$1.00", "$10.0", "$" + (1234).toLocaleString(),
  ]);
  expect([null, 0, 16, 1200, 3400000, 5600000000].map(formatTokens))
    .toEqual(["0", "0", "16", "1.2K", "3.40M", "5.60B"]);
});

test("only drawing percentages clamp", () => {
  expect(formatPercent(123)).toBe("123%");
  expect(formatPercent(null)).toBe("n/a");
  expect([-2, 0, 3.5, 101, NaN].map(clampPercent)).toEqual([0, 0, 3.5, 100, 0]);
});

test("local dates and injected relative time", () => {
  const date = new Date(2026, 1, 4, 8);
  expect(formatDate(date)).toBe("2026-02-04");
  expect(formatDateTime(+date)).toBe(date.toLocaleString());
  expect(formatAgo(1000, 0)).toBe("0s ago");
  expect(formatAgo(0, 120000)).toBe("2m ago");
  expect(formatAgo(0, 3600000)).toBe("1h ago");
  expect([null, 0, 3660000, 90000000].map(formatDuration))
    .toEqual(["n/a", "0m", "1h 1m", "1d 1h"]);
});

test("model namespaces, short labels and temporary path boundaries", () => {
  expect(providerOf("claude:claude-opus-4-7")).toBe("claude");
  expect(providerOf("codex:gpt")).toBe("codex");
  expect(providerOf("legacy")).toBe("claude");
  expect(modelLabel("claude:anthropic/claude-opus-20250101")).toBe("Claude · opus");
  expect(modelLabel("opencode:vendor/model")).toBe("OpenCode · model");
  expect(["all", "codex", "other"].map(providerLabel)).toEqual(["All", "Codex", "other"]);
  for (const path of ["/tmp", "/private/tmp/x", "/var/folders/x", "/private/var/folders"])
    expect(isTempPath(path)).toBe(true);
  for (const path of ["", "/tmpfoo", "/home/tmp", "/var/foldersX"])
    expect(isTempPath(path)).toBe(false);
});

test("board figures fit four characters including currency", () => {
  expect(formatFigure(87, "usd")).toBe("$87");
  expect(formatFigure(1200, "usd")).toBe("$1K");
  expect(formatFigure(64, "percent")).toBe("64%");
  expect(formatFigure(101, "count")).toBe("101");
  expect(formatFigure(1200, "count")).toBe("1.2K");
  for (const kind of ["usd", "percent", "count"]) {
    for (const n of [NaN, Infinity, -Infinity]) expect(formatFigure(n, kind)).toBe("?");
    for (const n of [0, -12, 999.99, -1234, 999999, 1e9, 1e15, Number.MAX_VALUE])
      expect(formatFigure(n, kind).length).toBeLessThanOrEqual(4);
  }
});

test("a mixed-model session takes its provider from the row", () => {
  expect(modelLabel("mixed", "opencode")).toBe("OpenCode · mixed");
  expect(modelLabel("codex:gpt-5")).toBe("Codex · gpt-5");
});

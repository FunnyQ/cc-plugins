import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  clock,
  elapsedByTask,
  failedRowKeys,
  foldLog,
  headline,
  isInFlight,
  outcomeOf,
  rememberRationales,
  roleOf,
  runElapsed,
  shownState,
  splitMessage,
} from "./fleet.js";

describe("isInFlight", () => {
  test("returns true only for an in-flight row", () => {
    expect(isInFlight({ status: "in-flight" })).toBe(true);
    expect(isInFlight({ status: "finished" })).toBe(false);
    expect(isInFlight({ status: "abandoned" })).toBe(false);
  });
});

describe("rememberRationales", () => {
  const scoreFor = () => ({
    task: "core/01",
    attempt: 1,
    ts: "2026-01-01T00:00:00.000Z",
    breakdown: [{ name: "Correctness", score: 5, weight: 3 }],
  });

  test("restores a rationale sent in an earlier frame onto later rows", () => {
    rememberRationales({
      rows: [{ key: "a", score: scoreFor() }],
      rationales: { "core/01|1|2026-01-01T00:00:00.000Z": "Earlier prose." },
    });
    const later = { rows: [{ key: "a", score: scoreFor() }] };

    rememberRationales(later);

    expect(later.rows[0].score.rationale).toBe("Earlier prose.");
  });

  test("leaves a row without a score untouched", () => {
    const payload = { rows: [{ key: "b" }] };
    expect(() => rememberRationales(payload)).not.toThrow();
    expect(payload.rows[0]).toEqual({ key: "b" });
  });

  test("keys a rationale exactly as scripts/events-api.ts does", () => {
    const keyTemplate = (path) =>
      readFileSync(new URL(path, import.meta.url), "utf-8").match(
        /function rationaleKey\([^)]*\)\s*\{\s*return (`[^`]*`)/,
      )?.[1];

    expect(keyTemplate("./fleet.js")).toBeDefined();
    expect(keyTemplate("./fleet.js")).toBe(
      keyTemplate("../../../scripts/events-api.ts"),
    );
  });
});

describe("runElapsed", () => {
  const t0 = Date.parse("2026-08-01T12:00:00.000Z");
  const at = (offsetMs) => new Date(t0 + offsetMs).toISOString();

  test("returns null when no row has started", () => {
    expect(runElapsed([], t0)).toBeNull();
    expect(runElapsed([{ key: "a", status: "finished" }], t0)).toBeNull();
  });

  test("ticks against the clock while any row is in flight", () => {
    const rows = [
      { key: "a", status: "finished", startedAt: at(0), elapsedMs: 5_000 },
      { key: "b", status: "in-flight", startedAt: at(4_000) },
    ];

    expect(runElapsed(rows, t0 + 30_000)).toEqual({ ms: 30_000, live: true });
  });

  test("freezes at the last finish once nothing is in flight", () => {
    const rows = [
      { key: "a", status: "finished", startedAt: at(0), elapsedMs: 5_000 },
      { key: "b", status: "finished", startedAt: at(4_000), elapsedMs: 6_000 },
    ];

    expect(runElapsed(rows, t0 + 90_000)).toEqual({ ms: 10_000, live: false });
  });

  test("freezes when the only unfinished row was abandoned", () => {
    // Before rows could be abandoned, a dead agent's row stayed in-flight and
    // the run timer ticked forever on a run that had already stopped.
    const rows = [
      { key: "a", status: "finished", startedAt: at(0), elapsedMs: 5_000 },
      { key: "b", status: "abandoned", startedAt: at(4_000) },
    ];

    expect(runElapsed(rows, t0 + 90_000)).toEqual({ ms: 5_000, live: false });
  });

  test("measures from the earliest start, whatever order rows arrive in", () => {
    const rows = [
      { key: "b", status: "in-flight", startedAt: at(9_000) },
      { key: "a", status: "in-flight", startedAt: at(1_000) },
    ];

    expect(runElapsed(rows, t0 + 11_000).ms).toBe(10_000);
  });
});

describe("elapsedByTask", () => {
  const t0 = Date.parse("2026-08-01T12:00:00.000Z");
  const at = (offsetMs) => new Date(t0 + offsetMs).toISOString();

  test("counts concurrent agents of one task once, not once each", () => {
    const rows = ["a", "b", "c", "d", "e"].map((key) => ({
      key,
      ref: "review/01",
      status: "finished",
      startedAt: at(0),
      elapsedMs: 60_000,
    }));

    expect(elapsedByTask(rows, t0 + 90_000)["review/01"].ms).toBe(60_000);
  });

  test("keeps each task on its own clock", () => {
    const rows = [
      {
        key: "a",
        ref: "ui/01",
        status: "finished",
        startedAt: at(0),
        elapsedMs: 5_000,
      },
      {
        key: "b",
        ref: "ui/02",
        status: "finished",
        startedAt: at(20_000),
        elapsedMs: 7_000,
      },
    ];
    const elapsed = elapsedByTask(rows, t0 + 90_000);

    expect(elapsed["ui/01"].ms).toBe(5_000);
    expect(elapsed["ui/02"].ms).toBe(7_000);
  });

  test("a running task stays live and reports the start to tick from", () => {
    const rows = [
      {
        key: "a",
        ref: "ui/01",
        status: "finished",
        startedAt: at(0),
        elapsedMs: 5_000,
      },
      { key: "b", ref: "ui/01", status: "in-flight", startedAt: at(6_000) },
    ];
    const elapsed = elapsedByTask(rows, t0 + 30_000)["ui/01"];

    expect(elapsed).toEqual({ ms: 30_000, live: true, startMs: t0 });
  });

  test("skips a row with no ref or no start", () => {
    const rows = [
      { key: "a", status: "in-flight", startedAt: at(0) },
      { key: "b", ref: "ui/01", status: "finished" },
    ];

    expect(elapsedByTask(rows, t0 + 30_000)).toEqual({});
  });
});

test("clock drops seconds once a run passes an hour", () => {
  expect([0, 42_900, 252_000, 9_660_000].map(clock)).toEqual([
    "0s",
    "42s",
    "4m 12s",
    "2h 41m",
  ]);
});

describe("outcomeOf", () => {
  test.each([
    [{ status: "in-flight", outcome: "failed" }, "flying"],
    [{ status: "abandoned" }, "lost"],
    [
      { status: "finished", role: "judge", score: { hardFailed: true } },
      "failed",
    ],
    [{ status: "finished", role: "verify", outcome: "passed" }, "passed"],
    [
      { status: "finished", role: "dev", score: { hardFailed: true } },
      "finished",
    ],
  ])("%p reads %s", (row, expected) => {
    expect(outcomeOf(row)).toBe(expected);
  });
});

describe("declared failures", () => {
  test("a declared failure reads as failed, a malformed task stays invalid", () => {
    expect(shownState({ state: "invalid", invalidRule: "failed" })).toBe(
      "failed",
    );
    expect(shownState({ state: "invalid", invalidRule: "status" })).toBe(
      "invalid",
    );
    expect(shownState({ state: "done", invalidRule: null })).toBe("done");
  });

  test("marks only the latest finished agent of a failed task", () => {
    const row = (key, ref, startedAt, status = "finished") => ({
      key,
      ref,
      startedAt,
      status,
    });
    const tasks = [
      { ref: "a/01", state: "failed" },
      { ref: "b/01", state: "done" },
      { ref: "c/01", state: "failed" },
    ];
    const rows = [
      row("a3", "a/01", "2026-01-01T00:03:00Z", "in-flight"),
      row("a2", "a/01", "2026-01-01T00:02:00Z"),
      row("a1", "a/01", "2026-01-01T00:01:00Z"),
      row("note", "a/01", undefined),
      row("b1", "b/01", "2026-01-01T00:01:00Z"),
    ];
    expect([...failedRowKeys(tasks, rows)]).toEqual(["a2"]);
  });
});

test("roleOf falls back to the role the log recorded", () => {
  expect(roleOf({ role: "dev", identity: "a/01|dev|1" })).toBe("dev");
  expect(roleOf({ role: "unknown", identity: "a/01|debrief|-" })).toBe(
    "debrief",
  );
});

test("splitMessage lifts a leading verdict and leaves other prose alone", () => {
  expect(splitMessage("PASS — all clean")).toEqual({
    verdict: "PASS",
    body: "all clean",
  });
  expect(splitMessage("Passed the baton")).toEqual({
    verdict: "",
    body: "Passed the baton",
  });
  expect(splitMessage(undefined).body).toBe("");
});

test("foldLog folds neighbouring notes that never started, never two agents", () => {
  const note = (key) => ({ key, identity: "a/01|debrief|-" });
  const agent = (key) => ({ key, identity: "a/01|dev|1", startedAt: "t" });
  const rows = [note("n1"), note("n2"), agent("d1"), agent("d2"), note("n3")];
  expect(foldLog(rows).map(({ key, more }) => [key, more.length])).toEqual([
    ["n1", 1],
    ["d1", 0],
    ["d2", 0],
    ["n3", 0],
  ]);
});

describe("headline", () => {
  const task = (ref, state, dependsOn = []) => ({ ref, state, dependsOn });

  test("names the unfinished task that holds up the most work", () => {
    expect(
      headline([
        task("a/01", "in-progress"),
        task("a/02", "in-progress"),
        task("b/01", "blocked", ["a/02"]),
        task("b/02", "blocked", ["b/01"]),
      ]),
    ).toEqual({
      text: "2 tasks in flight.",
      hold: "a/02",
      waiting: "holds up 2 tasks.",
    });
  });

  test("reports a finished run, a stalled one and an empty one", () => {
    expect(headline([task("a/01", "done")], "2m 0s").text).toBe(
      "All 1 task landed in 2m 0s.",
    );
    expect(headline([task("a/01", "ready")]).text).toBe(
      "Nothing in flight, 1 ready to start.",
    );
    expect(headline([]).text).toBe("No tasks in this plan yet.");
  });
});

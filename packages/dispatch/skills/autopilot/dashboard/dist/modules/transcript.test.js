import { describe, expect, test } from "bun:test";
import {
  reportFields,
  searchChapters,
  splitLead,
  tally,
} from "./transcript.js";

const step = (tool, title = "", result = "") => ({
  tool,
  title,
  input: "",
  result,
});

describe("splitLead", () => {
  test("lifts the first sentence and keeps the rest", () => {
    expect(splitLead("The gate passes. Next I score it.")).toEqual({
      first: "The gate passes.",
      rest: "Next I score it.",
    });
  });

  test("does not end a sentence inside a file name", () => {
    expect(splitLead("I read store.js and format.js. Then tests.").first).toBe(
      "I read store.js and format.js.",
    );
  });

  test("ends a Chinese sentence without a space after it", () => {
    expect(splitLead("我先讀完任務檔案再動手。接著跑測試。").first).toBe(
      "我先讀完任務檔案再動手。",
    );
  });

  test("falls back to the first line when no sentence ends", () => {
    expect(splitLead("11 findings\n\nAll written")).toEqual({
      first: "11 findings",
      rest: "All written",
    });
  });
});

test("tally ranks tools by use", () => {
  expect(tally([step("Read"), step("Bash"), step("Bash")])).toBe(
    "2 Bash, 1 Read",
  );
});

describe("searchChapters", () => {
  const chapters = [
    { id: "c0", lead: "Read the task", steps: [step("Read", "store.js")] },
    {
      id: "c1",
      lead: "Run tests",
      steps: [step("Bash", "bun test", "5 fail"), step("Bash", "tsc")],
    },
  ];

  test("keeps a matching chapter whole and narrows another to its matching steps", () => {
    expect(searchChapters(chapters, "tests")).toEqual([chapters[1]]);
    expect(searchChapters(chapters, "5 FAIL")[0].steps).toEqual([
      chapters[1].steps[0],
    ]);
  });

  test("returns everything for a blank query and nothing for a miss", () => {
    expect(searchChapters(chapters, "  ")).toBe(chapters);
    expect(searchChapters(chapters, "zebra")).toEqual([]);
  });
});

test("reportFields drops empty fields but keeps a failed verdict", () => {
  const fields = reportFields({
    passed: false,
    planDefect: "",
    parked: false,
    failures: ["golden not recorded"],
    finish: { status: "done" },
  });
  expect(fields.map(({ label, items }) => [label, items])).toEqual([
    ["Passed", ["No"]],
    ["Failures", ["golden not recorded"]],
    ["Finish", ['{\n  "status": "done"\n}']],
  ]);
});

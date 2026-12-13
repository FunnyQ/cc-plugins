import { expect, test } from "bun:test";
import { actionable, promptBody } from "./reviewer.ts";

const agentFile = await Bun.file(
  `${import.meta.dir}/../agents/comments-reaper.md`,
).text();

test("the prompt is the agent file without its frontmatter", () => {
  const body = promptBody(agentFile);
  expect(body).toStartWith("You review");
  expect(body).not.toContain("tools:");
});

test("the reviewer is told to skip a + line that is not a comment", () => {
  expect(promptBody(agentFile)).toContain("not a comment");
});

test("only DELETE and MUST KILL verdict lines are actionable", () => {
  expect(
    actionable(
      [
        "app.ts:2 KEEP — vendor quirk",
        "app.ts:3 DELETE — restates `total`",
        "src/a b.ts:9-12 MUST KILL parse test — pins the order",
        "CLEAN",
      ].join("\n"),
    ),
  ).toEqual([
    "app.ts:3 DELETE — restates `total`",
    "src/a b.ts:9-12 MUST KILL parse test — pins the order",
  ]);
});

test("a KEEP whose reason names another line's DELETE stays a KEEP", () => {
  expect(
    actionable("app.ts:2 KEEP — unlike app.ts:4 DELETE, it says why"),
  ).toEqual([]);
});

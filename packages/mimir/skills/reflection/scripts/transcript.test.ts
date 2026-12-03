import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "mimir-transcript-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const script = join(import.meta.dir, "transcript.ts");

const run = (lines: unknown[]) => {
  const path = join(dir, `${crypto.randomUUID()}.jsonl`);
  writeFileSync(path, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  const p = Bun.spawnSync(["bun", script, path]);
  return {
    code: p.exitCode,
    out: p.stdout.toString(),
    err: p.stderr.toString(),
  };
};

test("labels the human and the agent", () => {
  const r = run([
    { message: { role: "user", content: "fix it" } },
    {
      message: { role: "assistant", content: [{ type: "text", text: "done" }] },
    },
  ]);
  expect(r.code).toBe(0);
  expect(r.out).toContain("[human] fix it");
  expect(r.out).toContain("[agent] done");
});

test("keeps an error result whose tool call is missing", () => {
  const r = run([
    { message: { role: "user", content: "go" } },
    {
      message: {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "x",
            is_error: true,
            content: "boom",
          },
        ],
      },
    },
  ]);
  expect(r.code).toBe(0);
  expect(r.out).toContain("boom");
});

test("fails on a file with no Claude Code messages, such as a Codex rollout", () => {
  const r = run([
    { type: "response_item", payload: { role: "user", content: "hi" } },
  ]);
  expect(r.code).not.toBe(0);
  expect(r.err).toContain("Claude Code");
});

test("appends each subagent's errors and final report", () => {
  const id = crypto.randomUUID();
  const main = join(dir, `${id}.jsonl`);
  writeFileSync(
    main,
    JSON.stringify({ message: { role: "user", content: "review it" } }) + "\n",
  );
  const sub = join(dir, id, "subagents", "workflows", "wf_1");
  mkdirSync(sub, { recursive: true });
  writeFileSync(
    join(sub, "agent-x.meta.json"),
    JSON.stringify({
      agentType: "general-purpose",
      description: "Review migration",
    }),
  );
  writeFileSync(
    join(sub, "agent-x.jsonl"),
    [
      {
        isSidechain: true,
        message: { role: "user", content: "the long task prompt" },
      },
      {
        isSidechain: true,
        message: {
          role: "assistant",
          content: [
            {
              type: "tool_use",
              id: "t1",
              name: "Bash",
              input: { command: "ls /nope" },
            },
          ],
        },
      },
      {
        isSidechain: true,
        message: {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "t1",
              is_error: true,
              content: "No such file",
            },
          ],
        },
      },
      {
        isSidechain: true,
        message: {
          role: "assistant",
          content: [{ type: "text", text: "thinking aloud" }],
        },
      },
      {
        isSidechain: true,
        message: {
          role: "assistant",
          content: [
            {
              type: "tool_use",
              id: "t2",
              name: "SubagentHandback",
              input: { message: "found 3 bugs" },
            },
          ],
        },
      },
    ]
      .map((l) => JSON.stringify(l))
      .join("\n") + "\n",
  );
  const p = Bun.spawnSync(["bun", script, main]);
  const out = p.stdout.toString();
  expect(p.exitCode).toBe(0);
  expect(out).toContain("[subagent general-purpose: Review migration]");
  expect(out).toContain("No such file");
  expect(out).toContain("[subagent report] found 3 bugs");
  expect(out).not.toContain("the long task prompt");
  expect(out).not.toContain("thinking aloud");
});

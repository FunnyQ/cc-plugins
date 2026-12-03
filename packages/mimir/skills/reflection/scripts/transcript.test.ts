import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

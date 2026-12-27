import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BODY_LIMIT,
  createTranscriptReader,
  isLocalHost,
  parseTranscript,
  stepBody,
} from "./transcript";

const at = "2026-12-21T08:00:00.000Z";
const user = (content: unknown) => ({
  type: "user",
  timestamp: at,
  message: { role: "user", content },
});
const assistant = (...content: unknown[]) => ({
  type: "assistant",
  timestamp: at,
  message: { role: "assistant", content },
});
const jsonl = (...lines: unknown[]) =>
  lines.map((line) => JSON.stringify(line)).join("\n");

describe("parseTranscript", () => {
  test("opens with the brief, then folds each tool call under the thought before it", () => {
    const { brief, chapters } = parseTranscript(
      jsonl(
        user("Build the store"),
        assistant({ type: "thinking", thinking: "Read the task first." }),
        assistant({
          type: "tool_use",
          id: "t1",
          name: "Read",
          input: { file_path: "/repo/src/store.js" },
        }),
        user([{ type: "tool_result", tool_use_id: "t1", content: "body" }]),
        assistant({ type: "text", text: "Now test." }),
        assistant({
          type: "tool_use",
          id: "t2",
          name: "Bash",
          input: { command: "bun test\nexit 0" },
        }),
      ),
    );

    expect(brief).toBe("Build the store");
    expect(chapters.map(({ kind, lead }) => [kind, lead])).toEqual([
      ["thought", "Read the task first."],
      ["said", "Now test."],
    ]);
    expect(chapters[0]!.steps[0]).toMatchObject({
      id: "t1",
      tool: "Read",
      title: "store.js",
      result: "body",
      status: "ok",
    });
    expect(chapters[1]!.steps[0]).toMatchObject({
      title: "bun test",
      status: "running",
    });
  });

  test("gives calls that no thought introduces a chapter with no lead", () => {
    const { chapters } = parseTranscript(
      jsonl(
        user("go"),
        assistant({ type: "tool_use", id: "t1", name: "Bash", input: {} }),
      ),
    );
    expect(chapters).toHaveLength(1);
    expect(chapters[0]!.lead).toBe("");
  });

  test.each([
    ["cd '/home/q/a repo' && bun test x.ts", "bun test x.ts"],
    ["cd /repo\ngit status", "cd /repo"],
    [
      "bun /home/q/.cache/plugin/flight.ts begin --ref core/01",
      "bun …/flight.ts begin --ref core/01",
    ],
    ["ls /tmp/x", "ls /tmp/x"],
  ])("titles %p by the part that tells it apart", (command, title) => {
    const { chapters } = parseTranscript(
      jsonl(
        assistant({
          type: "tool_use",
          id: "t",
          name: "Bash",
          input: { command },
        }),
      ),
    );
    expect(chapters[0]!.steps[0]!.title).toBe(title);
  });

  test("prefers the description an agent wrote over the raw input", () => {
    const { chapters } = parseTranscript(
      jsonl(
        assistant({
          type: "tool_use",
          id: "t1",
          name: "REPL",
          input: { code: "1+1", description: "Add the numbers" },
        }),
      ),
    );
    expect(chapters[0]!.steps[0]!.title).toBe("Add the numbers");
  });

  test("marks a failed result and reads block-array results", () => {
    const { chapters } = parseTranscript(
      jsonl(
        assistant({ type: "tool_use", id: "t1", name: "Bash", input: {} }),
        user([
          {
            type: "tool_result",
            tool_use_id: "t1",
            is_error: true,
            content: [{ type: "text", text: "boom" }, { type: "image" }],
          },
        ]),
      ),
    );
    expect(chapters[0]!.steps[0]).toMatchObject({
      status: "error",
      result: "boom\n[image]",
    });
  });

  test("lifts StructuredOutput out of the steps as the report", () => {
    const { chapters, report } = parseTranscript(
      jsonl(
        assistant({
          type: "tool_use",
          id: "t1",
          name: "StructuredOutput",
          input: { passed: true },
        }),
      ),
    );
    expect(chapters).toEqual([]);
    expect(report).toEqual({ passed: true });
  });

  test("cuts a long body, says how long it was, and serves it whole on request", () => {
    const long = "x".repeat(BODY_LIMIT + 10);
    const text = jsonl(
      assistant({
        type: "tool_use",
        id: "t1",
        name: "Bash",
        input: { command: long },
      }),
      user([{ type: "tool_result", tool_use_id: "t1", content: long }]),
    );
    const step = parseTranscript(text).chapters[0]!.steps[0]!;
    expect(step.input).toHaveLength(BODY_LIMIT);
    expect(step.result).toHaveLength(BODY_LIMIT);
    expect(step.cut).toBe(true);
    expect(stepBody(text, "t1")).toEqual({ input: long, result: long });
    expect(stepBody(text, "nope")).toBeNull();
  });

  test("skips harness records, malformed lines and a half-written tail", () => {
    const { chapters } = parseTranscript(
      [
        JSON.stringify({ type: "attachment", attachment: {} }),
        "{ not json",
        JSON.stringify(assistant({ type: "text", text: "Hello" })),
        '{"type":"assist',
      ].join("\n"),
    );
    expect(chapters.map(({ lead }) => lead)).toEqual(["Hello"]);
  });
});

describe("createTranscriptReader", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "flightdeck-transcript-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("answers 404 for a row no transcript matched", async () => {
    const read = createTranscriptReader(async () => new Map());
    expect((await read(new Request("http://localhost/?key=a"))).status).toBe(
      404,
    );
  });

  test("answers 304 until the file grows", async () => {
    const path = join(dir, "agent-a.jsonl");
    writeFileSync(path, jsonl(user("go")) + "\n");
    const read = createTranscriptReader(async () => new Map([["a", path]]));
    const first = await read(new Request("http://localhost/?key=a"));
    const etag = first.headers.get("ETag")!;
    const again = () =>
      read(
        new Request("http://localhost/?key=a", {
          headers: { "If-None-Match": etag },
        }),
      );
    expect((await again()).status).toBe(304);
    appendFileSync(
      path,
      jsonl(assistant({ type: "text", text: "More" })) + "\n",
    );
    const grown = await again();
    expect(grown.status).toBe(200);
    expect((await grown.json()).chapters).toHaveLength(1);
  });
});

describe("isLocalHost", () => {
  test.each([
    ["127.0.0.1:5757", true],
    ["localhost:5757", true],
    ["evil.example:5757", false],
    ["localhost.evil.example", false],
    [null, false],
  ])("%s → %p", (host, expected) => {
    expect(isLocalHost(host)).toBe(expected);
  });
});

import { describe, expect, test } from "bun:test";

const {
  buildTurns,
  changedLines,
  currentTurn,
  describeStep,
  parseEntry,
  resultText,
  summarizeSteps,
} = await import(
  `${import.meta.dir}/../dashboard/dist/modules/transcript-model.js`
);

type Entry = Record<string, unknown>;
const turnsOf = (entries: Entry[]) =>
  buildTurns(entries.flatMap((e) => parseEntry(e)));
const user = (content: unknown, extra: Entry = {}) => ({
  type: "user",
  message: { content },
  ...extra,
});
const agent = (...content: unknown[]) => ({
  type: "assistant",
  message: { content },
});
const say = (text: string) => ({ type: "text", text });
const call = (id: string, name: string, input: unknown = {}) => ({
  type: "tool_use",
  id,
  name,
  input,
});
const result = (id: string, content = "ok", extra: Entry = {}) =>
  user([{ type: "tool_result", tool_use_id: id, content }], extra);

describe("turns", () => {
  test("a prompt opens a turn and later calls join one work block until the agent speaks", () => {
    const turns = turnsOf([
      user("fix it"),
      agent(call("a", "Read", { file_path: "/x/a.ts" })),
      result("a"),
      agent(call("b", "Bash", { command: "ls" })),
      agent(say("Done")),
      user("thanks"),
    ]);
    expect(turns.map((t: any) => t.prompt.text)).toEqual(["fix it", "thanks"]);
    expect(turns[0].blocks.map((b: any) => b.kind)).toEqual(["work", "say"]);
    expect(turns[0].blocks[0].steps).toHaveLength(2);
    expect(turns[0].blocks[0].steps[0].result.text).toBe("ok");
  });

  test("context the harness injects never reads as something the person typed", () => {
    const turns = turnsOf([
      user("hello <system-reminder>secret</system-reminder>"),
      user([say("skill body")], { isMeta: true }),
      user("<local-command-caveat>x</local-command-caveat>"),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0].prompt.text).toBe("hello");
    expect(turns[0].blocks[0].steps.map((s: any) => s.tool)).toEqual(["note"]);
  });

  test("a slash command reads as typed, and a finished task opens a turn of its own", () => {
    const turns = turnsOf([
      user(
        "<command-name>/pickup</command-name><command-args>now</command-args>",
      ),
      user(
        "<task-notification><status>completed</status><summary>Agent done</summary><result>fine</result></task-notification>",
      ),
    ]);
    expect(turns[0].prompt).toMatchObject({ from: "you", text: "/pickup now" });
    expect(turns[1].prompt).toMatchObject({ from: "task", text: "Agent done" });
    expect(turns[1].prompt.task.body).toBe("fine");
  });

  test("calls made inside a REPL script nest under it, and its Poll output lands on it", () => {
    const turns = turnsOf([
      user("go"),
      agent(call("t1", "REPL", { code: "x", description: "Survey" })),
      agent(call("poll_1", "Poll")),
      result("t1", "(dispatched #3)"),
      agent(call("repl_1", "Bash", { command: "ls" })),
      result("repl_1", "", { toolUseResult: { stdout: "a.txt", stderr: "" } }),
      result(
        "poll_1",
        '<system>authentic event nonces</system>\n<event nonce="n" kind="repl-eval" eval="3">\n<result>1 &lt; 2</result>\n</event>',
      ),
    ]);
    const steps = turns[0].blocks[0].steps;
    expect(steps).toHaveLength(1);
    expect(steps[0].children).toHaveLength(1);
    expect(steps[0].output).toBe("1 < 2");
    expect(resultText(steps[0].children[0].result)).toBe("a.txt");
  });

  test("a question to the person carries the answer they gave", () => {
    const [turn] = turnsOf([
      user("go"),
      agent(
        call("q", "AskUserQuestion", {
          questions: [{ question: "Which?", options: [{ label: "A" }] }],
        }),
      ),
      result("q", "", { toolUseResult: { answers: { "Which?": "A" } } }),
    ]);
    expect(turn.blocks[0]).toMatchObject({
      kind: "ask",
      answers: [{ question: "Which?", options: ["A"], answer: "A" }],
    });
  });

  test("codex and opencode entries produce the same shapes", () => {
    const item = (payload: Entry) => ({ type: "response_item", payload });
    const [codex] = turnsOf([
      item({
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: "hi" }],
      }),
      item({
        type: "function_call",
        call_id: "c",
        name: "exec_command",
        arguments: '{"cmd":"ls -la"}',
      }),
      item({ type: "function_call_output", call_id: "c", output: "files" }),
    ]);
    expect(codex.prompt.text).toBe("hi");
    expect(describeStep(codex.blocks[0].steps[0]).target).toBe("ls -la");
    expect(codex.blocks[0].steps[0].result.text).toBe("files");
    const [open] = turnsOf([
      agent({
        type: "tool_result",
        label: "Read · a/b.rs",
        file_path: "/a/b.rs",
        content: "fn",
      }),
    ]);
    expect(describeStep(open.blocks[0].steps[0])).toMatchObject({
      group: "read",
      target: "b.rs",
    });
  });

  test("a result whose call sits on an older page still shows", () => {
    const [turn] = turnsOf([result("gone", "late")]);
    expect(turn.prompt).toBeNull();
    expect(turn.blocks[0].steps[0].result.text).toBe("late");
  });
});

describe("summaries", () => {
  test("counts distinct files, names a short edit list, and reports failures and line deltas", () => {
    const [turn] = turnsOf([
      user("go"),
      agent(
        call("1", "Read", { file_path: "/a" }),
        call("2", "Read", { file_path: "/a" }),
        call("3", "Edit", {
          file_path: "/x/app.js",
          old_string: "a\nb",
          new_string: "a\nc\nd",
        }),
        call("4", "Bash", { command: "false" }),
      ),
      user([
        {
          type: "tool_result",
          tool_use_id: "4",
          content: "no",
          is_error: true,
        },
      ]),
    ]);
    expect(summarizeSteps(turn.blocks[0].steps)).toEqual({
      text: "Edited app.js, read 1 file, ran 1 command",
      count: 4,
      failed: 1,
      added: 2,
      removed: 1,
    });
  });

  test("the harness's own patch wins over a diff rebuilt from the call, since it has line numbers", () => {
    const [turn] = turnsOf([
      agent(
        call("1", "Edit", {
          file_path: "/a",
          old_string: "x",
          new_string: "y",
        }),
      ),
      result("1", "", {
        toolUseResult: {
          structuredPatch: [
            {
              oldStart: 9,
              oldLines: 1,
              newStart: 9,
              newLines: 1,
              lines: ["-x", "+y"],
            },
          ],
        },
      }),
    ]);
    expect(changedLines(turn.blocks[0].steps[0])[0]).toBe("@@ -9,1 +9,1 @@");
  });
});

test("a message typed while the agent works opens its own turn", () => {
  const turns = turnsOf([
    user("Fix the login"),
    agent({ type: "text", text: "On it" }),
    {
      type: "attachment",
      attachment: {
        type: "queued_command",
        commandMode: "prompt",
        prompt: "And the logout",
        origin: { kind: "human" },
      },
    },
    agent({ type: "text", text: "Both done" }),
  ]);
  expect(turns.map((t: Entry) => (t.prompt as Entry).text)).toEqual([
    "Fix the login",
    "And the logout",
  ]);
  expect(turns[1].prompt).toMatchObject({ from: "you", midTurn: true });
});

test("the last turn is current at the end, even when it is too short to reach the top", () => {
  const tops = [0, 900, 1400];
  expect(currentTurn(tops, 950, false)).toBe(1);
  expect(currentTurn(tops, 950, true)).toBe(2);
  expect(currentTurn(tops, -5, false)).toBe(0);
});

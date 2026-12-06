import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppRunner } from "./herd-app.ts";
import { ASK_RESULT_END_MARKER } from "./ask-contract.ts";
import { runtimeFor } from "./herd.ts";
import { createHerdRex, statusOf } from "./herd-rex.ts";

const SELF = "block:self";
const PEER = "block:peer";
const SHELL = "block:shell";

const BLOCKS: Record<string, unknown> = {
  "session:a": {
    blocks: [
      {
        block_id: SELF,
        window_id: "window:a",
        creator_name: "com.superlogical.terminal",
      },
      {
        block_id: SHELL,
        window_id: "window:a",
        creator_name: "com.superlogical.terminal",
      },
    ],
  },
  "session:b": {
    blocks: [
      {
        block_id: PEER,
        window_id: "window:b",
        creator_name: "com.superlogical.terminal",
      },
    ],
  },
};

const STATUS: Record<string, unknown> = {
  [SELF]: { records: [{ state: "working", app: "claude-code" }] },
  [SHELL]: { records: [] },
  [PEER]: { records: [{ state: "done", app: "claude-code" }] },
};

const CWD: Record<string, string> = {
  [SELF]: "/p/qzx-own-project",
  [SHELL]: "/p/qzx-own-project",
  [PEER]: "/p/personal-assistant",
};

function answer(cmd: string[]): unknown {
  const args = cmd.slice(2);
  const flag = (name: string) => args[args.indexOf(name) + 1]!;
  if (args[0] === "ls") {
    return {
      sessions: [
        { session_id: "session:a", label: "qzx-own-project" },
        { session_id: "session:b", label: "personal-assistant" },
      ],
    };
  }
  if (args[0] === "block" && args[1] === "ls") return BLOCKS[flag("-s")];
  if (args[0] === "window" && args[1] === "ls") {
    const id = flag("-s") === "session:a" ? "window:a" : "window:b";
    return { windows: [{ window_id: id, label: "main" }] };
  }
  if (args[0] === "block" && args[1] === "call") {
    const block = flag("-b");
    return args.at(-1) === "program_status"
      ? STATUS[block]
      : { foreground: { cwd: CWD[block] } };
  }
  if (args[0] === "new") {
    return {
      session_id: "session:new",
      initial_windows: [{ window_id: "window:new", block_ids: ["block:new"] }],
    };
  }
  return {};
}

function fakeRunner(override: (cmd: string[]) => unknown = () => undefined) {
  const calls: string[][] = [];
  const run: AppRunner = async (cmd) => {
    calls.push(cmd);
    const out = override(cmd) ?? answer(cmd);
    return { stdout: JSON.stringify(out), stderr: "", code: 0 };
  };
  return { run, calls };
}

const noRegistry = join(mkdtempSync(join(tmpdir(), "herd-rex-")), "none.json");
const clock = () => {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
};

describe("statusOf", () => {
  test("reads no records as unknown", () => {
    expect(statusOf([])).toBe("unknown");
  });

  test("lets an active record outrank a settled one", () => {
    expect(statusOf([{ state: "done" }, { state: "working" }])).toBe("working");
    expect(statusOf([{ state: "working" }, { state: "blocked" }])).toBe(
      "blocked",
    );
  });
});

describe("every call", () => {
  test("refuses to start a missing rex server", async () => {
    const { run, calls } = fakeRunner();
    await createHerdRex(run, { selfPaneId: SELF }).directory();
    expect(
      calls.every((c) => c[0] === "rex" && c[1] === "--autostart=false"),
    ).toBe(true);
  });
});

describe("directory", () => {
  test("lists only blocks that report a program status, across sessions", async () => {
    const { run } = fakeRunner();
    const agents = await createHerdRex(run, { selfPaneId: SELF }).directory();
    expect(agents.map((a) => a.paneId)).toEqual([SELF, PEER]);
    expect(agents[1]).toMatchObject({
      type: "claude-code",
      status: "done",
      workspaceId: "session:b",
      workspaceLabel: "personal-assistant",
      tabLabel: "main",
      cwd: "/p/personal-assistant",
    });
  });
});

describe("tell", () => {
  test("sends to a matched live agent with rex send --submit", async () => {
    const { run, calls } = fakeRunner();
    const res = await createHerdRex(run, { selfPaneId: SELF }).tell(
      "personal-assistant",
      "-v hello",
      { registryPath: noRegistry },
    );
    expect(calls.at(-1)).toEqual([
      "rex",
      "--autostart=false",
      "send",
      "--submit",
      "-s",
      PEER,
      "-b",
      PEER,
      "--",
      "-v hello",
    ]);
    expect(res).toMatchObject({ target: PEER, submitted: true });
  });

  test("never sends to itself", async () => {
    const { run, calls } = fakeRunner();
    await expect(
      createHerdRex(run, { selfPaneId: SELF }).tell("qzx-own-project", "hi", {
        registryPath: noRegistry,
      }),
    ).rejects.toThrow();
    expect(calls.some((c) => c[2] === "send")).toBe(false);
  });

  test("refuses an agent that has not reported a status yet", async () => {
    const { run, calls } = fakeRunner((cmd) =>
      cmd.at(-1) === "program_status" && cmd.includes(PEER)
        ? { records: [] }
        : undefined,
    );
    const herd = createHerdRex(run, { selfPaneId: SELF });
    await expect(herd.send(PEER, "hi")).rejects.toThrow(
      /not reported a status/,
    );
    expect(calls.some((c) => c[2] === "send")).toBe(false);
  });

  test("spawns a project into a new session, the task riding the argv", async () => {
    const dir = mkdtempSync(join(tmpdir(), "herd-rex-"));
    const { run, calls } = fakeRunner();
    const res = await createHerdRex(run, { selfPaneId: SELF }).tell(dir, "go", {
      registryPath: noRegistry,
      spawnAgent: "opencode",
    });
    const created = calls.find((c) => c[2] === "new")!;
    expect(created.slice(-4)).toEqual(["--", "opencode", "--prompt", "go"]);
    expect(created).toContain(dir);
    expect(res.spawned).toMatchObject({
      workspaceId: "session:new",
      paneId: "block:new",
    });
  });
});

describe("send", () => {
  test("refuses a blocked agent, whose Enter would answer its prompt", async () => {
    const { run, calls } = fakeRunner((cmd) =>
      cmd.at(-1) === "program_status" && cmd.includes(PEER)
        ? { records: [{ state: "blocked", app: "claude-code" }] }
        : undefined,
    );
    const error = await createHerdRex(run, { selfPaneId: SELF })
      .send(PEER, "hi")
      .catch((e) => e);
    expect(error.code).toBe("agent_blocked");
    expect(calls.some((c) => c[2] === "send")).toBe(false);
  });
});

describe("ask", () => {
  test("kills the session it spawned once the answer lands", async () => {
    const dir = mkdtempSync(join(tmpdir(), "herd-rex-"));
    const resultDir = mkdtempSync(join(tmpdir(), "herd-rex-ask-"));
    const { run, calls } = fakeRunner((cmd) => {
      if (cmd[2] === "send") {
        const result = join(resultDir, "result.md");
        Bun.write(result, `forty-two\n${ASK_RESULT_END_MARKER}\n`);
      }
      return cmd.at(-1) === "program_status" && cmd.includes("block:new")
        ? { records: [{ state: "idle", app: "claude-code" }] }
        : undefined;
    });
    const res = await createHerdRex(run, { selfPaneId: SELF, ...clock() }).ask(
      dir,
      "what?",
      { registryPath: noRegistry, resultDir },
    );
    expect(res).toMatchObject({ pending: false, answer: "forty-two" });
    expect(calls.at(-1)).toEqual([
      "rex",
      "--autostart=false",
      "kill",
      "session:new",
    ]);
  });
});

describe("runtimeFor", () => {
  test("rex admits only the broker verbs", () => {
    expect(runtimeFor({ REX_BLOCK: SELF }, "ask", "rex")).toEqual({
      kind: "rex",
      self: SELF,
    });
    const refused = runtimeFor({ REX_BLOCK: SELF }, "spawn", "rex");
    expect((refused as { error: string }).error).toContain("rex");
  });
});

import { describe, expect, it } from "bun:test";
import { createRexClient, type RexRunner } from "./rex-client";

const SELF = "block:self";
const PANE = "block:pane";

function fake(answer: (args: string[]) => unknown = () => ({})) {
  const calls: string[][] = [];
  const run: RexRunner = async (cmd) => {
    calls.push(cmd);
    const out = answer(cmd.slice(2));
    return typeof out === "string" ? out : JSON.stringify(out);
  };
  return { run, calls };
}

const clock = () => {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
};

describe("createRexClient", () => {
  it("refuses to start a missing rex server on every call", async () => {
    const { run, calls } = fake(() => ({ records: [] }));
    await createRexClient({ REX_BLOCK: SELF }, run).get(PANE);
    expect(calls[0]!.slice(0, 2)).toEqual(["rex", "--autostart=false"]);
  });

  it("places the pane in the caller's session from rex whoami", async () => {
    const { run } = fake(() => ({
      session_id: "session:s",
      window_id: "window:w",
      block_id: SELF,
    }));
    expect(
      await createRexClient({ REX_BLOCK: SELF }, run).callerLocation(),
    ).toEqual({
      workspaceId: "session:s",
      tabId: "window:w",
      paneId: SELF,
      source: "env",
    });
  });

  it("trusts no session when whoami places this terminal elsewhere", async () => {
    const { run } = fake(() => ({
      session_id: "session:s",
      block_id: "block:other",
    }));
    expect(
      await createRexClient({ REX_BLOCK: SELF }, run).callerLocation(),
    ).toBeNull();
  });

  it("opens a background tab in that session, the first prompt riding the argv", async () => {
    const { run, calls } = fake(() => ({ block_ids: [PANE] }));
    const client = createRexClient({ REX_BLOCK: SELF }, run, () => "ab12");
    const spawned = await client.spawn({
      role: "relay-opencode-delegate",
      agent: "opencode",
      argv: ["-m", "x"],
      env: ["RELAY_DELEGATED=1"],
      cwd: "/repo",
      workspace: "session:s",
      prompt: "Read the file /tmp/p.md",
    });
    expect(spawned).toEqual({ name: PANE, prompted: true });
    expect(calls[0]).toEqual([
      "rex",
      "--autostart=false",
      "window",
      "new",
      "relay-opencode-delegate-ab12",
      "--focus=false",
      "--json",
      "-s",
      "session:s",
      "-c",
      "/repo",
      "--env",
      "RELAY_DELEGATED=1",
      "--",
      "opencode",
      "-m",
      "x",
      "--prompt",
      "Read the file /tmp/p.md",
    ]);
  });

  it("reads the most active status record", async () => {
    const { run } = fake(() => ({
      records: [{ state: "done" }, { state: "working" }],
    }));
    expect(await createRexClient({}, run).get(PANE)).toEqual({
      status: "working",
    });
  });

  it("refuses to send to a pane that has not reported a status yet", async () => {
    const { run, calls } = fake(() => ({ records: [] }));
    await expect(createRexClient({}, run).send(PANE, "hi")).rejects.toThrow(
      /not reported a status/,
    );
    expect(calls.some((c) => c[2] === "send")).toBe(false);
  });

  it("refuses to send to a blocked pane, whose Enter would answer its prompt", async () => {
    const { run, calls } = fake(() => ({ records: [{ state: "blocked" }] }));
    await expect(createRexClient({}, run).send(PANE, "hi")).rejects.toThrow(
      /blocked/,
    );
    expect(calls.some((c) => c[2] === "send")).toBe(false);
  });

  it("submits text as one paste, safe from a leading dash", async () => {
    const { run, calls } = fake(() => ({ records: [{ state: "idle" }] }));
    await createRexClient({}, run).send(PANE, "-x go");
    expect(calls.at(-1)).toEqual([
      "rex",
      "--autostart=false",
      "send",
      "--submit",
      "-s",
      PANE,
      "-b",
      PANE,
      "--",
      "-x go",
    ]);
  });

  it("waits by polling the status, since rex wait waits for the program to exit", async () => {
    const states = ["working", "working", "idle"];
    const { run } = fake(() => ({
      records: [{ state: states.shift() ?? "idle" }],
    }));
    const { now, sleep } = clock();
    const client = createRexClient({}, run, undefined, sleep, now);
    expect(
      await client.wait(PANE, { status: "idle", timeoutMs: 5_000 }),
    ).toMatchObject({
      status: "idle",
    });
    await expect(
      createRexClient(
        {},
        fake(() => ({ records: [{ state: "working" }] })).run,
        undefined,
        sleep,
        now,
      ).wait(PANE, { timeoutMs: 1_000 }),
    ).rejects.toThrow(/did not reach idle/);
  });

  it("presses keys and reads the pane through the block's own session", async () => {
    const { run, calls } = fake(() => "screen");
    const client = createRexClient({}, run);
    await client.keys(PANE, "ctrl+a", "ctrl+k");
    expect(await client.read(PANE)).toBe("screen");
    expect(calls.map((c) => c.slice(2))).toEqual([
      ["send-key", "-s", PANE, "-b", PANE, "ctrl+a", "ctrl+k"],
      ["capture", "-s", PANE, "-b", PANE, "--trim", "--unwrap"],
    ]);
  });

  it("closes the pane, and counts a pane already gone as closed", async () => {
    const { run, calls } = fake();
    await createRexClient({}, run).close(PANE);
    expect(calls[0]!.slice(2)).toEqual(["block", "close", "-s", PANE, PANE]);
    const gone: RexRunner = async () => {
      throw new Error(`block target "${PANE}" not found`);
    };
    expect(await createRexClient({}, gone).close(PANE)).toEqual({
      closed: PANE,
    });
  });
});

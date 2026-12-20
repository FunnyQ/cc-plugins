import { expect, test, type TestBody } from "claude-code/testing";

const context = { window: 200_000 } as const;

const NOW = 1_790_000_000_123;

type On = Parameters<TestBody>[1];

const runs = (on: On, outcome: "ok" | "reject" | "hang" = "ok") => {
  const calls: { argv: readonly string[]; stdin?: string }[] = [];
  on("session.measure", (_$, e) => ({ changed: e.changed }));
  on("turn.start", (_$, e) => ({ turnId: e.turnId }) as never);
  on("session.id", () => ({ value: "s-1" }) as never);
  on("clock.now", () => ({ value: NOW }) as never);
  on("process.run", (_$, e) => {
    calls.push({ argv: e.argv, stdin: e.init?.stdin });
    if (outcome === "reject") return Promise.reject(new Error("boom")) as never;
    if (outcome === "hang") return new Promise(() => {}) as never;
    return {
      value: {
        exitCode: 0,
        stdout: "",
        stderr: "",
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    } as never;
  });
  return calls;
};

test("a measurement reaches `cockpit atlas measure` in the statusline rate_limits shape", async ($, on) => {
  const calls = runs(on);
  await $.session.measure({
    context,
    changed: ["rateLimits"],
    rateLimits: [
      {
        kind: "five_hour",
        percentUsed: 42.5,
        resetsAt: "2026-09-21T14:13:20.000Z",
      },
      { kind: "seven_day", percentUsed: 7 },
    ],
  });
  expect(calls).toHaveLength(1);
  const [bin, ...args] = calls[0]!.argv;
  expect(bin!.endsWith("/skills/cockpit/bin/cockpit")).toBe(true);
  expect(args).toEqual(["atlas", "measure"]);
  expect(JSON.parse(calls[0]!.stdin!)).toEqual({
    rate_limits: {
      five_hour: { used_percentage: 42.5, resets_at: 1790000000 },
      seven_day: { used_percentage: 7 },
    },
    sessionId: "s-1",
    ts: NOW,
  });
});

test("a measurement with no rate-limit windows still nudges, with no rate_limits key", async ($, on) => {
  const calls = runs(on);
  await $.session.measure({ context, changed: ["context"], rateLimits: [] });
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0]!.stdin!)).toEqual({ sessionId: "s-1", ts: NOW });
});

const turn = { text: "hi", turnId: "t-1" };

test("a main turn start marks its origin through `cockpit atlas measure`", async ($, on) => {
  const calls = runs(on);
  await $.turn.start(turn);
  await Promise.resolve();
  expect(calls).toHaveLength(1);
  expect(calls[0]!.argv.slice(1)).toEqual(["atlas", "measure"]);
  expect(calls[0]!.stdin).toBe(`{"sessionId":"s-1","ts":${NOW}}`);
});

test("a turn start does not wait for the mark to finish", async ($, on) => {
  const calls = runs(on, "hang");
  await $.turn.start(turn);
  expect(calls).toHaveLength(1);
});

test("a subagent turn start spawns nothing", async ($, on) => {
  const calls = runs(on);
  await $.turn.start({ ...turn, agentId: "a-1" } as never);
  expect(calls).toHaveLength(0);
});

test("a rejected process.run fails neither handler", async ($, on) => {
  const calls = runs(on, "reject");
  await $.turn.start(turn);
  await $.session.measure({ context, changed: ["context"], rateLimits: [] });
  expect(calls).toHaveLength(2);
});

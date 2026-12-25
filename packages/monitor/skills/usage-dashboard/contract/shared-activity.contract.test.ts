import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  FIXTURE_IDS,
  FIXTURE_NOW_MS,
  freePort,
  makeFixtureHome,
} from "./fixtures.ts";
import { startAtlas, type AtlasProc } from "./serve.ts";

type Fixture = Awaited<ReturnType<typeof makeFixtureHome>>;
type Stats = Record<string, any>;

const TOKEN = randomBytes(32).toString("hex");
const EXTRA = "55555555-5555-4555-8555-555555555555";
const EXTRA_MS = FIXTURE_NOW_MS - 3_600_000;
const PROMPT_TEXT = "text that stays on the remote";

function writeConfig(fx: Fixture, config: unknown): void {
  const dir = join(fx.env.XDG_CONFIG_HOME, "q-lab/token-atlas");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify(config));
}

function addRemoteOnlySession(fx: Fixture): void {
  const cwd = join(fx.home, "solo");
  const row = {
    sessionId: EXTRA,
    cwd,
    timestamp: new Date(EXTRA_MS).toISOString(),
  };
  const lines = [
    {
      ...row,
      type: "user",
      uuid: "u-extra",
      message: { role: "user", content: PROMPT_TEXT },
    },
    {
      ...row,
      type: "assistant",
      uuid: "a-extra",
      requestId: "req_extra",
      message: {
        id: "msg_extra",
        role: "assistant",
        model: "claude-opus-4-7",
        content: [
          { type: "tool_use", id: "toolu_extra", name: "Bash", input: {} },
        ],
        usage: { input_tokens: 5, output_tokens: 7 },
      },
    },
  ];
  const dir = join(fx.home, ".claude/projects/-home-solo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${EXTRA}.jsonl`),
    lines.map((line) => JSON.stringify(line) + "\n").join(""),
  );
  appendFileSync(
    join(fx.home, ".claude/history.jsonl"),
    "\n" +
      JSON.stringify({
        display: PROMPT_TEXT,
        timestamp: EXTRA_MS,
        project: cwd,
        sessionId: EXTRA,
      }) +
      "\n",
  );
}

let remote: Fixture;
let viewer: Fixture;
let remoteAtlas: AtlasProc | undefined;
let viewerAtlas: AtlasProc | undefined;
let shared = "";
let own: Stats;
let all: Stats;

const stats = async (atlas: AtlasProc, query = ""): Promise<Stats> =>
  (await fetch(`http://127.0.0.1:${atlas.port}/api/stats${query}`)).json();

// The viewer holds the fixture's sessions and the remote holds the same ones plus one more,
// like two machines that sync ~/.claude. Merged, they must read as the remote alone.
beforeAll(async () => {
  remote = await makeFixtureHome();
  addRemoteOnlySession(remote);
  const port = await freePort();
  shared = `http://127.0.0.1:${port}`;
  writeConfig(remote, {
    name: "mac",
    listen: { addr: `127.0.0.1:${port}`, token: TOKEN },
  });
  remoteAtlas = await startAtlas(remote.env, await freePort());
  own = await stats(remoteAtlas);

  viewer = await makeFixtureHome();
  writeConfig(viewer, { remotes: [{ url: shared, token: TOKEN }] });
  viewerAtlas = await startAtlas(viewer.env, await freePort());
  const deadline = Date.now() + 15_000;
  do {
    if (Date.now() > deadline) throw new Error("the viewer never pulled");
    await Bun.sleep(100);
    all = await stats(viewerAtlas);
  } while (!all.hosts);
}, 30_000);

afterAll(async () => {
  await viewerAtlas?.stop();
  await remoteAtlas?.stop();
  await viewer?.cleanup();
  await remote?.cleanup();
});

const essentials = (body: Stats) =>
  body.ledger
    .map((row: Stats) => ({
      id: row.id,
      timestampMs: row.timestampMs,
      interactions: row.interactions,
      toolCalls: row.toolCalls,
      tokens: row.tokens,
      model: row.model,
    }))
    .sort((a: Stats, b: Stats) => a.id.localeCompare(b.id));

test("a synced session counts once and a remote-only one appears", () => {
  expect(own.ledger.length).toBeGreaterThan(1);
  expect(essentials(all)).toEqual(essentials(own));
});

test("each ledger row names the hosts that hold it", () => {
  const [local, mac] = all.hosts;
  expect(local.sharesLedger).toBe(true);
  expect(mac).toMatchObject({ name: "mac", sharesLedger: true });
  const extra = all.ledger.find((row: Stats) => row.id === `claude:${EXTRA}`);
  expect(extra).toMatchObject({
    hosts: [mac.id],
    projectPath: "~/solo",
    interactions: 1,
    toolCalls: 1,
    tokens: 12,
  });
  const others = all.ledger.filter((row: Stats) => row !== extra);
  for (const row of others) expect(row.hosts).toContain(local.id);
});

test("every activity series counts synced prompts once", () => {
  for (const key of ["weekHourMatrix", "dailyHourCounts", "activityDays"])
    expect(all[key]).toEqual(own[key]);
});

test("a picked remote shows its own sessions and prompts", async () => {
  const body = await stats(viewerAtlas!, `?host=${all.hosts[1].id}`);
  // A Codex index row without a rollout is never exported, its tokens included.
  const exported = essentials(own).filter(
    (row: Stats) => row.id !== `codex:${FIXTURE_IDS.codexThreadNoRollout}`,
  );
  expect(exported).toHaveLength(own.ledger.length - 1);
  expect(essentials(body)).toEqual(exported);
});

test("the export carries prompt times without their text", async () => {
  const reply = await fetch(`${shared}/api/export`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const text = await reply.text();
  expect(text).not.toContain(PROMPT_TEXT);
  expect(text).not.toContain(remote.home);
  expect(JSON.parse(text).prompts).toContainEqual({
    session: EXTRA,
    project: "~/solo",
    ts: [EXTRA_MS],
  });
});

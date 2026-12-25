import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { freePort, makeFixtureHome } from "./fixtures.ts";
import { extendLiveFixture, LIVE_IDS } from "./live-fixture.ts";
import { startAtlas, type AtlasProc } from "./serve.ts";

type Fixture = Awaited<ReturnType<typeof makeFixtureHome>>;
type Live = { sessions: any[]; hosts?: { name: string; status: string }[] };

const TOKEN = randomBytes(32).toString("hex");
const auth = (token: string) => ({
  headers: { Authorization: `Bearer ${token}` },
});

function writeConfig(fx: Fixture, config: unknown): void {
  const dir = join(fx.env.XDG_CONFIG_HOME, "q-lab/token-atlas");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify(config));
}

let remote: Fixture;
let viewer: Fixture;
let remoteAtlas: AtlasProc | undefined;
let viewerAtlas: AtlasProc | undefined;
let shared = "";
let deadUrl = "";

beforeAll(async () => {
  remote = await makeFixtureHome();
  await extendLiveFixture(remote.home);
  const port = await freePort();
  shared = `http://127.0.0.1:${port}`;
  writeConfig(remote, {
    name: "mac",
    listen: { addr: `127.0.0.1:${port}`, token: TOKEN },
  });
  remoteAtlas = await startAtlas(remote.env, await freePort());

  viewer = await makeFixtureHome();
  deadUrl = `http://127.0.0.1:${await freePort()}`;
  writeConfig(viewer, {
    remotes: [
      { url: shared, token: TOKEN },
      { url: shared.replace("127.0.0.1", "localhost"), token: "f".repeat(64) },
      { url: deadUrl, token: TOKEN },
    ],
  });
  viewerAtlas = await startAtlas(viewer.env, await freePort());
});

afterAll(async () => {
  await viewerAtlas?.stop();
  await remoteAtlas?.stop();
  await viewer?.cleanup();
  await remote?.cleanup();
});

const readLive = async (): Promise<Live> =>
  (await fetch(`http://127.0.0.1:${viewerAtlas!.port}/api/live`)).json();

test("the shared listener serves live only to the token, without paths or transcripts", async () => {
  expect((await fetch(`${shared}/api/live`)).status).toBe(401);
  expect((await fetch(`${shared}/api/live`, auth("f".repeat(64)))).status).toBe(
    401,
  );
  const reply = await fetch(`${shared}/api/live`, auth(TOKEN));
  expect(reply.status).toBe(200);
  const text = await reply.text();
  const body = JSON.parse(text);
  expect(Object.keys(body).sort()).toEqual(["host", "name", "sessions"]);
  expect(body.name).toBe("mac");
  expect(body.sessions.length).toBeGreaterThan(0);
  for (const leak of [remote.home, "transcriptPath", ".jsonl", "Live thread"])
    expect(text).not.toContain(leak);
});

test("the viewer merges remote sessions and names each host's state", async () => {
  let live = await readLive();
  const deadline = Date.now() + 10_000;
  while (live.hosts!.some((host) => host.status === "connecting")) {
    if (Date.now() > deadline) throw new Error(JSON.stringify(live.hosts));
    await Bun.sleep(100);
    live = await readLive();
  }
  expect(live.hosts!.map((host) => host.status)).toEqual([
    "online",
    "refused",
    "offline",
  ]);
  expect(live.hosts![0].name).toBe("mac");
  expect(live.hosts![2].name).toBe(deadUrl.replace("http://", ""));
  const waiting = live.sessions.find((s) => s.id === LIVE_IDS.claudeWaiting);
  expect(waiting).toMatchObject({ status: "waiting", hostName: "mac" });
  expect(live.sessions.some((s) => s.host === undefined)).toBe(true);
});

test("a remote never passes on what it pulled itself", async () => {
  const body = await (await fetch(`${shared}/api/live`, auth(TOKEN))).json();
  expect(body.sessions.every((s: any) => s.host === undefined)).toBe(true);
});

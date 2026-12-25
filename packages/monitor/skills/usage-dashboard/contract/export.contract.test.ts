import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { freePort, makeFixtureHome } from "./fixtures.ts";
import { rawGet, startAtlas, type AtlasProc } from "./serve.ts";

type Fixture = Awaited<ReturnType<typeof makeFixtureHome>>;
type Reply = { status: number; headers: Record<string, unknown>; body: Buffer };

const TOKEN = "0123456789abcdef".repeat(4);
const KEYS = [
  "version",
  "host",
  "name",
  "home",
  "generation",
  "cursor",
  "full",
  "requests",
  "marks",
  "codexThreads",
  "opencodeHourly",
  "opencodeProjects",
  "rateLimits",
  "legacy",
  "ledger",
  "prompts",
  "dailyActivity",
];

function get(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, path, method: "GET", headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

const auth = (token = TOKEN) => ({ Authorization: `Bearer ${token}` });
const json = (reply: Reply) => JSON.parse(reply.body.toString("utf8"));

function configPath(fx: Fixture): string {
  return join(fx.env.XDG_CONFIG_HOME, "q-lab/token-atlas/config.json");
}

function writeConfig(fx: Fixture, config: unknown): void {
  mkdirSync(join(fx.env.XDG_CONFIG_HOME, "q-lab/token-atlas"), {
    recursive: true,
  });
  writeFileSync(configPath(fx), JSON.stringify(config));
}

function suppressNudge(fx: Fixture): void {
  const dir = join(fx.home, ".cache/token-atlas");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, ".rollup-nudge"), "");
}

function setBackfill(fx: Fixture, value: string): void {
  const db = new Database(
    join(fx.env.XDG_DATA_HOME, "q-lab/token-atlas/rollup.db"),
  );
  db.run(
    "INSERT INTO meta (key, value) VALUES ('requests_backfill_pending', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [value],
  );
  db.close();
}

describe("GET /api/export", () => {
  let fx: Fixture;
  let atlas: AtlasProc;
  let exportPort: number;

  beforeAll(async () => {
    fx = await makeFixtureHome();
    suppressNudge(fx);
    exportPort = await freePort();
    writeConfig(fx, {
      listen: { addr: `127.0.0.1:${exportPort}`, token: TOKEN },
    });
    atlas = await startAtlas(fx.env, await freePort());
  });

  afterAll(async () => {
    await atlas?.stop();
    await fx?.cleanup();
  });

  test("missing or wrong token answers 401", async () => {
    for (const headers of [{}, auth("f".repeat(64))]) {
      const reply = await get(atlas.port, "/api/export", headers);
      expect(reply.status).toBe(401);
      expect(json(reply)).toEqual({ error: "unauthorized" });
    }
  });

  test("the right token gets a content-free full export", async () => {
    const reply = await get(atlas.port, "/api/export", auth());
    expect(reply.status).toBe(200);
    expect(String(reply.headers["content-type"])).toStartWith(
      "application/json",
    );
    const body = json(reply);
    expect(Object.keys(body).sort()).toEqual([...KEYS].sort());
    expect(body.version).toBe(1);
    expect(body.full).toBe(true);
    expect(body.home).toBe("~");
    const hostId = readFileSync(
      join(fx.env.XDG_DATA_HOME, "q-lab/token-atlas/host-id"),
      "utf8",
    ).trim();
    expect(body.host).toBe(hostId);
    expect(body.codexThreads.length).toBeGreaterThan(0);
    const text = reply.body.toString("utf8");
    for (const leak of [
      fx.home,
      "Rollout thread",
      "Model from rollout",
      "No rollout",
      "rollout-",
      ".jsonl",
    ])
      expect(text).not.toContain(leak);
  });

  test("gzip is sent when accepted", async () => {
    const reply = await get(atlas.port, "/api/export", {
      ...auth(),
      "Accept-Encoding": "gzip",
    });
    expect(reply.status).toBe(200);
    expect(reply.headers["content-encoding"]).toBe("gzip");
    expect(JSON.parse(gunzipSync(reply.body).toString("utf8")).version).toBe(1);
  });

  test("since and generation from the last reply give an empty delta", async () => {
    const first = json(await get(atlas.port, "/api/export", auth()));
    const reply = await get(
      atlas.port,
      `/api/export?since=${first.cursor}&generation=${first.generation}`,
      auth(),
    );
    const body = json(reply);
    expect(body.full).toBe(false);
    expect(body.requests).toEqual([]);
    expect(body.cursor).toBe(first.cursor);
  });

  test("the listen socket serves only the export", async () => {
    const ok = await get(exportPort, "/api/export", auth());
    expect(ok.status).toBe(200);
    expect(json(ok).version).toBe(1);
    expect((await get(exportPort, "/api/export")).status).toBe(401);
    expect((await rawGet(exportPort, "/api/stats")).status).toBe(404);
    expect((await rawGet(exportPort, "/")).status).toBe(404);
  });

  test("backfill pending answers 503 to an authorized request only", async () => {
    setBackfill(fx, "1");
    try {
      const anonymous = await get(atlas.port, "/api/export");
      expect(anonymous.status).toBe(401);
      const reply = await get(atlas.port, "/api/export", auth());
      expect(reply.status).toBe(503);
      expect(json(reply)).toEqual({ error: "backfill pending" });
    } finally {
      setBackfill(fx, "0");
    }
  });

  test("a token removed from config stops exports without a restart", async () => {
    expect((await get(atlas.port, "/api/export", auth())).status).toBe(200);
    writeConfig(fx, {});
    const reply = await get(atlas.port, "/api/export", auth());
    expect(reply.status).toBe(401);
    expect(json(reply)).toEqual({ error: "unauthorized" });
  });
});

describe("GET /api/export without listen", () => {
  let fx: Fixture;
  let atlas: AtlasProc;
  let exportPort: number;

  beforeAll(async () => {
    fx = await makeFixtureHome();
    suppressNudge(fx);
    exportPort = await freePort();
    atlas = await startAtlas(fx.env, await freePort());
  });

  afterAll(async () => {
    await atlas?.stop();
    await fx?.cleanup();
  });

  test("answers 401 even with a bearer header", async () => {
    const reply = await get(atlas.port, "/api/export", auth());
    expect(reply.status).toBe(401);
    expect(json(reply)).toEqual({ error: "unauthorized" });
  });

  test("nothing listens on the would-be export port", async () => {
    await expect(rawGet(exportPort, "/api/export")).rejects.toThrow();
  });
});

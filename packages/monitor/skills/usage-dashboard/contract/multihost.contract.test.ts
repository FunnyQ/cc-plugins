import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  FIXTURE_IDS,
  FIXTURE_NOW_MS,
  freePort,
  makeFixtureHome,
} from "./fixtures.ts";
import { atlasCommand } from "./launcher.ts";
import { startAtlas, type AtlasProc } from "./serve.ts";

type Fixture = Awaited<ReturnType<typeof makeFixtureHome>>;
type Totals = {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
};
type Stats = Record<string, any>;

const LOCAL_ID = "ffffffff-0000-4000-8000-00000000000f";
const REMOTE_ID = "0a0a0a0a-0000-4000-8000-00000000000a";
const PSEUDO_ID = `unattributed:${REMOTE_ID},${LOCAL_ID}`;
const REMOTE_NAME = "remote-box";
const LAST_SUCCESS_MS = FIXTURE_NOW_MS - 60_000;
const LAST_ERROR = "pull from remote failed";
const HOUR_MS = Date.parse("2026-09-28T10:00:00+08:00");
const HOME_SESSION = "33333333-3333-4333-8333-333333333333";

const HOST_DB = `
  CREATE TABLE usage_requests (
    request_key TEXT PRIMARY KEY, session_key TEXT NOT NULL, ts_ms INTEGER NOT NULL,
    hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
    input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read INTEGER NOT NULL DEFAULT 0, cache_creation INTEGER NOT NULL DEFAULT 0,
    reasoning INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL);
  CREATE TABLE session_origin (session_id TEXT NOT NULL, host_id TEXT NOT NULL, ts_ms INTEGER NOT NULL,
    PRIMARY KEY (session_id, host_id, ts_ms));
  CREATE TABLE codex_threads (thread_id TEXT PRIMARY KEY, record TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, cached_input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL, reasoning_output_tokens INTEGER NOT NULL);
  CREATE TABLE opencode_hourly (hour_ms INTEGER NOT NULL, model TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
    cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (hour_ms, model));
  CREATE TABLE opencode_projects (project TEXT NOT NULL, model TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
    cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (project, model));
  CREATE TABLE legacy (hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
    cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, message_count INTEGER NOT NULL,
    PRIMARY KEY (hour_ms, project, model));
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

const dataDir = (fx: Fixture) =>
  join(fx.env.XDG_DATA_HOME, "q-lab/token-atlas");
const hostsDir = (fx: Fixture) => join(dataDir(fx), "hosts");
const statePath = (fx: Fixture) => join(hostsDir(fx), "state.json");

function writeHomeTranscript(fx: Fixture): void {
  const cwd = join(fx.home, "proj-x");
  const dir = join(fx.home, ".claude/projects/-home-proj-x");
  mkdirSync(dir, { recursive: true });
  const row = {
    type: "assistant",
    sessionId: HOME_SESSION,
    cwd,
    requestId: "req_H1",
    uuid: "a-msg_H1",
    timestamp: new Date(HOUR_MS + 60_000).toISOString(),
    message: {
      id: "msg_H1",
      role: "assistant",
      model: "claude-opus-4-7",
      content: [{ type: "text", text: "home" }],
      usage: {
        input_tokens: 11,
        output_tokens: 22,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    },
  };
  writeFileSync(join(dir, `${HOME_SESSION}.jsonl`), JSON.stringify(row) + "\n");
}

function rollupUpdate(fx: Fixture): void {
  const proc = Bun.spawnSync(atlasCommand("rollup-update"), { env: fx.env });
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString());
}

type Row = {
  request_key: string;
  session_key: string;
  ts_ms: number;
  input_tokens: number;
  output_tokens: number;
  cache_read: number;
  cache_creation: number;
};

function sharedLocalRow(fx: Fixture): Row {
  const db = new Database(join(dataDir(fx), "rollup.db"), { readonly: true });
  const row = db
    .query(
      "SELECT request_key, session_key, ts_ms, input_tokens, output_tokens, cache_read, cache_creation FROM usage_requests WHERE session_key = ? ORDER BY request_key LIMIT 1",
    )
    .get(FIXTURE_IDS.claudeSessionB) as Row | null;
  db.close();
  if (!row) throw new Error("fixture rollup.db holds no request of session B");
  return row;
}

const REMOTE_ONLY = [
  {
    key: "remote:1",
    project: "~/proj-x",
    input: 1000,
    output: 2000,
    cacheRead: 3000,
    cacheCreation: 400,
  },
  {
    key: "remote:2",
    project: "/Users/alice/proj-x",
    input: 10,
    output: 20,
    cacheRead: 30,
    cacheCreation: 4,
  },
];
const SHARED_EXTRA_OUTPUT = 5000;

function seedRemote(fx: Fixture, shared: Row): void {
  mkdirSync(hostsDir(fx), { recursive: true });
  const db = new Database(join(hostsDir(fx), `${REMOTE_ID}.db`));
  db.exec(HOST_DB);
  const insert = db.prepare(
    "INSERT INTO usage_requests (request_key, session_key, ts_ms, hour_ms, project, model, input_tokens, output_tokens, cache_read, cache_creation, seq) VALUES (?, ?, ?, ?, ?, 'claude-opus-4-7', ?, ?, ?, ?, ?)",
  );
  REMOTE_ONLY.forEach((r, i) =>
    insert.run(
      r.key,
      "remote-session",
      HOUR_MS,
      HOUR_MS,
      r.project,
      r.input,
      r.output,
      r.cacheRead,
      r.cacheCreation,
      i + 1,
    ),
  );
  insert.run(
    shared.request_key,
    shared.session_key,
    shared.ts_ms,
    HOUR_MS,
    "/work/proj-b",
    shared.input_tokens,
    shared.output_tokens + SHARED_EXTRA_OUTPUT,
    shared.cache_read,
    shared.cache_creation,
    3,
  );
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  for (const [key, value] of [
    ["host_id", REMOTE_ID],
    ["name", REMOTE_NAME],
    ["url", fx.stub.url],
    ["cursor", "3"],
    ["generation", "44444444-4444-4444-8444-444444444444"],
  ])
    meta.run(key, value);
  db.close();

  mkdirSync(join(fx.env.XDG_CONFIG_HOME, "q-lab/token-atlas"), {
    recursive: true,
  });
  writeFileSync(
    join(fx.env.XDG_CONFIG_HOME, "q-lab/token-atlas/config.json"),
    JSON.stringify({ remotes: [{ url: fx.stub.url, token: "0".repeat(64) }] }),
  );
  const state = {
    [REMOTE_ID]: {
      name: REMOTE_NAME,
      url: fx.stub.url,
      lastAttemptMs: FIXTURE_NOW_MS,
      lastSuccessMs: LAST_SUCCESS_MS,
      lastError: LAST_ERROR,
    },
  };
  writeFileSync(statePath(fx), JSON.stringify(state, null, 2) + "\n");
}

const totals = (stats: Stats): Totals => ({
  input: stats.summary.totalInputTokens,
  output: stats.summary.totalOutputTokens,
  cacheRead: stats.summary.totalCacheReadTokens,
  cacheCreation: stats.summary.totalCacheCreationTokens,
});
const plus = (a: Totals, b: Totals): Totals => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheCreation: a.cacheCreation + b.cacheCreation,
});
const rowTotals = (r: Row): Totals => ({
  input: r.input_tokens,
  output: r.output_tokens,
  cacheRead: r.cache_read,
  cacheCreation: r.cache_creation,
});
const remoteOnly: Totals = REMOTE_ONLY.reduce(plus, {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheCreation: 0,
});

describe("/api/stats with an imported host", () => {
  let fx: Fixture;
  let atlas: AtlasProc | undefined;
  let base = "";
  let baseline: Stats;
  let shared: Row;
  let stateBefore = "";

  const get = (query = "") => fetch(`${base}/api/stats${query}`);
  const stats = async (query = ""): Promise<Stats> => {
    const res = await get(query);
    expect(res.status).toBe(200);
    return res.json();
  };
  const restart = async () => {
    await atlas?.stop();
    atlas = await startAtlas(fx.env, await freePort());
    base = `http://127.0.0.1:${atlas.port}`;
  };

  beforeAll(async () => {
    fx = await makeFixtureHome();
    mkdirSync(dataDir(fx), { recursive: true });
    writeFileSync(join(dataDir(fx), "host-id"), `${LOCAL_ID}\n`);
    writeHomeTranscript(fx);
    rollupUpdate(fx);
    shared = sharedLocalRow(fx);
    await restart();
    baseline = await stats();
    expect((await get(`?host=${LOCAL_ID}`)).status).toBe(400);
    seedRemote(fx, shared);
    stateBefore = readFileSync(statePath(fx), "utf8");
    await restart();
  });

  afterAll(async () => {
    await atlas?.stop();
    await fx?.cleanup();
  });

  test("the single-host baseline carries neither hosts nor dailyByHost", () => {
    expect(baseline.hosts).toBeUndefined();
    expect(baseline.dailyByHost).toBeUndefined();
    expect(baseline.dailyTokensByHost).toBeUndefined();
    expect(baseline.hourlyByHost).toBeUndefined();
    expect(baseline.hourlyTokensByHost).toBeUndefined();
  });

  test("hosts lists local, the remote by id, then the pseudo-host", async () => {
    const body = await stats();
    expect(body.hosts.map((h: Stats) => h.id)).toEqual([
      LOCAL_ID,
      REMOTE_ID,
      PSEUDO_ID,
    ]);
    const [local, remote, pseudo] = body.hosts;
    expect(local).toMatchObject({
      local: true,
      sharesLedger: true,
      lastSuccessMs: null,
      error: null,
    });
    expect(typeof local.name).toBe("string");
    expect(remote).toEqual({
      id: REMOTE_ID,
      name: REMOTE_NAME,
      local: false,
      sharesLedger: false,
      lastSuccessMs: LAST_SUCCESS_MS,
      error: LAST_ERROR,
    });
    expect(pseudo).toEqual({
      id: PSEUDO_ID,
      name: `Unattributed (${REMOTE_NAME}, ${local.name})`,
      local: false,
      sharesLedger: false,
      lastSuccessMs: null,
      error: null,
    });
  });

  test("host=all counts the shared request once, at its largest copy", async () => {
    const all = totals(await stats("?host=all"));
    const expected = plus(totals(baseline), remoteOnly);
    expected.output += SHARED_EXTRA_OUTPUT;
    expect(all).toEqual(expected);
    expect(await stats()).toEqual(await stats("?host=all"));
  });

  test("host=<remote> totals only that host's own requests", async () => {
    const body = await stats(`?host=${REMOTE_ID}`);
    expect(totals(body)).toEqual(remoteOnly);
  });

  test("host=<pseudo> holds the shared request with its max fields", async () => {
    const body = await stats(`?host=${encodeURIComponent(PSEUDO_ID)}`);
    const expected = rowTotals(shared);
    expected.output += SHARED_EXTRA_OUTPUT;
    expect(totals(body)).toEqual(expected);
  });

  test("host=<local> keeps every local provider's figures", async () => {
    const body = await stats(`?host=${LOCAL_ID}`);
    const expected = totals(baseline);
    const sharedTotals = rowTotals(shared);
    expect(totals(body)).toEqual({
      input: expected.input - sharedTotals.input,
      output: expected.output - sharedTotals.output,
      cacheRead: expected.cacheRead - sharedTotals.cacheRead,
      cacheCreation: expected.cacheCreation - sharedTotals.cacheCreation,
    });
    const providerTokens = (s: Stats, provider: string) =>
      s.byModel.filter((m: Stats) => m.provider === provider);
    for (const provider of ["codex", "opencode"])
      expect(providerTokens(body, provider)).toEqual(
        providerTokens(baseline, provider),
      );
  });

  test("per-host usage sums to every merged row and model, and ignores the filter", async () => {
    const all = await stats();
    const filtered = await stats(`?host=${REMOTE_ID}`);
    const cost = (row: Stats) =>
      Object.fromEntries(
        Object.entries(row.usageByModel as Record<string, Stats>).map(
          ([model, usage]) => [model, usage.costUSD],
        ),
      );
    const tokens = (row: Stats) => row.tokensByModel;
    const series: [string, string, Stats[], string, (row: Stats) => Stats][] = [
      ["dailyByHost", "date", all.daily, "costUSD", cost],
      ["dailyTokensByHost", "date", all.daily, "tokens", tokens],
      ["hourlyByHost", "timestampMs", all.hourlyUsage, "costUSD", cost],
      ["hourlyTokensByHost", "timestampMs", all.hourlyUsage, "tokens", tokens],
    ];
    for (const [field, key, rows, metric, byModel] of series) {
      const periods = all[field] as Record<
        string,
        Record<string, Record<string, number>>
      >;
      const ids = new Set(
        Object.values(periods).flatMap((p) => Object.keys(p)),
      );
      expect(ids).toEqual(new Set([LOCAL_ID, REMOTE_ID, PSEUDO_ID]));
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const sums: Record<string, number> = {};
        for (const models of Object.values(periods[row[key]] ?? {}))
          for (const [model, value] of Object.entries(models))
            sums[model] = (sums[model] ?? 0) + value;
        const total = Object.values(sums).reduce((a, b) => a + b, 0);
        expect(total).toBeCloseTo(row[metric], 9);
        for (const [model, value] of Object.entries(byModel(row)))
          expect(sums[model] ?? 0).toBeCloseTo(value as number, 9);
      }
      expect(filtered[field]).toEqual(periods);
    }
    expect(filtered.hosts).toEqual(all.hosts);
  });

  test("project rows are home-relative and one project across homes is one row", async () => {
    const body = await stats();
    const paths: string[] = body.projects.map((p: Stats) => p.path);
    expect(paths.filter((p) => p === "~/proj-x")).toHaveLength(1);
    expect(paths.some((p) => p.startsWith(fx.home))).toBe(false);
    expect(paths.some((p) => p.startsWith("/Users/"))).toBe(false);
    const row = body.projects.find((p: Stats) => p.path === "~/proj-x");
    expect(row.claudeTokens).toBe(
      11 +
        22 +
        REMOTE_ONLY.reduce(
          (n, r) => n + r.input + r.output + r.cacheRead + r.cacheCreation,
          0,
        ),
    );
  });

  test("an unknown host answers 400 and switching hosts never shares an ETag", async () => {
    const bogus = await get("?host=bogus");
    expect(bogus.status).toBe(400);
    expect(await bogus.json()).toEqual({ error: "unknown host" });
    const etags = await Promise.all(
      ["", "?host=all", `?host=${REMOTE_ID}`, `?host=${LOCAL_ID}`].map(
        async (q) => (await get(q)).headers.get("etag"),
      ),
    );
    expect(etags[0]).toBe(etags[1]);
    expect(new Set(etags.slice(1)).size).toBe(3);
  });

  test("no request pulled the seeded remote", () => {
    expect(readFileSync(statePath(fx), "utf8")).toBe(stateBefore);
    expect(fx.stub.requests.some((r) => r.path === "/api/export")).toBe(false);
  });
});

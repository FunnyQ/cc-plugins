import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tempRoot } from "./review";

const scratch = mkdtempSync(join(tmpdir(), "mimir-review-cli-"));
const sessions: string[] = [];
afterAll(async () => {
  for (const dir of sessions) run(["stop", "--dir", dir]);
  await Bun.sleep(300);
  for (const dir of [...sessions, scratch])
    rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
});

const script = join(import.meta.dir, "review.ts");
const run = (args: string[]) => {
  const p = Bun.spawnSync(["bun", script, ...args]);
  return {
    code: p.exitCode,
    out: p.stdout.toString(),
    err: p.stderr.toString(),
  };
};
const runAsync = async (args: string[]) => {
  const p = Bun.spawn(["bun", script, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  return { code: await p.exited, out, err };
};
const file = (name: string, body: unknown) => {
  const path = join(scratch, name);
  writeFileSync(path, JSON.stringify(body));
  return path;
};
const proposals = {
  mode: "session",
  source: "s1",
  repo: "/r",
  language: "zh-TW",
  items: [
    {
      id: "k1",
      group: "keep",
      summary: "s",
      quote: "q",
      writes: [{ path: "CLAUDE.md", action: "append", text: "t" }],
    },
  ],
};
const open = () => {
  const r = run(["open", file("p.json", proposals), "--no-open"]);
  expect(r.code).toBe(0);
  const url = r.out.match(/^url: (.+)$/m)![1];
  const dir = r.out.match(/^dir: (.+)$/m)![1];
  sessions.push(dir);
  return { url, dir };
};

test("keeps scratch under the q-lab tree", () => {
  expect(tempRoot("darwin")).toBe("/tmp/q-lab/mimir/reflection");
  expect(tempRoot("win32")).toEndWith(join("q-lab", "mimir", "reflection"));
});

test("refuses a malformed proposals file with exit 2", () => {
  const r = run(["open", file("bad.json", { mode: "session" }), "--no-open"]);
  expect(r.code).toBe(2);
  expect(r.err).toContain("proposals error");
});

test("every command after open needs --dir", () => {
  expect(run(["wait"]).code).toBe(1);
  expect(run(["stop"]).err).toContain("--dir");
});

test("wait refuses a timeout that is not a number", () => {
  const { dir } = open();
  const r = run(["wait", "--dir", dir, "--timeout", "abc"]);
  expect(r.code).toBe(1);
  expect(r.err).toContain("--timeout");
  expect(run(["wait", "--dir", dir, "--timeout"]).code).toBe(1);
  expect(run(["wait", "--dir", dir, "--timeout", ""]).code).toBe(1);
});

test("stop forgets the server, so a second stop signals nothing", () => {
  const { dir } = open();
  expect(run(["stop", "--dir", dir]).out).toContain("stopped");
  expect(existsSync(join(dir, "server.json"))).toBe(false);
  expect(run(["stop", "--dir", dir]).code).toBe(1);
});

test("wait exits 4 when the page never loads", () => {
  const { dir } = open();
  expect(
    run(["wait", "--dir", dir, "--timeout", "5", "--load-timeout", "0.3"]).code,
  ).toBe(4);
});

test("open, decide, wait, report, stop", async () => {
  const { url, dir } = open();
  expect((await fetch(url)).status).toBe(200);
  expect(run(["wait", "--dir", dir, "--timeout", "0.3"]).code).toBe(3);

  const res = await fetch(url + "apply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mode: "review",
      items: [{ id: "k1", decision: "approve" }],
    }),
  });
  expect(res.status).toBe(200);
  const waited = run(["wait", "--dir", dir, "--timeout", "2"]);
  expect(waited.code).toBe(0);
  expect(JSON.parse(waited.out).approved[0].id).toBe("k1");

  expect(
    run([
      "report",
      "--dir",
      dir,
      file("r-bad.json", { items: [{ id: "zz", writes: [] }] }),
    ]).code,
  ).toBe(2);
  const reporting = runAsync([
    "report",
    "--dir",
    dir,
    file("r.json", {
      items: [{ id: "k1", writes: [{ ok: true, file: "CLAUDE.md" }] }],
    }),
  ]);
  let fetched = 204;
  for (let i = 0; i < 50 && fetched !== 200; i++) {
    await Bun.sleep(100);
    fetched = (await fetch(url + "results")).status;
  }
  const reported = await reporting;
  expect(reported.code).toBe(0);
  expect(reported.out).toContain("page has the results");

  expect(run(["stop", "--dir", dir]).code).toBe(0);
  await Bun.sleep(200);
  expect(
    fetch(url).then(
      () => "up",
      () => "down",
    ),
  ).resolves.toBe("down");
});

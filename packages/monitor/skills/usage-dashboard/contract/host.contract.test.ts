import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_BIN } from "./launcher";

type Result = { code: number; stdout: string; stderr: string };
type Sandbox = {
  root: string;
  env: Record<string, string>;
  config: string;
  hosts: string;
};

const sandboxes: string[] = [];
afterEach(() => {
  for (const dir of sandboxes.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function sandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), "atlas-host-"));
  sandboxes.push(root);
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: root,
    XDG_DATA_HOME: join(root, "data"),
    XDG_CONFIG_HOME: join(root, "config"),
    COCKPIT_HOME: join(root, "cockpit"),
    COCKPIT_PLUGIN_ROOT: join(root, "plugin root"),
  };
  return {
    root,
    env,
    config: join(root, "config/q-lab/token-atlas/config.json"),
    hosts: join(root, "data/q-lab/token-atlas/hosts"),
  };
}

function host(box: Sandbox, ...args: string[]): Result {
  const proc = Bun.spawnSync(
    [process.env.COCKPIT_BIN || DEFAULT_BIN, "atlas", "host", ...args],
    {
      env: box.env,
    },
  );
  return {
    code: proc.exitCode ?? -1,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

const readConfig = (box: Sandbox) =>
  JSON.parse(readFileSync(box.config, "utf8"));
const TOKEN_A = "a".repeat(64);
const TOKEN_B = "b".repeat(64);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("cockpit atlas host", () => {
  test("list shows this machine, then remotes without tokens", () => {
    const box = sandbox();
    const first = host(box, "list");
    expect(first.code).toBe(0);
    const lines = first.stdout.trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("(this machine)");
    expect(lines[0].split(/\s+/)[0]).toMatch(UUID);

    expect(host(box, "add", "http://h:5939", TOKEN_A).code).toBe(0);
    const after = host(box, "list");
    expect(after.code).toBe(0);
    expect(after.stdout).toContain("http://h:5939");
    expect(after.stdout).toContain("never synced");
    expect(after.stdout + after.stderr).not.toContain(TOKEN_A);
  });

  test("add dedupes by normalized url and rejects paths, queries and junk", () => {
    const box = sandbox();
    expect(host(box, "add", "http://h:5939", TOKEN_A).code).toBe(0);
    expect(host(box, "add", "http://h:5939", TOKEN_B).code).toBe(0);
    expect(readConfig(box).remotes).toEqual([
      { url: "http://h:5939", token: TOKEN_B },
    ]);
    expect(host(box, "add", "http://h:5939/", TOKEN_A).code).toBe(0);
    expect(readConfig(box).remotes).toEqual([
      { url: "http://h:5939", token: TOKEN_A },
    ]);

    const before = readFileSync(box.config, "utf8");
    for (const bad of [
      "ftp://h",
      "http://",
      "not a url",
      "http://h:5939/sub",
      "http://h:5939/?x=1",
      "http://h:5939#x",
      "http://h :5939",
    ]) {
      expect(host(box, "add", bad, TOKEN_B).code).toBe(2);
      expect(readFileSync(box.config, "utf8")).toBe(before);
    }
  });

  test("remove by url, by id renames the db, unmatched exits 1", () => {
    const box = sandbox();
    host(box, "add", "http://a:5939", TOKEN_A);
    expect(host(box, "remove", "http://a:5939").code).toBe(0);
    expect(readConfig(box).remotes).toEqual([]);
    host(box, "add", "http://a:5939", TOKEN_A);
    expect(host(box, "remove", "http://a:5939/").code).toBe(0);
    expect(readConfig(box).remotes).toEqual([]);

    const id = crypto.randomUUID();
    host(box, "add", "http://b:5939", TOKEN_B);
    mkdirSync(box.hosts, { recursive: true });
    const db = new Database(join(box.hosts, id + ".db"));
    db.run("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)");
    db.close();
    const state = JSON.stringify({
      [id]: {
        name: "b",
        url: "http://b:5939",
        lastAttemptMs: 1,
        lastSuccessMs: 1,
        lastError: null,
      },
    });
    writeFileSync(join(box.hosts, "state.json"), state);

    expect(host(box, "remove", id).code).toBe(0);
    expect(readConfig(box).remotes).toEqual([]);
    const files = readdirSync(box.hosts);
    expect(files).not.toContain(id + ".db");
    expect(
      files.some((f) => new RegExp("^" + id + "\\.db\\.removed-\\d+$").test(f)),
    ).toBe(true);
    expect(readFileSync(join(box.hosts, "state.json"), "utf8")).toBe(state);

    expect(host(box, "remove", "http://nobody:1").code).toBe(1);
    expect(host(box, "remove", "garbage").code).toBe(1);
  });

  test("listen writes a token, prints the setup, and keeps the token", () => {
    const box = sandbox();
    const root = box.env.COCKPIT_PLUGIN_ROOT;
    const shim = root + "/skills/cockpit/bin/cockpit";
    const out = host(box, "listen", "127.0.0.1:5939");
    expect(out.code).toBe(0);
    const token = readConfig(box).listen.token;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(readConfig(box).listen.addr).toBe("127.0.0.1:5939");
    const lines = out.stdout.split("\n").map((l) => l.trim());
    expect(lines.filter((l) => l.includes(token)).length).toBeGreaterThan(0);
    expect(
      lines.some(
        (l) =>
          l.startsWith(shim) &&
          l.includes("atlas host add http://127.0.0.1:5939 " + token),
      ),
    ).toBe(true);
    expect(
      lines.some(
        (l) => l.startsWith(shim) && l.endsWith("atlas serve --no-open"),
      ),
    ).toBe(true);
    expect(out.stdout).toContain("plain HTTP");
    expect(out.stdout).toContain(
      'ExecStart="' + shim + '" atlas serve --no-open',
    );
    expect(out.stdout).toContain(
      'Environment="COCKPIT_PLUGIN_ROOT=' + root + '"',
    );
    expect(out.stdout).toContain("<key>COCKPIT_PLUGIN_ROOT</key>");
    expect(out.stdout).not.toContain("stop it, then start the unit");

    mkdirSync(box.env.COCKPIT_HOME, { recursive: true });
    writeFileSync(
      join(box.env.COCKPIT_HOME, "atlas.json"),
      JSON.stringify({ pid: process.pid, port: 5938, root: "/x" }),
    );
    const again = host(box, "listen", "127.0.0.1:5939");
    expect(again.code).toBe(0);
    expect(readConfig(box).listen.token).toBe(token);
    expect(again.stdout).toContain(String(process.pid));
    expect(again.stdout).toContain("stop it, then start the unit");

    expect(host(box, "listen", "not-an-addr").code).toBe(2);
    expect(host(box, "unlisten").code).toBe(0);
    expect(readConfig(box).listen).toBeUndefined();
  });

  test("an unparseable config exits 1 naming the file", () => {
    const box = sandbox();
    mkdirSync(join(box.config, ".."), { recursive: true });
    writeFileSync(box.config, "{nope");
    const out = host(box, "list");
    expect(out.code).toBe(1);
    expect(out.stderr).toContain(box.config);
  });

  test("bare atlas usage names host", () => {
    const proc = Bun.spawnSync([
      process.env.COCKPIT_BIN || DEFAULT_BIN,
      "atlas",
    ]);
    expect(proc.stderr.toString()).toContain("host");
  });
});

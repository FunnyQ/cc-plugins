import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { baseEnv, cleanup, freePort, makeHomes, run } from "./fixtures";

let h: ReturnType<typeof makeHomes>;
const pidIn = (file: string): number | undefined => {
  const path = join(h.cockpitHome, file);
  return existsSync(path)
    ? JSON.parse(readFileSync(path, "utf8")).pid
    : undefined;
};
const deadPid = () => {
  const child = Bun.spawnSync(["true"]);
  return child.pid;
};
const answers = async (port: number) => {
  for (let i = 0; i < 50; i++) {
    try {
      return (await fetch(`http://127.0.0.1:${port}/api/export`)).status;
    } catch {
      await Bun.sleep(100);
    }
  }
  return undefined;
};
beforeEach(() => {
  h = makeHomes();
});
afterEach(() => {
  for (const pid of [pidIn("daemon.json"), pidIn("atlas.json")]) {
    if (!pid) continue;
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
  cleanup(h.root);
});

describe("cockpit ensure-daemon", () => {
  test("spawns a daemon, prints its coordinates as one JSON line, and reuses it", async () => {
    // The default port 5858 may hold the developer's real daemon.
    const want = await freePort();
    const env = baseEnv(h, { COCKPIT_SERVER_PORT: String(want) });
    const first = run("cli", ["ensure-daemon"], { env });
    expect(first.stderr).toBe("");
    expect(first.exitCode).toBe(0);
    expect(first.stdout.endsWith("\n")).toBe(true);
    expect(first.stdout.trim().split("\n")).toHaveLength(1);
    const { port, token } = JSON.parse(first.stdout);
    expect(port).toBe(want);
    expect(typeof token).toBe("string");

    const res = await fetch(`http://127.0.0.1:${port}/api/token`);
    expect(res.ok).toBe(true);
    expect((await res.json()).token).toBe(token);

    const second = run("cli", ["ensure-daemon"], { env });
    expect(second).toEqual({ exitCode: 0, stdout: first.stdout, stderr: "" });
    expect(existsSync(join(h.cockpitHome, "atlas.json"))).toBe(false);
  }, 20000);

  test("restarts a dead atlas server on its last port when this host shares usage, and reuses a live one", async () => {
    const exportPort = await freePort();
    const atlasPort = await freePort();
    mkdirSync(join(h.configHome, "q-lab/token-atlas"), { recursive: true });
    writeFileSync(
      join(h.configHome, "q-lab/token-atlas/config.json"),
      JSON.stringify({
        listen: { addr: `127.0.0.1:${exportPort}`, token: "0a".repeat(32) },
      }),
    );
    writeFileSync(
      join(h.cockpitHome, "atlas.json"),
      JSON.stringify({ pid: deadPid(), port: atlasPort, root: "/gone" }),
    );
    const env = baseEnv(h, { COCKPIT_SERVER_PORT: String(await freePort()) });

    expect(run("cli", ["ensure-daemon"], { env }).exitCode).toBe(0);
    expect(await answers(exportPort)).toBe(401);
    const atlas = JSON.parse(
      readFileSync(join(h.cockpitHome, "atlas.json"), "utf8"),
    );
    expect(atlas.port).toBe(atlasPort);

    expect(run("cli", ["ensure-daemon"], { env }).exitCode).toBe(0);
    await Bun.sleep(500);
    expect(pidIn("atlas.json")).toBe(atlas.pid);
  }, 20000);
});

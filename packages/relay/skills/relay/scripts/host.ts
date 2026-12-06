import { statSync } from "node:fs";
import { basename } from "node:path";

export type Host = "herdr" | "app" | "rex";

export type HostProbe = {
  socketAlive: (path: string) => boolean;
  ancestors: () => string[];
};

// A herdr-core daemon started from a herdr pane hands HERDR_* to every
// herdr-app terminal, and a multiplexer started inside another inherits its
// env, so the env alone cannot say which host this is.
export function hostOf(
  env: Record<string, string | undefined>,
  probe: HostProbe = LIVE,
): Host | null {
  const socket = env.HERDR_SOCKET_PATH;
  const live: Host[] = [];
  if (env.HERDR_ENV === "1" && !!socket && probe.socketAlive(socket)) {
    live.push("herdr");
  }
  if (env.HC_TERMINAL_ID) live.push("app");
  if (env.REX_BLOCK && rexAlive(env.REX_SERVER, probe)) live.push("rex");
  if (live.length < 2) return live[0] ?? null;
  for (const exe of probe.ancestors()) {
    const host = NEAREST[basename(exe)];
    if (host && live.includes(host)) return host;
  }
  return live[0];
}

const NEAREST: Record<string, Host> = {
  "herdr-core": "app",
  herdr: "herdr",
  rex: "rex",
};

function rexAlive(server: string | undefined, probe: HostProbe): boolean {
  if (!server?.startsWith("unix://")) return true;
  return probe.socketAlive(decodeURIComponent(server.slice("unix://".length)));
}

const LIVE: HostProbe = {
  socketAlive(path) {
    try {
      return statSync(path).isSocket();
    } catch {
      return false;
    }
  },
  ancestors() {
    let out: string;
    try {
      out = Bun.spawnSync([
        "ps",
        "-A",
        "-o",
        "pid=,ppid=,comm=",
      ]).stdout.toString();
    } catch {
      return [];
    }
    const rows = new Map<number, { ppid: number; comm: string }>();
    for (const line of out.split("\n")) {
      const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/);
      if (match) rows.set(+match[1], { ppid: +match[2], comm: match[3] });
    }
    const chain: string[] = [];
    let pid = process.ppid;
    while (pid > 1 && rows.has(pid) && chain.length < 64) {
      const row = rows.get(pid)!;
      chain.push(row.comm);
      pid = row.ppid;
    }
    return chain;
  },
};

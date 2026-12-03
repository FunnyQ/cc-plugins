import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import {
  parseDecisions,
  parseProposals,
  type Decisions,
  type Proposals,
} from "./proposals";

const ASSETS = resolve(import.meta.dir, "../assets");
const LIBS = new Set(["strings"]);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
};
// idle shutdown, 4h; a review that runs longer reopens with `review.ts open`
const IDLE_MS = 4 * 60 * 60 * 1000;

const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

type Applied = { seq: number; at: string; decisions: Decisions };

const path = {
  proposals: (dir: string) => join(dir, "proposals.json"),
  decisions: (dir: string) => join(dir, "decisions.json"),
  consumed: (dir: string) => join(dir, "consumed"),
  waiting: (dir: string) => join(dir, "waiting.pid"),
  loaded: (dir: string) => join(dir, "loaded"),
  results: (dir: string) => join(dir, "reported.json"),
  seen: (dir: string) => join(dir, "results-seen"),
};

export const resultsPath = path.results;
export const deliveredDecisions = (dir: string) =>
  readApplied(dir)?.decisions ?? null;

function readApplied(dir: string): Applied | null {
  try {
    return JSON.parse(readFileSync(path.decisions(dir), "utf8"));
  } catch {
    return null;
  }
}

function readConsumed(dir: string): number {
  try {
    return Number(readFileSync(path.consumed(dir), "utf8")) || 0;
  } catch {
    return 0;
  }
}

export function loadProposals(dir: string): Proposals {
  const parsed = parseProposals(
    JSON.parse(readFileSync(path.proposals(dir), "utf8")),
  );
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}

export type WaitOutcome =
  | { kind: "decisions"; value: Decisions }
  | { kind: "timeout" }
  | { kind: "unloaded" };

export async function waitForDecisions(
  dir: string,
  timeoutMs: number,
  loadTimeoutMs: number,
): Promise<WaitOutcome> {
  writeFileSync(path.waiting(dir), String(process.pid));
  try {
    const start = Date.now();
    while (true) {
      const applied = readApplied(dir);
      if (applied && applied.seq > readConsumed(dir)) {
        writeFileSync(path.consumed(dir), String(applied.seq));
        return { kind: "decisions", value: applied.decisions };
      }
      const elapsed = Date.now() - start;
      if (!existsSync(path.loaded(dir)) && elapsed >= loadTimeoutMs)
        return { kind: "unloaded" };
      if (elapsed >= timeoutMs) return { kind: "timeout" };
      await Bun.sleep(Math.min(200, Math.max(0, timeoutMs - elapsed)));
    }
  } finally {
    rmSync(path.waiting(dir), { force: true });
  }
}

export async function waitForResultsSeen(
  dir: string,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(path.seen(dir))) return true;
    await Bun.sleep(100);
  }
  return existsSync(path.seen(dir));
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, "content-type": "application/json" },
  });

const notFound = () =>
  new Response("not found", { status: 404, headers: HEADERS });

function asset(route: string): Response {
  const file = resolve(ASSETS, route);
  if (!file.startsWith(ASSETS + sep) || !existsSync(file)) return notFound();
  return new Response(Bun.file(file), {
    headers: {
      ...HEADERS,
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    },
  });
}

export function startServer({ dir, port = 0 }: { dir: string; port?: number }) {
  const nonce = crypto.randomUUID().slice(0, 12);
  const transpiler = new Bun.Transpiler({ loader: "ts" });
  const proposals = loadProposals(dir);
  let lastHit = Date.now();

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(req) {
      lastHit = Date.now();
      if (req.headers.get("host") !== own.host) return notFound();
      const url = new URL(req.url);
      const prefix = `/${nonce}/`;
      if (!url.pathname.startsWith(prefix)) return notFound();
      const route = decodeURIComponent(url.pathname.slice(prefix.length));

      if (req.method === "POST" && route === "apply") {
        const origin = req.headers.get("origin");
        if (origin !== null && origin !== own.origin)
          return json({ error: "cross-origin request" }, 403);
        const type = req.headers.get("content-type") ?? "";
        if (type.split(";")[0].trim().toLowerCase() !== "application/json")
          return json({ error: "body must be application/json" }, 415);
        let raw: unknown;
        try {
          raw = await req.json();
        } catch {
          return json({ error: "body must be JSON" }, 400);
        }
        const parsed = parseDecisions(raw, proposals);
        if (!parsed.ok) return json({ error: parsed.error }, 400);
        const earlier = readApplied(dir);
        if (earlier) {
          if (
            JSON.stringify(earlier.decisions) !== JSON.stringify(parsed.value)
          )
            return json({ error: "this review was already applied" }, 409);
          return json({ seq: earlier.seq, at: earlier.at });
        }
        const applied: Applied = {
          seq: 1,
          at: new Date().toISOString(),
          decisions: parsed.value,
        };
        writeFileSync(path.decisions(dir), JSON.stringify(applied, null, 2));
        return json({ seq: applied.seq, at: applied.at });
      }
      if (req.method !== "GET")
        return new Response("method not allowed", {
          status: 405,
          headers: HEADERS,
        });

      if (route === "") {
        writeFileSync(path.loaded(dir), new Date().toISOString());
        return asset("review.html");
      }
      if (route === "proposals.json") return json(proposals);
      if (route === "results") {
        if (!existsSync(path.results(dir)))
          return new Response(null, { status: 204, headers: HEADERS });
        const body = readFileSync(path.results(dir), "utf8");
        writeFileSync(path.seen(dir), new Date().toISOString());
        return new Response(body, {
          headers: { ...HEADERS, "content-type": "application/json" },
        });
      }
      if (route === "decisions") {
        const applied = readApplied(dir);
        if (!applied)
          return new Response(null, { status: 204, headers: HEADERS });
        return json(applied.decisions);
      }
      if (route === "status")
        return json({
          seq: readApplied(dir)?.seq ?? 0,
          consumed: readConsumed(dir),
        });
      if (
        route.startsWith("lib/") &&
        route.endsWith(".js") &&
        LIBS.has(route.slice(4, -3))
      ) {
        const source = readFileSync(
          join(import.meta.dir, `${route.slice(4, -3)}.ts`),
          "utf8",
        );
        return new Response(transpiler.transformSync(source), {
          headers: { ...HEADERS, "content-type": TYPES[".js"] },
        });
      }
      return asset(route);
    },
  });

  const own = new URL(`http://127.0.0.1:${server.port}`);

  const idle = setInterval(() => {
    if (Date.now() - lastHit <= IDLE_MS) return;
    rmSync(join(dir, "server.json"), { force: true });
    process.exit(0);
  }, 60_000);

  return {
    port: server.port as number,
    nonce,
    stop() {
      clearInterval(idle);
      server.stop(true);
    },
  };
}

if (import.meta.main) {
  const dir = process.argv[process.argv.indexOf("--dir") + 1];
  const { port, nonce } = startServer({ dir });
  writeFileSync(
    join(dir, "server.json"),
    JSON.stringify({ pid: process.pid, port, nonce }),
  );
}

import { isAbsolute, join, resolve } from "node:path";
import { removeRecord, writeRecord } from "./daemon-record";
import { readLog, runLogPath } from "../../flightplan/scripts/lib/flightlog";
import { detectSource, loadGraph, loadGraphPlan } from "./graph-source";
import { eventsHandler, readRunId } from "./events-api";
import { aggregateFleet } from "./fleet";
import {
  main as launchMain,
  parseArgs as parsePlanArgs,
  validatePlanDir,
} from "./launch";
import { serveStatic } from "./static-serve";
import { createTranscriptReader, isLocalHost } from "./transcript";
import { buildTreePayload, loadPlan } from "./tree-api";
import { attributeUsage } from "./usage-attribute";
import { createTranscriptSource } from "./usage-source";

const distRoot = resolve(import.meta.dir, "..", "dashboard", "dist");

export type FlightdeckOptions =
  | { ok: true; plan: string; port: number; projectsRoot?: string }
  | { ok: false; message: string };

export function parseArgs(argv: string[]): FlightdeckOptions {
  const parsed = parsePlanArgs(argv);

  if (!parsed.ok) {
    return { ok: false, message: parsed.message };
  }

  const validation = validatePlanDir(parsed.args.plan);

  if (!validation.ok) {
    return { ok: false, message: validation.message };
  }

  // Not a launcher flag — it points a manual gate at a fixture transcript dir.
  // `lib/args.ts` is not reused: it reports by exiting the process, and this is a pure
  // parser its own unit tests call, so an exit would take the test runner down with it.
  const projectsRootIndex = argv.indexOf("--projects-root");
  const projectsRoot =
    projectsRootIndex === -1 ? undefined : argv[projectsRootIndex + 1];

  if (
    projectsRootIndex !== -1 &&
    (projectsRoot === undefined || projectsRoot.startsWith("--"))
  ) {
    return { ok: false, message: "Missing value after --projects-root" };
  }

  return {
    ok: true,
    plan: parsed.args.plan,
    port: parsed.args.port,
    projectsRoot,
  };
}

export async function createServer(
  plan: string,
  port: number,
  projectsRoot?: string,
): Promise<Bun.Server<unknown>> {
  const deckSource = detectSource(plan);
  if (!isAbsolute(plan) || deckSource === "none") {
    throw new Error(
      "plan must be absolute and contain a tasks/ directory or a graph.json file",
    );
  }

  const graphRepoRoot = async () =>
    deckSource === "graph"
      ? (await loadGraph(plan)).repoRoot || undefined
      : undefined;

  let transcripts: ReturnType<typeof createTranscriptSource> | undefined;
  const readTranscript = createTranscriptReader(async () => {
    const runId = deckSource === "graph" ? readRunId(plan) : undefined;
    if (deckSource === "graph" && runId === undefined) return new Map();
    transcripts ??= createTranscriptSource(
      plan,
      projectsRoot,
      await graphRepoRoot(),
    );
    const rows = aggregateFleet(await readLog(runLogPath(plan)));
    return attributeUsage(rows, transcripts.read(runId)).files;
  });

  let server: Bun.Server<unknown>;

  try {
    server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      async fetch(request) {
        const url = new URL(request.url);

        if (url.pathname === "/api/health") {
          return Response.json({
            flightdeck: true,
            pid: process.pid,
            plan,
          });
        }

        if (url.pathname === "/api/tree") {
          const loaded = await (deckSource === "graph"
            ? loadGraphPlan(plan)
            : loadPlan(plan));
          const result = buildTreePayload({ ...loaded, deckSource });
          return new Response(JSON.stringify(result), {
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url.pathname === "/api/events") {
          return eventsHandler(request, runLogPath(plan), plan, {
            projectsRoot,
            repoRoot: await graphRepoRoot(),
            deckSource,
          });
        }

        if (url.pathname === "/api/transcript") {
          return isLocalHost(request.headers.get("Host"))
            ? readTranscript(request)
            : new Response("Forbidden", { status: 403 });
        }

        return serveStatic(distRoot, url.pathname);
      },
    });
  } catch {
    throw new Error(`port ${port} is already in use`);
  }

  try {
    writeRecord({
      pid: process.pid,
      port: server.port!,
      root: import.meta.dir,
      plan,
    });
  } catch (error) {
    await server.stop(true);
    throw error;
  }

  return server;
}

async function main(): Promise<void> {
  if (!Bun.argv.slice(2).includes("--serve")) {
    await launchMain();
    return;
  }

  const options = parseArgs(Bun.argv.slice(2));

  if (!options.ok) {
    console.error(`flightdeck error: ${options.message}`);
    process.exit(2);
  }

  const server = await createServer(
    options.plan,
    options.port,
    options.projectsRoot,
  );
  const shutdown = async () => {
    removeRecord();
    await server.stop();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (import.meta.main) {
  main().catch((error: Error) => {
    console.error("flightdeck error:", error.message);
    process.exit(1);
  });
}

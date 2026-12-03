#!/usr/bin/env bun
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseProposals, parseResults } from "./proposals";
import {
  deliveredDecisions,
  resultsPath,
  waitForDecisions,
  waitForResultsSeen,
} from "./server";

export function tempRoot(platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32")
    return join(tmpdir(), "q-lab", "mimir", "reflection");
  return "/tmp/q-lab/mimir/reflection";
}

type Args = {
  command: string | undefined;
  positional: string[];
  flags: Record<string, string | true>;
};

function parseArgs(argv: string[]): Args {
  const args: Args = { command: undefined, positional: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        args.flags[token.slice(2)] = next;
        i++;
      } else args.flags[token.slice(2)] = true;
    } else if (args.command === undefined) args.command = token;
    else args.positional.push(token);
  }
  return args;
}

const USAGE = `usage:
  review.ts open <proposals.json> [--no-open]          start a review; prints url and dir
  review.ts wait --dir D [--timeout S] [--load-timeout S]
                                                       block until Apply (default 540s); prints one JSON line
                                                       exit 3: no Apply yet, run wait again
                                                       exit 4: the page never loaded (default 60s); review in chat
  review.ts report --dir D <results.json>              show the write results on the page
  review.ts url --dir D                                print the page url
  review.ts stop --dir D                               stop the review's server`;

type Session = { pid: number; port: number; nonce: string };

function die(message: string, code: number): never {
  console.error(message);
  process.exit(code);
}

function sessionDir(flags: Args["flags"]): string {
  if (typeof flags.dir !== "string") die(`--dir is required\n${USAGE}`, 1);
  return flags.dir as string;
}

function secondsFlag(
  flags: Args["flags"],
  name: string,
  fallback: number,
): number {
  const raw = flags[name];
  if (raw === undefined) return fallback;
  const value =
    typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(value) || value < 0)
    die(`--${name} takes a number of seconds\n${USAGE}`, 1);
  return value;
}

function readSession(dir: string): Session {
  const file = join(dir, "server.json");
  if (!existsSync(file)) die(`no review server in ${dir}`, 1);
  return JSON.parse(readFileSync(file, "utf8"));
}

const pageUrl = (s: Session) => `http://127.0.0.1:${s.port}/${s.nonce}/`;

function openInBrowser(url: string) {
  const cmd =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", "", url]
        : ["xdg-open", url];
  Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore" });
}

function readJson(path: string, label: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    die(`${label} error: ${(error as Error).message}`, 2);
  }
}

async function open(args: Args) {
  const source = args.positional[0];
  if (!source) die(USAGE, 1);
  const parsed = parseProposals(readJson(resolve(source), "proposals"));
  if (!parsed.ok) die(`proposals error: ${parsed.error}`, 2);

  mkdirSync(tempRoot(), { recursive: true });
  const dir = mkdtempSync(join(tempRoot(), "review-"));
  copyFileSync(resolve(source), join(dir, "proposals.json"));
  const log = openSync(join(dir, "server.log"), "a");
  const child = Bun.spawn(
    ["bun", join(import.meta.dir, "server.ts"), "--dir", dir],
    {
      stdout: log,
      stderr: log,
      stdin: "ignore",
      detached: true,
    },
  );
  child.unref();
  closeSync(log);

  const deadline = Date.now() + 5000;
  while (!existsSync(join(dir, "server.json"))) {
    if (child.exitCode !== null || Date.now() > deadline)
      die(`server did not start; see ${join(dir, "server.log")}`, 1);
    await Bun.sleep(50);
  }
  const url = pageUrl(readSession(dir));
  console.log(`url: ${url}\ndir: ${dir}`);
  if (!args.flags["no-open"]) openInBrowser(url);
}

async function report(args: Args) {
  const dir = sessionDir(args.flags);
  readSession(dir);
  const source = args.positional[0];
  if (!source) die(USAGE, 1);
  const decisions = deliveredDecisions(dir);
  if (decisions?.mode !== "review")
    die("no review decisions to report on: run wait first", 1);
  const parsed = parseResults(
    readJson(resolve(source), "results"),
    decisions.approved,
  );
  if (!parsed.ok) die(`results error: ${parsed.error}`, 2);
  const tmp = resultsPath(dir) + ".tmp";
  writeFileSync(tmp, JSON.stringify(parsed.value));
  renameSync(tmp, resultsPath(dir));
  const seen = await waitForResultsSeen(dir, 10_000);
  console.log(
    seen
      ? "reported: the page has the results"
      : "reported: the page did not fetch them within 10s",
  );
}

async function main(argv: string[]) {
  const args = parseArgs(argv);
  switch (args.command) {
    case "open":
      return open(args);
    case "url":
      return console.log(pageUrl(readSession(sessionDir(args.flags))));
    case "wait": {
      const dir = sessionDir(args.flags);
      readSession(dir);
      const seconds = secondsFlag(args.flags, "timeout", 540);
      const loadSeconds = secondsFlag(args.flags, "load-timeout", 60);
      const outcome = await waitForDecisions(
        dir,
        seconds * 1000,
        loadSeconds * 1000,
      );
      if (outcome.kind === "unloaded")
        die(
          `the page never loaded within ${loadSeconds}s; review in chat instead`,
          4,
        );
      if (outcome.kind === "timeout")
        die(`no Apply within ${seconds}s; run wait again`, 3);
      return console.log(JSON.stringify(outcome.value));
    }
    case "report":
      return report(args);
    case "stop": {
      const dir = sessionDir(args.flags);
      const session = readSession(dir);
      rmSync(join(dir, "server.json"), { force: true });
      const ours = await fetch(pageUrl(session) + "status", {
        signal: AbortSignal.timeout(2000),
      }).then(
        (res) => res.ok,
        () => false,
      );
      if (!ours) return console.log(`not running: ${dir}`);
      process.kill(session.pid);
      return console.log(`stopped ${dir}`);
    }
    default:
      die(USAGE, 1);
  }
}

if (import.meta.main) await main(process.argv.slice(2));

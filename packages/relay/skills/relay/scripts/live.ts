/**
 * Result capture is a file contract (see relay-prompt.appendFileContract):
 * the delegate writes its final answer to <dir>/result.md ending with
 * RESULT_END_MARKER; relay polls for agent-idle + marker. Pane reads cannot
 * replace that contract: active agents may have no readable history, and a
 * visible or truncated capture cannot prove that one turn's answer is final.
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import { dirname, join } from "path";
import { homedir } from "os";
import { fileURLToPath } from "url";
import type { Backend, LiveSpec, Mode } from "./types";
import { RESULT_END_MARKER } from "./relay-prompt";
import type { Host } from "./host";

export const DEFAULT_WAIT_TIMEOUT_MS = 600_000; // 10 min
export const POLL_INTERVAL_MS = 5_000;
export const SPAWN_IDLE_WAIT_MS = 20_000;
// Budget for herdr to observe the bootstrap land. Must stay ABOVE 5000: at or
// below it herdr reports a plain `timeout` instead of `agent_prompt_stalled`,
// merging "took the text and did nothing" into "still thinking".
export const BOOTSTRAP_ACTIVITY_WAIT_MS = 8_000;

// relay.ts is this file's sibling by construction, so the pending report can
// print a runnable `relay collect` line without relay.ts plumbing its own path
// down here. fileURLToPath, NOT url.pathname: a plugin cache under a directory
// with a space arrives percent-encoded, and %20 in a printed command is a path
// that does not exist.
const RELAY_SCRIPT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "relay.ts",
);

export function shellArg(value: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", `'\\''`)}'`;
}

export type LocatorDeps = {
  env: Record<string, string | undefined>;
  scriptDir: string; // relay's own scripts/ dir (for the repo-sibling probe)
  homeDir: string;
  fileExists: (path: string) => boolean;
  listDir: (path: string) => string[]; // entry names; [] when missing/unreadable
};

export function defaultLocatorDeps(): LocatorDeps {
  return {
    env: process.env,
    // fileURLToPath, not url.pathname: an install path containing a space
    // arrives percent-encoded, and the sibling probe would then miss herd.ts
    // and silently fall back to headless.
    scriptDir: dirname(fileURLToPath(import.meta.url)),
    homeDir: homedir(),
    fileExists: existsSync,
    listDir: (path) => {
      try {
        return readdirSync(path);
      } catch {
        return [];
      }
    },
  };
}

export function compareVersionsDesc(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10));
  const pb = b.split(".").map((n) => Number.parseInt(n, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = Number.isNaN(pa[i]) || pa[i] === undefined ? 0 : pa[i];
    const nb = Number.isNaN(pb[i]) || pb[i] === undefined ? 0 : pb[i];
    if (na !== nb) return nb - na;
  }
  return 0;
}

export function resolveHerdScript(
  deps: LocatorDeps = defaultLocatorDeps(),
): string | null {
  const override = deps.env.HERD_SCRIPT_PATH;
  if (override && deps.fileExists(override)) return override;

  const sibling = join(
    deps.scriptDir,
    "../../../../herdr/skills/herdr/scripts/herd.ts",
  );
  if (deps.fileExists(sibling)) return sibling;

  const cacheRoots = [
    join(deps.homeDir, ".claude", "plugins", "cache"),
    join(deps.homeDir, ".codex", "plugins", "cache"),
  ];
  for (const root of cacheRoots) {
    for (const marketplace of deps.listDir(root)) {
      const versionsDir = join(root, marketplace, "herdr");
      const versions = deps.listDir(versionsDir).sort(compareVersionsDesc);
      for (const version of versions) {
        const candidate = join(
          versionsDir,
          version,
          "skills",
          "herdr",
          "scripts",
          "herd.ts",
        );
        if (deps.fileExists(candidate)) return candidate;
      }
    }
  }

  return null;
}

/** Stands in for a herd.ts path under herdr-app, where the pane is driven
 *  through hc-client.ts instead of a herdr plugin's herd.ts. */
export const HC_CLIENT = "hc";
export const REX_CLIENT = "rex";

export type LiveGateInput = {
  host: Host | null;
  headless: boolean; // --headless escape hatch
  mode: Mode;
  backend: Backend;
  herdScriptPath: string | null;
};

export type LiveGateResult = { live: boolean; reason?: string };

export function liveGate(input: LiveGateInput): LiveGateResult {
  if (input.host === null) {
    return { live: false };
  }
  if (input.headless) return { live: false };
  if (input.mode !== "delegate" && input.mode !== "review") {
    return { live: false };
  }
  if (!input.backend.invokeLive) {
    return {
      live: false,
      reason: `${input.backend.name} has no live-pane support`,
    };
  }
  if (!input.herdScriptPath) {
    return { live: false, reason: "herd.ts not found (herdr plugin missing?)" };
  }
  return { live: true };
}

export type HerdClient = {
  spawn(opts: {
    role: string;
    agent: string;
    cwd?: string;
    split?: "right" | "down";
    newTab?: boolean;
    workspace?: string;
    argv?: string[];
    env?: string[];
    prompt?: string;
  }): Promise<{ name: string; prompted?: boolean }>;
  // The third argument is herd.ts 0.4.0+. An older herd.ts ignores it, which is
  // why the bootstrap send below must stay correct without it.
  send(
    target: string,
    text: string,
    opts?: { status?: string[]; timeoutMs?: number },
  ): Promise<unknown>;
  keys(target: string, ...keys: string[]): Promise<unknown>;
  wait(
    target: string,
    opts?: { status?: string; timeoutMs?: number },
  ): Promise<unknown>;
  get(target: string): Promise<{ status: string }>;
  read(target: string, opts?: { source?: string }): Promise<string>;
  list(): Promise<HerdAgent[]>;
  close(target: string): Promise<unknown>;
  callerLocation?(): Promise<CallerLocation | null>;
};

export type HerdAgent = {
  name: string | null;
  type?: string | null;
  status?: string;
  paneId?: string;
  tabId?: string;
  workspaceId?: string;
  cwd?: string;
  foregroundCwd?: string;
};

export type CallerLocation = {
  workspaceId: string;
  tabId: string;
  paneId: string;
  source: "env" | "runtime";
};

function callerAgentType(
  env: Record<string, string | undefined>,
): string | null {
  if (env.CODEX_THREAD_ID) return "codex";
  if (env.OPENCODE_SESSION_ID) return "opencode";
  if (env.CLAUDE_CODE_SESSION_ID) return "claude";
  return null;
}

type LocatedAgent = HerdAgent & {
  paneId: string;
  tabId: string;
  workspaceId: string;
};

function hasLocation(agent: HerdAgent): agent is LocatedAgent {
  return !!(agent.paneId && agent.tabId && agent.workspaceId);
}

function locationOf(
  agent: LocatedAgent,
  source: CallerLocation["source"],
): CallerLocation {
  return {
    workspaceId: agent.workspaceId,
    tabId: agent.tabId,
    paneId: agent.paneId,
    source,
  };
}

function isAncestorOrSame(base: string | undefined, target: string): boolean {
  if (!base) return false;
  if (base === target) return true;
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return target.startsWith(prefix);
}

function cwdMatchDepth(agent: HerdAgent, cwd: string): number | null {
  const covering = [agent.cwd, agent.foregroundCwd].filter(
    (base): base is string => isAncestorOrSame(base, cwd),
  );
  if (!covering.length) return null;
  return Math.max(...covering.map((base) => base.length));
}

/** Resolve the live caller from Herdr's current runtime state. Codex tool
 * subprocesses can inherit stale HERDR_* ids from its long-lived app-server,
 * so inherited identity is accepted only when its workspace/tab/pane triple
 * uniquely matches an active caller, or its pane still describes this cwd.
 *
 * A pane's cwd is where it was opened; relay's process.cwd() is wherever the
 * agent happens to be running (a sub-agent, or a plain `cd` into a package),
 * which is commonly NESTED under it. So "describes this cwd" means the pane's
 * cwd contains ours — the deepest containing pane wins, and only a tie at that
 * depth is genuinely ambiguous. */
export function resolveCallerLocation(
  agents: HerdAgent[],
  input: {
    env: Record<string, string | undefined>;
    cwd: string;
  },
): CallerLocation | null {
  const expectedType = callerAgentType(input.env);
  const matchesType = (agent: HerdAgent) =>
    expectedType === null || agent.type === expectedType;

  const inheritedWorkspace = input.env.HERDR_WORKSPACE_ID;
  const inheritedTab = input.env.HERDR_TAB_ID;
  const inheritedPane = input.env.HERDR_PANE_ID;
  if (inheritedWorkspace && inheritedTab && inheritedPane) {
    const exactIdentity = agents.filter(
      (agent) =>
        hasLocation(agent) &&
        matchesType(agent) &&
        (agent.status === "working" || agent.status === "blocked") &&
        agent.workspaceId === inheritedWorkspace &&
        agent.tabId === inheritedTab &&
        agent.paneId === inheritedPane,
    );
    if (exactIdentity.length > 1) return null;
    const exact = exactIdentity[0];
    if (exact && hasLocation(exact)) return locationOf(exact, "env");
  }

  const inherited = agents.find(
    (agent) =>
      agent.paneId === input.env.HERDR_PANE_ID &&
      hasLocation(agent) &&
      matchesType(agent) &&
      cwdMatchDepth(agent, input.cwd) !== null,
  );
  if (inherited && hasLocation(inherited)) return locationOf(inherited, "env");

  const candidates = agents
    .filter(
      (agent) =>
        hasLocation(agent) &&
        matchesType(agent) &&
        (agent.status === "working" || agent.status === "blocked"),
    )
    .map((agent) => ({ agent, depth: cwdMatchDepth(agent, input.cwd) }))
    .filter((c): c is { agent: HerdAgent; depth: number } => c.depth !== null);
  if (!candidates.length) return null;

  const deepest = Math.max(...candidates.map((c) => c.depth));
  const best = candidates.filter((c) => c.depth === deepest);
  if (best.length !== 1) return null;

  const resolved = best[0]?.agent;
  if (!resolved || !hasLocation(resolved)) return null;
  return locationOf(resolved, "runtime");
}

export type LiveRunResult =
  | { ok: true; agentName: string; text: string }
  | { ok: false; pending: true; agentName: string; report: string }
  | { ok: false; pending: false; agentName?: string; error: string };

type PollContext = {
  agentName: string;
  herdScriptPath: string;
  resultPath: string;
  waitTimeoutMs: number;
  keepPane: boolean;
  label: string; // "codex delegate" | "collect"
  selfHeal?: { bootstrapText: string };
};

export type RunLiveOpts = {
  backend: string;
  mode: Mode;
  spec: LiveSpec;
  herdScriptPath: string;
  bootstrapText: string; // one-liner sent to the pane (full prompt rides a file)
  resultPath: string;
  cwd: string;
  waitTimeoutMs: number;
  keepPane: boolean;
  env?: string[];
  callerEnv: Record<string, string | undefined>;
};

export type CollectLiveOpts = {
  agentName: string;
  herdScriptPath: string;
  resultPath: string;
  waitTimeoutMs: number;
  keepPane: boolean;
};

export type RunLiveDeps = {
  loadHerd: (herdScriptPath: string) => Promise<HerdClient>;
  fileExists: (path: string) => boolean;
  readFile: (path: string) => string;
  stderr: (text: string) => void;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export function defaultRunLiveDeps(): RunLiveDeps {
  return {
    loadHerd: async (herdScriptPath) => {
      if (herdScriptPath === HC_CLIENT) {
        return (await import("./hc-client")).createHcClient(process.env);
      }
      if (herdScriptPath === REX_CLIENT) {
        return (await import("./rex-client")).createRexClient(process.env);
      }
      const mod = await import(herdScriptPath);
      return mod.createHerd() as HerdClient;
    },
    fileExists: existsSync,
    readFile: (path) => readFileSync(path, "utf-8"),
    stderr: (text) => process.stderr.write(text),
    now: () => Date.now(),
    sleep: (ms) => Bun.sleep(ms),
  };
}

export function extractFinalText(content: string): string | null {
  const trimmed = content.trimEnd();
  const lines = trimmed.split("\n");
  if (lines.at(-1)?.trim() !== RESULT_END_MARKER) return null;
  return lines.slice(0, -1).join("\n").trimEnd();
}

function driver(herdScriptPath: string) {
  if (herdScriptPath === HC_CLIENT) {
    return {
      read: (agent: string) => `hc read ${agent}`,
      close: (agent: string) => `hc kill ${agent}`,
      wait: (agent: string) =>
        `hc wait ${agent}   # until it stops working; prefer collect`,
    };
  }
  if (herdScriptPath === REX_CLIENT) {
    return {
      read: (agent: string) => `rex capture -s ${agent} -b ${agent} --trim`,
      close: (agent: string) => `rex block close -s ${agent} ${agent}`,
      wait: (agent: string) =>
        `rex block call -s ${agent} -b ${agent} program_status   # its status; prefer collect`,
    };
  }
  const herd = `bun ${shellArg(herdScriptPath)}`;
  return {
    read: (agent: string) => `${herd} read ${agent}`,
    close: (agent: string) => `${herd} close ${agent}`,
    wait: (agent: string, timeoutMs: number) =>
      `${herd} wait ${agent} --timeout ${timeoutMs}   # blocks until \`idle\` ONLY — codex parks at \`done\`, so prefer collect`,
  };
}

function pendingReport(ctx: PollContext, elapsedMs: number): string {
  const commands = driver(ctx.herdScriptPath);
  const agent = shellArg(ctx.agentName);
  const result = shellArg(ctx.resultPath);
  const keep = ctx.keepPane ? " --keep-pane" : "";
  return [
    `Live ${ctx.label} still running after ${Math.round(elapsedMs / 1000)}s — this is NOT a failure.`,
    `The pane was left open; the agent keeps working.`,
    ``,
    `Agent: ${ctx.agentName}`,
    `Result file: ${ctx.resultPath}`,
    ``,
    `Keep waiting — this reattaches to the SAME pane, and is repeatable:`,
    `  bun ${shellArg(RELAY_SCRIPT_PATH)} collect --agent ${agent} --result ${result} --wait-timeout ${ctx.waitTimeoutMs}${keep}`,
    ``,
    `Give up on it — this ends the pane so nothing keeps writing (exit 0: it finished after all, 1: stopped, 3: may still be running):`,
    `  bun ${shellArg(RELAY_SCRIPT_PATH)} stop --agent ${agent} --result ${result}`,
    ``,
    `Or drive the pane by hand:`,
    `  cat ${result}   # collect the answer once written`,
    `  ${commands.read(agent)}                  # read the pane (holds the answer if result.md was never written)`,
    `  ${commands.close(agent)}                 # close the pane when done`,
    `  ${commands.wait(agent, ctx.waitTimeoutMs)}`,
    ``,
  ].join("\n");
}

export async function runLive(
  opts: RunLiveOpts,
  deps: RunLiveDeps = defaultRunLiveDeps(),
): Promise<LiveRunResult> {
  let herd: HerdClient;
  try {
    herd = await deps.loadHerd(opts.herdScriptPath);
  } catch (error) {
    return {
      ok: false,
      pending: false,
      error: `failed to load herd.ts: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const role = `relay-${opts.backend}-${opts.mode}`;

  // Snapshot existing agent names BEFORE spawning: `herd.spawn` wraps an
  // external CLI call that can fail after its side effect (pane created, then
  // malformed/empty JSON or a transient non-zero). The diff below tells a
  // truly-failed spawn apart from one that leaked a live pane.
  let namesBefore = new Set<string>();
  let callerLocation: CallerLocation | null = null;
  try {
    const agents = await herd.list();
    namesBefore = new Set(
      agents.map((a) => a.name).filter((n): n is string => n !== null),
    );
    callerLocation = herd.callerLocation
      ? await herd.callerLocation()
      : resolveCallerLocation(agents, {
          env: opts.callerEnv,
          cwd: opts.cwd,
        });
  } catch {}
  if (!callerLocation) {
    return {
      ok: false,
      pending: false,
      error:
        "could not uniquely resolve the calling Herdr workspace from current agent state",
    };
  }

  let agentName: string | undefined;
  let prompted = false;
  try {
    const spawned = await herd.spawn({
      role,
      agent: opts.spec.agentBin,
      argv: opts.spec.argv.length ? opts.spec.argv : undefined,
      env: opts.env,
      cwd: opts.cwd,
      workspace: callerLocation.workspaceId,
      // Open the agent in its OWN tab so the caller's pane keeps its full size.
      // `split` is kept as a fallback: an older herd.ts without newTab support
      // ignores newTab and degrades to a down-split instead of failing.
      newTab: true,
      split: "down",
      // herd.ts ignores this and the send below delivers the bootstrap; the hc
      // client starts the agent with it and reports `prompted`.
      prompt: opts.bootstrapText,
    });
    agentName = spawned.name;
    prompted = spawned.prompted === true;
  } catch (error) {
    let leaked: string | undefined;
    try {
      leaked = (await herd.list())
        .map((a) => a.name)
        .find(
          (n): n is string =>
            n !== null && n.startsWith(`${role}-`) && !namesBefore.has(n),
        );
    } catch {}
    return {
      ok: false,
      pending: false,
      agentName: leaked,
      error: `failed to spawn live pane: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  if (!prompted) {
    try {
      try {
        await herd.wait(agentName, {
          status: "idle",
          timeoutMs: SPAWN_IDLE_WAIT_MS,
        });
      } catch {}
      // Ask herdr to confirm the bootstrap actually landed. When the agent takes
      // the text but never acts, herdr says so outright rather than leaving the
      // nudge loop below to infer it from the pane's visible text one poll window
      // later.
      //
      // The list must be the WHOLE enum. herdr excludes `unknown` from its own
      // defaults, so omitting it here would let a detection wobble — agent reacted,
      // screen momentarily unclassifiable — burn the budget and surface as a plain
      // `timeout` on a bootstrap that demonstrably landed. The list is a ceiling,
      // not a floor: since 0.9.0 only observed `working` or `blocked` activity
      // settles a prompt sent to a non-working agent, so an agent reaching `done`
      // without a visible working phase reports stalled however wide the list is.
      //
      // Failing to CONFIRM is never fatal either. This call is a diagnostic, not a
      // gate: before it existed relay sent and moved on unconditionally, and the
      // nudge loop below still heals a genuine miss. A cold start can exceed
      // herdr's five-second window, so both "no activity" and "did not settle"
      // report and continue. Only a rejected send (e.g. `agent_blocked`, which
      // sends nothing and needs a human at the pane) still fails the run.
      try {
        await herd.send(agentName, opts.bootstrapText, {
          status: ["working", "done", "idle", "blocked", "unknown"],
          timeoutMs: BOOTSTRAP_ACTIVITY_WAIT_MS,
        });
      } catch (error) {
        // Duck-typed: relay never statically imports herd.ts, so HerdrError is not
        // in scope here.
        const code = (error as { code?: string })?.code;
        if (code !== "agent_prompt_stalled" && code !== "timeout") throw error;
        deps.stderr(
          `[relay live] ${agentName}: bootstrap submitted but herdr could not confirm activity (${code}) — continuing; the nudge loop will retry\n`,
        );
      }
    } catch (error) {
      return {
        ok: false,
        pending: false,
        agentName,
        error: `failed to send bootstrap to ${agentName}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  deps.stderr(
    `[relay live] ${agentName} running — recover if this call is interrupted:\n` +
      `  cat ${opts.resultPath}   # the answer, once written\n` +
      `  ${driver(opts.herdScriptPath).read(agentName)}   # read the pane if result.md is missing\n`,
  );

  return pollForResult(
    herd,
    {
      agentName,
      herdScriptPath: opts.herdScriptPath,
      resultPath: opts.resultPath,
      waitTimeoutMs: opts.waitTimeoutMs,
      keepPane: opts.keepPane,
      label: `${opts.backend} ${opts.mode}`,
      selfHeal: { bootstrapText: opts.bootstrapText },
    },
    deps,
  );
}

/**
 * Reattach to an ALREADY-RUNNING live pane and poll for its result.
 *
 * This is the follow-up to a pending report: relay stopped watching, but the
 * delegate kept working. Rather than killing it (losing the work) or declaring
 * failure (spawning a second writer for the same task), the caller runs this
 * for another bounded window — repeatably, so a task may take as long as it
 * takes while every individual call still returns inside the caller's own
 * timeout cap.
 *
 * It reuses runLive's settled+marker contract exactly, which is the point:
 * `done` counts as settled, so it does not repeat the `herd wait --until idle`
 * trap of never noticing a finished codex.
 */
export async function collectLive(
  opts: CollectLiveOpts,
  deps: RunLiveDeps = defaultRunLiveDeps(),
): Promise<LiveRunResult> {
  let herd: HerdClient;
  try {
    herd = await deps.loadHerd(opts.herdScriptPath);
  } catch (error) {
    return {
      ok: false,
      pending: false,
      error: `failed to load herd.ts: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  try {
    await herd.get(opts.agentName);
  } catch (error) {
    return {
      ok: false,
      pending: false,
      error: `cannot reattach to ${opts.agentName}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  return pollForResult(herd, { ...opts, label: "collect" }, deps);
}

export type StopLiveOpts = {
  agentName: string;
  herdScriptPath: string;
  resultPath: string;
};

export type StopResult =
  | { kind: "finished"; agentName: string; text: string }
  | { kind: "stopped"; agentName: string }
  | { kind: "alive"; agentName: string; error: string };

const STOP_CONFIRM_POLLS = 10;
const STOP_CONFIRM_INTERVAL_MS = 1_000;

export async function stopLive(
  opts: StopLiveOpts,
  deps: RunLiveDeps = defaultRunLiveDeps(),
): Promise<StopResult> {
  const { agentName } = opts;
  let herd: HerdClient;
  try {
    herd = await deps.loadHerd(opts.herdScriptPath);
  } catch (error) {
    return {
      kind: "alive",
      agentName,
      error: `failed to load herd.ts: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  let closeError = "";
  try {
    await herd.close(agentName);
  } catch (error) {
    closeError = error instanceof Error ? error.message : String(error);
  }

  let gone = false;
  for (let poll = 0; poll < STOP_CONFIRM_POLLS && !gone; poll++) {
    if (poll > 0) await deps.sleep(STOP_CONFIRM_INTERVAL_MS);
    try {
      gone = !(await herd.list()).some((a) => a.name === agentName);
    } catch {}
  }

  if (deps.fileExists(opts.resultPath)) {
    const text = extractFinalText(deps.readFile(opts.resultPath));
    if (text !== null) return { kind: "finished", agentName, text };
  }
  if (gone) return { kind: "stopped", agentName };
  return {
    kind: "alive",
    agentName,
    error: `${agentName} is still listed after the kill${closeError ? ` (${closeError})` : ""}`,
  };
}

async function pollForResult(
  herd: HerdClient,
  ctx: PollContext,
  deps: RunLiveDeps,
): Promise<LiveRunResult> {
  const agentName = ctx.agentName;

  const bootstrapText = ctx.selfHeal?.bootstrapText ?? "";
  const bootWords = bootstrapText.trim().split(/\s+/);
  const bootHead = bootWords.slice(0, 3).join(" ");
  const bootTail = bootWords.slice(-3).join(" ");

  const start = deps.now();
  // Bootstrap-delivery self-heal: a TUI that is still settling can swallow the
  // bootstrap's Enter — or the pasted text itself (both seen live: codex kept
  // the line in its input box unsubmitted; opencode reported idle before its
  // input existed and received an empty message). If the agent has NEVER left
  // idle and no result file exists, inspect the input box (at most twice) and
  // act on what's actually there instead of blindly re-sending — a blind
  // re-send would DUPLICATE the instruction when the text is already present.
  // No self-heal on the reattach path: the pane is already mid-task, so a
  // re-send would duplicate the instruction into a working agent.
  let sawActivity = !ctx.selfHeal;
  let nudgesLeft = ctx.selfHeal ? 2 : 0;
  while (deps.now() - start < ctx.waitTimeoutMs) {
    await deps.sleep(POLL_INTERVAL_MS);

    let status = "unknown";
    try {
      status = (await herd.get(agentName)).status;
    } catch {}
    const elapsed = Math.round((deps.now() - start) / 1000);
    deps.stderr(`[relay live] ${agentName}: ${status} (${elapsed}s elapsed)\n`);
    if (status === "working" || status === "blocked") sawActivity = true;

    // "settled" = the agent is no longer actively working: `idle` (finished a
    // turn, ready for input) OR `done` (finished, pane not yet looked at). codex
    // in particular parks at `done` after answering, so gating only on `idle`
    // would poll to the timeout even with a complete result file. `done` also
    // counts as activity — the agent clearly ran — so we never nudge it.
    const settled = status === "idle" || status === "done";
    if (status === "done") sawActivity = true;

    if (!settled) continue;
    if (deps.fileExists(ctx.resultPath)) {
      const text = extractFinalText(deps.readFile(ctx.resultPath));
      if (text !== null) {
        if (!ctx.keepPane) {
          try {
            await herd.close(agentName);
          } catch (error) {
            deps.stderr(
              `[relay live] ${agentName}: failed to close pane after verified success: ${
                error instanceof Error ? error.message : String(error)
              }\n`,
            );
          }
        }
        return { ok: true, agentName, text };
      }
      continue;
    }
    if (!sawActivity && nudgesLeft > 0) {
      nudgesLeft--;
      let visible = "";
      try {
        visible = await herd.read(agentName, { source: "visible" });
      } catch {}
      const hasHead = bootHead !== "" && visible.includes(bootHead);
      const hasTail = bootTail !== "" && visible.includes(bootTail);
      if (hasHead && hasTail) {
        deps.stderr(
          `[relay live] ${agentName}: bootstrap present but unsubmitted — pressing Enter\n`,
        );
        try {
          await herd.keys(agentName, "enter");
        } catch {}
      } else if (hasHead) {
        deps.stderr(
          `[relay live] ${agentName}: partial bootstrap in the input — clearing then re-sending\n`,
        );
        try {
          await herd.keys(agentName, "ctrl+a", "ctrl+k");
        } catch {}
        try {
          await herd.send(agentName, bootstrapText);
        } catch {}
      } else {
        deps.stderr(
          `[relay live] ${agentName}: idle with no result yet — re-sending the bootstrap (it may not have been delivered)\n`,
        );
        try {
          await herd.send(agentName, bootstrapText);
        } catch {}
      }
    }
  }

  let finalStatus = "unknown";
  try {
    finalStatus = (await herd.get(agentName)).status;
  } catch {}
  if (finalStatus === "idle" || finalStatus === "done") {
    return {
      ok: false,
      pending: false,
      agentName,
      error: `agent settled (${finalStatus}) at timeout without a verified result file`,
    };
  }

  return {
    ok: false,
    pending: true,
    agentName,
    report: pendingReport(ctx, deps.now() - start),
  };
}

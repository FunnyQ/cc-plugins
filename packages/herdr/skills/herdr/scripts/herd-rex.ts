import {
  cleanLabel,
  createBroker,
  HerdrError,
  type AgentInfo,
  type AgentLocation,
  type AgentStatus,
  type HerdDeps,
  type SendResult,
  type SpawnOpts,
  type SpawnResult,
} from "./herd.ts";
import { appRunner, type AppRunner } from "./herd-app.ts";

type StatusRecord = { state?: string; app?: string };

const PRECEDENCE: AgentStatus[] = ["blocked", "working", "done", "idle"];

/** A harness reports its state with OSC 7501, and Claude Code keeps one
 *  record per turn and per tool call, so the most active record wins. */
export function statusOf(records: StatusRecord[] = []): AgentStatus {
  const states = records.map((r) => r.state);
  return PRECEDENCE.find((s) => states.includes(s)) ?? "unknown";
}

function harnessArgv(agent: string, extra: string[] = [], task?: string) {
  const prompt =
    task === undefined
      ? []
      : agent === "opencode"
        ? ["--prompt", task]
        : [task];
  return [agent, ...extra, ...prompt];
}

export function createHerdRex(
  run: AppRunner = appRunner,
  deps: HerdDeps & { selfPaneId?: string } = {},
) {
  const now = deps.now ?? (() => Date.now());
  const sleep = deps.sleep ?? ((ms: number) => Bun.sleep(ms));
  const spawnedSessions = new Map<string, string>();

  // A dead REX_SERVER makes rex fall back to, and by default start, a local
  // server, which would answer for a session this terminal is not in.
  async function rex(args: string[]): Promise<string> {
    const cmd = ["rex", "--autostart=false", ...args];
    const result = await run(cmd);
    if (result.code !== 0) {
      throw new HerdrError(
        result.stderr.trim().replace(/^Error:\s*/, "") ||
          `${cmd.join(" ")} exited ${result.code}`,
      );
    }
    return result.stdout;
  }

  const json = async (args: string[]): Promise<any> =>
    JSON.parse(await rex(args));

  // block call resolves a block only inside the session it is given, and a
  // full block ID names the session that holds it.
  const at = (block: string) => ["-s", block, "-b", block];

  async function probe(block: string) {
    const [status, process] = await Promise.all([
      json(["block", "call", ...at(block), "program_status"]),
      json(["block", "call", ...at(block), "process"]),
    ]);
    return {
      records: (status.records ?? []) as StatusRecord[],
      cwd: String(process.foreground?.cwd ?? ""),
    };
  }

  async function directory(): Promise<AgentLocation[]> {
    const { sessions = [] } = await json(["ls", "--json"]);
    const found = await Promise.all(
      sessions.map(async (session: any) => {
        const [{ blocks = [] }, { windows = [] }] = await Promise.all([
          json(["block", "ls", "-s", session.session_id, "--json"]),
          json(["window", "ls", "-s", session.session_id, "--json"]),
        ]);
        const tabs = new Map(windows.map((w: any) => [w.window_id, w.label]));
        return Promise.all(
          blocks
            .filter((b: any) => b.creator_name === "com.superlogical.terminal")
            .map(async (b: any): Promise<AgentLocation | null> => {
              const { records, cwd } = await probe(b.block_id).catch(() => ({
                records: [],
                cwd: "",
              }));
              if (records.length === 0) return null;
              return {
                name: null,
                type: records[0]!.app ?? null,
                status: statusOf(records),
                paneId: b.block_id,
                tabId: b.window_id ?? "",
                workspaceId: session.session_id,
                terminalId: b.block_id,
                cwd,
                focused: false,
                workspaceLabel: cleanLabel(session.label),
                tabLabel: cleanLabel(tabs.get(b.window_id)),
              };
            }),
        );
      }),
    );
    return found.flat().filter((a): a is AgentLocation => a !== null);
  }

  async function get(target: string): Promise<AgentInfo> {
    const { records, cwd } = await probe(target);
    return {
      name: null,
      type: records[0]?.app ?? null,
      status: statusOf(records),
      paneId: target,
      tabId: "",
      workspaceId: spawnedSessions.get(target) ?? "",
      terminalId: target,
      cwd,
      focused: false,
    };
  }

  async function spawn(opts: SpawnOpts): Promise<SpawnResult> {
    const cmd = ["new", opts.tabLabel ?? opts.role, "--json"];
    if (opts.cwd) cmd.push("-c", opts.cwd);
    for (const entry of opts.env ?? []) cmd.push("--env", entry);
    cmd.push("--", ...harnessArgv(opts.agent, opts.argv, opts.task));
    const created = await json(cmd);
    const window = created.initial_windows?.[0];
    const block = window?.block_ids?.[0];
    if (!block) throw new HerdrError("rex new did not return a block");
    spawnedSessions.set(block, created.session_id);
    return {
      name: block,
      type: opts.agent,
      status: "unknown",
      paneId: block,
      tabId: window.window_id ?? "",
      workspaceId: created.session_id,
      terminalId: block,
      cwd: opts.cwd ?? "",
      focused: false,
      task: opts.task === undefined ? undefined : { sent: true },
    };
  }

  /** A harness reports no status until it is past its startup dialogs, and
   *  `rex send --submit` presses Enter, which would answer one of them or a
   *  blocked agent's permission prompt. */
  async function send(target: string, text: string): Promise<SendResult> {
    const { status } = await get(target);
    if (status === "unknown") {
      throw new HerdrError(
        `${target} has not reported a status yet — it may be waiting on a startup dialog (folder trust, login). Read it with \`rex capture -s ${target} -b ${target} --trim\` and ask the person.`,
      );
    }
    if (status === "blocked") {
      throw new HerdrError(
        `${target} is blocked on a prompt that needs a person at the pane.`,
        "agent_blocked",
      );
    }
    await rex(["send", "--submit", ...at(target), "--", text]);
    return { target, paneId: target, submitted: true, waited: false };
  }

  /** `rex wait` waits for the program to exit, not for a turn to end. */
  async function wait(
    target: string,
    opts: { status?: AgentStatus | AgentStatus[]; timeoutMs?: number } = {},
  ): Promise<unknown> {
    const want = [opts.status ?? "idle"].flat();
    const deadline = now() + (opts.timeoutMs ?? 15_000);
    for (;;) {
      const { status } = await get(target);
      if (want.includes(status as AgentStatus)) return { target, status };
      if (now() >= deadline) {
        throw new HerdrError(
          `${target} did not reach ${want.join("/")} (still ${status})`,
          "timeout",
        );
      }
      await sleep(500);
    }
  }

  /** Only ever reached for a session `ask` spawned itself in this process. */
  async function close(target: string): Promise<unknown> {
    return rex(["kill", spawnedSessions.get(target)!]);
  }

  return {
    directory,
    get,
    send,
    spawn,
    ...createBroker({ directory, get, spawn, send, wait, close }, deps),
  };
}

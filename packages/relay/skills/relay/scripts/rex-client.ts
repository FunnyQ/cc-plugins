import { basename } from "path";
import type { CallerLocation, HerdAgent, HerdClient } from "./live";

export type RexRunner = (cmd: string[]) => Promise<string>;

const rexRunner: RexRunner = async (cmd) => {
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) {
    throw new Error(
      stderr.trim().replace(/^Error:\s*/, "") ||
        `${cmd.join(" ")} exited ${code}`,
    );
  }
  return stdout;
};

function randomSuffix(): string {
  return crypto.randomUUID().slice(0, 4);
}

const PRECEDENCE = ["blocked", "working", "done", "idle"];

/** A harness reports its state with OSC 7501, and Claude Code keeps one
 *  record per turn and per tool call, so the most active record wins. */
function statusOf(records: { state?: string }[] = []): string {
  const states = records.map((r) => r.state);
  return PRECEDENCE.find((s) => states.includes(s)) ?? "unknown";
}

/** relay's live pane under rex, talking to the rex CLI directly so it needs no
 *  herd.ts. */
export function createRexClient(
  env: Record<string, string | undefined>,
  run: RexRunner = rexRunner,
  suffix: () => string = randomSuffix,
  sleep: (ms: number) => Promise<void> = (ms) => Bun.sleep(ms),
  now: () => number = () => Date.now(),
): HerdClient & { callerLocation(): Promise<CallerLocation | null> } {
  // A dead REX_SERVER makes rex fall back to, and by default start, a local
  // server, which would answer for a session this terminal is not in.
  const rex = (args: string[]) => run(["rex", "--autostart=false", ...args]);
  const json = async (args: string[]) => JSON.parse(await rex(args));
  // A full block ID names the session that holds it, and block calls resolve
  // a block only inside the session they are given.
  const at = (block: string) => ["-s", block, "-b", block];

  async function get(target: string): Promise<{ status: string }> {
    const reply = await json([
      "block",
      "call",
      ...at(target),
      "program_status",
    ]);
    return { status: statusOf(reply.records) };
  }

  return {
    async callerLocation() {
      const self = env.REX_BLOCK;
      if (!self) return null;
      const me = await json(["whoami", "--json"]);
      if (me.block_id !== self || !me.session_id) return null;
      return {
        workspaceId: me.session_id,
        tabId: me.window_id ?? "",
        paneId: self,
        source: "env",
      };
    },

    // The first prompt rides the argv, as under hc: a send to a booting agent
    // can land on a startup dialog. opencode reads a bare positional as its
    // project.
    async spawn(opts) {
      const cmd = ["window", "new", `${opts.role}-${suffix()}`];
      cmd.push("--focus=false", "--json");
      if (opts.workspace) cmd.push("-s", opts.workspace);
      if (opts.cwd) cmd.push("-c", opts.cwd);
      for (const entry of opts.env ?? []) cmd.push("--env", entry);
      cmd.push("--", opts.agent, ...(opts.argv ?? []));
      if (opts.prompt !== undefined) {
        if (basename(opts.agent) === "opencode") cmd.push("--prompt");
        cmd.push(opts.prompt);
      }
      const block = (await json(cmd)).block_ids?.[0];
      if (!block) throw new Error("rex window new did not return a block");
      return opts.prompt === undefined
        ? { name: block }
        : { name: block, prompted: true };
    },

    // `rex send --submit` presses Enter, which would answer a startup dialog or
    // a blocked agent's permission prompt.
    async send(target, text) {
      const { status } = await get(target);
      if (status === "unknown") {
        throw new Error(
          `${target} has not reported a status yet — it may be on a startup dialog (folder trust, login); read it with \`rex capture -s ${target} -b ${target} --trim\``,
        );
      }
      if (status === "blocked") {
        throw new Error(
          `${target} is blocked on a prompt that needs a person at the pane`,
        );
      }
      return rex(["send", "--submit", ...at(target), "--", text]);
    },

    keys: (target, ...keys) => rex(["send-key", ...at(target), ...keys]),

    // `rex wait` waits for the program to exit, not for a turn to end.
    async wait(target, opts = {}) {
      const want = opts.status ?? "idle";
      const deadline = now() + (opts.timeoutMs ?? 15_000);
      for (;;) {
        const { status } = await get(target);
        if (status === want) return { target, status };
        if (now() >= deadline) {
          throw new Error(`${target} did not reach ${want} (still ${status})`);
        }
        await sleep(500);
      }
    },

    get,

    read: (target) => rex(["capture", ...at(target), "--trim", "--unwrap"]),

    async list(): Promise<HerdAgent[]> {
      if (!env.REX_BLOCK) return [];
      const { blocks = [] } = await json([
        "block",
        "ls",
        "-s",
        env.REX_BLOCK,
        "--json",
      ]);
      return blocks.map((b: any) => ({ name: b.block_id, paneId: b.block_id }));
    },

    // The pane closes on its own once the agent exits.
    close: (target) =>
      rex(["block", "close", "-s", target, target]).catch((error: Error) => {
        if (!/not found/.test(error.message)) throw error;
        return { closed: target };
      }),
  };
}

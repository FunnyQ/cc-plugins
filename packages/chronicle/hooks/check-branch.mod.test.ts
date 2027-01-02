import type { On } from "claude-code";
import { expect, test } from "claude-code/testing";

// A test's own tool hook never sees an ask, so this plugin above the mod turns one into a deny, which the call's result carries as `text`.
const spy = {
  name: "spy",
  tier: "prepend",
  register(on) {
    on("classic.PreToolUse", async (_$, e, next) => {
      const below = await next(e);
      return below.ask === undefined ? below : { deny: `ask: ${below.ask}` };
    });
  },
} as const satisfies {
  name: string;
  tier: "prepend";
  register: (on: On) => void;
};

// A noun answering a primitive answers `{ value }`.
function repo(
  on: On,
  opts: {
    branch?: string;
    pr?: unknown;
    gitConfig?: Record<string, string>;
    worktrees?: Record<string, string>;
  } = {},
) {
  const runs: (readonly string[])[] = [];
  on("process.run", (_$, e) => {
    runs.push(e.argv);
    const dir = e.argv[1] === "-C" ? e.argv[2]! : undefined;
    const argv = e.argv.slice(dir === undefined ? 1 : 3);
    const args = argv.join(" ");
    const branch =
      dir === undefined ? (opts.branch ?? "main") : opts.worktrees?.[dir];
    let stdout = "";
    if (branch === undefined) stdout = "";
    else if (args === "branch --show-current") stdout = `${branch}\n`;
    else if (args === "rev-parse --show-toplevel")
      stdout = `${dir ?? "/repo"}\n`;
    else if (argv[0] === "config") stdout = opts.gitConfig?.[argv[2]!] ?? "";
    return {
      value: {
        exitCode: stdout ? 0 : 1,
        stdout,
        stderr: "",
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    } as never;
  });
  on("fs.read", (_$, e) => {
    if (opts.pr === undefined || !e.path.endsWith("/.chronicle/pr.json")) {
      throw new Error(`ENOENT: ${e.path}`);
    }
    return { value: JSON.stringify(opts.pr) } as never;
  });
  on("tool.call", () => ({ result: {}, text: "ran" }) as never);
  return { runs };
}

const bash = (command: string) => ({ tool: "Bash", command }) as const;

test(
  "asks before committing on a configured GitHub Flow base",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, { pr: { workflow: "github-flow", base: "main" } });
    const ran = await $.tool.call(bash("git commit -m test"));
    expect(ran.text).toBe(
      "ask: ⚠️ You're on `main`, the configured GitHub Flow PR base. Commit from a topic branch, or confirm explicitly before retrying.",
    );
  },
);

test(
  "asks before committing on a configured Git Flow production branch",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, {
      pr: { workflow: "git-flow", production: "main", development: "develop" },
    });
    const ran = await $.tool.call(bash("git commit -m test"));
    expect(ran.text).toBe(
      "ask: ⚠️ You're on `main`, the configured Git Flow production branch. Commit on `develop`, or confirm explicitly before retrying.",
    );
  },
);

test(
  "allows commits away from the configured protected branch",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, {
      branch: "feature/safe",
      pr: { workflow: "github-flow", base: "main" },
    });
    expect((await $.tool.call(bash("git commit -m test"))).text).toBe("ran");
  },
);

test(
  "lets Chronicle config override stale legacy git-flow config",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, {
      pr: { workflow: "github-flow", base: "develop" },
      gitConfig: {
        "gitflow.branch.develop": "develop",
        "gitflow.branch.master": "main",
      },
    });
    expect((await $.tool.call(bash("git commit -m test"))).text).toBe("ran");
  },
);

test(
  "preserves the legacy git-flow fallback without PR config",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, {
      gitConfig: {
        "gitflow.branch.develop": "develop",
        "gitflow.branch.master": "main",
      },
    });
    const ran = await $.tool.call(bash("git commit -m test"));
    expect(ran.text).toBe(
      "ask: ⚠️ You're on `main` in a git-flow repo. Commit on `develop`, or confirm explicitly before retrying.",
    );
  },
);

test(
  "allows a commit with neither PR config nor legacy git-flow config",
  { plugins: [spy] },
  async ($, on) => {
    repo(on);
    expect((await $.tool.call(bash("git commit -m test"))).text).toBe("ran");
  },
);

test(
  "exempts a Chronicle release commit on the GitHub Flow base, since that flow's one long-lived branch is where the release bump lands",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, { pr: { workflow: "github-flow", base: "main" } });
    const ran = await $.tool.call(
      bash(`git commit -m "$(printf '%s' '🔧 release: chronicle 0.9.3')"`),
    );
    expect(ran.text).toBe("ran");
  },
);

test(
  "still asks for a release commit on the Git Flow production branch, since Git Flow releases belong on develop",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, {
      pr: { workflow: "git-flow", production: "main", development: "develop" },
    });
    const ran = await $.tool.call(
      bash(`git commit -m "🔧 release: chronicle 0.9.3"`),
    );
    expect(ran.text).toStartWith("ask: ");
  },
);

test(
  "a Bash call that does not commit spawns nothing",
  { plugins: [spy] },
  async ($, on) => {
    const { runs } = repo(on, {
      pr: { workflow: "github-flow", base: "main" },
    });
    expect((await $.tool.call(bash("git status"))).text).toBe("ran");
    expect(runs).toEqual([]);
  },
);

test(
  "asks for a commit behind git's global options",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, { pr: { workflow: "github-flow", base: "main" } });
    const ran = await $.tool.call(bash("git -C . commit -m x"));
    expect(ran.text).toStartWith("ask: ");
  },
);

test(
  "a Bash call that only quotes git commit spawns nothing",
  { plugins: [spy] },
  async ($, on) => {
    const { runs } = repo(on, {
      pr: { workflow: "github-flow", base: "main" },
    });
    expect((await $.tool.call(bash('rg "git commit" src'))).text).toBe("ran");
    expect(runs).toEqual([]);
  },
);

const githubFlow = { workflow: "github-flow", base: "main" };

test(
  "allows a commit in a topic worktree while the session sits on the base",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, { pr: githubFlow, worktrees: { "/wt": "docs/topic" } });
    for (const command of [
      "cd /wt && git add . && git commit -m x",
      "git -C /wt commit -m x",
    ])
      expect((await $.tool.call(bash(command))).text).toBe("ran");
  },
);

test(
  "asks for a commit that lands on the base from a topic session",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, {
      branch: "docs/topic",
      pr: githubFlow,
      worktrees: { "/main": "main" },
    });
    for (const command of [
      "cd /main && git commit -m x",
      "git commit -m x && git -C /main commit -m x",
    ])
      expect((await $.tool.call(bash(command))).text).toStartWith("ask: ");
  },
);

test(
  "asks by the session's branch when git cannot open the named directory",
  { plugins: [spy] },
  async ($, on) => {
    repo(on, { pr: githubFlow });
    const ran = await $.tool.call(bash("cd /gone; git commit -m x"));
    expect(ran.text).toStartWith("ask: ");
  },
);

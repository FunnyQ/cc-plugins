/**
 * check-branch as a Claude Code mod. It hooks `classic.PreToolUse` rather than
 * `tool.call` because only the classic result can ask; `tool.call` can pass
 * or deny and nothing else. OpenCode keeps check-branch.sh, since it has no function hooks.
 */

import type { Register } from "claude-code";
import { COMMIT_COMMAND, commitDirs } from "./commit-command.ts";

type PrConfig = {
  workflow?: string;
  base?: string;
  production?: string;
  development?: string;
};

export const register: Register = (on) => {
  on(
    "classic.PreToolUse",
    // the engine refuses a matcher regex with a nested quantifier, so COMMIT_COMMAND runs in the body
    { tool: "Bash" },
    async ($, e, next) => {
      if (e.tool !== "Bash" || !COMMIT_COMMAND.test(e.command)) return next(e);

      const ask = async (dir: string[]): Promise<string | undefined> => {
        const git = async (...args: string[]) => {
          const r = await $.process.run(["git", ...dir, ...args]);
          return r.exitCode === 0 ? r.stdout.trim() : "";
        };

        const [branch, root] = await Promise.all([
          git("branch", "--show-current"),
          git("rev-parse", "--show-toplevel"),
        ]);
        if (!root && dir.length) return ask([]);
        let config: PrConfig = {};
        if (root) {
          try {
            config = JSON.parse(await $.fs.read(`${root}/.chronicle/pr.json`));
          } catch {}
        }

        if (config.workflow === "github-flow") {
          if (!config.base || branch !== config.base) return;
          if (e.command.includes("🔧 release:")) return;
          return `⚠️ You're on \`${branch}\`, the configured GitHub Flow PR base. Commit from a topic branch, or confirm explicitly before retrying.`;
        }
        if (config.workflow === "git-flow") {
          if (!config.production || branch !== config.production) return;
          return `⚠️ You're on \`${branch}\`, the configured Git Flow production branch. Commit on \`${config.development ?? ""}\`, or confirm explicitly before retrying.`;
        }

        const develop = await git("config", "--get", "gitflow.branch.develop");
        if (!develop) return;
        const production = await git(
          "config",
          "--get",
          "gitflow.branch.master",
        );
        if (
          (production && branch === production) ||
          branch === "main" ||
          branch === "master"
        ) {
          return `⚠️ You're on \`${branch}\` in a git-flow repo. Commit on \`${develop}\`, or confirm explicitly before retrying.`;
        }
      };

      const reasons = await Promise.all(commitDirs(e.command).map(ask));
      const reason = reasons.find((r) => r !== undefined);
      const below = await next(e);
      if (reason === undefined || below.deny !== undefined) return below;
      return { ...below, allow: undefined, ask: reason };
    },
  );
};

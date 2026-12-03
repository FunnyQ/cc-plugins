# First-run setup

Run this when `config.ts` exits 3. It writes `~/.config/q-lab/cc-plugins/mimir/config.json` and an empty wiki. In a non-interactive run, stop instead and tell the user to run `/mimir:wiki` once interactively.

1. Ask the user these questions in one round, with the harness's question tool:
   - **Home repo**: the directory that holds the wiki. Offer the current repo root and "another path". Take an absolute path or one that starts with `~/`.
   - **Language**: the language for wiki pages and decision files. Offer the language the user writes in, then English.
   - **Global rules**: a directory of rules loaded in every repo, which reflection may propose additions to. Offer "none" first.
2. When the home directory does not exist, ask whether to create it. On yes, run `mkdir -p <home>` and `git -C <home> init`. On no, stop.
3. Run, leaving out `--global-rules` when the answer was none:

   ```bash
   bun "<skill dir>/../shared/config.ts" init --home "<home>" --language "<language>" --global-rules "<dir>"
   ```

   It refuses an existing config, and it creates `<wiki>/index.md`, `log.md`, `pages/`, `sources/`, and `raw/` only where they are missing. On exit 1, show its message and ask again.

4. Tell the user the config path and the defaults they can change by editing it: `wiki` (`"wiki"`, relative to home), `decisions` (`"decisions"`, relative to each repo), `standards` (`".reflection/review-instructions.md"`, the review-only instruction file relative to each repo; set it to `"REVIEW.md"` for a repo on Claude Code's managed Code Review), `backlog` (`".reflection/backlog"`, the directory of follow-up items relative to each repo), `notes` (`".reflection/notes"`, the directory of repo-specific notes relative to each repo), and `globalRules.maxRules` / `maxWords` (40 / 700).
5. Continue the command the user first asked for.

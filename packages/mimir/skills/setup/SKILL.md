---
name: setup
description: >-
  Set up mimir's home repo, or change it and the other mimir settings (wiki directory, language,
  review file, backlog, notes, global rules). Use when the user says "set up mimir", "change the home repo",
  "move the wiki", "設定 mimir", "換 home repo", or invokes /mimir:setup, and when the wiki or reflection skill
  finds no config.
---

# Setup

Write `~/.config/q-lab/cc-plugins/mimir/config.json` and scaffold the wiki in the home repo. Every other mimir skill reads that file.

`<skill dir>` is this skill's directory. Claude Code prints it in the **"Base directory for this skill"** banner. Codex gives the path of the `SKILL.md` it loaded. OpenCode prints neither, so use `~/.config/opencode/skills/setup` there. The config script is `<skill dir>/../shared/config.ts`, written `config.ts` below.

In a non-interactive run, ask nothing: report what is missing and tell the user to run `/mimir:setup`.

## Steps

1. Run `bun "<skill dir>/../shared/config.ts"`. Branch on its exit code.
2. **Exit 3, no config yet.** Ask these in one round, with the harness's question tool:
   - **Home repo**: the directory that holds the wiki. Offer the current repo root and "another path". Take an absolute path or one that starts with `~/`.
   - **Language**: the language for wiki pages, decision files, and backlog items. Offer the language the user writes in, then English.
   - **Global rules**: a directory of rules loaded in every repo, which reflection may propose additions to. Offer "none" first.

   When the home directory does not exist, ask whether to create it. On yes, run `mkdir -p <home>` and `git -C <home> init`. On no, stop.

   Then run, leaving out `--global-rules` when the answer was none:

   ```bash
   bun "<skill dir>/../shared/config.ts" init --home "<home>" --language "<language>" --global-rules "<dir>"
   ```

3. **Exit 0, a config exists.** Show the printed settings as a table. Ask which to change, offering the fields below, and ask for each new value. Then run `config.ts set` with only the changed flags. A value of `default` removes the field, so it falls back to its default; for `--global-rules` that switches global rules off.
4. **Exit 1, the config is invalid.** Show its message. When the message names a field, ask for a valid value and run `config.ts set` with it. When the file is not valid JSON, `set` cannot read it: show the path and ask the user to fix or delete it, then start again.
5. `init` and `set` validate before they write, so on exit 1 nothing changed: show the message and ask again. Both create `<wiki>/index.md`, `log.md`, `pages/`, `sources/`, and `raw/` only where they are missing. Moving `home` or `wiki` does not move existing pages; tell the user to move them by hand.
6. Show the final settings, then continue the command the user first asked for, if any.

## Fields

| Flag             | Field             | Default                              | Meaning                                                                                                              |
| ---------------- | ----------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `--home`         | `home`            | required                             | The home repo, absolute or `~/`                                                                                      |
| `--wiki`         | `wiki`            | `wiki`                               | The wiki directory, relative to `home`                                                                               |
| `--language`     | `language`        | `English`                            | Language of wiki pages, decision files, and backlog items                                                            |
| `--decisions`    | `decisions`       | `decisions`                          | Decision records, relative to each repo                                                                              |
| `--standards`    | `standards`       | `.reflection/review-instructions.md` | The review-only instruction file, relative to each repo; `REVIEW.md` for a repo on Claude Code's managed Code Review |
| `--backlog`      | `backlog`         | `.reflection/backlog`                | Follow-up items, relative to each repo                                                                               |
| `--notes`        | `notes`           | `.reflection/notes`                  | Repo-specific notes, relative to each repo                                                                           |
| `--global-rules` | `globalRules.dir` | off                                  | Rules loaded in every repo, absolute or `~/`. Edit `maxRules` and `maxWords` (40 and 700) in the file                |

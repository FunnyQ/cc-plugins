---
name: wiki
argument-hint: "[ingest <source>|remove <source>|query <question>|lint]"
description: >-
  Maintain the LLM-owned knowledge wiki in your home repo (Karpathy LLM Wiki pattern).
  Use when the user says "ingest this", "add to the wiki", "what does the wiki say about",
  "lint the wiki", "remove from the wiki", "加進 wiki", "查 wiki", "從 wiki 移除", or invokes /wiki.
---

# Wiki

## Setup

`<skill dir>` is this skill's directory. Claude Code prints it in the **"Base directory for this skill"** banner. Codex gives the path of the `SKILL.md` it loaded. OpenCode prints neither, so use `~/.config/opencode/skills/wiki` there.

Run this once per session:

```bash
bun "<skill dir>/../shared/config.ts"
```

- Exit 0: it prints `home`, `wiki`, `decisions`, `language`, and `globalRules` as JSON, every path absolute except `decisions`. Use them as `<home>`, `<wiki>`, and so on below.
- Exit 3: mimir is not set up. Follow `<skill dir>/../shared/setup.md`, then run this again.
- Exit 1: show the user its message and stop.

Read `<skill dir>/references/rules.md` before every operation. It holds the ownership rules and page format.

| Command                  | Steps      |
| ------------------------ | ---------- |
| `/wiki ingest <source>`  | See Ingest |
| `/wiki remove <source>`  | See Remove |
| `/wiki query <question>` | See Query  |
| `/wiki lint`             | See Lint   |

If the user invokes `/wiki` with no command, ask which one to run.

## Ingest

1. Resolve the source. For a URL or pasted text, save it unchanged to `<wiki>/raw/YYYY-MM-DD-<slug>.md` with the URL on line one. For a file in any repo, read it in place.
2. Read `<wiki>/index.md`. List the existing pages the source touches. If `<wiki>/sources/<slug>.md` already exists, follow Refresh instead.
3. Write one summary page `<wiki>/sources/<slug>.md` that links to the source.
4. Update each touched concept page in `<wiki>/pages/`. Create a concept page only when no existing page covers it.
5. When the source contradicts a page, keep both claims under a `> [!contradiction]` callout with both links. Never overwrite the older claim silently.
6. Update `<wiki>/index.md` and append `## [YYYY-MM-DD] ingest | <title>` with the touched pages to `<wiki>/log.md`.
7. Report the touched pages to the user. Show `git -C <home> status --short -- <wiki>`.

## Refresh

Run this when Ingest finds the source page already exists.

1. Read the old source page and the current source. For a file in a git repo, run `git -C <repo> log --follow --since=<date of the last ingest in log.md> -p -- <path>` to list what changed.
   When the source moved or its text did not change, run `grep -rl <slug> <repo> --exclude-dir="$(basename <wiki>)" --exclude-dir=.git`. Read the files that record its status, such as a plan index or `<decisions>/`, and cite them on the source page.
2. Rewrite only the changed sections of the source page.
3. Update each concept page the change touches. Open a `> [!contradiction]` callout when the new claim conflicts with a page.
4. Append `## [YYYY-MM-DD] refresh | <title>` with the touched pages to `<wiki>/log.md`.
5. Report the touched pages to the user. Show `git -C <home> status --short -- <wiki>`.

## Remove

1. Run `grep -rl "\[\[<slug>\]\]" "<wiki>"` to list every page that links to the source.
2. List each concept page that would drop below 2 sources. Ask the user whether to merge, keep, or delete each one. Wait for the answer.
3. Delete `<wiki>/sources/<slug>.md`. Remove the bullets and `## Sources` lines that cite it from each linking page.
4. Apply the user's choice for each page from step 2.
5. Remove the source from `<wiki>/index.md`. Append `## [YYYY-MM-DD] remove | <title>` with the touched pages to `<wiki>/log.md`.
6. Verify that `grep -r "\[\[<slug>\]\]" "<wiki>"` prints nothing.

Never delete a file outside `<wiki>/`. A saved file in `<wiki>/raw/` stays unless the user asks to delete it.

## Query

1. Read `<wiki>/index.md`, then the relevant pages.
2. Answer from the wiki only, with a link to each page used. Say when the wiki does not cover the question.
3. Offer to file the answer as a new page. On the user's yes, write it and log `query`.

## Lint

Report each finding. Fix nothing until the user picks which to fix.

1. Run `bun "<skill dir>/scripts/lint.ts" "<wiki>"`. It reports broken `[[links]]`, orphan pages, pages missing from `index.md`, index entries with no page, and open `[!contradiction]` callouts, and exits 1 when it finds any. It skips `raw/` and links inside code. The same command works as a pre-commit hook or CI step in the home repo.
2. Read the pages for what no script can judge:
   - Concepts named on 3 or more pages with no page of their own.
   - Pages that restate a source file without synthesis.

After fixes, rerun the script until it prints `clean`, then append `## [YYYY-MM-DD] lint | <n> fixed` to `<wiki>/log.md`.

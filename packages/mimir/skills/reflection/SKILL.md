---
name: reflection
argument-hint: "[session-id|path|audit], omit for this session"
description: Review a session and propose what to keep, each item routed to one address. Proposes only; writes nothing until the user approves.
disable-model-invocation: true
---

# Reflection

Find what in a session deserves to outlive it, and propose where each item goes. Write no file until the user approves.

## Setup

`<skill dir>` is this skill's directory. Claude Code prints it in the **"Base directory for this skill"** banner. Codex gives the path of the `SKILL.md` it loaded. OpenCode prints neither, so use `~/.config/opencode/skills/reflection` there.

Run this once per session:

```bash
bun "<skill dir>/../shared/config.ts"
```

- Exit 0: it prints `home`, `wiki`, `decisions`, `language`, `standards`, `backlog`, `notes`, and `globalRules` as JSON, every path absolute except `decisions`, `standards`, `backlog`, and `notes`, which are relative to each repo. `standards` is the review-only instruction file, `.reflection/review-instructions.md` by default. Use them as `<home>`, `<wiki>`, and so on below.
- Exit 3: mimir is not set up. Follow `<skill dir>/../setup/SKILL.md`, then run this again.
- Exit 1: show the user its message and stop.

## Steps

1. Run the setup above.
2. Pick the session. Default to the current conversation. When the user gives a session id or path, run `bun "<skill dir>/scripts/transcript.ts" <id|path>` and read its output. It keeps user and assistant text and tool errors, drops system reminders and tool output bodies, and appends each subagent's tool errors and final report, so a struggle inside a subagent still counts. It reads Claude Code transcripts only. When it fails, or the session came from another harness, tell the user and reflect on the current conversation only if they say so. When the argument is `audit`, follow Audit instead. Treat any other argument, such as "session", as the current conversation.
3. Scan for these candidates:
   - Corrections the user gave and mistakes the agent made.
   - Decisions the user made, with the reason.
   - Detours: a fact or file that took many tool calls to find.
   - Tool, library, or environment quirks.
   - Friction in a skill's own steps.
   - Manual steps repeated more than once.
   - Tool economy: a tool call that cost far more tokens or time than it returned, or a custom CLI or MCP tool that is wasteful by design.
   - Information access: a fact the agent needed and could not reach, such as a dev server log that only prints to a terminal, or a service it had no read access to.
4. Read the repo's guardrails: its check commands (`package.json` scripts, `Makefile`, `Rakefile`, `bin/`), its pre-commit hooks, and its CI workflows. Before proposing a check, look for one that already exists. A check that exists but is not wired into a hook or CI, or that is silently broken, is the finding; propose wiring or fixing it, not a new one. A repo with no guardrail at all, meaning no pre-commit hook and no CI job that runs its lint, typecheck, and tests, is a finding of its own.
5. Read each destination before proposing: the repo instruction file (`CLAUDE.md`, `AGENTS.md`, or both), `<repo>/<standards>`, `<repo>/<notes>/`, the `globalRules.dir` when set, the relevant skills, the repo `<decisions>/`, and `<wiki>/index.md`. Treat a missing folder as empty.
6. Pass each candidate through the gates. Classify each rule as mechanical or judgement (see Rules). Route each survivor to exactly one address.
7. Look for lines to delete in the instruction files and global rules you read in step 5 (see Delete).
8. Put the items before the user on the review page (see Review page). When the page cannot run, reply in the output format instead, stop, and wait for the user.
9. Apply only the items the user approved, with the text and paths the decisions carry. Report each write back to the page, then report the files changed in the chat.

## Gates

A candidate is kept only when it passes all four.

1. Quote: it cites the user's words or a specific tool call from the session. Drop a candidate you cannot quote. Never fill a category with generic advice.
2. Durable: it still holds in six months.
3. Changes behavior: it changes what the agent does next time.
4. New: the destination does not already say it.

## Rules

Classify every candidate that would become a rule before you route it.

- **Mechanical**: a fixed pattern a program can detect, such as a banned API, an import shape, a file location, a naming scheme, or a missing test. Route it to a check: a rule in the repo's own linter, a pre-commit hook, a test, or a CI job, whichever the repo's existing guardrail makes cheapest. Never write a mechanical rule as prose; a sentence cannot fail a build.
- **Judgement**: a call no program can make, such as consistency across files, matching the surrounding style, or choosing between two designs. Route it to `<repo>/<standards>`, the review-only instruction file, written in the format of `<skill dir>/references/review-instructions.md`. A reviewer reads a diff with little context pressure and has room to apply it; the implementing agent does not, so the rule stays out of the instruction file every session loads.
- **The pointer**: the reviewer finds `<standards>` through one line in the repo instruction file, such as `Read .reflection/review-instructions.md before reviewing code; ignore it otherwise.` When the file lacks that line, add it to the same proposal as the first rule. Never put the rule itself in the instruction file.

## Addresses

Take the first address that fits.

| The item is                                                                       | Address                                                                                                                                                        |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A mechanical mistake a tool can catch                                             | Check: a hook, lint rule, script, or test                                                                                                                      |
| A judgement rule for reviewing this repo                                          | `<repo>/<standards>`, plus the pointer line in the repo instruction file when it is missing                                                                    |
| Missing information access                                                        | The change that exposes it: tee a log to a file, add a read-only command or credential scope, document where it lives                                          |
| A wasteful tool call                                                              | The tool: streamline its output, add a narrower command, or replace it                                                                                         |
| A repeated procedure, or a flaw in a skill's steps                                | A skill: edit the existing one, or propose a new one                                                                                                           |
| A fact every session in this repo needs                                           | One pointer line in the repo instruction file the current harness loads (`CLAUDE.md` or `AGENTS.md`), naming the note in `<repo>/<notes>/` that holds the fact |
| A repo fact or gotcha needed only for some tasks                                  | `<repo>/<notes>/<topic>.md`, one topic per file, plus one pointer line in the repo instruction file that says when to read it                                  |
| A rule for every repo                                                             | `<globalRules.dir>`. Name the rule to delete with it; the budget is `maxRules` rules and `maxWords` words. Skip this row when `globalRules` is null            |
| A decision and its reason                                                         | `<repo>/<decisions>/YYYY-MM-DD-<topic>.md`                                                                                                                     |
| Knowledge that holds across repos, looked up on demand                            | The wiki at `<wiki>`                                                                                                                                           |
| Follow-up work this run cannot finish, such as a bug, a rewrite, or a tooling gap | `<repo>/<backlog>/YYYY-MM-DD-<slug>.md`, one file per item; the user turns it into a ticket after review                                                       |
| Only about this session                                                           | Nowhere                                                                                                                                                        |

- Never propose an auto memory entry. Leave `~/.claude/projects/*/memory/` untouched.
- Never propose an ADR under `docs/adr/`. ADRs are being sunset; decisions go to `<decisions>/`.

## Delete

Instruction files and global rules load into every session, so every line in them costs context in every session. Propose deleting a line when one of these holds:

- No-op: it does not change what the agent does, because it restates the harness's default or another line.
- Misplaced: it is a mechanical rule that a check now enforces or should enforce, or a review-only judgement rule that belongs in `<standards>`. Pair the deletion with the item that moves it.
- Stale: it names a file, command, or flag that no longer exists. Verify with `rg` or `ls` before you propose it.

Quote the line and its file. Judge it against this session and the repo as they are, and call it a candidate, not a verdict.

### Backlog file format

Write one file per item, in the configured `language`, so the user can turn each into a ticket on its own.

```markdown
# <what to do>

- Date: YYYY-MM-DD
- Source: <session id or "audit">

## Why

<the quoted moment from the session and what it cost>

## Done when

<the check that proves it is fixed>
```

### Decision file format

Write the decision file in the configured `language`. Keep identifiers, commands, and technical terms, and the headings and field names below in English.

```markdown
# <decision>

- Date: YYYY-MM-DD
- Status: accepted

## Context

## Decision

## Rejected options

## Consequences
```

### Wiki writes

1. Write a distilled note to `<wiki>/raw/YYYY-MM-DD-reflection-<topic>.md`. Put the source session id and repo on line one.
2. Never copy transcript text, tool output, credentials, email addresses, or personal data into the note. Stop and ask the user when the content needs any of them.
3. Read `<skill dir>/../wiki/SKILL.md` and `<skill dir>/../wiki/references/rules.md`. Follow its Ingest steps on the note.
4. Show `git -C <home> status --short -- <wiki>`, since the home repo is usually not the repo this session ran in.

## Audit

Run this for `/reflection audit`. It reads no session and proposes deletions only, because a check or rule added months ago is invisible to any single session.

1. Run the setup above.
2. Read the repo instruction files, `<repo>/<standards>`, `<repo>/<notes>/`, the `globalRules.dir` when set, and the repo's guardrails (step 4 of Steps).
3. Apply Delete to every line. Also propose deleting:
   - A rule in `<standards>` that a check now enforces.
   - A check that no longer runs: a script nothing calls, or a hook or CI job that is disabled or skipped.
   - A file in `<repo>/<backlog>/` whose "Done when" already holds. Verify before you propose it.
   - A note in `<repo>/<notes>/` that no pointer line names, or whose facts no longer match the code.
4. Put the deletions on the review page with `mode` set to `audit` (see Review page). When the page cannot run, reply with the Delete heading of the output format only, stop, and wait for the user.
5. Apply only the deletions the user approved, then report them as in step 9 of Steps.

## Review page

The review page shows every item with its quote, takes one decision per item, and hands the decisions back as one JSON line. Run its script as `R`, written below for `bun "<skill dir>/scripts/review.ts"`.

1. Write `proposals.json` into a new `mktemp -d` directory under `/tmp/q-lab/mimir/reflection/` (on Windows, `q-lab\mimir\reflection\` under the system temp directory). Write `summary` and `reason` in the configured `language`. Write each write's `text` in the language its destination file uses, since `delete-line` and `replaces` must match the file verbatim. Keep quotes verbatim.

   ```json
   {
     "mode": "session",
     "source": "<session id, or audit>",
     "repo": "<absolute repo path>",
     "language": "<language from the config>",
     "items": [
       {
         "id": "k1",
         "group": "keep",
         "kind": "judgement",
         "summary": "<one line>",
         "quote": "<the user's words or the tool call, verbatim>",
         "writes": [
           {
             "path": ".reflection/review-instructions.md",
             "action": "append",
             "text": "<exact text>"
           },
           {
             "path": "CLAUDE.md",
             "action": "append",
             "text": "<the pointer line>"
           }
         ]
       }
     ]
   }
   ```

   - `group` is `keep`, `delete`, `drop`, or `missed`; audit mode allows `delete` only.
   - `action` is `append`, `create`, `edit`, `delete-line`, or `delete-file`. A deletion is one `delete-line` write per line, its `text` the line verbatim; `delete-file` removes a whole file, such as an unwired script or a finished backlog item, and its `text` is empty. An `edit` also carries `replaces`, the exact text it overwrites, which the page shows struck through above the new text; apply it only where `replaces` still matches. Only an `edit` carries `replaces`. Paths are relative to the repo, or absolute for the wiki and global rules.
   - Put every file an item changes in its `writes`: a rule and its pointer line, a note and its pointer line, a global rule and the rule it deletes.
   - Give `reason` for Delete (which of the three reasons holds), Drop (the gate it failed), and Missed (why the agent missed the rule).
   - Give a Drop item `writes` only when it failed gate 2 or 4 alone, so the user can rescue it; give a Missed item `writes` only when it proposes a check or pointer. An item without `writes` is shown read-only.
   - Pair a Misplaced deletion with the item that moves its rule: each names the other in `pairWith`, and the user decides both at once.

2. Run `R open <dir>/proposals.json`. Exit 2 names what is wrong with the file; fix it and open again. It prints `url:` and `dir:`, the review's own session directory, written `<session>` below; tell the user the page is open and to press Apply when every item is decided.
3. Run `R wait --dir <session>` with the Bash timeout at 600000.
   - Exit 0 prints `{"mode":"review","approved":[{"id","writes":[{"path","action","text","edited"}]}],"rejected":[ids]}`. Apply each approved write exactly as printed; `edited: true` marks a change the user made.
   - `{"mode":"chat"}` means the user chose to review in the chat: stop the page and reply in the output format.
   - Exit 3 means no Apply yet: run `wait` again, at most 3 times, then ask in the chat whether to keep waiting.
   - Exit 4 means the page never loaded: stop it and reply in the output format.
4. After applying, write `results.json` beside `proposals.json`, one entry per approved item and one result per write, in order (`report` refuses a file that misses an approved item or a write): `{"items":[{"id":"k1","writes":[{"ok":true,"file":"CLAUDE.md"},{"ok":false,"error":"<why>"}]}]}`. Run `R report --dir <session> <dir>/results.json`, then `R stop --dir <session>`.

## Output format

Group the items under four headings. Write each item as:

- **Quote**: the user's words or the tool call, verbatim
- **Kind**: mechanical or judgement, for an item that becomes a rule
- **Proposal**: the exact text or change to write
- **Address**: the address and file path

### Keep

Items that passed all gates, most severe first.

### Delete

Lines proposed for deletion, each with its file, the quoted line, and which of the three reasons holds.

### Drop

Each failed candidate with the gate it failed.

### Missed

Rules a destination already holds that the agent broke in this session. Say why the agent missed the rule. Propose a check or pointer only when the rule failed for a mechanical reason.

End by asking the user which items to approve.

---
name: reflection
argument-hint: "[session-id|path], omit for this session"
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

- Exit 0: it prints `home`, `wiki`, `decisions`, `language`, `standards`, and `globalRules` as JSON, every path absolute except `decisions` and `standards`, which are relative to each repo. `standards` is the review-only instruction file, `.reflection/review-instructions.md` by default. Use them as `<home>`, `<wiki>`, and so on below.
- Exit 3: mimir is not set up. Follow `<skill dir>/../shared/setup.md`, then run this again.
- Exit 1: show the user its message and stop.

## Steps

1. Run the setup above.
2. Pick the session. Default to the current conversation. When the user gives a session id or path, run `bun "<skill dir>/scripts/transcript.ts" <id|path>` and read its output. It keeps user and assistant text and tool errors, and drops system reminders, sidechains, and tool output bodies. It reads Claude Code transcripts only. When it fails, or the session came from another harness, tell the user and reflect on the current conversation only if they say so. Treat any other argument, such as "session", as the current conversation.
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
5. Read each destination before proposing: the repo instruction file (`CLAUDE.md`, `AGENTS.md`, or both), `<repo>/<standards>`, the `globalRules.dir` when set, the relevant skills, the repo `<decisions>/`, and `<wiki>/index.md`. Treat a missing folder as empty.
6. Pass each candidate through the gates. Classify each rule as mechanical or judgement (see Rules). Route each survivor to exactly one address.
7. Look for lines to delete in the instruction files and global rules you read in step 5 (see Delete).
8. Reply in the output format. Stop and wait for the user.
9. Apply only the items the user approves. Report the files changed.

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

| The item is                                        | Address                                                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| A mechanical mistake a tool can catch              | Check: a hook, lint rule, script, or test                                                                                                           |
| A judgement rule for reviewing this repo           | `<repo>/<standards>`, plus the pointer line in the repo instruction file when it is missing                                                         |
| Missing information access                         | The change that exposes it: tee a log to a file, add a read-only command or credential scope, document where it lives                               |
| A wasteful tool call                               | The tool: streamline its output, add a narrower command, or replace it                                                                              |
| A repeated procedure, or a flaw in a skill's steps | A skill: edit the existing one, or propose a new one                                                                                                |
| A fact every session in this repo needs            | The repo instruction file the current harness loads (`CLAUDE.md` or `AGENTS.md`), as a pointer to a file                                            |
| A rule for every repo                              | `<globalRules.dir>`. Name the rule to delete with it; the budget is `maxRules` rules and `maxWords` words. Skip this row when `globalRules` is null |
| A decision and its reason                          | `<repo>/<decisions>/YYYY-MM-DD-<topic>.md`                                                                                                          |
| Reference knowledge, looked up on demand           | The wiki at `<wiki>`                                                                                                                                |
| Only about this session                            | Nowhere                                                                                                                                             |

- Never propose an auto memory entry. Leave `~/.claude/projects/*/memory/` untouched.
- Never propose an ADR under `docs/adr/`. ADRs are being sunset; decisions go to `<decisions>/`.

## Delete

Instruction files and global rules load into every session, so every line in them costs context in every session. Propose deleting a line when one of these holds:

- No-op: it does not change what the agent does, because it restates the harness's default or another line.
- Misplaced: it is a mechanical rule that a check now enforces or should enforce, or a review-only judgement rule that belongs in `<standards>`. Pair the deletion with the item that moves it.
- Stale: it names a file, command, or flag that no longer exists. Verify with `rg` or `ls` before you propose it.

Quote the line and its file. Judge it against this session and the repo as they are, and call it a candidate, not a verdict.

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

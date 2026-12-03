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

- Exit 0: it prints `home`, `wiki`, `decisions`, `language`, and `globalRules` as JSON, every path absolute except `decisions`. Use them as `<home>`, `<wiki>`, and so on below.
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
4. Read each destination before proposing: the repo instruction file (`CLAUDE.md`, `AGENTS.md`, or both), the `globalRules.dir` when set, the relevant skills, the repo `<decisions>/`, and `<wiki>/index.md`. Treat a missing folder as empty.
5. Pass each candidate through the gates. Route each survivor to exactly one address.
6. Reply in the output format. Stop and wait for the user.
7. Apply only the items the user approves. Report the files changed.

## Gates

A candidate is kept only when it passes all four.

1. Quote: it cites the user's words or a specific tool call from the session. Drop a candidate you cannot quote. Never fill a category with generic advice.
2. Durable: it still holds in six months.
3. Changes behavior: it changes what the agent does next time.
4. New: the destination does not already say it.

## Addresses

Take the first address that fits.

| The item is                                        | Address                                                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| A mechanical mistake a tool can catch              | Check: a hook, lint rule, script, or test                                                                                                           |
| A repeated procedure, or a flaw in a skill's steps | A skill: edit the existing one, or propose a new one                                                                                                |
| A fact every session in this repo needs            | The repo instruction file the current harness loads (`CLAUDE.md` or `AGENTS.md`), as a pointer to a file                                            |
| A rule for every repo                              | `<globalRules.dir>`. Name the rule to delete with it; the budget is `maxRules` rules and `maxWords` words. Skip this row when `globalRules` is null |
| A decision and its reason                          | `<repo>/<decisions>/YYYY-MM-DD-<topic>.md`                                                                                                          |
| Reference knowledge, looked up on demand           | The wiki at `<wiki>`                                                                                                                                |
| Only about this session                            | Nowhere                                                                                                                                             |

- Never propose an auto memory entry. Leave `~/.claude/projects/*/memory/` untouched.
- Never propose an ADR under `docs/adr/`. ADRs are being sunset; decisions go to `<decisions>/`.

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

Group the items under three headings. Write each item as:

- **Quote**: the user's words or the tool call, verbatim
- **Proposal**: the exact text or change to write
- **Address**: the address and file path

### Keep

Items that passed all gates, most severe first.

### Drop

Each failed candidate with the gate it failed.

### Missed

Rules a destination already holds that the agent broke in this session. Say why the agent missed the rule. Propose a check or pointer only when the rule failed for a mechanical reason.

End by asking the user which items to approve.

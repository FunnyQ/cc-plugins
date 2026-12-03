# Review instructions format

`<standards>` holds instructions for code review only. Write it in the shape of Claude Code's `REVIEW.md` (https://code.claude.com/docs/en/code-review-customize.md), so the same file works when a repo sets `standards` to `REVIEW.md`.

```markdown
# Review instructions

## Severity

Reserve Important for findings that break behavior, leak data, or block a rollback. Style and naming are Nit at most.

## Always check

- <one judgement rule per bullet, stated as what to check>

## Do not report

- Anything CI already enforces: lint, formatting, type errors
- <paths or finding classes to skip>
```

## Rules

- Put each new judgement rule under `## Always check`, one bullet, stated as a check a reviewer can apply to a diff.
- Put a finding class the reviewer should stop raising under `## Do not report`. A mechanical rule that a check now enforces belongs there, so the reviewer stops repeating the check.
- Keep general project context out. It belongs in the repo instruction file.
- Create the file with the skeleton above when it does not exist.

## When `standards` is `REVIEW.md`

Claude Code's managed Code Review service reads a root `REVIEW.md` on GitHub pull requests. The local `/code-review` command does not, so it still needs the pointer line in the instruction file. Mind the service's limits:

- It reads the file from the pull request's base branch, so a change takes effect only after it merges.
- `REVIEW.md` must sit at the repo root. A subdirectory `REVIEW.md` is read only when the default branch is protected.
- A line holding only `@<file>` includes a root file, one level deep, at most 8 files and 150,000 bytes combined.

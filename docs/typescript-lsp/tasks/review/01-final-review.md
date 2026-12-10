# REVIEW-01: Final review

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/launcher-contract.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
>
> **Depends on**: work/01, work/02
> **Status**: todo
> **Final review**: true

## Goal

The launcher package and its registration compose into one installable plugin that matches the contract, with nothing left that contradicts it.

## Files to create / modify

Edit a file only to fix a finding of this review. Create no new file.

- `packages/tslsp/.claude-plugin/plugin.json` (modify) — only when a check below fails on it.
- `packages/tslsp/scripts/resolve.ts` (modify) — only when a check below fails on it.
- `packages/tslsp/scripts/resolve.test.ts` (modify) — only when a check below fails on it.
- `packages/tslsp/scripts/launch.ts` (modify) — only when a check below fails on it.
- `packages/tslsp/scripts/launch.test.ts` (modify) — only when a check below fails on it.
- `packages/tslsp/README.md` (modify) — only when a check below fails on it.
- `.claude-plugin/marketplace.json` (modify) — only when a check below fails on it.
- `.chronicle/release.json` (modify) — only when a check below fails on it.
- `.github/workflows/ci.yml` (modify) — only when a check below fails on it.
- `README.md` (modify) — only when a check below fails on it.
- `CLAUDE.md` (modify) — only when a check below fails on it.

## Implementation notes

The goal of the whole work: Claude Code has a working TypeScript LSP in any TypeScript project with no per-project setting; a project with a local TypeScript gets that version's server; a project with none gets the TypeScript 7 native server from `PATH`; the launcher code runs on macOS, Linux and Windows. The two halves were written in separate worktrees and neither saw the other, so check the seams.

### Seams to check

1. The marketplace entry's `source` (`./packages/tslsp`) holds `.claude-plugin/plugin.json`, and its `name` equals the manifest's `name`.
2. The release component's version-file path exists and that file has a `version`.
3. The path CI now tests, `packages/tslsp`, holds tests that pass with no TypeScript 7 on `PATH`: the real-server case skips, the others do not need it.
4. `packages/tslsp/README.md` describes the resolution rows, the two messages and the limits as `resolve.ts` and `launch.ts` implement them. Compare the README against the code, then both against the contract.
5. `CLAUDE.md`'s `tslsp` bullet and tree entry name files that exist.
6. `packages/tslsp/` holds exactly six files: the five under `.claude-plugin/` and `scripts/`, plus `README.md`.

### Leanness

Read the whole diff once for anything with one caller that the contract does not name: an options object, a config file, a helper module, an exported symbol only a test uses, error handling for a state the code cannot reach. Delete it and rerun the gates.

### Fixing

Fix a finding in the file that is wrong; when the code and a doc disagree, the contract decides which. Rerun every Verification command after any edit.

## Acceptance criteria

- [ ] The six seams above hold.
- [ ] Under `packages/tslsp`, `.claude-plugin`, `.chronicle`, `.github`, `README.md` and `CLAUDE.md`, only the eleven listed paths changed since the base; `.agents`, `CHANGELOG.md`, `opencode` and `packages/runes` did not change.
- [ ] No doc claims a real-machine run on Linux or Windows, and none claims Claude Code displays the stderr warning.
- [ ] No version bump, tag or `CHANGELOG.md` entry was made.
- [ ] (debrief) In the cc-plugins repo (no local TypeScript), with `tslsp` enabled and the official plugin disabled, the LSP tool's goToDefinition on the `resolveServer` call in `packages/tslsp/scripts/launch.ts` answers with a location in `packages/tslsp/scripts/resolve.ts`, and `/plugin` Errors shows nothing for `tslsp`.
- [ ] (debrief) In a scratch project outside the repo with `typescript@5.9.3` installed locally and `typescript-language-server` on `PATH`, after an edit that adds `const n: number = "x";` to a `.ts` file, the diagnostic Claude gets carries code 2322 on that line, the same code and line `npx tsc --noEmit` prints.
- [ ] (debrief) With `typescript-lsp@claude-plugins-official` disabled, `/plugin` Errors has no `is not used for .ts files` line.
- [ ] (debrief) On a Linux machine and on a Windows machine with TypeScript 7 on `PATH`, `bun test packages/tslsp` passes with the real-server case not skipped; on Windows, also in a project with TypeScript 7 installed locally, the launcher starts `node_modules\.bin\tsc.cmd` and answers `initialize`. On Windows, after the Claude Code session ends, no `tsc.exe` process started by that session remains.

## Verification

- [ ] `bun test packages/tslsp` exits 0 with none failing.
- [ ] `d=$(mktemp -d) && ln -s "$(command -v bun)" "$d/bun" && env PATH="$d:/usr/bin:/bin" bun test packages/tslsp` exits 0 with none failing, which shows the suite does not need TypeScript 7 on `PATH`.
- [ ] `test $(find packages/tslsp -type f | wc -l) -eq 6` exits 0.
- [ ] `bunx --bun tsc --noEmit` exits 0 and prints nothing.
- [ ] `claude plugin validate packages/tslsp` exits 0.
- [ ] `test $(git diff --name-only <baseRef> -- packages/tslsp .claude-plugin .chronicle .github README.md CLAUDE.md | wc -l) -eq 11` exits 0.
- [ ] `git diff --name-only <baseRef> -- .agents CHANGELOG.md opencode packages/runes` prints nothing.
- [ ] `bun -e 'const m = await Bun.file(".claude-plugin/marketplace.json").json(); const r = await Bun.file(".chronicle/release.json").json(); const p = await Bun.file("packages/tslsp/.claude-plugin/plugin.json").json(); const e = m.plugins.find((x) => x.source === "./packages/tslsp"); const c = r.components.find((x) => x.name === "tslsp"); if (!e || e.name !== p.name || p.version !== "0.1.0" || c.versionFiles[0].path !== "packages/tslsp/.claude-plugin/plugin.json") process.exit(1)'` exits 0.
- [ ] `test -f packages/tslsp/scripts/resolve.ts && test -f packages/tslsp/scripts/launch.ts && grep -q -F 'scripts/resolve.ts' CLAUDE.md && grep -q -F 'one TypeScript version per session' packages/tslsp/README.md` exits 0.
- [ ] `grep -c -F 'tslsp: no TypeScript 7 found. Install it globally (npm install -g typescript@latest) or install typescript in this project.' packages/tslsp/scripts/resolve.ts` prints `1`.

## Eval rubric

> Each dimension 0–5; weighted average > 4.0 to pass; Integration < 4 is an automatic veto.

| Dimension      | Weight | 0–1 (fail)                                                                                                   | 2–3 (below bar)                                                   | 4–5 (pass)                                                         |
| -------------- | ------ | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| Integration    | ×3     | the marketplace entry, release component or CI path points at something that does not exist or does not pass | seams hold, one checked by reading only with no command behind it | all six seams hold, each backed by a command or a quoted file line |
| Meets the goal | ×2     | a resolution row or a launcher step differs from the contract                                                | contract met, a goal line only covered by a skipped test          | every goal line maps to a passing test or a listed debrief item    |
| Consistency    | ×1     | README, CLAUDE.md and code disagree on a behaviour or a count                                                | agree on behaviour, a name or count drifts in one place           | one name, one count, one wording for each message everywhere       |
| No regressions | ×1     | the typecheck is red or a file outside the eleven changed                                                    | green, an unrelated line changed inside an owned file             | gates green, diffs limited to what the plugin needs                |
| Leanness       | ×1     | an abstraction, option or config nobody uses shipped                                                         | small extras with one caller left in place                        | nothing beyond what the contract names; extras found were deleted  |

## Out of scope

- Re-scoring the two halves separately — Deferred. Reason: each already passed its own rubric; this review judges how they compose.
- Running the whole-repo `bun test` — Deferred. Reason: it starts browsers and was not approved for this work.
- Performing the four `(debrief)` checks — Deferred. Reason: they need a live Claude Code session or another machine; the debrief pass owns them.

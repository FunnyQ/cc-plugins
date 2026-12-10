# tslsp — TypeScript LSP plugin for Claude Code

> **Status**: approved
> **Owner**: Q
> **Last updated**: 2026-12-11
> **Max parallel**: unlimited
> **Task cut**: ownership

## Overview

`tslsp` is a Claude Code plugin whose LSP command is a Bun launcher. The launcher picks the TypeScript language server that matches the project and hands it the stdio. It replaces `typescript-lsp@claude-plugins-official`, which fails on a machine whose global TypeScript is 7.

## Goals

- Claude Code has a working TypeScript LSP in any TypeScript project with no per-project setting.
- A project with a local TypeScript gets that version's diagnostics.
- A project with none gets the TypeScript 7 native server from `PATH`.
- The launcher code runs on macOS, Linux and Windows.

## Non-goals

- Installing or upgrading TypeScript or `typescript-language-server`.
- Editor integration.
- Vue, Svelte, Astro or any file outside `.ts .tsx .js .jsx .mts .cts .mjs .cjs`.
- Serving two TypeScript versions in one session. A sub-package whose version differs from the one resolved at the project directory is not served.
- Running beside the official plugin. The user disables it.
- A Codex or OpenCode manifest. LSP servers are a Claude Code plugin feature.
- Cutting a release: no tag, no `CHANGELOG.md` entry. `/chronicle:release` does that later.

## Context

Baseline: `docs/typescript-lsp/INTENT.md` (2026-12-10), unmodified.

**Drift from INTENT**: INTENT lists Windows and Linux as not guaranteed. Q widened this on 2026-12-11: the launcher supports all three platforms in code and unit tests; real-machine LSP runs on Windows and Linux stay owed.

INTENT open questions, resolved: (1) a pin is a resolvable `node_modules/typescript`, and one version per session; (2) `typescript-language-server` from `PATH` serves TypeScript 6 and earlier; (3) it replaces the official plugin; (4) it lives in cc-plugins; (5) no npm dependency, external binaries come from `PATH`; (6) embedded TypeScript is a non-goal; (7) no TypeScript 7 and no pin is an error on stderr and exit 1; (8) measured below.

Measured on 2026-12-11, macOS, Claude Code 2.1.341, global `tsc` 7.0.2, `typescript-language-server` 6.1.0:

- `tsc --lsp --stdio` answers definition, references, hover, documentSymbol, implementation, workspace/symbol, call hierarchy, and both pull and push diagnostics. `serverInfo.name` is `typescript-go`.
- `typescript-language-server --stdio` works with a local TypeScript 5.9.3, also when `node_modules` sits above the root. It pushes diagnostics and rejects `textDocument/diagnostic`. With no local TypeScript it answers `null` to everything. It has no tsserver-path flag.
- Claude Code starts one LSP process per session, on first use, with cwd and `rootUri` at the project directory and `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT` in the environment. It declares only `publishDiagnostics` (push). It ends the server with `shutdown`, `exit`, then SIGTERM.
- Claude Code docs: when two enabled servers claim one extension, the first registered wins and the order is undocumented. Non-protocol text on the server's stdout counts as a crash. `${CLAUDE_PLUGIN_ROOT}` is substituted in `command` and `args`. An unknown key in an `lspServers` entry is a validation error, and `claude plugin validate` does not catch it.
- The TypeScript 7 npm package ships `bin/tsc`, so a local install has `node_modules/.bin/tsc`.

## Requirements

### MVP

1. **Server resolution** — a pure function maps the project directory to one server command.
   - Acceptance: unit tests cover every row of the resolution table, and the Windows path shape.
2. **Launcher** — spawns the resolved server with inherited stdio, forwards signals and the exit code, writes nothing to stdout.
   - Acceptance: an integration test sends `initialize` through the launcher and reads `typescript-go` back; it skips when no TypeScript 7 `tsc` is on `PATH`.
3. **Plugin manifest** — `packages/tslsp/.claude-plugin/plugin.json` registers the launcher for the 8 extensions.
   - Acceptance: `claude plugin validate packages/tslsp` passes; a test pins the manifest's `lspServers.tslsp` keys to the documented set.
4. **Registration and docs** — marketplace entry, release component, CI line, root README, CLAUDE.md, package README.
   - Acceptance: each file names `tslsp`; plugin counts read eleven (Claude) and nine (Codex).
5. **Live proof** — owed checks on a real session.
   - Acceptance: the `(debrief)` items on the final review.

### Later

- **Multi-version monorepo proxy** — needs LSP message routing; about 3× the rest of the work.
- **Real-machine Windows and Linux runs** — no machine at hand; owed.
- **Embedded-TypeScript files** — needs a different server.

## Tech decisions

- **Stack**: Bun + TypeScript, no build step, no npm dependency. `bun` on `PATH` is required.
- **External binaries, found on `PATH`, never installed**: `tsc` 7+, `typescript-language-server`.
- **Name**: `tslsp`; directory `packages/tslsp/`; first version `0.1.0`; LSP server key `tslsp`.
- **Visual design**: none.
- **Conventions**: `_context/shared.md`. The launcher contract is `_context/launcher-contract.md`.

## Architecture

```
Claude Code ──stdio──> bun ${CLAUDE_PLUGIN_ROOT}/scripts/launch.ts ──inherited stdio──> server
```

`scripts/resolve.ts` holds the pure `resolveServer`; `scripts/launch.ts` builds the real lookups, calls it, and spawns. The signature, the resolution table, the launcher behaviour and the manifest are in `tasks/_context/launcher-contract.md`, which is authoritative.

**Rollback**: `claude plugin disable tslsp@q-lab-marketplace`, then enable `typescript-lsp@claude-plugins-official`. The plugin writes no state.

## Bucketing

- **Strategy**: single bucket `work/`, plus `review/`.
- **Why**: three tasks. The package and the repo registration own disjoint files and run side by side.

### Buckets

- **`work/`** — the package and its registration.
- **`review/`** — the closing review.

## Task index

Engine: Codex. Depth: Light (3 tasks, one bucket; no design gate). No impeccable phase.

| Bucket | NN  | Title             | Status | Pass line | Depends on       |
| ------ | --- | ----------------- | ------ | --------- | ---------------- |
| work   | 01  | launcher-package  | todo   | > 4.0     | —                |
| work   | 02  | registration-docs | todo   | > 4.0     | —                |
| review | 01  | final review 🏁   | todo   | > 4.0     | work/01, work/02 |

- **work/01** owns `packages/tslsp/.claude-plugin/plugin.json`, `packages/tslsp/scripts/resolve.ts`, `packages/tslsp/scripts/resolve.test.ts`, `packages/tslsp/scripts/launch.ts`, `packages/tslsp/scripts/launch.test.ts`. Gates: `bun test packages/tslsp`, `bunx --bun tsc --noEmit`, `claude plugin validate packages/tslsp`.
- **work/02** owns `.claude-plugin/marketplace.json`, `.chronicle/release.json`, `.github/workflows/ci.yml`, `README.md`, `CLAUDE.md`, `packages/tslsp/README.md`. It consumes only names frozen in `_context/`, so it has no edge to work/01. Gates: `grep` checks on its own files.
- **review/01** consumes the package (work/01) and its registration (work/02). Gates: `bun test packages/tslsp`, `bunx --bun tsc --noEmit`, `git diff --name-only <baseRef>`. Debrief:
  1. In cc-plugins (no local TypeScript), the LSP tool's goToDefinition on a `.ts` file answers, and `/plugin` Errors shows nothing for `tslsp`.
  2. In a project with local TypeScript 5.x, the diagnostic Claude gets after an edit equals `npx tsc --noEmit`.
  3. With the official plugin disabled, `/plugin` Errors has no `is not used for .ts files`.
  4. Real-machine LSP run on Linux and on Windows.

Rubric: `_context/rubric.md`. review/01 scores Integration ×3 / Meets the goal ×2 / Consistency ×1 / No regressions ×1 / Leanness ×1.

## Open questions

1. **Do `Bun.which` and `Bun.spawn` find and run a `.cmd` shim with inherited stdio on Windows?** — unmeasured; covered by debrief item 4.
2. **Does Claude Code show the row-3 stderr warning anywhere?** — unmeasured; the package README states the fallback.

## Known gaps

- `bun test packages/tslsp` was not run by the baseline probe (the path does not exist at the base), so the gate dry-run reports it unchecked.
- The probe reported `bunx --bun tsc --noEmit` green in 0.3 s in a worktree with no `node_modules`; a separate run in such a worktree was red with TS2688. With `node_modules` linked, the command is green and turns red on a planted type error.
- work/02 adds `packages/tslsp` to CI before the package lands in its own worktree. Only the final review sees both.

- The npm `tsc` is a Node wrapper; without `process.execve` (always on Windows) it starts the native server as a second process, which the launcher's forwarded SIGTERM does not reach. Measured on macOS, 2026-12-11: the native server exits within milliseconds when its parent ends (SIGTERM or SIGKILL) and exits 0 on stdin EOF, so nothing is left behind there. Windows is unmeasured; no process-tree kill is specified.
- A failed real-server test can leave a `tsc` process: its cleanup signals the launcher only.
- The launcher package stays one task although a reviewer suggested splitting resolver from launcher.

## References

- `docs/typescript-lsp/INTENT.md`
- https://code.claude.com/docs/en/plugins/manifest-reference.md#lspservers

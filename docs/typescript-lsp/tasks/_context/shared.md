# Shared context

> All tasks reference this. Decisions here override anything inferred from the codebase.

## Project at a glance

`tslsp` is a new Claude Code plugin in the `q-lab-marketplace` monorepo (this repo, `cc-plugins`), at `packages/tslsp/`. Its LSP command is a Bun launcher that starts the TypeScript language server matching the project. It replaces `typescript-lsp@claude-plugins-official`, which fails when the global TypeScript is 7. Q uses it first; other Claude Code users may later.

## Tech stack

- **Runtime**: Bun with TypeScript, no transpile or build step. No npm dependency of any kind, runtime or dev, is added.
- **External binaries**: `bun`, `tsc` (TypeScript 7+), `typescript-language-server`. They are found on `PATH`. Nothing installs them.
- **Tests**: `bun:test`, files named `*.test.ts` beside the code.

## Code style

- Use `type`, never `interface`.
- Write no comment by default. Keep a one-line why only for a constraint from outside this codebase.
- Build the smallest thing that satisfies the task. Add no option, flag, config file or abstraction the task does not name.
- Do not handle errors the code cannot reach.
- Import with explicit `.ts` extensions (`./resolve.ts`); the root `tsconfig.json` sets `allowImportingTsExtensions`, `strict`, `types: ["bun"]`.
- Markdown docs: one instruction per sentence, start with a verb, put the condition before the instruction, one term per thing.
- Authoritative source (for verification only): root `tsconfig.json`, root `CLAUDE.md` "Code Conventions".

## File / directory layout

- A plugin lives at `packages/<plugin>/` with its manifest at `packages/<plugin>/.claude-plugin/plugin.json`.
- `tslsp` is Claude Code only. It has **no** `.codex-plugin/` directory and no entry in `.agents/plugins/marketplace.json`. `runes` is the existing plugin with the same shape.
- `tslsp` code lives in `packages/tslsp/scripts/`. The root `tsconfig.json` includes `packages/**/*.ts`, so the root typecheck covers it.
- Scratch that a test creates goes in a `mkdtemp` directory under `os.tmpdir()`, deleted by the same test. Never write scratch inside the repo.

## Commit & branching style

- Tasks do not commit, tag, or push. Supercruise commits each task as it lands; leave changes unstaged.
- No task bumps a version, cuts a tag, or edits `CHANGELOG.md`. The release is a later, separate step.

## Verification baseline

- `bunx --bun tsc --noEmit` — whole-repo typecheck against the root `tsconfig.json`; must print nothing. Never pass a file list.
- `bun test packages/tslsp` — the package's tests. The path does not exist before the launcher package lands.
- `claude plugin validate packages/tslsp` — manifest shape. It does not check `lspServers` keys.
- Never run `bun test` with no path or `bun test --parallel .`: the whole-repo run starts browsers and was not approved for this plan.

## Decisions frozen during interview

- **Name** — `tslsp`; marketplace id `tslsp@q-lab-marketplace`; LSP server key `tslsp`; first version `0.1.0`.
- **Replaces the official plugin** — the user disables `typescript-lsp@claude-plugins-official`. Nothing in the plugin does it for them.
- **A pin is a resolvable `node_modules/typescript`** — found walking up from the session's project directory. `package.json` ranges and lockfiles are not read.
- **TypeScript 6 and earlier** — served by `typescript-language-server` from `PATH`; when absent, a stderr warning and the TypeScript 7 server.
- **No TypeScript 7 and no pin** — one stderr line and exit code 1. Nothing is downloaded.
- **One TypeScript version per session** — a multi-version monorepo is a non-goal.
- **Three platforms in code** — macOS, Linux, Windows. Only macOS is run for real. Tests with injected lookups are not evidence of real Windows or Linux behaviour, and no doc may claim they are.
- **Embedded TypeScript (Vue, Svelte, Astro)** — non-goal.
- **Plugin counts after this plan** — the Claude registry lists eleven plugins; the Codex registry stays at nine (every one but `runes` and `tslsp`).

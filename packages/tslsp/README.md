# tslsp

A TypeScript LSP plugin for Claude Code that starts the language server matching the project: the project's own TypeScript when it has one, the TypeScript 7 native server otherwise. It replaces the official `typescript-lsp` plugin, which fails when the global TypeScript is 7.

## Requirements

- `bun` on `PATH`.
- TypeScript 7 or later, as the global `tsc` or installed in the project.
- `typescript-language-server` on `PATH`, only for projects on TypeScript 6 or earlier.

Install the two TypeScript packages with:

```sh
npm install -g typescript@latest
npm install -g typescript-language-server
```

tslsp installs nothing itself.

## Install

```sh
claude plugin install tslsp@q-lab-marketplace
claude plugin disable typescript-lsp@claude-plugins-official
```

Disable the official plugin. Both servers claim `.ts`, and Claude Code uses the first registered one without documenting the order.

## How it picks a server

tslsp walks up from the session's project directory and stops at the first `node_modules/typescript` it finds. The first matching rule wins:

1. The project has TypeScript 7 or later, and its `node_modules/.bin` holds `tsc`: it starts that `tsc --lsp --stdio`.
2. The project has TypeScript 6 or earlier, and `typescript-language-server` is on `PATH`: it starts `typescript-language-server --stdio`.
3. The project has TypeScript 6 or earlier, and `typescript-language-server` is not on `PATH`: the launcher writes a warning to stderr and falls through to rule 4. Its diagnostics can differ from the project's TypeScript.
4. No rule above matched, and the global `tsc` is TypeScript 7 or later: it starts the global `tsc --lsp --stdio`.
5. Otherwise: the launcher writes `tslsp: no TypeScript 7 found.` with the install command to stderr and exits with code 1.

A project with TypeScript 7 whose `.bin` holds no `tsc` falls through to rule 4 with no warning.

## Limits

- It serves one TypeScript version per session, resolved at the session's project directory. To serve a sub-package with a different version, start the session in that package.
- It handles `.ts .tsx .js .jsx .mts .cts .mjs .cjs` only.
- It runs on Claude Code only. It has no Codex manifest.

## Platforms

macOS is run for real. Linux and Windows are covered by unit tests with injected lookups only. No real-machine LSP run exists for either, so treat both as unverified.

## Rollback

```sh
claude plugin disable tslsp@q-lab-marketplace
claude plugin enable typescript-lsp@claude-plugins-official
```

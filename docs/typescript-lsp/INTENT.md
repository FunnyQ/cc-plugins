# TypeScript LSP plugin for Claude Code

> **Status**: captured
> **Captured**: 2026-12-10

## Problem

The global TypeScript on Q's machine is 7.x, the native Go port. The official
`typescript-lsp@claude-plugins-official` plugin runs `typescript-language-server`,
which needs `lib/tsserver.js`. TypeScript 7 no longer ships that file, so the
plugin fails with "Could not find a valid TypeScript installation" in every
TypeScript project. Claude then has no LSP diagnostics and no go-to-definition.

## Outcome

- Claude has a working TypeScript LSP in any TypeScript project, whether or not
  the project installs its own TypeScript, and whichever version it installs.
  "Could not find a valid TypeScript installation" no longer appears.
- When a project pins its own TypeScript version, the LSP uses the
  project-local tsc, and its diagnostics match what the project's own `tsc`
  reports.
- Otherwise the LSP is the TypeScript 7 native language server.
- Installing the plugin is enough. No project needs a setting of its own.

## Who and what it touches

- **Users**: Q first, on Q's own machine and projects. Publishing to other
  Claude Code users is a later question.
- **Systems**: Claude Code's LSP tool and plugin system; the q-lab marketplace;
  the official `typescript-lsp@claude-plugins-official` plugin it replaces or
  sits beside; the global `tsc` 7.x; each project's local TypeScript install.

## Constraints

- The official `typescript-lsp` plugin belongs to `claude-plugins-official` and
  cannot be changed.
- Q's global TypeScript stays at 7.x. Downgrading it is not a fix.
- It must work in Bun projects.
- Measured on 2026-12-10: global `tsc` 7.0.2 answers an LSP `initialize`
  request when started as `tsc --lsp --stdio`.
- TypeScript 6 and earlier ship no built-in LSP server.

## Non-goals

- It does not install or upgrade a project's TypeScript.
- It does not integrate with an editor. It serves Claude Code's LSP tool only.
- Windows and Linux are not guaranteed. macOS is the only platform checked.

## Open questions

1. **What counts as "the project pins a version"?** — A `typescript` entry in
   `package.json`, a lockfile entry, a resolvable `node_modules/typescript`, or
   something else. A monorepo with several versions makes each reading differ.
2. **How is a project pinned to TypeScript 6 or earlier served?** — Those
   versions have no built-in LSP, so "use the project-local tsc" has no server
   to start. Settle it by deciding what speaks LSP for them.
3. **Does it replace the official plugin or sit beside it?** — Two plugins
   answering for `.ts` files may conflict. Check how Claude Code picks between
   them.
4. **Which repository holds it?** — "q-lab marketplace" is decided; the
   package's home (cc-plugins, cc-arsenal, or its own) is not.
5. **May it carry a runtime npm dependency?** — cc-plugins forbids one. Q did
   not name this as a constraint.
6. **Does it cover Vue, Svelte or other files with embedded TypeScript?** — Q
   did not rule them out.
7. **What happens on a machine with no global TypeScript 7 and no project
   pin?** — Out of scope for Q's machine, open if it is ever published.
8. **Does `tsc --lsp` answer everything Claude Code's LSP tool asks?** — Only
   `initialize` was checked. Diagnostics, definition and references were not.

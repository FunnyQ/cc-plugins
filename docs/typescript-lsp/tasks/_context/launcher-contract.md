# Launcher contract

> Authoritative for the resolver, the launcher, the manifest, and every doc that describes them.

## Files

- `packages/tslsp/.claude-plugin/plugin.json` — the manifest.
- `packages/tslsp/scripts/resolve.ts` — the pure resolver. It imports nothing but types; it never touches the filesystem, the environment or a process.
- `packages/tslsp/scripts/launch.ts` — the entry Claude Code runs.
- `packages/tslsp/scripts/resolve.test.ts`, `packages/tslsp/scripts/launch.test.ts` — `bun:test` suites.
- `packages/tslsp/README.md` — the user-facing doc.

## Resolver

```ts
export type Source = "local-native" | "local-tsserver" | "global-native";

export type Lookups = {
  /** version string of <dir>/node_modules/typescript/package.json, or null when that file is absent or unreadable */
  localTypescript: (dir: string) => string | null;
  /** absolute path of an executable; with pathDir, searched in that directory only, otherwise on PATH */
  which: (name: string, pathDir?: string) => string | null;
  /** the version `<bin> --version` prints ("Version 7.0.2" gives "7.0.2"), or null on any failure */
  tscVersion: (bin: string) => string | null;
  /** path.dirname of the running platform */
  parent: (dir: string) => string;
  /** path.join of the running platform */
  join: (...parts: string[]) => string;
};

export type Resolution =
  | { command: string; args: string[]; source: Source; warning?: string }
  | { error: string };

export function resolveServer(projectDir: string, lookups: Lookups): Resolution;
```

"Local" is the first directory, walking from `projectDir` upward through `parent` until `parent(dir) === dir`, whose `localTypescript(dir)` is not null. The walk stops at the first hit; a deeper or shallower second copy is ignored. The root directory is probed once like any other, and the walk ends there. The major version is the integer before the first `.`; a version that does not start with an integer counts as no local TypeScript.

First matching row wins:

| Row | Local TypeScript      | Condition                                                       | Result                                                                          |
| --- | --------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | major ≥ 7             | `which("tsc", join(dir, "node_modules", ".bin"))` is not null   | `{ command: <that path>, args: ["--lsp", "--stdio"], source: "local-native" }`  |
| 2   | major ≤ 6             | `which("typescript-language-server")` is not null               | `{ command: <that path>, args: ["--stdio"], source: "local-tsserver" }`         |
| 3   | major ≤ 6             | `which("typescript-language-server")` is null                   | the row 4 or row 5 result; a row 4 result also carries `warning`                |
| 4   | none, or fell through | `which("tsc")` is not null and `tscVersion` of it has major ≥ 7 | `{ command: <that path>, args: ["--lsp", "--stdio"], source: "global-native" }` |
| 5   | none, or fell through | otherwise                                                       | `{ error }`                                                                     |

- A local major ≥ 7 whose `.bin` holds no `tsc` falls through to row 4 with no warning.
- Row 3 `warning`, exact text with the local version filled in: `tslsp: this project uses TypeScript <version>, which needs typescript-language-server. It is not on PATH, so the TypeScript 7 server is used and its diagnostics can differ. Install it: npm install -g typescript-language-server`
- Row 5 `error`, exact text: `tslsp: no TypeScript 7 found. Install it globally (npm install -g typescript@latest) or install typescript in this project.`

## Launcher

`launch.ts`, run as `bun <plugin root>/scripts/launch.ts` with no arguments:

1. `projectDir` is `process.env.CLAUDE_PROJECT_DIR` when set and non-empty, otherwise `process.cwd()`.
2. It builds `Lookups` from the platform: `Bun.which` for `which` (pass `{ PATH: pathDir }` for the directory form; it is expected to resolve `.cmd` and `.exe` on Windows, which is unmeasured), `node:path` for `parent` and `join`, a JSON read for `localTypescript`, and one `Bun.spawnSync([bin, "--version"], { timeout: 5000, killSignal: "SIGKILL" })` for `tscVersion` (a probe that does not end in 5 s is killed and counts as `null`).
3. It calls `resolveServer`. It writes `warning` or `error`, plus a newline, to **stderr**. On `error` it exits with code 1.
4. Otherwise it spawns `[command, ...args]` with `cwd: projectDir` and stdin, stdout, stderr all inherited. It never pipes, reads or parses the LSP stream.
5. It forwards SIGTERM, SIGINT and SIGHUP to the child, and exits with the child's exit code once the child ends (1 when the child ended by a signal).
6. It never writes to stdout. Claude Code treats non-protocol text on stdout as a server crash.

Measured facts the launcher relies on (macOS, Claude Code 2.1.341): Claude Code starts one LSP process per session, on first use, with cwd at the project directory and `CLAUDE_PROJECT_DIR` and `CLAUDE_PLUGIN_ROOT` set; it ends the server with `shutdown`, `exit`, then SIGTERM. Global `tsc` 7.0.2 run as `tsc --lsp --stdio` answers `initialize` with `serverInfo.name` `typescript-go`. `typescript-language-server --stdio` finds a local TypeScript in `node_modules` at or above its root by itself and has no flag to point it elsewhere. Measured on macOS with TypeScript 7.0.2: the npm `tsc` is a Node wrapper that replaces itself with the native server through `process.execve` (Node 22.15 or later, never on Windows); without `execve` it runs the server as a child process. That native server exits by itself within milliseconds when its parent process ends, by SIGTERM or SIGKILL, and exits with code 0 when its stdin closes. So a forwarded SIGTERM that reaches only the wrapper still ends the server on macOS. The same behaviour on Windows is unmeasured.

## Manifest

`packages/tslsp/.claude-plugin/plugin.json`, complete:

```json
{
  "name": "tslsp",
  "version": "0.1.0",
  "description": "TypeScript LSP for Claude Code that picks the server matching the project: the project's own TypeScript when it has one, the TypeScript 7 native server otherwise. Claude Code only.",
  "author": { "name": "Q" },
  "license": "MIT",
  "keywords": ["typescript", "lsp", "language-server", "tsc"],
  "lspServers": {
    "tslsp": {
      "command": "bun",
      "args": ["${CLAUDE_PLUGIN_ROOT}/scripts/launch.ts"],
      "extensionToLanguage": {
        ".ts": "typescript",
        ".tsx": "typescriptreact",
        ".js": "javascript",
        ".jsx": "javascriptreact",
        ".mts": "typescript",
        ".cts": "typescript",
        ".mjs": "javascript",
        ".cjs": "javascript"
      },
      "maxRestarts": 1
    }
  }
}
```

An `lspServers` entry is a strict object: an unknown key is a validation error that `claude plugin validate` does not report. The documented keys are `command`, `args`, `extensionToLanguage`, `transport`, `env`, `initializationOptions`, `settings`, `workspaceFolder`, `startupTimeout`, `shutdownTimeout`, `requestTimeout`, `restartOnCrash`, `maxRestarts`, `diagnostics`. `maxRestarts: 1` keeps the row 5 exit from restarting more than once. `launch.test.ts` pins the entry's keys to that set, because no other check catches an unknown one.

## User-facing facts (for docs)

- Requirements: `bun` on `PATH`; TypeScript 7 or later as global `tsc`, or installed in the project; `typescript-language-server` on `PATH` only for projects on TypeScript 6 or earlier. The two install commands, exact: `npm install -g typescript@latest` and `npm install -g typescript-language-server`.
- Install: `claude plugin install tslsp@q-lab-marketplace`, then `claude plugin disable typescript-lsp@claude-plugins-official`. Both servers claim `.ts`; Claude Code uses the first registered one and does not document the order, so the official plugin must be off.
- Rollback: `claude plugin disable tslsp@q-lab-marketplace`, then `claude plugin enable typescript-lsp@claude-plugins-official`.
- Limits: one TypeScript version per session, resolved at the session's project directory; a sub-package with a different version is served by starting the session in that package. Extensions: `.ts .tsx .js .jsx .mts .cts .mjs .cjs` only. Claude Code only, no Codex manifest. It installs nothing.
- Unverified platforms: Linux and Windows are covered by unit tests with injected lookups only. No real-machine LSP run exists for either.

# WORK-01: Launcher package

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/launcher-contract.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
>
> **Depends on**: none — foundation task
> **Blocks**: review/01
> **Status**: todo

## Goal

`packages/tslsp/` holds a Claude Code plugin whose LSP command is a Bun launcher that starts the TypeScript language server matching the session's project.

## Files to create / modify

- `packages/tslsp/.claude-plugin/plugin.json` (new) — the manifest, byte for byte the JSON in `launcher-contract.md` "Manifest".
- `packages/tslsp/scripts/resolve.ts` (new) — the pure `resolveServer` and its types.
- `packages/tslsp/scripts/resolve.test.ts` (new) — unit tests of the resolution table with injected lookups.
- `packages/tslsp/scripts/launch.ts` (new) — the entry: real lookups, stderr messages, spawn, signal and exit-code forwarding.
- `packages/tslsp/scripts/launch.test.ts` (new) — the manifest key test and the launcher process tests.

Create no other file. In particular create no `packages/tslsp/README.md`, no `.codex-plugin/`, no `package.json`, no `tsconfig.json`.

## Implementation notes

`launcher-contract.md` is authoritative for the types, the resolution table, the two exact message texts, the launcher's six steps and the manifest. Copy names and texts from it; do not rename or reword. Write the tests first.

### `resolve.ts`

Export `Source`, `Lookups`, `Resolution` and `resolveServer` exactly as the contract declares them. The file has no `import` of a runtime module and reads no global (`process`, `Bun`). All platform access arrives through `lookups`.

- Walk: start at `projectDir`; at each directory call `lookups.localTypescript(dir)`; stop at the first non-null; otherwise move to `lookups.parent(dir)` until `parent(dir) === dir`.
- Major version: the integer before the first `.`. A version with no leading integer counts as no local TypeScript.
- Row 3 returns the row 4 result with `warning` added, or the row 5 `{ error }` unchanged.

### `resolve.test.ts`

Build `Lookups` from plain objects; touch no filesystem and spawn nothing. Use `path.posix` for `parent` and `join` in the POSIX cases and `path.win32` in the Windows case. Cover, one test each:

1. Row 1: local `7.0.2`, `.bin` has `tsc` → `local-native`, `args` `["--lsp", "--stdio"]`, `command` is the `.bin` path.
2. Row 2: local `5.9.3`, `typescript-language-server` on PATH → `local-tsserver`, `args` `["--stdio"]`.
3. Row 3 → row 4: local `5.9.3`, no `typescript-language-server`, global `tsc` 7 → `global-native` with the exact `warning` text holding `5.9.3`.
4. Row 3 → row 5: local `5.9.3`, no `typescript-language-server`, no global `tsc` → `{ error }` with the exact text and no `warning` key.
5. Row 4: no local, global `tsc` `7.0.2` → `global-native`, no `warning` key.
6. Row 5: no local, global `tsc` `5.9.3` → `{ error }`; and no local, no `tsc` → `{ error }`.
7. Local `7.0.2` with no `tsc` in `.bin` → the row 4 result with no `warning` key.
8. Walk-up: `projectDir` `/repo/packages/app`, TypeScript only at `/repo` → row 1 with `command` under `/repo/node_modules/.bin`.
9. First hit wins: `5.9.3` at `/repo/packages/app` and `7.0.2` at `/repo` → row 2.
10. Malformed local version (`"next"`) → treated as no local TypeScript.
11. Windows shape (paths below are written as TypeScript string literals, so `\\` is one backslash): `projectDir` `C:\\repo\\app`, `path.win32` lookups, TypeScript 7 at `C:\\repo`, `which("tsc", "C:\\repo\\node_modules\\.bin")` returns `C:\\repo\\node_modules\\.bin\\tsc.cmd` → row 1 with that command; and the walk ends at `C:\\` without looping when nothing is found.

### `launch.ts`

Follow the contract's "Launcher" steps 1–6. Platform calls:

```ts
Bun.which(name, pathDir === undefined ? undefined : { PATH: pathDir });
Bun.spawnSync([bin, "--version"], { timeout: 5000, killSignal: "SIGKILL" });
Bun.spawn([command, ...args], {
  cwd: projectDir,
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
```

- `localTypescript(dir)`: read `join(dir, "node_modules", "typescript", "package.json")`, return its `version` string; return `null` when the file is absent, unreadable, not JSON, or has no string `version`.
- `tscVersion(bin)`: return the first `digits.digits.digits` run in the command's stdout plus any suffix up to whitespace; return `null` on a non-zero exit, a timeout, a spawn error, or no match.
- Write messages with `process.stderr.write(text + "\n")`. Never call `console.log`.
- Register `SIGTERM`, `SIGINT` and `SIGHUP` handlers that pass the same signal to the child. After `await child.exited`, exit with `1` when `child.signalCode` is not null, otherwise with the awaited code. Do not test the type of the awaited value: Bun resolves `exited` to a number (143 for SIGTERM) even when a signal ended the child.
- The file runs on import. Export nothing from it; the tests run it as a process.

### `launch.test.ts`

Run the launcher as `[process.execPath, <absolute path of launch.ts built from import.meta.dir>]`. Put every scratch directory under `os.tmpdir()` with `mkdtemp` and delete it in the same test.

1. **Manifest keys** — read `../.claude-plugin/plugin.json` relative to the test file. Assert every key of `lspServers.tslsp` is in the documented set listed in the contract, `command` is `"bun"`, `args` is `["${CLAUDE_PLUGIN_ROOT}/scripts/launch.ts"]`, and `extensionToLanguage` has exactly the 8 extensions. Also assert the whole parsed manifest `toEqual` the contract's manifest, written out as an object literal in the test.
2. **Error path** — spawn with `CLAUDE_PROJECT_DIR` set to an empty scratch directory and `PATH` set to a second empty scratch directory. Assert exit code 1, stdout of length 0, and stderr equal to the row 5 text plus a newline. The resolver walks up from the scratch directory, so this case and case 7 assume no `node_modules/typescript` exists in any ancestor of `os.tmpdir()`.
3. **Row 1 through a fake server** — POSIX only (`test.skipIf(process.platform === "win32")`). In a scratch project write `node_modules/typescript/package.json` with `{"version":"7.0.0"}` and an executable `node_modules/.bin/tsc` shell script that prints its arguments and its working directory to stderr and exits with code 7. Spawn with `PATH` set to an empty directory plus `/bin:/usr/bin`. Assert exit code 7, stdout of length 0, stderr holds `--lsp --stdio` and the project directory. Compare directories through `fs.realpathSync`, because macOS resolves `/tmp` and `/var` to `/private`. Give cases 3, 5, 6 and 7 an explicit 15 s test timeout.
4. **Real server** — skip unless `Bun.which("tsc")` exists and `tsc --version` reports major 7 or later; run that check with `{ timeout: 5000, killSignal: "SIGKILL" }` and skip when it fails or times out. Spawn with stdin and stdout piped and `CLAUDE_PROJECT_DIR` at a scratch directory. Send one `initialize` request framed as `Content-Length: <bytes>\r\n\r\n<json>`. Read stdout until it holds `typescript-go`, with a 10 s limit. Then kill the launcher with SIGTERM and assert it exits within 5 s. Give this test an explicit 30 s timeout as the third argument of `test`, because Bun's default is 5 s. Wrap the body in `try`/`finally`: the `finally` sends SIGTERM to the launcher when it is still running, so the launcher forwards it to the server, waits up to 3 s for the exit, sends SIGKILL after that, awaits the exit, and only then deletes the scratch directory with `force: true`.
5. **Child ended by a signal** — POSIX only. Same scratch layout as case 3, but the fake `tsc` runs `kill -TERM $$`. Assert the launcher exits with code 1.
6. **Signal forwarding** — POSIX only. Same scratch layout as case 3, but the fake `tsc` is `trap 'echo got-term >&2; kill $!; exit 0' TERM; echo ready >&2; sleep 30 & wait`. Read the launcher's stderr until it holds `ready`, for at most 5 s, send SIGTERM to the launcher, then assert stderr holds `got-term` and the launcher exits with code 0 within 5 s. A launcher with no handler dies without `got-term`.
7. **Fallback warning stays off stdout** — POSIX only. Scratch project with `node_modules/typescript/package.json` at `{"version":"5.9.3"}`. `PATH` is one scratch directory holding an executable fake `tsc` (`#!/bin/sh`; when its first argument is `--version` it prints `Version 7.0.0`; with any other arguments it prints nothing; it exits 0 either way) plus `/bin:/usr/bin`; it holds no `typescript-language-server`. Assert exit code 0, stdout of length 0, and stderr equal to the row 3 warning text with `5.9.3` plus a newline.

## Acceptance criteria

- [ ] `packages/tslsp/.claude-plugin/plugin.json` parses as JSON and equals the contract's manifest value for value.
- [ ] `packages/tslsp/scripts/resolve.ts` has no `import` statement other than `import type`, and names neither `process` nor `Bun`.
- [ ] `resolve.test.ts` holds the 11 cases listed above and asserts both message texts character for character.
- [ ] `launch.test.ts` holds the 7 cases listed above; cases 1 and 2 run on every platform.
- [ ] `launch.ts` contains no `console.log`, `console.info`, `console.debug`, `process.stdout` or `Bun.stdout`.
- [ ] The five declared files exist. This task creates nothing else under `packages/tslsp/`; a `README.md` there belongs to a sibling task and is not this task's concern.

## Verification

- [ ] `bun test packages/tslsp` exits 0 and reports 0 failing tests. The pass count depends on the platform: 18 with TypeScript 7 on `PATH`, 17 on POSIX without it, 13 on Windows without it; the rest are skips.
- [ ] `bunx --bun tsc --noEmit` exits 0 and prints nothing.
- [ ] `claude plugin validate packages/tslsp` exits 0.
- [ ] `! grep -q -E 'console\.(log|info|debug)|process\.stdout|Bun\.stdout' packages/tslsp/scripts/launch.ts` exits 0.
- [ ] `! grep -q -E '^import [^t]|process\.|Bun\.' packages/tslsp/scripts/resolve.ts` exits 0.
- [ ] `test -f packages/tslsp/.claude-plugin/plugin.json && test -f packages/tslsp/scripts/resolve.ts && test -f packages/tslsp/scripts/resolve.test.ts && test -f packages/tslsp/scripts/launch.ts && test -f packages/tslsp/scripts/launch.test.ts` exits 0.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                   | 2–3 (below bar)                                                 | 4–5 (pass)                                                                             |
| ----------------------- | ------ | ------------------------------------------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Correctness             | ×3     | a table row resolves wrong, or the launcher writes to stdout | rows right, a fall-through, the walk-up or the exit code drifts | every row, both texts, signals and exit code match the contract                        |
| Test coverage           | ×2     | no tests, or tests that touch the real PATH for row logic    | rows covered, the Windows shape or the process cases missing    | all 11 resolver cases and the 7 launcher cases, each failing when its behaviour breaks |
| Interface & readability | ×1     | resolver reads the filesystem or the environment             | pure, but names or types differ from the contract               | pure resolver, contract names, nothing the task did not ask for                        |
| Assumptions & docs      | ×1     | claims Windows or Linux behaviour was run                    | skips or platform limits unexplained in test names              | each skip states its condition; nothing unmeasured stated as fact                      |

## Out of scope

- `packages/tslsp/README.md`, the marketplace entry, the release component, CI and the root docs — Deferred. Reason: a sibling task owns those files; editing them here collides with it.
- Reading `package.json` ranges or lockfiles to find the TypeScript version — Deferred. Reason: a pin is a resolvable `node_modules/typescript` only.
- Proxying or parsing LSP messages — Deferred. Reason: the launcher hands over stdio untouched; routing is a later feature.
- Installing `typescript` or `typescript-language-server` — Deferred. Reason: the plugin installs nothing.

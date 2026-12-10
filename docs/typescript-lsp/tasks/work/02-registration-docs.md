# WORK-02: Registration and docs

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

The marketplace, the release config, CI and the docs all name `tslsp`, and a user can install it and switch off the official plugin from `packages/tslsp/README.md` alone.

## Files to create / modify

- `.claude-plugin/marketplace.json` (modify) — append the `tslsp` entry.
- `.chronicle/release.json` (modify) — add the `tslsp` component.
- `.github/workflows/ci.yml` (modify) — add `packages/tslsp` to the parallel `bun test` line.
- `README.md` (modify) — plugin count, plugin id lists, a short `tslsp` section.
- `CLAUDE.md` (modify) — plugin count, table row, summary bullet, tree entry, the lines that single out `runes`.
- `packages/tslsp/README.md` (new) — the user-facing doc.

Do not create or edit any other file under `packages/tslsp/`; the launcher's code and manifest belong to a sibling task. Do not edit `.agents/plugins/marketplace.json` or `CHANGELOG.md`.

## Implementation notes

Every fact about the plugin comes from `launcher-contract.md`, section "User-facing facts (for docs)" and the resolution table. State nothing else about its behaviour. The launcher's code may not exist in this worktree; do not look for it and do not run it.

### `.claude-plugin/marketplace.json`

Append as the last element of `plugins`, after `mimir`. Add no `version` field.

```json
{
  "name": "tslsp",
  "source": "./packages/tslsp",
  "description": "TypeScript LSP that picks the server matching the project: its own TypeScript when it has one, the TypeScript 7 native server otherwise. Claude Code only."
}
```

### `.chronicle/release.json`

Add one component directly after the `runes` component, in the same shape. It has one version file because `tslsp` has no Codex manifest.

```json
{
  "name": "tslsp",
  "path": "packages/tslsp",
  "versionFiles": [
    {
      "path": "packages/tslsp/.claude-plugin/plugin.json",
      "kind": "json"
    }
  ]
}
```

### `.github/workflows/ci.yml`

One line starts `- run: bun test --parallel packages/chronicle packages/dispatch` and lists package paths up to `packages/mimir`. Insert `packages/tslsp` directly after `packages/mimir` on that line. Change nothing else in the file.

### `README.md`

- The opening paragraph says `It ships ten plugins`. Change the count to `eleven` and add one clause for **tslsp** in the same style as its neighbours.
- Two comment lines start `# Any of these plugin ids works:`. In the Claude Code one, append `, tslsp` directly after `runes`, so it ends `mimir, runes, tslsp`. In the Codex one, change `(runes is Claude Code only)` to `(runes and tslsp are Claude Code only)`.
- The Codex paragraph says `The registry lists nine plugins, every one but runes`. Keep `nine`; change to `every one but runes and tslsp`.
- Directly after the paragraph that starts `**runes** has no skill.`, add one paragraph that starts `**tslsp** has no skill.` It says: it is a Claude Code LSP plugin; it needs `bun` and TypeScript 7 on `PATH`; the official `typescript-lsp` plugin must be disabled; it links to `./packages/tslsp/README.md`.
- One line starts ``- Put `bun` on `PATH`.`` and lists `monitor, guard, runes`. Add `tslsp` to that list, after `runes`.

### `CLAUDE.md`

- Change "It holds ten plugins." to "It holds eleven plugins." In the same sentence, the words "each but `runes` ships" become "each but `runes` and `tslsp` ships".
- Add a table row after `runes`: `| **tslsp** | TypeScript LSP that picks the server matching the project, Claude Code only | _(none — an LSP server, started by Claude Code)_ |`.
- Add one bullet under "Plugin summaries", after the `mimir` bullet, one paragraph: the LSP command is `bun scripts/launch.ts`; `scripts/resolve.ts` is pure and takes injected lookups; the launcher inherits stdio and never writes stdout, because Claude Code reads non-protocol stdout as a crash; an `lspServers` entry is a strict object and `claude plugin validate` does not catch an unknown key, so `launch.test.ts` pins the keys; Linux and Windows have no real-machine run.
- In the tree, replace `(all ten plugins; no version field)` with `(all eleven plugins; no version field)`, and `(nine plugins, all but runes; no version field)` with `(nine plugins, all but runes and tslsp; no version field)`. Add a `tslsp/` entry under `packages/` after the `runes/` block, naming `scripts/resolve.ts` and `scripts/launch.ts`.
- The sentence that ends "except `runes`, which runs only on Claude Code's function hooks." names both exceptions after the edit: `runes` (function hooks) and `tslsp` (LSP servers), each Claude Code only.
- In "Releasing", the line "`runes` has only the first." becomes "`runes` and `tslsp` have only the first."
- In "Commands", under the `claude plugin validate packages/runes` line, add `bun test packages/tslsp` and `claude plugin validate packages/tslsp`.

### `packages/tslsp/README.md`

An H1 title, one opening paragraph saying what it is and why (the official plugin fails when the global TypeScript is 7), then exactly these six `##` headings in this order: `## Requirements`; `## Install` (the install and disable-official commands, and why the official plugin must be off); `## How it picks a server` (the five rows in plain words, including the fallback when a TypeScript 6-or-earlier project has no `typescript-language-server`: the launcher writes a warning to stderr and starts the TypeScript 7 server); `## Limits` (include the words `one TypeScript version per session`); `## Platforms` (macOS is run for real; Linux and Windows are covered by unit tests with injected lookups only, with no real-machine LSP run); `## Rollback`. Copy the four `claude plugin` commands and the two `npm install -g` commands character for character from the contract, each on its own line inside a fenced block. Keep the file under 90 lines.

## Acceptance criteria

- [ ] `.claude-plugin/marketplace.json` and `.chronicle/release.json` parse as JSON and hold the two objects above, value for value.
- [ ] The marketplace has 11 entries and no entry has a `version` field.
- [ ] `.agents/plugins/marketplace.json` is unchanged and does not name `tslsp`.
- [ ] `README.md` and `CLAUDE.md` say eleven plugins for Claude Code and nine for Codex, and the phrase `ten plugins` no longer appears in either.
- [ ] `packages/tslsp/README.md` holds the six `##` sections in order, is under 90 lines, states that Linux and Windows have no real-machine run, and claims no behaviour the contract does not state.
- [ ] `.github/workflows/ci.yml` names `packages/tslsp` exactly once, on the parallel `bun test` line, and nothing else in the file changed.

## Verification

- [ ] `bun -e 'const m = await Bun.file(".claude-plugin/marketplace.json").json(); const r = await Bun.file(".chronicle/release.json").json(); const e = m.plugins.at(-1); const c = r.components.find((x) => x.name === "tslsp"); const ok = m.plugins.length === 11 && !m.plugins.some((p) => "version" in p) && e.name === "tslsp" && e.source === "./packages/tslsp" && e.description.endsWith("Claude Code only.") && Bun.deepEquals(c, { name: "tslsp", path: "packages/tslsp", versionFiles: [{ path: "packages/tslsp/.claude-plugin/plugin.json", kind: "json" }] }); if (!ok) process.exit(1)'` exits 0.
- [ ] `grep -c 'packages/mimir packages/tslsp opencode/' .github/workflows/ci.yml` prints `1`.
- [ ] `test $(grep -c 'packages/tslsp' .github/workflows/ci.yml) -eq 1` exits 0.
- [ ] `! grep -q -i 'ten plugins' README.md CLAUDE.md` exits 0.
- [ ] `grep -q 'eleven plugins' README.md` exits 0, and `grep -q 'eleven plugins' CLAUDE.md` exits 0.
- [ ] `test $(grep -c 'runes and tslsp' README.md) -ge 2 && grep -q -F 'mimir, runes, tslsp' README.md && grep -q -F 'guard, runes, tslsp' README.md` exits 0.
- [ ] `for p in 'all eleven plugins; no version field' 'all but runes and tslsp; no version field' '| **tslsp**' '- **tslsp**' 'scripts/resolve.ts' 'bun test packages/tslsp' 'claude plugin validate packages/tslsp'; do grep -q -F -- "$p" CLAUDE.md || exit 1; done` exits 0.
- [ ] `grep -q -E 'tslsp. have only the first' CLAUDE.md` exits 0.
- [ ] `for p in 'claude plugin install tslsp@q-lab-marketplace' 'claude plugin disable typescript-lsp@claude-plugins-official' 'claude plugin disable tslsp@q-lab-marketplace' 'claude plugin enable typescript-lsp@claude-plugins-official' 'npm install -g typescript-language-server' 'npm install -g typescript@latest'; do grep -q -F -- "$p" packages/tslsp/README.md || exit 1; done` exits 0.
- [ ] `test "$(grep -E '^## ' packages/tslsp/README.md | tr '\n' '|')" = "## Requirements|## Install|## How it picks a server|## Limits|## Platforms|## Rollback|"` exits 0.
- [ ] `test $(wc -l < packages/tslsp/README.md) -lt 90 && grep -q -F 'one TypeScript version per session' packages/tslsp/README.md && grep -q -F 'stderr' packages/tslsp/README.md` exits 0.
- [ ] `grep -q -i 'no real-machine' packages/tslsp/README.md` exits 0.
- [ ] `! grep -q 'tslsp' .agents/plugins/marketplace.json CHANGELOG.md` exits 0.
- [ ] `test -f packages/tslsp/README.md` exits 0.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                          | 2–3 (below bar)                                                      | 4–5 (pass)                                                                                     |
| ----------------------- | ------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | a registry file is invalid JSON, or a doc states behaviour the contract contradicts | entries right, a count or an id list left stale                      | both JSON objects exact, every count and list updated, commands copied character for character |
| Test coverage           | ×2     | gates not run                                                                       | gates run, a stated fact in the README has no source in the contract | every Verification command passes and every README fact traces to the contract                 |
| Interface & readability | ×1     | README unusable without reading the code                                            | usable, sections out of order or padded                              | a user installs, switches off the official plugin and rolls back from the README alone         |
| Assumptions & docs      | ×1     | claims Linux or Windows was run, or that a warning is shown in the UI               | limits present but vague                                             | unverified platforms and the one-version-per-session limit stated plainly                      |

## Out of scope

- Any file under `packages/tslsp/` other than `README.md` — Deferred. Reason: a sibling task owns the manifest, the resolver and the launcher.
- A Codex or OpenCode manifest or registry entry — Deferred. Reason: LSP servers are a Claude Code plugin feature.
- A version bump, a tag, or a `CHANGELOG.md` entry — Deferred. Reason: the release is a separate, later step.
- Stating whether Claude Code displays the launcher's stderr warning — Deferred. Reason: unmeasured; the README says only that the launcher writes it to stderr.

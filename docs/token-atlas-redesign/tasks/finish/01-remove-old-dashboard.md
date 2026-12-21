# FINISH-01: Remove the old dashboard

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/frontend.md`
> - `../_context/data-contract.md`
> - `../_context/baseline.md`
>
> **Depends on**: panels/01, panels/02, panels/03, panels/04, panels/05, panels/06, panels/07
> **Blocks**: finish/02
> **Status**: todo

## Goal

The dashboard directory holds only the rebuilt page: every file of the old Sunrise Atlas dashboard and its tests is gone, and the directory-wide integrity test proves that nothing left refers to a missing file.

## Files to create / modify

- `packages/monitor/skills/usage-dashboard/dashboard/dist/modules/{dashboard-app,dashboard-utils,bloom-tracker,hero-motion-settler}.js` (delete) — the old app module, its helpers, and the two motion modules
- `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard.html` and `packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard/*` (delete) — the old root partial and its 15 region partials; the `dashboard/` directory goes too
- `packages/monitor/skills/usage-dashboard/dashboard/dist/styles/{activity,base,controls-and-charts,data-health,hero,live,loading,misc,overview,panels,responsive,tables-and-modal}.css` (delete) — the 12 old sheets
- `packages/monitor/skills/usage-dashboard/dashboard/dist/vendor/chart.umd.js` (delete) — Chart.js; `petite-vue.es.js` stays
- `packages/monitor/skills/usage-dashboard/dashboard/dist/assets/*` and `packages/monitor/skills/usage-dashboard/dashboard/dist/fonts/fraunces-variable.woff2` (delete) — `dashboard-bg-dawn.jpg`, `dashboard-bg-dusk.jpg`, `token-atlas-logo.png` (the `assets/` directory goes too) and the old display font
- `packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` (delete) — the old behaviour tests, after the mapping check below
- `packages/monitor/skills/usage-dashboard/contract/bloom-selector.test.ts` (delete) — it reads `panels.css` and `bloom-tracker.js`
- `packages/monitor/skills/usage-dashboard/dashboard/store.test.ts` (modify) — only to add a missing ported test
- `packages/monitor/skills/usage-dashboard/contract/http.contract.test.ts` (modify) — its "is never gzipped" loop requests two deleted files
- `packages/monitor/skills/usage-dashboard/dashboard/dist-integrity.test.ts` (modify) — walk every file under `dist/` outside `dist/vendor/`
- `packages/monitor/skills/usage-dashboard/scripts/.impeccable/hook.cache.json` (delete) — a leftover design-tool cache; skip it when the worktree does not hold it

## Implementation notes

### Order of work

1. Check the test-name mapping (next section). When a name has no counterpart, add that one test to `store.test.ts` and go on.
2. Widen `dist-integrity.test.ts` and add the orphan check. Run it: it must fail now, naming old files. That is the failing test this task starts from.
3. Edit `http.contract.test.ts`.
4. Delete the files. Use `trash <paths>` when `trash` is installed, otherwise plain `rm` on the enumerated tracked paths only (git history keeps them). Never `git rm`: the index must stay unchanged. Never `git clean`, `git checkout`, `git restore`, `git reset`, or `git stash`.
5. Remove the emptied directories: `rmdir packages/monitor/skills/usage-dashboard/dashboard/dist/assets packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard`. `rmdir` fails when anything unexpected is left in either; that is a stop-and-report, never a reason to `rm -r`.
6. Run the Verification commands.

Do not edit any production file that stays. The only surviving files this task edits are the three test files it declares as modified: `packages/monitor/skills/usage-dashboard/dashboard/dist-integrity.test.ts`, `packages/monitor/skills/usage-dashboard/contract/http.contract.test.ts`, and `packages/monitor/skills/usage-dashboard/dashboard/store.test.ts` (the last only for a missing ported test). When a surviving file still imports or links a deleted one, that is a defect in the file's owner: report the file and line and stop. The files that stay under `dist/` are `index.html`, `app.js`, `vendor/petite-vue.es.js`, `fonts/archivo-latin.woff2`, `fonts/jetbrains-mono-latin.woff2`, `partials/shell.html`, `partials/panel-<name>.html`, `styles/tokens.css`, `styles/shell.css`, `styles/panel-<name>.css`, `modules/{store,format,shell,chart-scale,chart-path,chart-axis}.js`, `modules/panel-<name>.js`, and `modules/derive-<name>.js`, for the seven names `pulse`, `spend`, `cache`, `allocation`, `sessions`, `rhythm`, `system`.

### Test-name mapping, an executor gate before `dashboard-app.test.ts` is deleted

`dashboard-app.test.ts` holds 22 tests. Each guards a behaviour the new page keeps. Before deleting the file, find for each one a test in `packages/monitor/skills/usage-dashboard/dashboard/store.test.ts`, `packages/monitor/skills/usage-dashboard/dashboard/format.test.ts`, or a `packages/monitor/skills/usage-dashboard/dashboard/derive-<name>.test.ts` that asserts the same behaviour. A counterpart need not share the name: the old tests drive `dashboard-app.js`, the new ones drive `createStore(deps)` and pure `derive-*` functions.

| #   | Old test (start of its name)                                                                  | Behaviour now                                                                                 | Where to look                             |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | the live clock skips the 1Hz re-render while the tab is hidden or has no rows                 | unchanged                                                                                     | `store.test.ts`                           |
| 2   | daily rows without costUSD … get a token-proportional share                                   | the store fills `costUSD` on every `daily` and `monthDaily` row; `summarize(daily)` only sums | `store.test.ts`                           |
| 3   | opening a live row does nothing while the cockpit daemon is down                              | `store.openInCockpit(session)` opens nothing while `cockpitUp` is false                       | `store.test.ts`                           |
| 4   | ring arcs are the clamped percent                                                             | no ring exists; `clampPercent(n)` clamps a drawn percentage to 0–100                          | `format.test.ts`                          |
| 5   | deltaClass emits .compare-block plus the one state modifier                                   | `delta(current, previous)` returns exactly one `sign`: `"up"`, `"down"`, or `"flat"`          | `derive-spend.test.ts`                    |
| 6   | the data-health panel shows the newer-rollup alert only when … rollupSchemaNewer              | unchanged                                                                                     | `derive-system.test.ts`                   |
| 7   | the session ledger leaves out sessions run under a temp dir                                   | `store.ledger` filters with `isTempPath`                                                      | `store.test.ts` or `format.test.ts`       |
| 8   | the 24h session ledger leaves out temp-dir sessions too                                       | same, in the 24h range                                                                        | `store.test.ts`                           |
| 9   | hostOptions is All plus every host, local first                                               | unchanged                                                                                     | `store.test.ts`                           |
| 10  | a payload without hosts resets a saved pick and fetches exactly /api/stats                    | unchanged                                                                                     | `store.test.ts`                           |
| 11  | a remote or pseudo-host pick fetches /api/stats?host=<encoded id>                             | unchanged                                                                                     | `store.test.ts`                           |
| 12  | a saved pick listed by the first payload is fetched next                                      | unchanged                                                                                     | `store.test.ts`                           |
| 13  | a removed host resets to all and refetches once without an error                              | unchanged                                                                                     | `store.test.ts`                           |
| 14  | a 400 unknown host resets to all and refetches once without an error                          | unchanged                                                                                     | `store.test.ts`                           |
| 15  | a host change during a request discards the stale response                                    | unchanged                                                                                     | `store.test.ts`                           |
| 16  | isHostStale flags remotes unsynced for over 15 minutes                                        | unchanged                                                                                     | `derive-system.test.ts`                   |
| 17  | hostSyncLabel names the machine, the sync age, never-synced and a truncated error             | unchanged                                                                                     | `derive-system.test.ts`                   |
| 18  | an applied response sets nowTick to the current time with no live session                     | unchanged                                                                                     | `store.test.ts`                           |
| 19  | the daily cost trend stacks one dataset per host only for all devices, cost and a daily range | the rule now also needs the provider pick to be all                                           | `derive-spend.test.ts`                    |
| 20  | a device legend names every host with its own colour token                                    | colour is `seriesColor(hostSlot(id))`; from the seventh host on they share "other"            | `store.test.ts` or `derive-spend.test.ts` |
| 21  | a host chip title is never null: an error wins, else the sync label                           | unchanged                                                                                     | `derive-system.test.ts`                   |
| 22  | hostKey round-trips through savePrefs and normalizePrefs                                      | preferences round-trip through `token-atlas:prefs:v1`                                         | `store.test.ts`                           |

Read the old names with `rg -n '^\s*(test|it)\(' packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts` before deleting anything. Put the finished mapping (old name → file and new test name) in your final reply. Do not write it to a file. When a behaviour has no counterpart, add that one test to `packages/monitor/skills/usage-dashboard/dashboard/store.test.ts` (it asserts the behaviour against `createStore(deps)` or the pure function it names), list it in the mapping as added, and go on. Delete `dashboard-app.test.ts` only once all 22 rows have a counterpart.

### Widening `dist-integrity.test.ts`

The test exists and checks the references found in `dist/index.html`, `dist/app.js`, `dist/partials/shell.html`, `dist/modules/shell.js`, `dist/styles/tokens.css`, and `dist/styles/shell.css`. Keep its reference extraction and its path rules, and change only which files it reads:

- Source files: every `.html`, `.js`, and `.css` file under `dist/`, found recursively with `new Glob("**/*.{html,js,css}").scanSync(dist)`, leaving out paths that start with `vendor/`.
- References checked in each: `href`, `src`, `url(…)`, `data-partial`, and static `import` paths.
- Path rules, unchanged: any string literal in a `.js` file that starts with `/partials/` counts as a reference, whatever function receives it, so `partials/shell.html` is reached and is not reported as an orphan; a `data:` URI is skipped; a `url(#id)` or `href="#id"` must match an `id` defined in `dist/partials/shell.html`; every other reference is a file path that must resolve to a file under `dist/`. A path that starts with `/` resolves from `dist/`; a relative path resolves from the file that holds it. A `data-partial="x"` value resolves to `dist/partials/x.html`. A reference into `vendor/` is still checked.

Add one test, the orphan check: every file under `dist/` outside `dist/vendor/` is `index.html` or is the target of at least one reference collected above. Report the orphans by path in the assertion (`expect(orphans).toEqual([])`). This is what fails before the deletions and passes after them. `vendor/petite-vue.es.js` is exempt from the orphan check but must still be referenced by `app.js`, which the reference check already proves.

Add one more assertion in the same file for the end state the layout rule names: `dist/fonts/` holds exactly `archivo-latin.woff2` and `jetbrains-mono-latin.woff2`, and `dist/assets` does not exist.

Use `type`, never `interface`. Write no comment.

### Editing `http.contract.test.ts`

In `describe("static files", …)` one loop requests two files this task deletes:

```ts
for (const path of [
  "/assets/dashboard-bg-dawn.jpg",
  "/fonts/fraunces-variable.woff2",
]) {
  test(`${path} is never gzipped`, async () => {
```

Replace the two paths with `"/fonts/archivo-latin.woff2"` and `"/fonts/jetbrains-mono-latin.woff2"`. Change nothing else in the file: the loop body, the other static-file tests, and every API test stay byte for byte. No image is left in `dist/`, so the JPEG case has no file to request; the server's rule (an already-compressed type is never gzipped) is still exercised through `.woff2`.

This suite needs the binary at `packages/monitor/cockpit-rs/target/release/cockpit`. Build it first with `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`, and leave `COCKPIT_BIN` unset, so the suite runs against that fresh binary.

### What must not change

- `packages/monitor/skills/usage-dashboard/dashboard/css-vars.test.ts` stays as it is. It must still pass after the deletions: every `var(--name)` left in `dist/` is defined in `tokens.css`, `shell.css`, or a panel sheet.
- No surviving module, partial, sheet, `index.html`, or `app.js` is edited here.
- No version bump, no `CHANGELOG.md` entry, no commit. Leave the changes unstaged.

## Acceptance criteria

- [ ] Each of the 22 tests of `dashboard-app.test.ts` has a named counterpart, and the mapping is in the final reply.
- [ ] None of these exists: `dist/modules/dashboard-app.js`, `dashboard-utils.js`, `bloom-tracker.js`, `hero-motion-settler.js`, `dist/partials/dashboard.html`, `dist/partials/dashboard/`, the 12 old sheets, `dist/vendor/chart.umd.js`, `dist/assets/`, `dist/fonts/fraunces-variable.woff2`, `dashboard-app.test.ts`, `contract/bloom-selector.test.ts`.
- [ ] `packages/monitor/skills/usage-dashboard/dashboard/dist/vendor/chart.umd.js` does not exist, and `packages/monitor/skills/usage-dashboard/dashboard/dist/vendor` holds exactly `petite-vue.es.js`.
- [ ] `dist-integrity.test.ts` reads every `.html`, `.js`, and `.css` file under `dist/` outside `dist/vendor/`, and fails when a file is added under `dist/` that nothing references.
- [ ] `dist-integrity.test.ts` asserts that `dist/fonts/` holds exactly the two new fonts and that `dist/assets` is absent.
- [ ] `http.contract.test.ts` differs from before only in the two paths of the "is never gzipped" loop.
- [ ] No file outside the list in "Files to create / modify" is changed.
- [ ] No text under `dist/` names `chart.umd`, `dashboard-app`, or `bloom`.

## Verification

- [ ] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes.
- [ ] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` succeeds, then `env -u COCKPIT_BIN bun test packages/monitor/skills/usage-dashboard/contract/` passes.
- [ ] `test ! -e packages/monitor/skills/usage-dashboard/dashboard/dist/vendor/chart.umd.js` exits 0, and `ls packages/monitor/skills/usage-dashboard/dashboard/dist/vendor` prints exactly `petite-vue.es.js`.
- [ ] `bunx --bun tsc --noEmit` prints nothing.
- [ ] `rg -n "chart.umd|dashboard-app|bloom" packages/monitor/skills/usage-dashboard/dashboard/dist` prints nothing.
- [ ] `ls packages/monitor/skills/usage-dashboard/dashboard/dist/fonts` prints exactly `archivo-latin.woff2` and `jetbrains-mono-latin.woff2`, and `test ! -e packages/monitor/skills/usage-dashboard/dashboard/dist/assets && test ! -e packages/monitor/skills/usage-dashboard/dashboard/dist/partials/dashboard && test ! -e packages/monitor/skills/usage-dashboard/dashboard/dashboard-app.test.ts && test ! -e packages/monitor/skills/usage-dashboard/contract/bloom-selector.test.ts` exits 0.
- [ ] `git diff --stat -- packages/monitor/skills/usage-dashboard/contract/http.contract.test.ts` shows 2 insertions and 2 deletions.
- [ ] `git diff --cached --quiet -- packages/monitor/skills/usage-dashboard` exits 0.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                   | 2–3 (below bar)                                                                                | 4–5 (pass)                                                                                                                       |
| ----------------------- | ------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | an old file survives, a kept file was deleted or edited, or a suite is red   | all files gone and suites green, but the mapping was skipped or a behaviour lost its only test | every listed file gone, nothing else touched, all 22 behaviours mapped, three commands green                                     |
| Test coverage           | ×2     | `dist-integrity.test.ts` not widened                                         | it walks all files but has no orphan check, or the fonts and assets end state is unasserted    | walks every file outside `vendor/`, catches an orphan, asserts the fonts and assets end state, keeps the `data:` and `#id` rules |
| Interface & readability | ×1     | the test duplicates its extraction per file type or hard-codes the file list | works but the orphan failure does not name the files                                           | one glob, one extraction, a failure message that lists each orphan or broken reference by path                                   |
| Assumptions & docs      | ×1     | no mapping reported, or a surviving file edited to make a test pass          | mapping given without file and test names                                                      | mapping names file and test for all 22, the contract edit is the two paths only, any blocker reported and not worked around      |

## Out of scope

- Rewriting `PRODUCT.md`, `DESIGN.md`, `DESIGN.json`, `SHAPE.md`, `SKILL.md`, `README.md`, or the repo `CLAUDE.md` — Deferred. Reason: the docs are rewritten once, after this file list is final.
- Fixing a surviving file that still refers to a deleted one — Deferred. Reason: each surviving file has one owner; report the file and line and stop.
- Adding a missing counterpart test to any file but `store.test.ts` — Deferred. Reason: the other test files have their own owners and are not touched here.
- Changing `packages/monitor/skills/usage-dashboard/dashboard/css-vars.test.ts` — Deferred. Reason: it already reads every sheet and must pass unchanged.

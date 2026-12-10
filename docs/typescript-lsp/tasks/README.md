# typescript-lsp — Task System

## Purpose

Each task file is a **self-contained, independently pickable unit**. An executor needs only:

1. The `_context/` files listed in the task's `Required reading` header
2. The task file itself

They should not need to open `PLAN.md` or any other task file. `PLAN.md` is the master spec; `_context/` is its surgical extract; task files describe **what to do** without re-explaining **why**.

## Directory layout

```
tasks/
├── README.md                  ← this file
├── _context/                  ← shared context (every task references these)
│   ├── shared.md              ← decisions, conventions, commit style
│   └── <other>.md             ← topic-specific shared context
└── <bucket>/                  ← bucket description
    └── NN-<slug>.md
```

## Reading order for executors

1. `_context/shared.md` — required for every task.
2. Topic-specific `_context/*.md` per the task's `Required reading` header.
3. The task file itself.

## Naming convention

`<bucket>/NN-<kebab-slug>.md` — `NN` is two-digit zero-padded.

## Where to start

Start `work/01-launcher-package.md` and `work/02-registration-docs.md` together: they own disjoint files and neither reads the other's output. `review/01-final-review.md` runs once both have landed.

<!-- flightplan:generated:start -->
## Status conventions

Each task header has a `> **Status**: <status>` line. Executors update it as they go:

- `todo` — not started
- `in-progress` — actively being worked on
- `done` — merged / shipped
- `blocked` — waiting on a decision, upstream task, or external resource

## Task index

| Bucket | NN | Title | Status | Pass line | Depends on |
|---|---|---|---|---|---|
| review | 01 | Final review | todo | > 4 | work/01, work/02 |
| work | 01 | Launcher package | todo | > 4 | — |
| work | 02 | Registration and docs | todo | > 4 | — |

## Dependency graph

```
work/01
└─→ review/01 *
work/02
```

`*` = task has additional dependencies beyond the parent shown above; see the **Task index** for the full `Depends on` list.

## Cross-bucket dependencies

<!-- Add a third column (Why) by hand if the rationale would help executors. -->

| Task | Depends on |
|---|---|
| review/01 | work/01, work/02 |
<!-- flightplan:generated:end -->

## Known gaps

1. **`bun test packages/tslsp` and `claude plugin validate packages/tslsp` are unchecked at the base** (work/01, review/01)
   The path does not exist before the launcher package lands, so the baseline probe did not run it and the gate dry-run cannot.
2. **The typecheck needs `node_modules` in the worktree** (work/01, review/01)
   The probe reported `bunx --bun tsc --noEmit` green in 0.3 s in a worktree with no `node_modules`; a separate run in such a worktree was red with TS2688 (`bun` types missing). With `node_modules` linked the command is green and turns red on a planted type error. A red TS2688 during a flight is the environment, not the task.
3. **CI names `packages/tslsp` before the package exists in that worktree** (work/02)
   The registration task adds the CI path without the package beside it. Only the final review sees both.
4. **`Bun.which` and `Bun.spawn` on a Windows `.cmd` shim are unmeasured** (review/01)
   Covered by the final review's `(debrief)` real-machine check on Windows.
5. **The launcher package stays one task** (work/01)
   A reviewer suggested splitting the resolver from the launcher. They are kept together: the launcher consumes the resolver, the two share one test run, and the task declares 5 files.
6. **Whether Claude Code shows the launcher's stderr warning is unmeasured** (work/02)
   The package README states the fallback and says only that the warning goes to stderr.
7. **A failed real-server test can leave a server process** (work/01)
   The test's cleanup signals the launcher, not the process tree. When the launcher itself is broken, the `tsc` child can outlive the test.
8. **On Windows, a leftover server after SIGTERM is unmeasured** (work/01, review/01)
   The npm `tsc` is a Node wrapper; on Windows it always runs the native server as a child, and the launcher's forwarded SIGTERM ends only the wrapper. On macOS this was measured harmless: the native server exits within milliseconds when its parent ends and exits when its stdin closes. The contract defines no process-tree kill. The Windows debrief check looks for a leftover `tsc.exe`.
9. **Two `CLAUDE.md` wording edits have no gate** (work/02)
   The "each but" sentence and the "except" sentence are checked by the inspector's reading only.
10. **Two final-review criteria are checked by reading only** (review/01)
    No command backs "no doc claims a real-machine run on Linux or Windows", nor the comparison of the package README against the code.
11. **The launcher tests first run on Linux and Windows in CI** (work/01)
    The CI matrix runs `bun test` on three operating systems. The process tests have run on none of them yet, and the POSIX-only cases skip on Windows.

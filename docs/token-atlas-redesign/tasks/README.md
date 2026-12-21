# token-atlas-redesign — Task System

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

Three tasks have no dependency and can start together: `backend/01-cache-savings-field.md`, `core/01-store-and-format.md`, `core/02-chart-primitives.md`. The shell task `core/03-shell-tokens-and-panel-stubs.md` unlocks all seven panels.

<!-- flightplan:generated:start -->

## Status conventions

Each task header has a `> **Status**: <status>` line. Executors update it as they go:

- `todo` — not started
- `in-progress` — actively being worked on
- `done` — merged / shipped
- `blocked` — waiting on a decision, upstream task, or external resource

## Task index

| Bucket  | NN  | Title                         | Status | Pass line | Depends on                                                                  |
| ------- | --- | ----------------------------- | ------ | --------- | --------------------------------------------------------------------------- |
| backend | 01  | Cache savings field           | todo   | > 4       | —                                                                           |
| core    | 01  | Store and format modules      | todo   | > 4       | —                                                                           |
| core    | 02  | Chart primitives              | todo   | > 4       | —                                                                           |
| core    | 03  | Shell, tokens and panel stubs | todo   | > 4       | core/01                                                                     |
| finish  | 01  | Remove the old dashboard      | todo   | > 4       | panels/01, panels/02, panels/03, panels/04, panels/05, panels/06, panels/07 |
| finish  | 02  | Rewrite the docs              | todo   | > 4       | finish/01                                                                   |
| panels  | 01  | Pulse panel                   | todo   | > 4       | core/02, core/03                                                            |
| panels  | 02  | Spend panel                   | todo   | > 4       | core/02, core/03                                                            |
| panels  | 03  | Cache panel                   | todo   | > 4       | core/02, core/03, backend/01                                                |
| panels  | 04  | Allocation panel              | todo   | > 4       | core/02, core/03                                                            |
| panels  | 05  | Sessions panel                | todo   | > 4       | core/02, core/03                                                            |
| panels  | 06  | Rhythm panel                  | todo   | > 4       | core/02, core/03                                                            |
| panels  | 07  | System panel                  | todo   | > 4       | core/03                                                                     |
| review  | 01  | Final review                  | todo   | > 4       | finish/02                                                                   |

## Dependency graph

```
backend/01
core/01
└─→ core/03
    └─→ panels/07
core/02
├─→ panels/01 *
│   └─→ finish/01 *
│       └─→ finish/02
│           └─→ review/01
├─→ panels/02 *
├─→ panels/03 *
├─→ panels/04 *
├─→ panels/05 *
└─→ panels/06 *
```

`*` = task has additional dependencies beyond the parent shown above; see the **Task index** for the full `Depends on` list.

## Cross-bucket dependencies

<!-- Add a third column (Why) by hand if the rationale would help executors. -->

| Task      | Depends on                                                                  |
| --------- | --------------------------------------------------------------------------- |
| panels/01 | core/02, core/03                                                            |
| panels/05 | core/02, core/03                                                            |
| panels/06 | core/02, core/03                                                            |
| panels/07 | core/03                                                                     |
| panels/03 | core/02, core/03, backend/01                                                |
| panels/04 | core/02, core/03                                                            |
| panels/02 | core/02, core/03                                                            |
| finish/01 | panels/01, panels/02, panels/03, panels/04, panels/05, panels/06, panels/07 |
| review/01 | finish/02                                                                   |

<!-- flightplan:generated:end -->

## Known gaps

- Project rows carry no dates, so the Allocation panel and the projects CSV cover all history and ignore the range.
- Ledger rows carry no host. The Sessions panel and the 24h heatmap show the local machine only; a remote host pick shows an "unavailable for this host" state.
- The all-history and daily-range heatmaps include temp-directory sessions; the 24h heatmap does not, because only the ledger can be filtered.
- A quota reading belongs to the local machine while the burn-down curve takes its shape from the picked host's hourly tokens. The curve is labelled "estimate".
- `--s4` is under 3:1 contrast on the light leaf. Legends and tooltips carry identity for it.
- The mock draws one synthetic data set and omits the `24h` range button. Tasks build `24h`.
- No reference implementation remains for the golden files: the cache-savings task writes Rust output over `golden/stats.json` and the diff is reviewed by hand.
- The shell task declares 11 file entries and covers tokens, shell markup, shell script, boot, stubs, fonts, and two directory tests. It stays one task because the shell sheet and markup are checked together against the mock and every panel depends on all of it.
- The gate patterns for colour literals and class prefixes catch the common forms only: a colour in an SVG `fill` attribute or a JS string, and a shared class redefined after a comma or under a theme selector, are left to the inspector and the final review.
- A `(debrief)` side-by-side check compares layout, colour, and type with the mock; the mock's numbers are synthetic and will not match.
- The shell task and the cleanup task build the Rust binary before the contract suite, though neither changes Rust, because another task may have landed a new golden file.
- The store task is large (about 25 behaviours plus `format.js`). It stays one task because `store.js` has one owner and its getters share the filter code.
- The store keeps the old hourly bucketing, which merges the repeated local hour of a fall-back day into one bucket; the chart axis shows both hours.
- The real-data debrief starts a second server beside any running one. Its discovery file is isolated, but both servers share the imported-host sync state, so Q should run it while no remote sync is due, or stop the other server first.
- The dry-run did not run the three `cargo` commands (`cargo build --release`, `cargo test … cache_savings`, and its `--list` form), because the baseline probe never ran them; their state at the base commit is unknown.
- `finish/01` and `finish/02` are graded on the same four rubric dimensions as the code tasks; "Test coverage" there means the gate commands, not new tests.
- Whether a chart reads well on real data is a `(debrief)` check, not a test.

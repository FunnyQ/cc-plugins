# token-atlas-multi-host — Task System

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

Start with `engine/01-host-identity-config-cli.md` and `engine/02-schema-v6-usage-requests.md`; they own disjoint files and run in parallel. Everything after them is a chain: mod/01 → sync/01 → sync/02 → engine/03 → ui/01 → review/01.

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
| engine | 01 | Host identity, config and host CLI | todo | > 4 | — |
| engine | 02 | Schema v6 per-request table and origin marks | todo | > 4 | — |
| engine | 03 | Merge, attribution and per-host stats | todo | > 4 | engine/01, engine/02, sync/01, sync/02, mod/01 |
| mod | 01 | Origin marks from the monitor mod | todo | > 4 | engine/01, engine/02 |
| review | 01 | Final review | todo | > 4 | ui/01 |
| sync | 01 | Export endpoint and listen socket | todo | > 4 | engine/01, engine/02, mod/01 |
| sync | 02 | Pull and import remote hosts, setup docs | todo | > 4 | sync/01 |
| ui | 01 | Device picker and per-host dashboard | todo | > 4 | engine/03 |

## Dependency graph

```
engine/01
├─→ engine/03 *
│   └─→ ui/01
│       └─→ review/01
├─→ mod/01 *
└─→ sync/01 *
    └─→ sync/02
engine/02
```

`*` = task has additional dependencies beyond the parent shown above; see the **Task index** for the full `Depends on` list.

## Cross-bucket dependencies

<!-- Add a third column (Why) by hand if the rationale would help executors. -->

| Task | Depends on |
|---|---|
| engine/03 | sync/01, sync/02, mod/01 |
| sync/01 | engine/01, engine/02, mod/01 |
| mod/01 | engine/01, engine/02 |
| ui/01 | engine/03 |
| review/01 | ui/01 |
<!-- flightplan:generated:end -->

## Known gaps

- Requests from `--bare`, SDK runs without user settings, or machines without monitor carry no origin mark; when their transcript is synced they show as unattributed. Totals stay correct.
- Untagged pre-v6 history of synced machines stays unattributed.
- Legacy residual max-per-bucket undercounts when two synced hosts both worked in the same hour on the same project before syncing began.
- One shared non-empty `session_key` joins two hosts into a sync group for good; a transcript copied by hand between unsynced machines turns their pre-v6 legacy from summed into max per bucket. No threshold: no measured data to set one.
- The systemd/launchd samples name the versioned plugin root; re-run `host listen` after a plugin update.
- `session_origin` marks are never pruned and are sent whole on every pull (two marks per turn). Upgrade trigger: when a full pull of marks takes over 5 s, give `session_origin` a `seq` and send marks incrementally.
- The first dashboard load after the v6 upgrade runs the backfill inline and can pass the dashboard's 20 s timeout on a large corpus; run `cockpit atlas rollup-update` once first.
- engine/02 is large (schema + migration, backfill, the `replay_epoch` race protocol, golden re-recording); kept as one task because every part edits `rollup_db.rs`/`rollup_update.rs` and splitting would serialize the same two files.
- engine/03 owns six files; kept as one task because the merge and the payload it feeds are tested together.
- A changed `listen.addr` needs a server restart; a changed or removed token does not.
- `[chain]` advisories sync/01→sync/02 and sync/02→engine/03 kept split: export server and pull client are separate test surfaces, and the merged task would carry far more than 8 acceptance criteria (sync/02+engine/03 would also pass 11 files). The shared file is only `src/atlas/mod.rs` (one `pub mod` line each).
- The design gate hit its 3-pass cap; its last 3 P1s (turn-level marks, remove-vs-pull race, pseudo-host query ids) were fixed after pass 3 and are re-checked by the tree gate.

# Shared rubric

## Scoring scale

- **0–1 (fail)** — wrong result, missing behaviour, or breaks an existing test.
- **2–3 (below bar)** — happy path works; edges, failure paths or the spec's details drift.
- **4–5 (pass)** — matches the spec including edges and failure paths; 5 means nothing a reviewer would change.

## Generic dimensions

- **Correctness** — the behaviour the task's acceptance criteria name, including failure paths, and no regression in the baseline suites.
- **Test coverage** — every acceptance criterion pinned by a test that fails without the change; failure paths included.
- **Interface & readability** — small, typed functions; names that say what they hold; no layer, option or abstraction without a requirement behind it.
- **Assumptions & docs** — non-obvious constraints stated once (commit body or a one-line why); no unexplained magic numbers.
- **Leanness** (final review only) — no dead code, no duplicate helper, no speculative generality across the whole diff.

## Scoring & pass line

Weighted average of the dimensions, each 0–5. Pass when it is > 4.0. Correctness < 4 is an automatic veto. **Data-safety veto**: in any task that writes `rollup.db` or `<data>/hosts/*.db`, Correctness < 5 is a veto — these files hold history that no transcript can rebuild, and a lost or double-counted token is silent.

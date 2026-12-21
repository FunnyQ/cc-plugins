# Shared rubric

## Scoring scale

Each dimension scores 0–5.

- **0–1 (fail)** — wrong or missing; the task's stated outcome is not met.
- **2–3 (below bar)** — the happy path works; edge cases, tests, or clarity fall short.
- **4–5 (pass)** — matches the spec, edge cases included, and a stranger can read and extend it.

## Generic dimensions

- **Correctness (×3)** — the acceptance criteria hold, including each named edge case and each old behaviour the task lists to keep.
- **Test coverage (×2)** — every pure function has a test; tests cover empty input, zero, and the named edge cases; no test asserts on files the task does not own.
- **Interface & readability (×1)** — pure modules stay pure; exports match the signatures in `frontend.md`; names say what a thing is; no indirection used once.
- **Assumptions & docs (×1)** — no unexplained magic number; a deliberate corner-cut is marked with its ceiling and upgrade trigger in one comment; nothing outside the task's file list is touched.

## Scoring & pass line

Weighted average = Σ(score × weight) ÷ Σ(weight). Pass at `> 4.0`. `Correctness < 4` is an automatic veto.

The final review scores Integration ×3, Meets the goal ×3, Consistency ×2, No regressions ×2, Leanness ×1; pass `> 4.0`; `Integration < 4` is an automatic veto.

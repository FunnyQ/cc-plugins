# Rubric

## Scoring scale

Each dimension scores 0–5.

- **0–1** — fails: wrong, missing, or contradicts the contract in `launcher-contract.md` or `shared.md`.
- **2–3** — below bar: the main path works, an edge the task names does not, or a claim has no check behind it.
- **4–5** — pass: matches the contract, edges included, and each claim has a test or a command behind it.

## Generic dimensions

- **Correctness** — the result matches the task's acceptance criteria and the contract files, value for value.
- **Test coverage** — each behaviour the task names has a test that fails when the behaviour breaks. For a docs task: each stated fact has a gate command that checks it.
- **Interface & readability** — pure logic stays free of I/O, types say what a value is, names match the contract's names, nothing is added that the task did not ask for.
- **Assumptions & docs** — nothing unmeasured is stated as fact; anything unverified says so.

## Scoring & pass line

Weighted average = Σ(score × weight) ÷ Σ(weight). A task passes when the average is > 4.0 and no veto fires. `Correctness < 4` is an automatic veto. The final review scores its own dimensions, defined in its task file, with `Integration < 4` as its veto.

# Baseline at 31ee5fd6d60866178ac775dfb7a5c551819fb683

Each command ran once in a scratch worktree at that commit, before any task was written. A `not-probed` command was detected and not run, so its state at that commit is unknown and the gate dry-run will not run it.

No task's Verification may require a command that is red or missing here, unless that task is the one that makes it green.

| Command | Result | Seconds |
| --- | --- | --- |
| `bunx --bun tsc --noEmit` | green | 0.3 |
| `bun test` | not-probed | |

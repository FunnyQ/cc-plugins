# Baseline at eaa3e7be8e711c9674ae39e17d5c8a2c60762b8b

Each command ran once in a scratch worktree at that commit, before any task was written. A `not-probed` command was detected and not run, so its state at that commit is unknown and the gate dry-run will not run it.

No task's Verification may require a command that is red or missing here, unless that task is the one that makes it green.

| Command | Result | Seconds |
| --- | --- | --- |
| `bun test packages/monitor/skills/usage-dashboard/dashboard/` | green | 0 |
| `bunx --bun tsc --noEmit` | green | 0.2 |
| `bun test packages/monitor/skills/usage-dashboard/contract/` | green | 1.3 |
| `bun test` | not-probed | |

# Baseline at a74725a8e4105f058c390e917490893908d4c420

Each command ran once in a scratch worktree at that commit, before any task was written. A `not-probed` command was detected and not run, so its state at that commit is unknown and the gate dry-run will not run it.

No task's Verification may require a command that is red or missing here, unless that task is the one that makes it green.

| Command | Result | Seconds |
| --- | --- | --- |
| `cd packages/monitor/cockpit-rs && cargo test` | green | 16.9 |
| `bunx --bun tsc --noEmit` | green | 0.2 |
| `bun test packages/monitor/skills/usage-dashboard/contract/` | green | 1.1 |
| `bun test` | not-probed | |

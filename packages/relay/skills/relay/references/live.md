# Live-Pane Mode Reference

## Live-pane mode (inside herdr, herdr-app or rex)

When the session runs inside herdr (`HERDR_ENV=1`), `delegate` and `review` open automatically in a **visible, take-over-able TUI in its own new herdr tab**. This replaces a blocking headless spawn. Your current pane keeps its full size. It does not split. `image` always stays headless/native. Nothing changes in how you invoke `relay.ts`. The routing is automatic.

Under herdr-app (`HC_TERMINAL_ID` set, and no live herdr socket at `HERDR_SOCKET_PATH`; when both are live, the nearer of `herdr-core` and `herdr` among the parent processes wins), relay drives the pane through herdr-core's `hc` directly and needs no herdr plugin. The pane is an `hc` terminal named `relay-<backend>-<mode>-<hex>`, in a new tab of the caller's own space: relay reads that space from the `herdr.space` label on `$HC_TERMINAL_ID`, or, when the terminal has no such label, from where `herdr-app ls` shows it, never from focus. A caller the window does not show runs headless. The pane ends with the caller's terminal, as every `hc` child does, and `hc` types no notes about it into the caller. Codex runs with `--no-daemon`, as `hc --skill` requires. The bootstrap rides the `hc run` argv (opencode's through `--prompt`), because `hc --skill` warns that a send to a booting agent can be dropped. Only the nudge loop's re-send goes through `hc send`, and it refuses a pane that has not reported a status yet, because `hc send` presses Enter and would answer a startup dialog (folder trust, login). Drive a kept pane with `hc send/wait/read/kill`.

Under rex (`REX_BLOCK` set and the `REX_SERVER` socket alive; when several hosts are live, the nearest of `rex`, `herdr-core` and `herdr` among the parent processes wins), relay drives the pane through the `rex` CLI directly and needs no herdr plugin. Every call passes `--autostart=false`, because a dead `REX_SERVER` makes rex start a local server that answers for a session this terminal is not in. The pane is a background tab (`rex window new --focus=false`) in the caller's session, which relay reads from `rex whoami`, and its handle is the full block ID. The bootstrap rides the argv (opencode's through `--prompt`). Status comes from the block's `program_status` (OSC 7501), with the most active record winning, and waits poll it, because `rex wait` waits for the program to exit. The nudge loop's re-send refuses a pane that has reported no status yet, because `rex send --submit` presses Enter. Drive a kept pane with `rex send --submit`, `rex capture` and `rex block close`, each with `-s <block> -b <block>`.

Under herdr, the live tab stays in the caller's Herdr workspace, even when Relay runs against a different project or a sibling repository. Relay accepts that cross-project caller only under one condition. The inherited `HERDR_WORKSPACE_ID` / `HERDR_TAB_ID` / `HERDR_PANE_ID` triple must uniquely match an active caller in current Herdr state. The caller's agent type must also match. If identity is stale or ambiguous, Relay falls back to the cwd-based runtime check. If no unique caller can be proven, Relay safely declines live mode.

### Choosing live vs headless

Live and headless share the same CLI, model, and write access. Editing capability is **identical**. Never justify `--headless` with "more precise / deterministic / reliable for multi-file edits". Live is a _superset_: it is unattended **and** observable. Keep live as the default. Force `--headless` only for a real reason: nested delegation, a mode with no live seam, or no pane surface.

`relay.ts` is one blocking call. Wait for its single result. Do not poll `tail`, `cat`, or pane status while it runs. If it reports a pending run, resume it with the printed `relay.ts collect` command rather than a hand-rolled wait.

Flags:

- `--headless` — force the headless flow even inside herdr. **Use this for nested delegation.** An agent that was itself live-delegated inherits `HERDR_ENV=1`, under herdr-app its own `HC_TERMINAL_ID`, or under rex its own `REX_BLOCK`. A second layer of panes is rarely what anyone wants.
- `--keep-pane` — after a verified success, keep the live pane open for follow-up conversation. Without this flag, relay closes the pane after it has collected a settled, marker-terminated result.
- `--wait-timeout <ms>` — how long relay polls for the result (default 600000 = 10 min).
- `--dangerous` — **YOLO / unattended** live run. The delegate proceeds without stopping on approval prompts (codex `--dangerously-bypass-approvals-and-sandbox`, claude `--dangerously-skip-permissions`, opencode `--auto`). Without it, approval prompts surface **in the pane** for a human to answer. When nobody is watching the pane to press "allow", pass `--dangerous`. Leave it off for supervised runs. opencode nuance: `--auto` auto-approves only what is **not explicitly denied** — config `deny` rules still block, unlike codex's full bypass.
- `--no-ask` — appends an **unattended contract** to the prompt file: do not call any ask/clarify/request-user-input tool, never wait on a reply, and never widen your own scope to get past a blocker — name it in the final answer instead. A live TUI hands the agent an ask tool the headless form never gets, and relay collects the result file rather than the pane, so a question burns `--wait-timeout` with nobody obliged to answer. Pair it with `--dangerous`: that one stops approval prompts, this one stops the agent's own questions, and an unattended caller needs both. Leave it off when a human is at the pane — answering a real question beats letting the agent guess.

Output contract:

- **stdout = the answer only**: clean markdown from the delegate's result file. Live metadata — the agent name and the pane lifecycle note — rides **stderr**.
- The tail of stderr names the herd agent (e.g. `relay-codex-delegate-a3f9`). Keep it: it's the handle for every follow-up.

**After a successful live run**, relay closes the pane by default. It closes the pane only after the agent has settled and the result-file marker verifies the captured answer. To leave the pane open for follow-up conversation, pass `--keep-pane`.

With `--keep-pane`, continue the conversation directly with `herd send/wait/read`. Block on `herd wait` instead of looping `herd read`, and pass the status you actually mean — it defaults to `idle`, which means "ready for input", not "finished". Close it later with `bun <herd.ts> close <agent-name>`. Follow-ups are out of relay's scope. Relay is one-shot: spawn→capture.

**Pending report (exit 0 + "still running")**: if the delegate outlives `--wait-timeout`, relay does NOT kill or close anything. It exits **0** and prints a report of copy-pasteable follow-ups. Treat this as "work in progress", not failure. Relay's non-zero = stop rule does not apply.

### Collecting a pending run

```bash
relay.ts collect --agent <name> --result <path> [--wait-timeout <ms>] [--keep-pane]
```

Reattach to the pane a pending report named and watch it for another bounded window. The pending report prints this exact command, filled in.

**Repeat it as many times as the task needs.** Each call returns inside its own `--wait-timeout`, so a task may run far longer than any single caller's timeout cap. Output matches a normal live run: the answer on stdout, exit 0; another pending report, exit 0; a real failure, exit 1.

`collect` never spawns a second pane and never re-sends the prompt — it only watches. On a verified result it closes the pane, like a normal live success.

**For a pending run, use `collect`, not a hand-rolled `herd wait`.** A status wait only reports what the pane's agent is doing, and it defaults to `idle` — which a live pane in its own unfocused tab never reaches, because it settles at `done`. `collect` gates on relay's own settled test instead: `idle` **or** `done`, **plus** the result-file marker. The marker is the part a status wait cannot replace. Without it, a settled pane is indistinguishable from one that never started work.

Do not use `collect` to poll. One bounded call, then act on what it returns.

### Stopping a pending run

```bash
relay.ts stop --agent <name> --result <path>
```

When you give up on a pending run, stop it before you fail the work or start another attempt on the same files. Otherwise the delegate keeps writing the working tree under whatever runs next. `stop` closes the pane, then confirms the name is gone from the agent list and reads the result file once more:

- Exit 0: the result landed before the pane closed. The answer is on stdout; treat it as a success.
- Exit 1: `STOPPED <name>`. The pane is closed and gone.
- Exit 3: `WRITER STILL RUNNING`. Relay could not confirm the pane is gone. Do not start another writer on that working tree; close the pane by hand first.

If a pane exists, failures also leave it open. This leaves a postmortem target you can read or close manually.

Live mode can be denied for a non-user reason: herd.ts is unresolvable, or the backend has no live seam. When that happens, relay prints one stderr note and runs headless in the same invocation. No action is needed.

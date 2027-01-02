# Changelog

## [chronicle 0.26.2] - 2027-01-03

_tracks tag `chronicle-v0.26.2`_

### Added

- The Claude Code branch guard now recognizes a leading `cd` or `git -C` to find the directory where each commit runs. If it can't determine this with certainty, it uses the session directory.

### Fixed

- The Claude Code branch guard now checks the branch where each commit runs, so commits in topic worktrees are no longer stopped with "You're on main". Commits on the base branch still ask for confirmation.

## [browsers 0.1.8] - 2026-12-28

_tracks tag `browsers-v0.1.8`_

### Fixed

- Agent-launched Chrome instances now run with extensions disabled, so system-wide settings on Linux can no longer install the Claude extension into them, open a claude.ai sign-in tab, and cause the agent to drive the wrong tab. Your own browser profile is unaffected.

## [dispatch 5.13.1] - 2026-12-27

_tracks tag `dispatch-v5.13.1`_

### Fixed

- The dashboard now shows tasks that an agent declared failed as "Failed" instead of "Unreadable", and includes them in the Failures count. Only the latest finished agent is marked, so earlier retries don't inflate the count.

## [monitor 9.7.2] - 2026-12-27

_tracks tag `monitor-v9.7.2`_

### Changed

- The fire on the pace graph now leans toward the upper half, with the char, embers and sparks fading toward the baseline to show that quota burns down from the top. Quota bars look the same as before.

## [monitor 9.7.1] - 2026-12-27

_tracks tag `monitor-v9.7.1`_

### Added

- Redesigned Token Atlas around quota and spend: the Now tab is built to show at a glance whether each quota lasts until reset and what today cost.
- You can trace spend to a project, model, session or machine. Cache is now part of Spend, and Allocation and Sessions are now part of Trace, with no features dropped.
- The pace graph shows a burning effect only while a session is busy, so it reflects real usage. You can also switch the effect off.

## [dispatch 5.13.0] - 2026-12-27

_tracks tag `dispatch-v5.13.0`_

### Added

- Redesigned the flightdeck dashboard with a modern, minimal look, micro-interactions, depth that shows task state, and a WebGL sky you can toggle. A new task map replaces the lanes and graph views.
- Read local agent transcripts quickly in the dashboard and drill down into the parts you need. The transcript endpoint is read-only and local-only, and refuses non-local Host headers to block DNS rebinding.

## [monitor 9.7.0] - 2026-12-27

_tracks tag `monitor-v9.7.0`_

### Added

- Redesigned the cockpit dashboard so you can get the gist of a transcript quickly and open details on demand.
- Added a WebGL cloud sky behind the dashboard that follows your device clock and can be switched off.

### Fixed

- Messages typed while the agent is working now appear in the transcript instead of being dropped.

## [monitor 9.6.1] - 2026-12-25

_tracks tag `monitor-v9.6.1`_

### Changed

- Checking whether a resumed Codex thread is ready now reads only the turn status, instead of parsing and copying the whole conversation each time.
- Multi-host usage sync uses less memory: imports check and store records one at a time, and exports are compressed as they are written.
- The usage dashboard uses less memory when loading Codex summaries and OpenCode messages.

## [monitor 9.6.0] - 2026-12-25

_tracks tag `monitor-v9.6.0`_

### Added

- **Upgrade:** Update the monitor plugin on each remote host so it shares session activity. Sessions and Rhythm under All hosts then include activity from every host, not just the local machine. Prompt times are shared without their text, and data held by synced hosts is counted once. A session continued on two unsynced hosts shows the larger of the two interaction counts.

### Fixed

- Fixed a race on Ubuntu 26.04 (uutils coreutils 0.10.0) where two processes could download at the same time and fail with "download failed".

## [tslsp 0.1.1] - 2026-12-25

_tracks tag `tslsp-v0.1.1`_

### Fixed

- A `SIGTERM` sent to the tslsp launcher just after it started the language server now reaches the server, instead of killing only the launcher.

## [monitor 9.5.0] - 2026-12-25

_tracks tag `monitor-v9.5.0`_

### Added

- **Upgrade:** Update monitor on every sharing machine to see its running sessions on the Now page. A machine with `listen` set then also shares its running sessions' status, home-relative path, model and session id with token holders. Remote data is polled in the background, so a sleeping host does not delay the page. Remote rows cannot open cockpit yet.

### Fixed

- Quota animation now runs only while a session is busy on any host, instead of continuing for up to an hour after work stops.
- Fixed two dashboard template errors from 9.4.0, including a broken Allocation expression.
- Quota names near the bottom of the chart no longer cover the axis labels.

## [monitor 9.4.0] - 2026-12-25

_tracks tag `monitor-v9.4.0`_

### Changed

- The token-atlas dashboard is redesigned around whether each quota will last until its reset, with Overview and Pulse merged into a single Now panel.
- All dashboard panels use the new low-chroma Pace design with live micro-interactions, replacing the paper-and-stamp look.
- Allocation now shows spend as ranked bars instead of a project by model heatmap, making amounts easier to see.

## [monitor 9.3.1] - 2026-12-23

_tracks tag `monitor-v9.3.1`_

### Added

- The Spend host split now shows the combined total of all hosts: a line at the top of each period's tray marks the sum, and the y-axis scales to it so you can compare it directly with the previous-period line. Hovering slides the host bars into a single stack that fills the tray.

## [monitor 9.3.0] - 2026-12-23

_tracks tag `monitor-v9.3.0`_

### Added

- With `listen` configured, `ensure-daemon` now starts a missing or older atlas server on its last port, so you no longer need to start it by hand after a reboot. A running server that macOS is blocking still needs a manual restart.

### Fixed

- Atlas sync errors now show the underlying cause, so a macOS Local Network privacy block is easier to tell apart from a network fault.

## [monitor 9.2.0] - 2026-12-23

_tracks tag `monitor-v9.2.0`_

### Added

- **Upgrade:** Update monitor on every machine that shares usage, then finish one Claude Code turn on each, because captures written by older versions name no account and are not shared. Hosts now export their Claude quota captures, so the dashboard's 5hr and Weekly cards can show the newest capture from any machine on the same account and organization, instead of going stale while you work elsewhere.

## [monitor 9.1.1] - 2026-12-23

_tracks tag `monitor-v9.1.1`_

### Fixed

- The usage-dashboard server is now launched detached, so it is no longer stopped when the Claude Code session ends and other machines can keep pulling usage from this host instead of getting `cannot reach`. The OpenCode reference now points to the same launch method.

## [monitor 9.1.0] - 2026-12-22

_tracks tag `monitor-v9.1.0`_

### Added

- Overview now shows a warning style when a quota is projected to reach or exceed its limit by the time it resets.
- You can now compare usage machine by machine. The Spend Host view shows model-stacked bars for each host, for both tokens and cost, in every range, and Pulse Today shows each host's share of usage.
- Each model now has a color based on its family, used consistently across all dashboard panels.

## [runes 0.15.2] - 2026-12-22

_tracks tag `runes-v0.15.2`_

### Added

- Bubble bar glyphs are now configurable under `transcript.bubble` in `config.yaml`. Defaults now use widely supported Block Elements glyphs (left ▐, right ▋), fixing the left bubble bar rendering as tofu in monospace fonts that lack the old glyph (issue #26).

## [monitor 9.0.2] - 2026-12-22

_tracks tag `monitor-v9.0.2`_

### Fixed

- The Pulse chart now keeps the forecast line when Claude usage-limit readings go stale (after 5 minutes without a Claude turn). The line is drawn from the rate at capture time and labelled "Last forecast" instead of being hidden.

## [monitor 9.0.1] - 2026-12-21

_tracks tag `monitor-v9.0.1`_

### Fixed

- Fixed the install precheck failing with exit code 1 because it still required the obsolete `vendor/chart.umd.js`, which blocked token-atlas from starting. The precheck no longer requires that file, and a new test verifies that every required check on a bundled file passes in the checkout.

## [guard 0.9.6] - 2026-12-21

_tracks tag `guard-v0.9.6`_

### Fixed

- The scan test now passes on Windows when Git reports the long name of a directory accessed through its 8.3 short name.

## [monitor 9.0.0] - 2026-12-21

_tracks tag `monitor-v9.0.0`_

### Added

- Token Atlas now offers seven panels with shared host and date filters, consistent number formatting, and SVG charts in light and dark themes.
- The Overview preview puts quota windows, spending, cache usage, and model details side by side. The individual Pulse, Spend, and Cache pages keep their existing URLs.
- Pulse forecasts quota usage for each window. Spend shows budget progress, cost trends by host, and unusual spending.
- Cache shows hit rates, token breakdowns, and estimated savings. Each model’s usage record now includes `cacheSavingsUSD`.
- Trace usage peaks to projects and sessions with Allocation’s project-by-model matrix, the Sessions cost scatter plot, and a searchable, sortable ledger.
- Explore activity by weekday and hour in Rhythm’s heatmap or by date in its 26-week calendar.
- System shows host sync status, data health, and pricing. Filter issues to find sync or pricing problems and refresh prices from the panel.

### Removed

- Retired the Sunrise Atlas dashboard and its bundled Chart.js library.

### Fixed

- Token Atlas now starts in browsers with local storage blocked and renders panels when usage data arrives.
- Switching providers now updates Allocation and Spend safely even when the new provider has no prior usage. Pulse handles expired quota readings without chart errors.
- Project lists now show active projects for the selected provider. Calendar counts prioritize interactions, mixed-model sessions show the correct provider, and anomaly reports include only metrics that crossed their thresholds.
- Monitor hook tests now pass type checking with the Claude Code 2.1.351 plugin API.

## [monitor 8.8.1] - 2026-12-20

_tracks tag `monitor-v8.8.1`_

### Fixed

- Fixed a synced fallback request being counted twice when usage from several hosts was combined. Request keys are now made home-relative on every host before cross-host deduplication, and exported fallback request keys no longer contain the absolute transcript path.
- Fixed a host's data mixing two versions when a pull committed partway through loading it. All of a host's tables are now read inside a single transaction.
- Fixed restored transcripts being billed twice when their pruned request keys were retained. The v5 to v6 backfill now stays pending when a transcript cannot be read, and only updates requests that were already billed, so new requests are still billed by ingest.
- Hardened remote atlas import against bad exports. A delta with a changed generation or regressed cursor no longer overwrites stored data. A Codex record that disagrees with its token columns is rejected before writing. A host DB owned by another configured URL is detected as a collision even when state.json is missing. The old host DB is retired only after the replacement commits.

### Security

- Atlas remote URLs that contain userinfo (username or password) are now rejected when normalizing URLs and when loading config, so embedded secrets are no longer accepted or echoed in host add/list output, state.json or pull errors.

## [monitor 8.8.0] - 2026-12-20

_tracks tag `monitor-v8.8.0`_

### Added

- Token atlas can now combine usage from several machines: a device picker, per-host sync chips and a by-device stacked daily cost chart appear in the usage dashboard when more than one host is reported, and you can filter stats to a single host. The session ledger and live panels are labelled as this machine only.
- Remote atlas hosts can be pulled and imported in the background, with a throttled refresh of each due remote and a self-contained database per host.
- Added an authenticated `/api/export` endpoint, optionally served alone on a separate `listen.addr` socket, so another host can pull your usage without exposing stats or static files.
- Session origin marks are now recorded from the monitor mod, via a new turn-start hook that runs `cockpit atlas measure` and skips subagent turns, so usage can be attributed to the right host.
- The rollup database moves to schema v6, adding per-request usage records, session origin marks and a generation id, with protection against double counting on replay.
- Added host identity, configuration and the `cockpit atlas host list|add|remove|listen|unlisten` commands, with a stable per-machine host id.

### Fixed

- Fixed token atlas device picker visuals: healthy host chips no longer show a literal "null" tooltip, the by-device chart has a device legend and no longer uses orange device colours, the stale chip now shows a text badge instead of relying on colour alone, and the floating range pill no longer lets text show through.
- Atlas now reads files in sorted name order, so session order and cost totals no longer vary between runs.

## [guard 0.9.5] - 2026-12-13

_tracks tag `guard-v0.9.5`_

### Added

- The scan now prints Workflow args and script, so you can see exactly what a workflow will run.
- Reviewer verdicts are now delivered only when they are actionable, which cuts noise from non-actionable feedback.

### Changed

- Flightlog calls are now batched with agent tool calls, improving performance.

### Fixed

- Comment lines brought in by a pull or merge are now skipped instead of being processed.

## [monitor 8.7.4] - 2026-12-11

_tracks tag `monitor-v8.7.4`_

### Fixed
- The cockpit shim no longer hangs until its timeout when the download lock holder fails: waiting callers now retry the lock and fail or succeed on their own attempt, so a failed download reports back in seconds instead of 30 seconds (600 seconds for a hook's background download).

## [monitor 8.7.3] - 2026-12-11

_tracks tag `monitor-v8.7.3`_

### Added
- Cockpit hooks now stay silent in sessions delegated by wingman, which sets WINGMAN_DELEGATED=1, just as they already do for RELAY_DELEGATED=1.

## [tslsp 0.1.0] - 2026-12-11

_tracks tag `tslsp-v0.1.0`_

### Added
- New tslsp plugin for Claude Code: a Bun launcher that picks the right TypeScript language server for each project and forwards signals and exit codes.

### Fixed
- The tslsp real-server tests now clean up their scratch project reliably on Windows, no longer failing with EBUSY while the language server still holds the directory.

## [dispatch 5.12.7] - 2026-12-09

_tracks tag `dispatch-v5.12.7`_

### Fixed
- Autopilot no longer hangs when `bake-orchestrator.ts` is run with no input on stdin; it exits with a usage message on a TTY, empty, or silent stdin, and a new `--cfg <file>` option passes the config directly.

## [chronicle 0.26.1] - 2026-12-09

_tracks tag `chronicle-v0.26.1`_

### Fixed
- `triage.ts record` no longer hangs when nothing is written to its stdin; it exits with a usage message on a TTY, empty, or silent stdin instead of blocking the run.

## [runes 0.15.1] - 2026-12-07

_tracks tag `runes-v0.15.1`_

### Fixed
- The bubble's side bar is now thin on terminals with wide cells such as Rex.app, instead of drawing as a thick block, and it sits flush against the border.

## [herdr 0.10.0] - 2026-12-07

_tracks tag `herdr-v0.10.0`_

### Added
- Rex is now a supported host beside herdr and herdr-app for tell, ask, collect, list and herdr-browser open, picking the nearest ancestor multiplexer when several are live.

## [relay 0.12.0] - 2026-12-07

_tracks tag `relay-v0.12.0`_

### Added
- Relay can run live panes under Rex, opening them as background tabs in the caller's session and printing Rex-specific commands for pending results.

## [runes 0.15.0] - 2026-12-07

_tracks tag `runes-v0.15.0`_

### Added
- Under Rex, the raw reply button opens the reply in a floating nvim -R layer and closes the previous one first.

## [dispatch 5.12.6] - 2026-12-07

_tracks tag `dispatch-v5.12.6`_

### Fixed
- Autopilot now offers live panes under Rex, matching relay's host detection.

## [browsers 0.1.7] - 2026-12-07

_tracks tag `browsers-v0.1.7`_

### Changed
- Docs now name herdr-app and Rex alongside Herdr as supported pane hosts.

## [atelier 0.1.2] - 2026-12-07

_tracks tag `atelier-v0.1.2`_

### Changed
- Docs now name herdr-app and Rex alongside Herdr as supported pane hosts.

## [mimir 0.1.2] - 2026-12-04

_tracks tag `mimir-v0.1.2`_

### Fixed
- The review page's Approve and Reject buttons now stay pinned at the bottom of the panel instead of jumping around with each item's length, and Option/Alt+A and Option/Alt+R approve and reject from the keyboard.

## [herdr 0.9.3] - 2026-12-04

_tracks tag `herdr-v0.9.3`_

### Changed
- The herdr references now match herdr 0.9.5: they document `plugin update`, note that closing the shell no longer stops the server, and cover `allow_unelevated_clients`, `confirm_close` on a last pane, and macOS rejecting over-long pane run commands.
- The herdr-app skill is audited against herdr-app 0.1.20 and hc 0.1.23, correcting the `hc keep` behaviour, the `wait_timeout` default and target id types, and adding the newer commands, config keys and mod rules.

## [mimir 0.1.1] - 2026-12-03

_tracks tag `mimir-v0.1.1`_

### Changed
- The reflection docs now say that proposed write text must use the destination file's language, and they separate the review session directory from the scratch directory.

### Fixed
- The review server accepts only the first Apply, pins Host and Origin to its own address against DNS rebinding, and publishes only validated results, so a replayed or forged request can no longer change what gets reported.
- The review page now handles odd item ids, paired Rescue items, partly failed writes, storage failures, double submits and network errors correctly instead of skipping checks or breaking.
- Proposal and result validation is stricter: delete items may only delete, only Keep and Drop writes are editable, and a second result for one item is refused.
- Review stop no longer risks killing an unrelated process that reused the PID, and wait rejects invalid timeouts instead of polling forever.

## [mimir 0.1.0] - 2026-12-03

_tracks tag `mimir-v0.1.0`_

### Added
- Mimir plugin with a wiki skill and a reflection skill, configured from one home-repo config file instead of hard-coded paths.
- A /mimir:setup skill creates the config on first run and changes the home repo or any other setting later; wiki and reflection point to it when no config exists.
- A config set command changes only the fields you name, validates before writing, and resets a field when given default.
- Reflection proposals open on a local review page where you approve, edit, or reject each one and the agent writes only what you approved, falling back to chat when the page cannot load.
- Reflection now reads a repo's existing checks, hooks, and CI first, sorts rules into mechanical and judgement, and proposes deleting stale or misplaced lines as well as adding new ones.
- /mimir:reflection audit proposes deletions only, without reading any session, and follow-ups and repo-specific facts now go to a backlog and a notes folder.
- Judgement rules go to a review-only standards file, .reflection/review-instructions.md by default, keeping them out of every session's context.
- A wiki lint script reports broken links, orphans, index drift, and open contradictions, and exits 1 on findings so it works in pre-commit or CI.
- Reflection transcripts now include each subagent's tool errors and final report, so problems inside subagents are no longer invisible.

### Changed
- Reflection documentation now explains routing judgement rules to a review file through a one-line pointer, and the review-page flow with chat as the fallback.

### Fixed
- Wiki lint reports paths with forward slashes on Windows instead of backslashes.

## [chronicle 0.26.0] - 2026-11-28

_tracks tag `chronicle-v0.26.0`_

### Added
- PR bodies now open with a Decision section covering blast radius, reversibility and "your call", so a reviewer can decide before reading further.
- The pr skill asks for the PR language in the same question as the review on every run, and without a cockpit trail the Storykeeper now says it cannot tell instead of defaulting to two-way or "none".
- commit accepts an `only` input, the inverse of `exclude`, so an unrelated untracked directory no longer blocks a whole commit; skipped paths are reported as `untouched`.

## [browsers 0.1.6] - 2026-11-23

_tracks tag `browsers-v0.1.6`_

### Fixed
- Chrome and Firefox commands no longer fail on Windows when a just-closed browser profile is still locked; the stale-instance cleanup now skips it and retries on the next call.

## [runes 0.14.7] - 2026-11-23

_tracks tag `runes-v0.14.7`_

### Fixed
- Pressing a folded REPL title in Code Mode no longer makes the title vanish; it stays in place and shows that script's thinking beneath it.

## [chronicle 0.25.0] - 2026-11-23

_tracks tag `chronicle-v0.25.0`_

### Added
- The Traditional Chinese summary is now written as a single-line `zh-summary:` trailer, so it and any `Upgrade:` trailer survive a `git am` round trip instead of being cut at the `---` separator.

### Changed
- `commit.ts apply` reads every planned trailer back through git and reports a missing or rewrapped one in `verify.trailerMissing`, which replaces `verify.upgradeMissing`.

## [monitor 8.7.2] - 2026-11-23

_tracks tag `monitor-v8.7.2`_

### Changed
- Documented how to permanently delete Codex rollouts that Token Atlas already covers, keeping their usage history and leaving archive-only entries out of the deletion.

## [chronicle 0.24.1] - 2026-11-21

_tracks tag `chronicle-v0.24.1`_

### Fixed
- A release now enforces Upgrade trailers carried by empty or root-only commits, which previously reached no unit and slipped past the entry check; such a commit is attributed to every component being cut.

## [chronicle 0.24.0] - 2026-11-21

_tracks tag `chronicle-v0.24.0`_

### Added
- Commit plans carry Upgrade trailers as a per-commit `upgrade` field, written as the last paragraph of the message and verified after the commit, so downstream projects that scan for `Upgrade:` always see them and a hook that strips one fails the commit.
- Release entries must cite every commit that carries an Upgrade trailer in a bullet starting with `**Upgrade:** `, so required downstream actions can no longer slip out of the changelog.

### Changed
- The commit and release agents on Claude, Codex and OpenCode now know the Upgrade trailer: the commit agent passes upgrade notes through the plan's `upgrade` input, and the release agent writes an `**Upgrade:**` bullet for such commits.

## [monitor 8.7.1] - 2026-11-20

_tracks tag `monitor-v8.7.1`_

### Fixed
- Usage from forked Codex threads is now archived instead of reported as unresolved, because a fork's own thread id is no longer overwritten by its parent's (502 threads were affected).
- The first load after updating reparses every Codex rollout (about 12.6 s for 5.39 GiB), because the Codex session cache is now versioned and an older cache is emptied.

## [monitor 8.7.0] - 2026-11-20

_tracks tag `monitor-v8.7.0`_

### Added
- Codex thread usage is now archived in rollup.db (schema v5), keyed by thread ID, so deleting old rollouts to reclaim disk no longer erases your usage history.
- New `atlas codex-archive` coverage check tells you which Codex rollouts are safe to delete, and the docs explain its statuses and warn that deleting a rollout breaks `codex resume` and Cockpit transcript viewing.

### Changed
- Older monitor builds refuse a v5 rollup.db, so update every machine sharing it before relying on the archive.

## [runes 0.14.6] - 2026-11-20

_tracks tag `runes-v0.14.6`_

### Added
- Code mode's REPL now has its own colour and icon in the fold and the minimap, so it no longer reads like a generic tool; set them with `transcript.repl { color, icon }` in `config.yaml`.

## [relay 0.11.4] - 2026-11-20

_tracks tag `relay-v0.11.4`_

### Added
- relay's codex image mode now defaults to the gpt-6.2-astra model, and honors --model or models.codex.image in config, where it previously ignored both and always used the model in ~/.codex/config.toml; set it to cli-default to keep codex's own choice.

## [chronicle 0.23.3] - 2026-11-20

_tracks tag `chronicle-v0.23.3`_

### Changed
- Chronicle's Codex agents now run on newer models: the sonnet-tier agents use gpt-6.1-terra and barrowkeeper uses gpt-6-luna.

## [dispatch 5.12.5] - 2026-11-20

_tracks tag `dispatch-v5.12.5`_

### Changed
- Codex delegation and review now default to gpt-6.2-sol and gpt-6.2-astra, and autopilot offers only the 6.2 models as Codex dev and review choices.

## [runes 0.14.5] - 2026-11-18

_tracks tag `runes-v0.14.5`_

### Fixed
- Code Mode REPL calls without a description now fold under the first line of their script instead of all reading "REPL", so each group in a session has a distinct title.

## [chronicle 0.23.2] - 2026-11-18

_tracks tag `chronicle-v0.23.2`_

### Fixed
- The commit branch guard no longer prompts when `git commit` merely appears in a command such as `rg "git commit" src`, `echo git commit` or `git commit-tree`; it now fires only when git is actually run, though wrapped forms like `bash -c`, `sudo` and `/usr/bin/git commit` are no longer caught.

## [runes 0.14.4] - 2026-11-18

_tracks tag `runes-v0.14.4`_

### Fixed
- The REPL spinner now stops once the model's reply closes its run, instead of spinning forever when a script's end arrived outside the usual Poll result.
- Folded REPL calls now spin while their script runs and hang off a dim tree guide, so nesting reads at a glance.
- Fold in code mode no longer spins forever on finished calls or clutters the run summary with REPL and Poll, and calls made by a script are indented under their REPL.

## [guard 0.9.4] - 2026-11-18

_tracks tag `guard-v0.9.4`_

### Changed
- Reformatted the plugin's source with the repo-wide formatter; behaviour is unchanged.

## [dispatch 5.12.4] - 2026-11-18

_tracks tag `dispatch-v5.12.4`_

### Fixed
- Autopilot now treats a worktree create that returns a non-absolute path, or a leak or land fingerprint that is not a git tree id, as an infrastructure failure; before, a refusing agent's placeholder answer passed, so dev ran outside its worktree and the leak check passed silently.
- Autopilot's docs once again say to launch only on a plain go-ahead, because the user's latest typed message is relayed to every workflow agent, which can obey it as a task order.

## [relay 0.11.3] - 2026-11-18

_tracks tag `relay-v0.11.3`_

### Fixed
- A live codex delegate now keeps its delegation marker for 8x the wait instead of 4x, so long autopilot runs of about 64 minutes no longer lose it halfway and trigger decision-log nudges for a delegate nobody is watching.

## [relay 0.11.2] - 2026-11-18

_tracks tag `relay-v0.11.2`_

### Added
- `relay stop --agent <name> --result <path>` closes a pending live pane, confirms the agent is gone, and re-reads the result file, so a delegate you gave up on no longer keeps writing to your worktree.

### Fixed
- Programs started through `hc run` now get the caller's PATH, so tools such as mise's bun are found and Codex post-tool-use hooks no longer fail with exit 127.

## [dispatch 5.12.3] - 2026-11-18

_tracks tag `dispatch-v5.12.3`_

### Fixed
- Autopilot now stops a pending live writer with `relay stop` before moving on, and parks the task as infrastructure unverified if the writer is still running, so two writers can no longer touch one worktree; `liveCollectRounds` defaults to 7 (about 64 minutes), so a stuck delegate holds the wave longer.

## [dispatch 5.12.2] - 2026-11-18

_tracks tag `dispatch-v5.12.2`_

### Changed
- Autopilot's reentry docs now say the baked `attempt` is the next attempt number, not the last one run, and that a reseeded task gets a full `maxAttempts` window from there, so attempts before the repair do not count against it. Behaviour is unchanged.

## [dispatch 5.12.1] - 2026-11-18

_tracks tag `dispatch-v5.12.1`_

### Changed
- Plan authors are now told to write reports to a repo path outside the plan dir and list it under Files to create / modify, instead of gating on `test -s` of a plan-dir file; the gate review also flags non-Final tasks that must write into the plan dir.

### Fixed
- Autopilot now asks about running codex/opencode steps in a visible live pane under herdr-app too, where the question was previously skipped and every external step ran headless.
- Flightplan lint now rejects tasks that must write a file inside the plan dir, which a task worktree cannot write, so they are caught up front instead of parking autopilot as a plan-defect; gate parsing also handles `if` and negated `test` commands without false positives.

## [herdr 0.9.2] - 2026-11-17

_tracks tag `herdr-v0.9.2`_

### Fixed
- Agents in herdr-app terminals no longer report "no herdr server" when a stale HERDR_ENV leaks in from a herdr-core daemon; the host is now detected from a live socket and the nearest herdr process in the parent chain.

## [relay 0.11.1] - 2026-11-17

_tracks tag `relay-v0.11.1`_

### Fixed
- Relay now routes collect, delegate, review and live checks by the detected host instead of HERDR_ENV alone, so a stale environment variable no longer sends work to the wrong pane.

## [dispatch 5.12.0] - 2026-11-15

_tracks tag `dispatch-v5.12.0`_

### Added
- `flightlog recover` reports tasks an interrupted run left stuck at in-progress and, with `--apply`, resets them to todo so autopilot can pick them up again instead of you editing them by hand.
- Autopilot can now resume a flight after a crash or closed terminal: a recovery planner classifies the last run as clean, live or interrupted and works out which step and attempt each task re-enters at, and a live run is refused with exit 3 and never reset.

### Changed
- Autopilot now runs `recover` before takeoff and asks you before applying it, since idle time alone cannot prove a run is dead; the Codex path writes no run-end and skips it.
- The reentry note on recovered runs now says the run was recovered, not only that the plan was repaired.

## [dispatch 5.11.0] - 2026-11-14

_tracks tag `dispatch-v5.11.0`_

### Added
- Autopilot runs can now record skill defects in the flight log, and the flight report groups them by cited skill location so one bug hitting several tasks reads as one item; a note must cite the skill file, line, quoted instruction and failing input, and the docs say it is a record only and that any workaround needs your go.
- Goal mode now handles a waypoints leg end to end: after a complete flight the agent tries each owed check itself, records evidence, re-runs Verification and advances the leg.
- Flightplan lint now catches Verification gates that can never pass: whole-tree git diffs, banned commands such as git checkout or docker run, and git status inside the plan directory.

### Fixed
- The flight report's "Needs a person" section no longer loses owed checks from earlier runs when a flight is re-launched.
- Autopilot's reverify step can now report a plan defect, so a gate made impossible by a sibling task's edits parks as plan-defect instead of burning every attempt and ending capped.
- Waypoints accepts split leg ids such as 8b1, so `advance` and DEFERRED.md no longer misread legs that were split during re-planning.

## [dispatch 5.10.0] - 2026-11-14

_tracks tag `dispatch-v5.10.0`_

### Added
- Autopilot offers a goal mode on Claude Code: at confirmation you pick Standard or Goal mode, and goal mode runs a bounded repair loop (3 repairs per task, 10 per flight) between Workflow runs that fixes tasks parked for plan defects or capped attempts.
- Goal mode hands each parked task to a fresh reviewer that decides fix, defer, not-plan or refuse, and a guard rejects repairs that weaken a task's rubric, tick boxes, rewrite done tasks or add stray files.
- Repaired tasks re-enter a whole-tree autopilot flight at dev or verify, and criteria a waypoints leg defers are carried to the next leg through DEFERRED.md and treated as out of scope by the Final review.
- Every autopilot flight, standard mode included, now logs its escalations to the flightlog with a class (infrastructure, stall, divergence, budget-floor, plan-defect, capped), so status and reports no longer parse reason text.
- flight-start refuses to begin when the repo has uncommitted changes outside the plan's .flightlog directory, so the goal-mode checkpoint commit never sweeps in your own work.

### Changed
- The goal-mode docs now describe the repair loop as it behaves: clean-tree start, halting on a mixed tree, divergence halts, escalation ordering, saving failed Final review edits under refs/autopilot/ungated, and telling you to run /goal clear when the loop stops early.

### Fixed
- Goal-mode status no longer loops forever or ends a flight early by mistake: stale blocks, tree stalls, leak aborts and synthetic-ref halts now resolve to exhausted, and a task parked beside a passing one no longer causes a phantom stall (this also stops standard autopilot reporting a stall for a task blocked by an earlier run).
- The goal-mode guard is stricter and more accurate: it protects tasks finished in the current run but not yet committed, rejects weakened rubrics and stray files anywhere in the repo, reports unparseable tasks, and no longer flags rewording of an already-tagged (human) item.
- A repaired task that never re-ran no longer loses its worktree, and a verify reentry is logged and judged against the right deferred scope, so existing work is not redone.
- Deferred criteria that span several lines or are ticked are no longer silently dropped when read between waypoints legs.
- Flightlog guard and flight-start checks compare POSIX paths, fixing mismatched messages and allow-list checks on Windows.

## [monitor 8.6.1] - 2026-11-13

_tracks tag `monitor-v8.6.1`_

### Changed
- Token Atlas no longer lists throwaway test repos under temp directories in Recent projects, while totals, daily charts and model mix still count their tokens.
- The session ledger table no longer shows sessions run from temp directories, and the 24-hour window totals are unaffected.

## [monitor 8.6.0] - 2026-11-13

_tracks tag `monitor-v8.6.0`_

### Added
- The cockpit dashboard's Decision Log header has a Scribe switch to turn automatic decision logging on or off, and it shows when a project or session setting overrides the global one.

### Changed
- The cockpit scribe (automatic decision logging) is now off by default, so after upgrading it stays off until you turn it on from the dashboard's Scribe switch or with `/monitor:scribe on --scope user|project`; this stops unwatched logging from spending tokens, including self-spawned forks on Codex and OpenCode.
- `/monitor:nudge` is renamed `/monitor:scribe`, and `/monitor:thoughtful` now switches the scribe on for its own session first.

## [monitor 8.5.0] - 2026-11-13

_tracks tag `monitor-v8.5.0`_

### Added
- Cockpit and the usage dashboard now work with OpenCode 2.x: messages are sent through the background service, and sessions, titles and transcripts are read from the new session tables in the right order.

## [relay 0.11.0] - 2026-11-13

_tracks tag `relay-v0.11.0`_

### Added
- Relay's opencode backend now targets OpenCode 2.x, reads its new error format, and defaults the suggested delegate and review config to `cli-default` so the live pane stays reachable. 1.x support is dropped.

### Changed
- Relay's instructions are corrected: opencode live launch no longer mentions `-m`, questions use the harness's own question tool, the codex alias forbids `codex review` rather than `-p`, and opencode 2.2.7 is recorded as the verified version.

## [chronicle 0.23.1] - 2026-11-13

_tracks tag `chronicle-v0.23.1`_

### Changed
- The commit, pr and release skill instructions are tighter and no longer contradict themselves: release states that the engine runs the git steps, pr says "branch guard", and commit drops a stale plugin-root note and uses audience framing for message length.

## [runes 0.14.3] - 2026-11-13

_tracks tag `runes-v0.14.3`_

### Added
- The English teacher's band notice now closes itself after 3 seconds, adjustable with `teacher.notice_ms` (0 keeps it until the next prompt); the lesson under the prompt stays.

### Changed
- The minimap reads only the new lines of a transcript instead of re-parsing the whole file, cutting an 87 MB read from 94ms to 18ms.

## [runes 0.14.2] - 2026-11-07

_tracks tag `runes-v0.14.2`_

### Fixed
- The explain checker no longer takes down every Herdr terminal on macOS: it now prefers chrome-headless-shell, or launches Chrome.app through `open -n` in its own coalition, so macOS stops force-quitting the whole group about 30 seconds in.

## [runes 0.14.1] - 2026-11-07

_tracks tag `runes-v0.14.1`_

### Added
- Choose which editor opens a raw reply with the new `transcript.reply.editor` setting (default `auto` tries nvim -R, vim -R, then $EDITOR; any other value runs as written, e.g. `nano -v`), and a configured editor that is not installed falls back to the system opener.

### Fixed
- Pressing the raw reply button again after closing a herdr-app peek with [X] no longer fails with name_taken; the old editor is stopped first, so only one raw peek can be open at a time.

## [runes 0.14.0] - 2026-11-07

_tracks tag `runes-v0.14.0`_

### Added
- Inside Herdr, the raw button on a reply now opens it in a terminal editor (nvim, vim, or $EDITOR) in read-only mode, and outside Herdr the reply opens as a .txt file so Windows and Linux always have a handler.

## [browsers 0.1.5] - 2026-11-05

_tracks tag `browsers-v0.1.5`_

### Fixed
- The browsers plugin description now names Chrome (over CDP), so the listing matches the chrome skill it ships.

## [chronicle 0.23.0] - 2026-11-03

_tracks tag `chronicle-v0.23.0`_

### Added
- Chronicle now protects GitHub Flow branches from direct Codex commits while allowing release commits and retaining existing Claude Code hooks.

## [dispatch 5.9.0] - 2026-11-03

_tracks tag `dispatch-v5.9.0`_

### Added
- Dispatch now checks changed flightplan task files after Codex apply_patch calls and returns authoring issues as follow-up context without changing Claude Code behavior.

## [herdr 0.9.1] - 2026-11-03

_tracks tag `herdr-v0.9.1`_

### Fixed
- Slash commands sent under herdr-app now work, including ones with `:`, `_` or capitals that previously failed or were lowercased.
- `ask` now closes its space even when the terminal has no herdr.space label, instead of leaving it open.

## [relay 0.10.1] - 2026-11-03

_tracks tag `relay-v0.10.1`_

### Fixed
- Live relay no longer silently falls back to headless when the terminal has no herdr.space label; the caller is now located through `herdr-app ls`.
- Live relay's startup prompt is passed on the launch command, so a booting agent can no longer drop it, and screen reads no longer scroll full-screen apps.

## [monitor 8.4.3] - 2026-11-03

_tracks tag `monitor-v8.4.3`_

### Fixed
- Users who prefer reduced motion no longer see the loading animation, because the broken reduced-motion block in the loading stylesheet is restored and parses again.

## [dispatch 5.8.7] - 2026-11-03

_tracks tag `dispatch-v5.8.7`_

### Fixed
- Dispatch now accepts markdown that has been through a formatter, so a formatted RUNLOG.md re-renders identically and the task template uses a single four-backtick outer fence.

## [atelier 0.1.1] - 2026-11-03

_tracks tag `atelier-v0.1.1`_

### Fixed
- Atelier tune now works on Windows: the tune server stays alive after `tune.ts open` exits, so apply and wait no longer fail with ECONNREFUSED, and the skill documents the Windows temp directory for specs.

## [atelier 0.1.0] - 2026-11-03

_tracks tag `atelier-v0.1.0`_

### Added

- New atelier plugin with a `tune` skill: the agent writes a small JSON spec of tunable parameters, and you adjust them in a ready-made control panel and press Apply to hand the values back as one JSON line, with no need for the model to write a whole HTML playground each time.
- Tune components either in an isolated iframe stage or in place in a running dev server, so `.vue` and Tailwind components can be adjusted where they actually render.
- An Apply pressed while no agent is waiting is kept and delivered to the next wait instead of being lost.

## [dispatch 5.8.6] - 2026-11-01

_tracks tag `dispatch-v5.8.6`_

### Changed

- The Codex autopilot guide now correctly says relay is available, so final review's external lens can run Claude through relay as the cross-vendor option, with an optional visible live pane, up to 3 collect rounds, and a clear `CLAUDE UNREACHABLE` result on failure.

## [dispatch 5.8.5] - 2026-11-01

_tracks tag `dispatch-v5.8.5`_

### Added

- A flightplan rubric can now declare several vetoes, so a task scoring too low on any named dimension (not just one) fails regardless of its weighted total.
- Flightdeck and the Claude Code pane now show which dimensions triggered a veto, with a shortened label on narrow cards.
- Autopilot can fly a task tree under Codex, which has no Workflow tool: the primary agent schedules each wave and runs its roles as parallel native subagents, and stays silent during the flight.

### Fixed

- Multi-word rubric dimensions now fire their veto, and flightplan lint rejects a veto that names no rubric row.

## [monitor 8.4.2] - 2026-10-31

_tracks tag `monitor-v8.4.2`_

### Fixed

- The headless scribe no longer takes over its parent session's work: it is limited to Bash and Read, denied anything not allowed, and capped at a $2 budget, after one runaway run cost $14.08.

## [herdr 0.9.0] - 2026-10-31

_tracks tag `herdr-v0.9.0`_

### Added

- New herdr-app skill teaches agents to manage agents and programs with `hc`, control herdr-app windows, and customize layout, keys, and mods under `~/.config/herdr-app`.

### Changed

- The herdr skill now covers only the multiplexer, with herdr-app guidance moved into its own skill so the two no longer compete for the same triggers.

## [herdr 0.8.1] - 2026-10-31

_tracks tag `herdr-v0.8.1`_

### Added

- herdr-browser now opens the browser as a tab (or split pane) under herdr-app, so the tab belongs to you rather than the agent; `--split left|up` is no longer supported.

### Changed

- The herdr skill now tells agents to run long jobs with `hc run --bg`, so progress shows in the herdr-app panel, and documents the exit note and cleanup behaviour.

### Fixed

- Opening herdr-browser no longer steals focus: your current tab is restored right after the new one is created.

## [herdr 0.8.0] - 2026-10-30

_tracks tag `herdr-v0.8.0`_

### Added

- herd tell, ask and collect now run inside herdr-app as well as the original Herdr multiplexer, so agent hand-offs work in either runtime.
- herdr-browser opens in herdr-app, as its own terminal tab that closes when the browser exits.
- tell and ask open a new project with your q-saddle tab layout under herdr-app, falling back to a single pane when q-saddle is missing.
- tell accepts an absolute path to an existing folder, and under herdr-app a one-line message starting with / is typed as a slash command instead of arriving as plain text.

### Fixed

- tell now picks an exact project path or name first, so a project nested in a same-named parent folder can be selected instead of matching several projects.

## [relay 0.10.0] - 2026-10-30

_tracks tag `relay-v0.10.0`_

### Added

- relay delegate and review now open a live pane under herdr-app, as a new tab in the caller's own space, instead of silently running headless.

## [runes 0.13.3] - 2026-10-30

_tracks tag `runes-v0.13.3`_

### Fixed

- With Clawd turned off, the explain buttons now sit flush at the right edge of the minimap row instead of standing off the edge by Clawd's width.

## [dispatch 5.8.4] - 2026-10-30

_tracks tag `dispatch-v5.8.4`_

### Fixed

- A task rescored within the same attempt now shows the later score instead of the earlier incomplete 0-point FAIL.

## [browsers 0.1.4] - 2026-10-30

_tracks tag `browsers-v0.1.4`_

### Added

- The chrome, firefox and safari skills now run natively across platforms, with a shared platform module for browser discovery and clear refusals where a browser is unsupported.

### Fixed

- Snap-packaged Firefox and Chromium on Linux, including the Ubuntu wrapper scripts that exec into Snap, are detected and reported as unsupported instead of waiting for a launch timeout.
- On Windows, Chrome's locked port file no longer orphans the browser, and clicks that navigate are no longer missed under load.
- The Windows process ownership check now allows 10 seconds, so a slow PowerShell start no longer leaves an owned browser running.
- Browser lifecycle tests are more reliable on Windows, with longer timeouts and safer cleanup.

## [herdr 0.7.15] - 2026-10-30

_tracks tag `herdr-v0.7.15`_

### Added

- herdr-browser, terminal-browser, ask and the project registry are now host-aware, so they work across platforms.

## [monitor 8.4.1] - 2026-10-30

_tracks tag `monitor-v8.4.1`_

### Fixed

- First-time setup no longer fails with ENOENT on a machine without a ~/.claude directory.

## [runes 0.13.2] - 2026-10-30

_tracks tag `runes-v0.13.2`_

### Added

- Runes now handle opening files, glow, Quick Look, explain and lessons through a platform layer that works across operating systems.
- The explain checker finds Chrome per platform and builds correct file URLs for Windows paths.

### Fixed

- On Linux, the Chrome probe now skips Snap builds and Snap wrapper scripts that could be picked but never start.

## [chronicle 0.22.7] - 2026-10-29

_tracks tag `chronicle-v0.22.7`_

### Fixed

- Chronicle commit, adr, install and release scripts now handle Windows paths, temp payloads and the Codex home fallback correctly.

## [dispatch 5.8.3] - 2026-10-29

_tracks tag `dispatch-v5.8.3`_

### Fixed

- Removing a worktree on Windows now also removes the plan link, so the next create no longer fails with "already exists" and remove no longer falsely reports success.
- Dispatch spawning, worktree seeding and browser opening work on Windows and WSL, including line-ending handling, a copy fallback, and opencode prompts that keep shell metacharacters intact.
- Dispatch task-path checks and the flightplan lint now accept Windows backslash paths.

## [guard 0.9.3] - 2026-10-29

_tracks tag `guard-v0.9.3`_

### Fixed

- Guard comment hooks and the comments-reaper scan now resolve Windows paths, file names and state directories correctly.

## [relay 0.9.5] - 2026-10-29

_tracks tag `relay-v0.9.5`_

### Fixed

- Relay's codex and opencode backends now start correctly on Windows.

## [browsers 0.1.3] - 2026-10-29

_tracks tag `browsers-v0.1.3`_

### Fixed

- Chrome click and press now reliably wait for the new page to finish loading, instead of sometimes returning while it was still loading on slower machines.

## [monitor 8.4.0] - 2026-10-29

_tracks tag `monitor-v8.4.0`_

### Added

- Monitor hooks now run through a bun entry, so they load on native Windows, where the cockpit binary is skipped and the hook exits cleanly.

## [dispatch 5.8.2] - 2026-10-29

_tracks tag `dispatch-v5.8.2`_

### Changed

- Autopilot's scout now finds relay.ts through the stable marketplace checkout before falling back to the versioned cache, so exact-path permission rules no longer break on every relay version bump.

## [runes 0.13.1] - 2026-10-29

_tracks tag `runes-v0.13.1`_

### Fixed

- Explain timeline entries in the Editorial and Card Table themes no longer spill prose and code into the time column.

## [runes 0.13.0] - 2026-10-28

_tracks tag `runes-v0.13.0`_

### Added

- The English teacher rune now shows a lesson card under the prompt on the desktop, with a smoking Clawd, the quip, the struck-out original over the rewrite, and the reason.
- The minimap and Explain buttons now work on the Claude Code desktop app, using native buttons and a block-bar minimap.
- The explain pane on desktop is polished with better text sizes, card backgrounds, hover highlights, a theme colour swatch for HTML entries, and a clearer message when a resumed session has nothing to fork yet.
- Explain answers render through the desktop's native Markdown element instead of glow, so text answers display correctly there.

### Changed

- The desktop minimap is now a single compact block graphic that shrinks to fit, so it no longer pushes Clawd and the buttons out of the band; click-to-jump is no longer available on desktop.

### Fixed

- The desktop band no longer repeats the English teacher notice already shown in the lesson card.

## [dispatch 5.8.1] - 2026-10-28

_tracks tag `dispatch-v5.8.1`_

### Changed

- flightplan's grep-after-fix rule now applies whenever a rule, value, or name is added, changed, or removed (including P2 fixes), and covers PLAN.md, _context/, and tasks/; a new rule greps for what it forbids or requires, so an added rule is checked against the tasks it contradicts.

## [runes 0.12.2] - 2026-10-27

_tracks tag `runes-v0.12.2`_

### Added

- The explain pane's question box now grows with each line you type, up to 6 lines, so a multi-line question stays readable; a single line too long for the box still ends in "…".

### Changed

- The guide-map explain theme now shows asides and analogies as soft colour boards with a capsule label on the top edge, and uses rounded Chiron GoRound TC and Nunito fonts.

## [runes 0.12.1] - 2026-10-27

_tracks tag `runes-v0.12.1`_

### Added

- Explain pages can now be drawn in five more themes: Blueprint, Lab Notebook, Editorial, Card Table for weighing options as trading cards, and Guide Map for step-by-step procedures, selected per page with the new explain.theme setting.
- The default explain.theme is now auto: TypeSafe's Jev picks a theme from the page's title and headings when a key is set, otherwise the model's own pick or a random one is used.
- Existing config.yaml files gain the theme line and a current options list when upgraded, leaving your chosen theme and your own notes alone.

### Fixed

- The English teacher rune now gives the rewrite first and the reason after it, so the reason no longer contradicts the rewrite, and it ignores pasted content so only what you typed is taught.

## [runes 0.12.0] - 2026-10-27

_tracks tag `runes-v0.12.0`_

### Added

- The English teacher rune now rewrites your prompt the way a native speaker would type it, and adds a dim "why" line under the rewrite explaining the rule behind the main fix, written in your Claude Code settings language.
- The English teacher rune now uses a stronger model (sonnet at low effort instead of haiku), because haiku taught a wrong rule in 2 of 6 sampled explanations.

### Fixed

- The teacher lesson no longer fails in a very narrow terminal, and a multi-line why or quip no longer leaks raw tag text into the rewrite.

## [runes 0.11.3] - 2026-10-27

_tracks tag `runes-v0.11.3`_

### Added

- The teacher rune now records each lesson attempt in a local SQLite lessons database, giving you a history of your practice.
- A new lessons CLI can record attempts, label them, and show stats over your lesson history.

### Fixed

- Pressing q now quits at every label prompt, and an empty model reply is recorded as empty instead of as no reply.

## [dispatch 5.8.0] - 2026-10-27

_tracks tag `dispatch-v5.8.0`_

### Added

- Flightplan reviews now run as two gates of persona lenses (Sim Instructor, Navigator, Check Airman, Tower) in place of one broad reviewer: the lenses split the review criteria and run in parallel, the design gate checks PLAN.md and _context/ before the task files are written (Light skips it), and Navigator, Check Airman and Tower run on sonnet subagents while Sim Instructor uses the picked engine.

### Fixed

- The plan reviewer no longer files a false P1 claiming `<baseRef>` is undefined, because its prompt now says autopilot substitutes the run's starting commit.

## [runes 0.11.2] - 2026-10-27

_tracks tag `runes-v0.11.2`_

### Added

- Pressing [Tell me…] now focuses the question box in the explain pane, so you can type straight away; [Explain plz!] still leaves the keyboard on your prompt.

## [runes 0.11.1] - 2026-10-26

_tracks tag `runes-v0.11.1`_

### Added

- Explain pages now load fixed web fonts, so they look the same on every device, and fall back to system fonts offline.

### Fixed

- The explain page's analogy brief now reliably wins over the "analogy only when clearer" rule, so requested analogies are drawn instead of a mechanism diagram.
- The explain page's layout check waits for web fonts to load before measuring, so labels that only overlap after the font swap are no longer passed as fine.

## [guard 0.9.2] - 2026-10-26

_tracks tag `guard-v0.9.2`_

### Fixed

- guard's hooks now load on Codex, which previously ignored them; the no-op comment-guard hook is removed and the Stop sweep covers Codex edits a turn later.

## [monitor 8.3.3] - 2026-10-26

_tracks tag `monitor-v8.3.3`_

### Fixed

- Default pricing now includes the Claude 5 models, so they are no longer billed at the fallback rate when the live price fetch fails.

## [runes 0.11.0] - 2026-10-26

_tracks tag `runes-v0.11.0`_

### Added

- Each Explain press now draws a random page brief covering opening, analogy, first section and ending, so generated pages stop all coming out in the same layout.

### Changed

- Explain summaries are now written to read well in the narrow side pane, and the teacher quip prompt states its goal positively instead of listing banned words.

## [chronicle 0.22.6] - 2026-10-26

_tracks tag `chronicle-v0.22.6`_

### Changed

- Corrected stale details in chronicle docs and prompts: a wrong script name, when barrowkeeper runs, and which branch guard applies on Claude Code.

### Fixed

- Chronicle scripts now typecheck cleanly, with no change to their runtime behaviour.

## [dispatch 5.7.7] - 2026-10-26

_tracks tag `dispatch-v5.7.7`_

### Changed

- Fixed dispatch docs that contradicted current behaviour, and made the flightplan review prompt plainer so the model stops inventing P1 defects.

## [browsers 0.1.2] - 2026-10-26

_tracks tag `browsers-v0.1.2`_

### Changed

- Reformatted the browsers code with the repo formatter; behaviour is unchanged.

## [guard 0.9.1] - 2026-10-26

_tracks tag `guard-v0.9.1`_

### Changed

- The comments-reaper description now says it never edits code and writes only the verdicts file its task names, instead of calling itself read-only.

## [herdr 0.7.14] - 2026-10-26

_tracks tag `herdr-v0.7.14`_

### Changed

- Reformatted the herdr code with the repo formatter; behaviour is unchanged.

## [monitor 8.3.2] - 2026-10-26

_tracks tag `monitor-v8.3.2`_

### Changed

- Removed references to the retired `cockpit start` and `atlas statusline` commands from monitor docs and prompts, and documented `push-usage`.

## [relay 0.9.4] - 2026-10-26

_tracks tag `relay-v0.9.4`_

### Changed

- Relay command prompts now state their constraints in plain language instead of capitalised shouting, with the same meaning.

## [runes 0.10.2] - 2026-10-25

_tracks tag `runes-v0.10.2`_

### Changed

- Explain now writes for a high-school reader instead of a five-year-old: it keeps the one-sentence answer first, defines the real technical term the first time it appears, and uses an analogy only when it explains the mechanism better than describing it directly.

## [runes 0.10.1] - 2026-10-25

_tracks tag `runes-v0.10.1`_

### Added

- Explain pages can now show tables, code samples, before/after diffs, callouts, and Mermaid diagrams; a diagram that fails to parse falls back to its escaped source with a note.
- A new [Tell me…] button opens the explain pane for a typed question without forking right away, and the two buttons now stack left of Clawd without taking an extra line.

### Fixed

- The explain pane's question box now clears after you submit a question.

## [runes 0.10.0] - 2026-10-25

_tracks tag `runes-v0.10.0`_

### Added

- Explain pages are checked for layout faults by a fast geometry measurement in headless Chrome (about 0.7s) that finds overlapping, clipped or out-of-bounds labels, and a clean page opens at once without spawning the checker subagent.
- The explain pane shows a running placeholder and a new-explanation row while an answer is being produced, so the previous answer is not mistaken for the result, and the follow-up box is now a labelled ASK box with a spinner in the status banners.
- Explain pages are filed in per-session folders (project/date-session/time-title.html), keeping one session's pages together and still sorted by time.

### Fixed

- The check's screenshot files are deleted after each run instead of piling up beside the explain pages.
- The Explain button sits inside the Clawd column, so the minimap no longer has an empty line beneath it.

## [runes 0.9.1] - 2026-10-25

_tracks tag `runes-v0.9.1`_

### Added

- The Explain pane shows its status in a banner at the top, so a short docked pane no longer clips it, and you can now delete or clear explanation history, with pages moved to the Trash so a slip stays recoverable.
- Explanations are written in the language set in your Claude Code settings.

### Changed

- The Explain button is now a visible [Explain plz!] button centred under Clawd, with a more playful tone in the docs.

### Fixed

- The Explain pane is easier to read, split into a history box, an answer box and hotkey options, and the layout checker is no longer denied in auto mode.
- Numbered steps on the explanation page no longer push inline code into the number column and overlap the text.

## [runes 0.9.0] - 2026-10-25

_tracks tag `runes-v0.9.0`_

### Added

- Add an explain rune: a "hey mate, explain please" button below the map and Clawd row asks the model to explain the current work, and it shows "explaining…" while that runs instead of forking twice.
- Add an explain pane that shows the history of explanations, including text, questions and HTML pages, with usage and errors, and takes follow-up questions through its input.
- Render each explanation as an HTML page, and check its layout with a restricted hidden checker agent whose Chrome access is limited to known flags, one page and one screenshot inside the explainer folder.
- Add an explain switch to the runes config and to `/runes`, so the feature can be turned on or off like the other runes.

## [guard 0.9.0] - 2026-10-25

_tracks tag `guard-v0.9.0`_

### Added

- The comment sweep now asks TypeSafe's Jev for a KEEP / DELETE verdict on each added comment line before involving the reviewer, settling a report only when Jev is sure of every block (DELETE at 0.6, KEEP at 0.8, MUST KILL never).
- A report Jev settles now delivers its DELETE lines straight to the main agent with no reviewer subagent, skipping a wait of about 26 seconds per report and the agent card in the TUI; without TYPESAFE_API_KEY, or if Jev fails, the reviewer runs as before.

### Security

- Privacy change: when TYPESAFE_API_KEY is set, what guard sends to TypeSafe grows from the comment text alone to the comment plus 40 lines of code around it, in every repo.

## [relay 0.9.3] - 2026-10-24

_tracks tag `relay-v0.9.3`_

### Fixed

- Delegating to codex in a live herdr pane no longer stalls on codex's startup "Update available" prompt, which had blocked the pane before the task arrived.

## [dispatch 5.7.6] - 2026-10-22

_tracks tag `dispatch-v5.7.6`_

### Added

- Press the Total Cost heading in the flightdeck pane to switch between fresh and billed tokens, without re-reading transcripts.

### Fixed

- The flightdeck pane now shows fresh tokens instead of counting cache reads, so its total matches the web dashboard and Claude Code's Execute panel.
- flightplan, preflight, and waypoints no longer use plan mode, so choosing "clear context and implement" can no longer make the agent build the plan as code instead of writing its files; approval is now an Approve / Revise question.

## [guard 0.8.9] - 2026-10-21

_tracks tag `guard-v0.8.9`_

### Fixed

- Finished comments-reaper runs no longer look stuck in Flightdeck: shards with open MUST KILL items are now marked done (with the open count in the message) instead of blocked, and the open items still appear in the final report.

## [guard 0.8.8] - 2026-10-21

_tracks tag `guard-v0.8.8`_

### Fixed

- The comments-reaper workflow run starts again on Claude Code, because the workflow script is now passed inline instead of by a path the Workflow tool refuses outside the working directory.

## [monitor 8.3.1] - 2026-10-21

_tracks tag `monitor-v8.3.1`_

### Fixed

- The cockpit decision log now shows each session's decisions instead of "No decisions logged yet.", after selecting a session threw an error.

## [guard 0.8.7] - 2026-10-21

_tracks tag `guard-v0.8.7`_

### Added

- A wide comments-reaper scan no longer stops to ask permission: it runs in ordered waves, and on Claude Code reviews and applies each shard through a Workflow with a flightdeck progress view.

## [guard 0.8.6] - 2026-10-21

_tracks tag `guard-v0.8.6`_

### Fixed

- comments-reaper applies more MUST KILL verdicts on its own: a test, type, lint rule, or assertion is written even in a test file the scan did not list, and a rename or extract is applied when every caller sits in the scanned files. Fixes that change runtime behaviour still wait for you, and on OpenCode a second round reviews the comments the fixes added.

## [monitor 8.3.0] - 2026-10-21

_tracks tag `monitor-v8.3.0`_

### Added

- A dashboard that cannot read the newer usage database now warns you, once at session start and in the data-health panel, instead of silently showing zero Claude usage.

### Fixed

- Claude output tokens are no longer undercounted by about 15.6%: usage is now billed from the largest snapshot of each request, and the rollup database upgrades to schema v4 (older monitor builds refuse a v4 database).
- Opening a deep-linked session no longer leaks a second permission stream connection.
- The usage trend reference label now uses a defined text colour instead of silently inheriting one.

## [dispatch 5.7.5] - 2026-10-20

_tracks tag `dispatch-v5.7.5`_

### Changed

- Pinned the delegation-marker contract with relay and monitor in tests, so a shape drift now fails loudly instead of silently.

## [guard 0.8.5] - 2026-10-20

_tracks tag `guard-v0.8.5`_

### Changed

- Moved guard's comment claims into tests and clearer names, with no change in behaviour.

## [herdr 0.7.13] - 2026-10-20

_tracks tag `herdr-v0.7.13`_

### Changed

- Moved herdr-browser, herd.ts, and the protocol and ask checks' claims from comments into tests, with a small dependency seam and a flag parser extracted; behaviour is unchanged.

## [monitor 8.2.1] - 2026-10-20

_tracks tag `monitor-v8.2.1`_

### Changed

- The Rust delegation-marker reader is now tested against relay's shared fixture, so the cross-plugin shape cannot drift unnoticed.

## [relay 0.9.2] - 2026-10-20

_tracks tag `relay-v0.9.2`_

### Changed

- Replaced about 280 explanatory comments in relay with tests, and added a shared delegation-marker fixture; behaviour is unchanged.

## [runes 0.8.8] - 2026-10-20

_tracks tag `runes-v0.8.8`_

### Changed

- Moved runes' comment claims into tests and clearer names across Clawd, minimap, teacher, config and the transcript cards; behaviour is unchanged.

### Fixed

- Fixed a flaky Clawd animation test that missed the short 100ms frame, which made the director's random pick fail intermittently.

## [dispatch 5.7.4] - 2026-10-20

_tracks tag `dispatch-v5.7.4`_

### Fixed

- Relaunching the autopilot dashboard on a different port now waits for the old daemon to actually shut down before starting the new one.

## [chronicle 0.22.5] - 2026-10-20

_tracks tag `chronicle-v0.22.5`_

### Changed

- The adr trail root is now a branded type and all bucket paths derive from one function, and Cluster.watched is renamed pulledFromWatch to describe both cases that set it.

## [guard 0.8.4] - 2026-10-19

_tracks tag `guard-v0.8.4`_

### Added

- comments-reaper writes its verdicts to files, one applier per file, so a large sweep no longer floods the main conversation with hundreds of verdict lines.
- comments-reaper splits its report into shards of 60 comment blocks and reviews them in parallel, refusing only past 480 blocks instead of 50 files; reviewers must now name a concrete replacement for every MUST KILL and read the code before judging.

## [chronicle 0.22.4] - 2026-10-19

_tracks tag `chronicle-v0.22.4`_

### Changed

- PR creation no longer asks git for the head remote on non-GitHub providers.

### Fixed

- A failed commit now keeps its message file and reports its messagePath, so the message can be recovered instead of lost.
- Temp payload files written within the same millisecond no longer collide.

## [browsers 0.1.1] - 2026-10-19

_tracks tag `browsers-v0.1.1`_

### Changed

- Trimmed comments that only narrated the code, keeping the notes on external browser constraints; behaviour is unchanged.

## [guard 0.8.3] - 2026-10-19

_tracks tag `guard-v0.8.3`_

### Added

- Run /guard:comments-reaper to review comments on demand over given paths, or over the changes since HEAD with untracked files read whole; it refuses past 50 files and writes its report to a file so only a path reaches the conversation.

### Changed

- The turn-end reviewer and the comments-reaper skill now share one reviewer prompt, so their verdicts no longer drift apart.

## [guard 0.8.2] - 2026-10-19

_tracks tag `guard-v0.8.2`_

### Added

- A one-line status now stays pinned under the prompt while the comment reviewer runs, so you no longer have to catch a brief toast, and it clears when the review finishes or after ten minutes of silence.

## [guard 0.8.1] - 2026-10-19

_tracks tag `guard-v0.8.1`_

### Fixed

- The comment reviewer no longer gives a verdict on added lines that are not comments, and can no longer hand its answer back twice, so the main agent stops receiving duplicate or false DELETE verdicts.
- Suppression and constraint tags such as `# noqa` are ignored inside quoted text, which cuts needless reviewer runs on test fixtures and comments that merely mention them.

## [guard 0.8.0] - 2026-10-19

_tracks tag `guard-v0.8.0`_

### Added

- On Claude Code, comments are now reviewed at turn end by a separate guard:comment-reviewer subagent instead of asking the author mid-edit, and the sweep also covers sed -i and heredoc edits that bypass Edit and Write.
- Added suppressions (@ts-expect-error, eslint-disable, # noqa) and constraint comments (IMPORTANT, DO NOT) are now reported at any size, with a tag-specific question and a reworded prompt that favours refactoring over excusing a workaround.
- Jev screening gained an excuse criterion so comments that justify a workaround are no longer waved through as a good why, and tagged blocks skip Jev.

## [chronicle 0.22.3] - 2026-10-19

_tracks tag `chronicle-v0.22.3`_

### Fixed

- Opening a PR from Codex no longer fails: the storykeeper now runs its scripts through bun, and a stale Mermaid themeCSS reference is gone.

## [dispatch 5.7.3] - 2026-10-19

_tracks tag `dispatch-v5.7.3`_

### Fixed

- Autopilot now enforces its cross-vendor final review: an unreachable reviewer records a failed gate and retries instead of letting an unreviewed deliverable pass, and two misleading prompt statements were corrected.

## [herdr 0.7.12] - 2026-10-19

_tracks tag `herdr-v0.7.12`_

### Changed

- The herdr skill is now the source of truth over `herdr --skill`, and the herdr-browser usage notes correctly say `open` creates its own Herdr tab.

## [monitor 8.2.0] - 2026-10-19

_tracks tag `monitor-v8.2.0`_

### Added

- Cockpit diagrams document every pele diagram type with an example, and eight series color variables keep colors in downloaded SVGs; every documented Mermaid example is now linted.

### Fixed

- Cockpit tests no longer leave scratch directories (once a full binary) in the repo when a run is killed.
- The OpenCode thoughtful command now matches the Claude version, and usage-dashboard docs point to the real OpenCode reader file.

## [dispatch 5.7.2] - 2026-10-18

_tracks tag `dispatch-v5.7.2`_

### Changed

- Autopilot now delegates to newer default models: Codex uses gpt-6.1-sol, and OpenCode uses deepseek-v4.1-flash for delegation and gpt-6-luna for review.

## [monitor 8.1.0] - 2026-10-18

_tracks tag `monitor-v8.1.0`_

### Changed

- Cockpit dashboard diagrams now render with pele instead of Mermaid, cutting the bundled renderer from 3.3MB to 677KB while keeping the same Mermaid diagram syntax; node positions may differ slightly because pele uses its own layout.

## [runes 0.8.7] - 2026-10-16

_tracks tag `runes-v0.8.7`_

### Fixed

- Clawd now animates in the Claude desktop app instead of staying on its first frame; headless runs still start no animation timer.

## [runes 0.8.6] - 2026-10-14

_tracks tag `runes-v0.8.6`_

### Added

- Unfolded fold cards now draw under a dim left rail with a ▾ marker on the title, so an opened call reads as a child of its title row.

## [runes 0.8.5] - 2026-10-10

_tracks tag `runes-v0.8.5`_

### Added

- Folded runs now show one clickable title per call, and clicking one unfolds just that call's card; the "▸ N calls" summary moves under the last call and unfolds or folds the whole run.
- AskUserQuestion titles show the question and the answers picked.
- Running calls show a braille spinner left of the tool icon, and idle calls show a dim dot so titles line up in one column.

### Changed

- fold.keep now defaults to empty, so Edit and Write calls fold too; set keep: "Edit,Write" in config.yaml to keep their diffs on screen.

### Fixed

- The fold spinner no longer lags or freezes while Claude is working, because it now animates on the drawing thread's own frame clock.

## [runes 0.8.4] - 2026-10-10

_tracks tag `runes-v0.8.4`_

### Added

- A new fold rune collapses the tool calls between two replies into one pressable summary row, keeping the transcript clean while Edit and Write calls stay visible by default.
- Running tool calls in a folded summary now shimmer, and single calls fold by default (fold.min_calls is 1), so a lone call no longer jumps from folded to a card when the turn ends.

## [runes 0.8.3] - 2026-10-07

_tracks tag `runes-v0.8.3`_

### Changed

- The English teacher's roast quip drops the "X called, it wants Y back" joke and no longer bans "close" or "nice try", and its improvement check now asks whether a native speaker would phrase the prompt differently while skipping terse shorthand such as "ur" and "pls".

## [runes 0.8.2] - 2026-10-06

_tracks tag `runes-v0.8.2`_

### Added

- The teacher bubble now gets a short haiku-written roast of your specific prompt mistake as its title, falling back to the stock title when the quip is missing or too long, and the band notice shows the quip too.

## [runes 0.8.1] - 2026-10-05

_tracks tag `runes-v0.8.1`_

### Added

- Reply bubbles now have a raw button that opens the original markdown in Quick Look, so you can select and copy text without picking up the bubble's box-drawing borders.

## [runes 0.8.0] - 2026-10-05

_tracks tag `runes-v0.8.0`_

### Added

- New teacher rune rewrites your English prompts in your own tone and shows the lesson beside a smoking Clawd and in a clickable band above the prompt, without touching the transcript or Claude's context (it stays silent without TYPESAFE_API_KEY).

## [runes 0.7.9] - 2026-10-05

_tracks tag `runes-v0.7.9`_

### Fixed

- Folded errored or interrupted Bash output now keeps its tail, so the failures and summary a failing run prints at the end stay visible; successful output still folds to its head only, and unfolded sections show in full color instead of dimmed.

## [runes 0.7.8] - 2026-10-04

_tracks tag `runes-v0.7.8`_

### Added

- Bash output that the built-in sniffer cannot recognise, such as Markdown, JSON, diffs and code from `gh pr view` or `git show`, now renders through glow when TypeSafe's Jev judges it worth rendering. It is on by default and does nothing without `TYPESAFE_API_KEY`; with a key set, the command (secrets masked) and, when the command alone does not settle it, the first 800 characters of its output are sent to TypeSafe, except for commands that print secrets, such as `env` or `cat .env`. Set `transcript.bash.jev: false` in config.yaml to turn it off.

## [runes 0.7.7] - 2026-10-04

_tracks tag `runes-v0.7.7`_

### Added

- The minimap's bar height, its gap from Clawd, and its current-position marker colour can now be set in the `minimap` section of config.yaml, with an invalid value falling back alone and showing a toast.

### Changed

- An idle session no longer starts a background process every 3 seconds for the minimap, which now re-reads the transcript only when its size or modification time changes, and retries after a failed read.

### Fixed

- The minimap now loads the new conversation after a session restarts, for example after /resume, instead of showing stale content.
- The minimap keeps drawing when the Clawd mascot is switched off.

## [runes 0.7.6] - 2026-10-04

_tracks tag `runes-v0.7.6`_

### Changed

- The minimap now streams the transcript line by line, cutting peak memory on a 35.8 MB transcript from 185 MB to 75 MB with identical output.
- Minimap bars now read upward in time, with the earliest message on the bottom row and the newest on top.

### Fixed

- The Claude desktop app no longer shows garbled glyphs and cut-off lines from runes transcript bubbles, because they now draw only in the terminal.

## [runes 0.7.5] - 2026-10-04

_tracks tag `runes-v0.7.5`_

### Added

- The minimap now draws inside Clawd's band, left of the mascot, as a 3-block-tall track ending in an arrow, and clicking the track jumps to that message.
- The minimap's separate pane and its `/runes minimap open|close|<columns>` commands are gone, so `/runes minimap on|off` is now a plain switch (default still off).

### Fixed

- The minimap shows only in the terminal, so the desktop band shows Clawd alone, and it leaves enough room for Clawd so the arrow no longer touches the mascot in herdr or Ghostty.

## [dispatch 5.7.1] - 2026-10-04

_tracks tag `dispatch-v5.7.1`_

### Added

- The Flightdeck pane's Open flightdeck button now opens the web dashboard on demand, and the launcher gains an --open flag to opt back in to opening the browser.

### Changed

- Under Claude Code the Flightdeck launcher no longer opens the browser by default, since the pane is already open; Codex and OpenCode behave as before, and the docs now say so.

## [dispatch 5.7.0] - 2026-10-04

_tracks tag `dispatch-v5.7.0`_

### Added

- Flightdeck now runs as a Claude Code pane: `/flightdeck [planDir|close]` toggles it, and it opens itself after an autopilot launch, with a toast when the terminal is too narrow to place it.
- Flightdeck shows each task as a bordered card with its in-flight agents inside, plus a crew box listing the latest scout and commit agents.
- Flightdeck shows run time and a token total in a "Total Cost" block, with a centred plan title and state chips placed directly above the task grid.

### Fixed

- Flightdeck now auto-opens when autopilot is launched with a shell variable for `--plan`, because it reads the plan path from the launcher's output.
- Autopilot parks a task as an infrastructure failure when worktree creation returns an empty path, instead of running it in the main tree and aborting the whole run.
- Flightdeck skips redundant redraws when nothing changed and keeps clipped cards pressable.

## [runes 0.7.4] - 2026-10-04

_tracks tag `runes-v0.7.4`_

### Added

- The minimap rune gains a compact inline layout, a sideways strip of fixed-width bars with an orange marker on the active row.

### Changed

- /minimap is now part of /runes: use `/runes minimap` with open, close, on or off, bare `/runes` toggles all runes, and the old status view moved to `/runes status`.

## [runes 0.7.3] - 2026-10-03

_tracks tag `runes-v0.7.3`_

### Added

- A new /minimap command opens a 24-column side pane that shows the whole session as coloured bars; press Enter or click a bar to scroll the transcript there.
- The minimap rune is switchable from config.yaml and off by default, since it opens a pane; /runes on still turns it on with the rest.

## [runes 0.7.2] - 2026-10-03

_tracks tag `runes-v0.7.2`_

### Fixed

- Other plugins that render user and assistant messages now keep working alongside runes, because the prompt and reply bubbles no longer cut off the render chain.

## [runes 0.7.1] - 2026-10-03

_tracks tag `runes-v0.7.1`_

### Added

- Pasted images can now be opened in Quick Look: the prompt bubble draws a button for each `[Image #N]`, and pressing it previews the matching image.

## [runes 0.7.0] - 2026-10-03

_tracks tag `runes-v0.7.0`_

### Added

- Skill tool calls now get their own transcript card showing the skill's args and a plain success or failed status, with a forked skill's result folded, plus an expandable SKILL.md block read only on first press and an arm_flex icon by default.
- Agent cards show the model and effort in the title, such as `sonnet/low`, so you can see how each subagent is running at a glance.
- The Write card now shows the first 12 rows of a newly created file with a "more lines" fold, instead of hiding the whole file.

## [runes 0.6.0] - 2026-10-03

_tracks tag `runes-v0.6.0`_

### Added

- Transcript now shows Read, Edit, Write and Agent cards, each with its own on/off switch under `transcript:` in config.yaml (older configs are backfilled automatically), with Read and Write-create folded by default and Edit drawing a diff.

## [runes 0.5.1] - 2026-10-03

_tracks tag `runes-v0.5.1`_

### Changed

- In config.yaml, prompt, reply, bash, peer and glow now sit under `transcript:`, next to the switch that already controls those bubbles; a 0.5.0 file (and the older top-level `enabled:` layout) is moved over automatically at session start, keeping your own values and comments.

## [runes 0.5.0] - 2026-10-03

_tracks tag `runes-v0.5.0`_

### Added

- A new bash rune redraws Bash tool calls as linked command and output cards, with hover highlighting and folding of long output, plus a matching `bash` section in config.yaml.
- Shell commands are now syntax-highlighted, and command output goes through glow only when its type (JSON, diff, single file) is recognised, so plain text is no longer turned into headings and bullets.
- A new peer rune draws subagent hand-backs as a card titled with the agent name and folds the harness's long frame behind a toggle; display only, the model still reads the full text. It is enabled by default.
- Older config.yaml files are backfilled with sections for runes added since they were written.

### Changed

- config.yaml changed format: each rune's switch now lives in its own section (`bash:\n  enabled: true`) instead of a top-level `enabled:` block. An older file is migrated automatically at session start; a comment on an old switch line does not move with it.
- New config files set only the switches and write every other field as a commented default, so a changed default reaches them instead of being frozen in.
- Clawd animation no longer redraws the whole transcript on every frame, only the band above the prompt, so idle sessions stay light.
- Transcript rendering is faster through shared wrapping helpers and per-card caching, with no change in how it looks.

### Fixed

- Bash cards are readable on light terminals: they pick a light or dark palette from the glow style setting.
- Right-side bubbles no longer show an extra column of gap before the bar, and icons are padded consistently.
- The prompt bubble's "more lines" fold now matches the Bash cards and no longer lights up every card at once.

## [runes 0.4.0] - 2026-10-03

_tracks tag `runes-v0.4.0`_

### Added

- Edit runes bubble colours, icons, sides, prompt fold height, glow style and on/off switches by hand in ~/.config/q-lab/cc-plugins/runes/config.yaml, with /runes writing switch changes back to that file and /runes reload re-reading it (bun must now be on the PATH).

### Fixed

- Folded system-reminder heads with CJK or emoji text no longer overflow the row and break the side borders, because they are now cut by display width.

## [runes 0.3.0] - 2026-10-03

_tracks tag `runes-v0.3.0`_

### Added

- New transcript rune redraws your own prompts as a rounded bubble with a blue bar and icon, with long prompts and system reminders foldable; turn it off with `/runes transcript off`.
- Claude's replies now appear as an orange bubble, with markdown rendered through glow.
- Prompt bubbles render markdown through glow, which fixes mid-word line breaks and falls back to plain wrapping when glow is unavailable.
- Both bubbles still draw without glow installed, using wrapped raw text and a one-time install hint, and one aborted glow run no longer turns glow off for the session.

### Fixed

- Transcript glow rendering now runs in a background worker, so a redraw no longer aborts it; a message's first draw shows raw text for about 30 ms.
- Glow no longer creates a literal `~` folder in your working directory, and the bubble sides are swapped so your prompt sits on the right and Claude's reply on the left.

## [chronicle 0.22.2] - 2026-10-03

_tracks tag `chronicle-v0.22.2`_

### Changed

- Commit and branch checks respond faster because two independent git lookups now run in parallel.

## [guard 0.7.3] - 2026-10-03

_tracks tag `guard-v0.7.3`_

### Changed

- Comment checks behave the same across Claude Code, Codex, and OpenCode because they now share one block-detection pipeline instead of two hand-synced copies.

## [monitor 8.0.1] - 2026-10-03

_tracks tag `monitor-v8.0.1`_

### Changed

- Tool calls do less work and concurrent requests share a single daemon spawn instead of starting duplicates.

## [runes 0.2.1] - 2026-10-03

_tracks tag `runes-v0.2.1`_

### Changed

- The mascot redraws with less per-frame work, and the runes on/off switches are loaded once at session start.

## [runes 0.2.0] - 2026-10-03

_tracks tag `runes-v0.2.0`_

### Added

- The clawd plugin is now runes, a home for switchable Claude Code UI mods, with the Clawd mascot as its first rune and `/runes on|off|status` plus `/runes clawd on|off` to turn them on or off; the choice is remembered across sessions, and a rune never switched off stays on. Uninstall the old clawd plugin when you install runes, or two mascots will draw.

## [monitor 8.0.0] - 2026-10-03

_tracks tag `monitor-v8.0.0`_

### Added

- A plain `claude` session now receives cockpit dashboard messages and the permission relay through the monitor mod, with no `--dangerously-load-development-channels` flag needed, and a dashboard answer can close the terminal permission dialog.

### Changed

- Breaking: `cockpit channel` is removed and `cockpit ensure-daemon` takes over starting or superseding the daemon; sessions started before the upgrade keep the old behaviour until they restart.
- The install flow no longer prompts for the dev flag or checks the claude channels version, and still cleans up a leftover hand-wired cockpit-channel entry.

### Fixed

- The dashboard relaunch hint no longer asks for the dev flag; it says the session is not polling and suggests `claude --resume <sessionId>`.

## [chronicle 0.22.1] - 2026-10-03

_tracks tag `chronicle-v0.22.1`_

### Changed

- The `git commit` gate regex now lives in one shared file, with a test that fails if the shell, OpenCode and mod copies drift apart; behaviour is unchanged.

## [guard 0.7.2] - 2026-10-03

_tracks tag `guard-v0.7.2`_

### Changed

- Added a tsconfig so `tsc -p packages/guard` can typecheck the guard mod; no runtime change.

## [clawd 0.1.4] - 2026-10-03

_tracks tag `clawd-v0.1.4`_

### Fixed

- Fixed six type errors in the clawd mod that surfaced under mod typechecking, with no change in behaviour.

## [chronicle 0.22.0] - 2026-10-03

_tracks tag `chronicle-v0.22.0`_

### Added

- The branch guard now runs as a Claude Code mod that fires only on `git commit`, so other Bash calls no longer pay a shell start-up cost, while the branch rules and messages stay the same.

## [dispatch 5.6.0] - 2026-10-03

_tracks tag `dispatch-v5.6.0`_

### Added

- flightplan-lint now runs as a Claude Code mod that matches the task path first, so unrelated Edit and Write calls no longer spawn a shell, and violations reach the model through the result context.

### Changed

- The Required-reading header check behind flightplan-lint now lives in lint-task.ts alone, and a test fails if the three copies of the task-path pattern drift apart.

## [guard 0.7.1] - 2026-10-03

_tracks tag `guard-v0.7.1`_

### Fixed

- comment-sweep no longer re-asks about comment blocks you moved from one file to another, including blocks moved out of a file deleted in the same turn; a reworded line is still asked.
- comment-guard no longer asks about an edit Claude Code held for review instead of writing, which could previously flag an untouched block that repeated the same text.

## [monitor 7.2.0] - 2026-10-03

_tracks tag `monitor-v7.2.0`_

### Removed

- The retired `cockpit atlas statusline` subcommand is gone, since rate limits have come from the monitor mod via `cockpit atlas measure` since 7.1.0; if you skipped 7.1.0 and still have the old statusline wiring, your statusline stays blank until your next session start, when the automatic unwrap restores your original command.

## [clawd 0.1.3] - 2026-10-03

_tracks tag `clawd-v0.1.3`_

### Fixed

- The mascot now sits at the right edge of the band above the prompt, sized to the conversation body's width so a docked pane no longer pushes it off.

## [guard 0.7.0] - 2026-10-03

_tracks tag `guard-v0.7.0`_

### Added

- On Claude Code, comment-guard now runs in-process as a mod on every Edit/Write instead of spawning bun each time, so edits are no longer slowed by a process launch.

### Changed

- When TYPESAFE_API_KEY is set and Jev withdraws every flagged block, Claude Code now shows a toast instead of a system message; Codex and OpenCode behave as before.

## [monitor 7.1.0] - 2026-10-03

_tracks tag `monitor-v7.1.0`_

### Added

- The monitor mod now feeds your rate-limit usage to the cockpit cache on every session measure, so limits stay current without a statusLine wrapper, and API-key users still get the rollup nudge.
- New `cockpit atlas measure` subcommand writes the rate-limit cache and throttle markers directly, sharing one cache format with the statusline.

### Changed

- `monitor:install` no longer wires the statusline collector into settings.json, and existing setups running the retired collector are migrated back to the command they originally forwarded to, so updating breaks nothing.

## [clawd 0.1.2] - 2026-10-02

_tracks tag `clawd-v0.1.2`_

### Fixed

- Clawd no longer replays the done animation when a subagent's turn ends, and the celebration now lasts 5 seconds instead of 60.
- Clawd stays in the working state for as long as subagents are running, even after the main turn has ended.

## [clawd 0.1.1] - 2026-10-02

_tracks tag `clawd-v0.1.1`_

### Fixed

- The clawd mascot no longer looks blurry or oversized in Kitty and Ghostty, because its sprite is now scaled with nearest-neighbour filtering before display.
- In herdr, which lacks Kitty placeholders, the mascot now renders with sharper octant glyphs drawn as coloured text instead of the old half-block fallback.

## [clawd 0.1.0] - 2026-10-02

_tracks tag `clawd-v0.1.0`_

### Added

- New clawd plugin animates Clawd, hey-clawd's pixel crab, in the band above the Claude Code prompt: it works while a turn runs, calls for attention on a permission prompt, celebrates when a turn ends, and yawns and sleeps when idle, picking from 35 clips by mood.
- Clawd renders in real pixels through kitty graphics in terminals that support Unicode placeholders, falls back to half-block characters elsewhere (such as inside herdr), and draws a crisp pixel SVG on desktop.
- Clawd works with Claude Code only (no Codex) and requires Claude Code's function hooks, which are in early access.

## [browsers 0.1.0] - 2026-10-01

_tracks tag `browsers-v0.1.0`_

### Added

- New browsers plugin with three skills that share one command surface, where each parallel agent gets its own throwaway profile, process, and port so agents never share a browser.
- Drive an isolated headless Chrome over CDP when Herdr is not running, with navigations that wait for load so clicks and key presses no longer race page loads.
- Drive the installed Firefox and Zen through Marionette, so bugs that only reproduce on Gecko can be investigated.
- Drive Safari through safaridriver; it allows one session per machine, and its live test is opt-in via SAFARI_LIVE=1 because it opens a window that steals focus.

## [dispatch 5.5.1] - 2026-10-01

_tracks tag `dispatch-v5.5.1`_

### Changed

- The flightdeck fleet stream no longer resends unchanged frames and sends each rationale once per stream, cutting a steady frame from about 398KB to 96KB and stopping the browser memory creep.

## [herdr 0.7.11] - 2026-10-01

_tracks tag `herdr-v0.7.11`_

### Changed

- Refreshed the herdr references for herdr 0.9.3, covering the removal of pane.graphics.*, the events_lost resync via session.snapshot, new config keys, TERM_PROGRAM=herdr in new panes, and the machine status/reconnect subcommands.

## [monitor 7.0.0] - 2026-10-01

_tracks tag `monitor-v7.0.0`_

### Added

- The usage dashboard (token atlas) now runs inside the cockpit Rust binary as `cockpit atlas serve|stats|live|rollup-update|statusline|push-usage`, keeping port 5938, the same SPA, and the same rollup.db schema v3; serving RSS drops from about 600 MB to 77.8 MB on a real home.
- rollup.db is backed up once to `<db>.pre-rust.bak` before the Rust engine first writes it, so history stays recoverable.
- The statusline command migrates automatically at session start from `bun …/statusline-collector.ts` to `…/cockpit atlas statusline`, keeping any wrapper command you put around it, and the drift watch reports a leftover old-form collector.

### Removed

- The Bun/TypeScript atlas scripts under usage-dashboard are deleted; the Rust binary is now the only engine.

### Fixed

- Migrating the statusline no longer strips quotes from your own wrapper command, so commands like `hud statusline 'bun …collector.ts'` keep working, and quoted paths and absolute `bun` paths are now recognised.
- Live sessions pass unknown session-file fields through unchanged, and the statusline inner command no longer inherits `TOKEN_ATLAS_STATUSLINE_COMMAND`, after a final review pass over the Rust atlas.

## [monitor 6.0.1] - 2026-10-01

_tracks tag `monitor-v6.0.1`_

### Fixed

- The cockpit binary download now resumes after an interruption and the hook's background fetch gets 10 minutes instead of 30 seconds, so on a slow GitHub link hooks and the channel no longer stay silently off after updating to 6.0.0; the first session after updating may still start without the channel, and a later session picks up the finished binary.

## [monitor 6.0.0] - 2026-09-30

_tracks tag `monitor-v6.0.0`_

### Added

- Every cockpit process (daemon, per-session channel MCP server, CLI, and hooks) is now a single Rust binary, cutting idle memory from about 55 MB to 8.8 MiB for the channel and from about 86 MB to 11.7 MiB for the server.
- A POSIX sh shim (skills/cockpit/bin/cockpit) fetches the prebuilt binary on darwin-arm64, darwin-x64, linux-x64, and linux-arm64; set COCKPIT_BIN to use a local build instead.
- The Claude and Codex manifests, the OpenCode plugin, and the setup check now launch the cockpit through the shim, and setup pre-approves it in permissions.allow. A newer channel still supersedes an older running daemon, so existing sessions share the new one.

### Changed

- The cockpit binary cache now lives under q-lab/cockpit-bin, outside the cockpit home, so a legacy ~/.cockpit still migrates.

### Removed

- The TypeScript cockpit is deleted; the Rust binary replaces it, and the docs now point at it. usage-dashboard is unchanged and stays on Bun.

### Fixed

- Dashboard messages and permission relay no longer silently fail to reach a session: the channel refuses MCP server/discover so Claude Code falls back to protocol 2025-11-25, which keeps channel notifications working after Claude Code drops them on 2026-07-28.
- Usage stats now count sessions per provider activity shape correctly and typecheck cleanly.

## [dispatch 5.5.0] - 2026-09-30

_tracks tag `dispatch-v5.5.0`_

### Added

- Autopilot parks a task at once when the dev or verifier reports a plan defect, instead of burning retry attempts on it.
- The land step now runs on opus and resolves rebase conflicts itself, parking unresolvable ones as infrastructure; touching <planDir>/.flightlog/drain stops new dispatch while in-flight tasks finish and land.
- resume-point suggests restarting from dev after a land that ended in a conflict, and the fleet view recognises the land role.
- Task lint flags pgrep -f patterns that are not anchored to something the task controls, so a gate can no longer match live Claude sessions and become impossible to pass.
- worktree gains a reset command that restores a recorded rebase, so a land retry starts clean rather than on top of a half-finished conflict resolution.

### Changed

- Autopilot worktree calls run on haiku.

## [chronicle 0.21.1] - 2026-09-30

_tracks tag `chronicle-v0.21.1`_

### Removed

- Code comments now point at the Rust cockpit sources that replaced the deleted TypeScript scripts.

## [relay 0.9.1] - 2026-09-30

_tracks tag `relay-v0.9.1`_

### Added

- Headless codex-run and opencode-run now follow your relay config (--model, then CODEX_MODEL/OPENCODE_MODEL, then models.<backend>.<mode>), so headless and live runs pick the same model; editing the config between waves can change the model mid-flight.

### Removed

- Code comments now point at the Rust cockpit sources that replaced the deleted TypeScript scripts.

## [dispatch 5.4.0] - 2026-09-30

_tracks tag `dispatch-v5.4.0`_

### Added

- Headless codex-run and opencode-run now follow your relay config for model choice, so a flight picks the same model headless as it does in a live pane; note the model can change mid-flight if you edit relay config between waves.

### Changed

- Autopilot's codex model question now defaults to "Relay config", showing the resolved model in the label, so you no longer have to pick one by hand.

## [chronicle 0.21.0] - 2026-09-30

_tracks tag `chronicle-v0.21.0`_

### Added

- Commit `exclude` now accepts a directory (an entry ending in `/`), expanded at apply time to every changed path under it, so exclude lists no longer go stale and get refused as `missing` when files change between planning and apply.

## [monitor 5.2.4] - 2026-09-30

_tracks tag `monitor-v5.2.4`_

### Changed

- Cockpit prompts (pilot, scribe, thoughtful) and the monitor install prompt were audited for stale facts, cutting about 14% of the words, listing every scribe spawn path, and giving /thoughtful a concrete find-session command.

### Fixed

- The usage-dashboard prompt no longer contradicts monitor:install: statusline wiring goes through install, the misleading "restart Claude Code" advice is gone, and the plugin root resolves from the base-directory banner.

## [dispatch 5.3.9] - 2026-09-30

_tracks tag `dispatch-v5.3.9`_

### Changed

- Corrected the autopilot, flightplan, hop, preflight, waypoints, and deckplan prompts where they contradicted the code (for example, a bare waypoints `advance` only previews and `--outcome` is what writes), so agents follow behaviour that actually exists.
- Trimmed stale model names, misleading examples, and repeated rules from dispatch prompts, so each skill loads with fewer tokens and hop no longer pins outdated model or relay versions.

## [herdr 0.7.10] - 2026-09-30

_tracks tag `herdr-v0.7.10`_

### Changed

- Trimmed the herdr skill docs to drop notes an agent cannot act on and version-history phrasing, so the skill loads with fewer tokens.

## [chronicle 0.20.2] - 2026-09-30

_tracks tag `chronicle-v0.20.2`_

### Changed

- Chronicle prompts are cleaned of stale and contradictory guidance, and the codifier now writes Supersedes: in replacement ADR drafts so supersede runs no longer fail on non-mutual links.
- The release skill now saves its first-run interview to .chronicle/release.json, so a fresh repo no longer stalls on release.ts exiting with an error.

## [guard 0.6.2] - 2026-09-30

_tracks tag `guard-v0.6.2`_

### Fixed

- comment-sweep now asks its "answer for every line marked +" question once per sweep instead of once per file, cutting repeated noise.
- Manifest descriptions now match actual behaviour: comment-sweep is named, file-header blocks are exempt, and Jev can withdraw a block.

## [monitor 5.2.3] - 2026-09-30

_tracks tag `monitor-v5.2.3`_

### Removed

- Cockpit no longer sends to OpenCode 2.x services, and the "run opencode upgrade" notice is gone from warnings, the send button, and the TUI toast; sends use the supported 1.x TUI bridge only.

## [dispatch 5.3.8] - 2026-09-30

_tracks tag `dispatch-v5.3.8`_

### Changed

- The flightplan linter now rejects Final review gates that run `git status` (which misses earlier waves' already-committed edits) and asks for `git diff --name-only <baseRef>` instead.
- The linter also flags Final review gate items that cite "the report" without naming its file path in backticks, so verifiers know where to look.

## [relay 0.9.0] - 2026-09-30

_tracks tag `relay-v0.9.0`_

### Added

- Relay ships a versioned suggested opencode model config, with `config check` to see whether yours is current, outdated, or malformed, and `config apply --merge|--overwrite` to keep your picks or take the suggestions.
- Failed opencode and claude runs now report the real cause, such as an unrecognized model, instead of an empty or bare error code.

### Changed

- The suggested opencode delegate and review models are refreshed to current ids.
- Relay's skill text is trimmed and now documents model precedence and how failures surface, so the agent loads fewer tokens each run.

### Fixed

- `/relay:opencode delegate` no longer fails out of the box: relay stops pinning an opencode model that upstream had removed, and uses your flag, then your config, then the CLI default.
- Relay now targets opencode 1.x only, restoring live-mode model selection and warning 2.x users to downgrade.
- Merging the suggested config now replaces models that were withdrawn upstream while keeping the ones you changed, and the config check runs only for the opencode backend.

## [dispatch 5.3.7] - 2026-09-29

_tracks tag `dispatch-v5.3.7`_

### Fixed

- Autopilot legs in nested plan directories can now read their task inputs (such as design mockups and assets) inside their worktree, because the plan directory is linked in from the main tree instead of being dropped.

## [dispatch 5.3.6] - 2026-09-29

_tracks tag `dispatch-v5.3.6`_

### Fixed

- Autopilot now runs plans that live deeper than `docs/<slug>/`, such as a waypoints leg, instead of aborting every land with a false main-tree leak report.

## [monitor 5.2.2] - 2026-09-29

_tracks tag `monitor-v5.2.2`_

### Fixed

- The cockpit session list no longer shows ended sessions that never wrote a log, which used to linger for up to 14 days as rows with an empty trail.

## [chronicle 0.20.1] - 2026-09-29

_tracks tag `chronicle-v0.20.1`_

### Fixed

- ADR triage source no longer looks like a binary file to git and grep, so diffs and searches stop silently skipping it.

## [guard 0.6.1] - 2026-09-29

_tracks tag `guard-v0.6.1`_

### Added

- Comment hooks now show a visible note with the count and time whenever Jev withdraws a flagged comment block, instead of dropping it silently.

## [chronicle 0.20.0] - 2026-09-29

_tracks tag `chronicle-v0.20.0`_

### Added

- ADR triage now pre-screens clusters with Jev and skips those it is highly confident are not worth judging, so fewer clusters reach the sonnet judge; watched clusters and --evidence runs are never screened.

### Fixed

- Fixed pre-existing type errors in the adr scripts so the typecheck is cleaner, with no change in behaviour.

## [guard 0.6.0] - 2026-09-29

_tracks tag `guard-v0.6.0`_

### Added

- Comment reports are now screened through Jev first, so blocks that clearly explain why are no longer sent back to the model, saving an extra turn; this only runs with TYPESAFE_API_KEY and any failure keeps the original behaviour.

## [monitor 5.2.1] - 2026-09-29

_tracks tag `monitor-v5.2.1`_

### Added

- On Claude Code with `claude` on PATH, the Stop hook now launches the decision-log scribe as a detached headless fork, so it no longer wakes the main agent; in a live run it took 3 turns and 20.6 s (397k cache-read tokens), against a 14-day median of 34.7 s, 10 turns and 1.48M cache-read tokens for in-session forks. The trade-off is that every Stop passing the signature and 8-minute gate now spends one headless run, and Codex, OpenCode and setups without `claude` keep the reminder.

### Fixed

- The SessionStart guidance no longer tells the agent to spawn a scribe fork when the Stop hook already launches one, so decisions are not recorded twice.

## [chronicle 0.19.1] - 2026-09-29

_tracks tag `chronicle-v0.19.1`_

### Added

- The adr skill now applies gate 2 verdicts through a new adr-commit engine, so drafts are no longer retyped by the main agent and partial, unknown, or duplicate verdict sets are refused.

### Changed

- The adr flow is shorter: the main agent now spawns the codifier and barrowkeeper directly, the codifier writes the gate 2 payload itself, and the lorekeeper agent is retired.

### Removed

- Chronicle no longer installs a spawn-depth setting or its SessionStart hook, because no chronicle agent spawns a child anymore; a value written earlier is harmless and left alone.

## [chronicle 0.19.0] - 2026-09-29

_tracks tag `chronicle-v0.19.0`_

### Added

- The PR creator now reads its material and body text from files and refuses to open a PR with a not-pushed result when the exact branch is not on a remote, so an unpushed branch prompts you instead of failing mid-creation.

### Changed

- PR creation is faster and simpler: the skald and messenger agents are retired in favour of a single storykeeper that writes the PR body once and creates the PR, and the first live run took 38s against a 187s median for the old three-agent flow.

### Fixed

- The TypeSafe grouping line now always appears, showing either Jev's time or the reason it was skipped, including for fewer than 2 or more than 20 files and in simple mode.
- The storykeeper no longer runs the PR creator before the body file exists, which could make the creator read a missing file.

## [chronicle 0.18.2] - 2026-09-29

_tracks tag `chronicle-v0.18.2`_

### Fixed

- The release changelog writer now knows its entries file must be an array with one entry per release, so it no longer has to guess the shape, including when there is only one release.

## [chronicle 0.18.1] - 2026-09-29

_tracks tag `chronicle-v0.18.1`_

### Added

- Release now asks TypeSafe's Jev to suggest a changelog section for commits whose type cannot decide it, and prints a `[TypeSafe classify ...]` line with the round-trip time; without a key nothing changes.
- Commit's grouping plan now carries mandatory rules derived from paths, such as keeping a test with its implementation and a lock file with its manifest.
- Commit now reports every TypeSafe grouping outcome: the round-trip time on success, the wait and reason on failure, and a hint when no API key is set.

### Changed

- The release agent treats a Jev-suggested section as a hint it can overrule, and the release skill relays the TypeSafe classify line to you.
- The commit agent understands the new digest rules and final splits, and the commit skill relays every TypeSafe grouping line.

### Fixed

- Release now errors when a tag is drafted twice or a git range is invalid, instead of skipping coverage checks or passing an empty changelog.
- When a file is excluded from a commit, its must-share partner is now committed alone rather than leaving no valid plan.
- Commit plans no longer require a fallback simple message for final splits of more than five files, which never used it.

## [chronicle 0.18.0] - 2026-09-29

_tracks tag `chronicle-v0.18.0`_

### Added

- Commit digests can now include grouping suggestions from TypeSafe's Jev model when TYPESAFE_API_KEY is set, and the commit flow is unchanged when the key is unset or the call fails.
- Release changelogs are now built from a complete commit list, so a release can no longer silently miss a commit and existing changelog headings can never be renamed.

### Changed

- A configured TYPESAFE_API_KEY that fails is now reported in the commit result instead of being skipped silently.
- The Codex and OpenCode versions of lawspeaker now follow the same commit rules as the Claude one, including suggested groups, --simple, and the skip notice.

## [dispatch 5.3.5] - 2026-09-29

_tracks tag `dispatch-v5.3.5`_

### Fixed

- Autopilot no longer stops mid-setup to ask whether it may commit between waves. A PLAN.md line such as "user commits after the run" was being read as conflicting with wave commits, but it only binds task agents, which never commit. Autopilot now keeps each wave as one revertable checkpoint, and the pre-flight brief says so up front. You can squash after `CFG.baseRef` if you want a single commit.

## [monitor 5.2.0] - 2026-09-29

_tracks tag `monitor-v5.2.0`_

### Added

- Cockpit sends to OpenCode 2.x now land. Prompts go through the background service's session prompt endpoint, discovered via its service file and authenticated with Basic auth.
- When only the legacy 1.x TUI bridge is available, cockpit still sends through it and shows an `opencode upgrade` notice in warnings, the send button title, and a TUI toast.

### Fixed

- Cockpit sends to OpenCode 2.x previously never arrived because the 1.x TUI bridge no longer exists there.
- A service URL is paired only with its own password, and 401/403 responses are reported instead of falling back, so one service's password is never sent to another.

### Changed

- Reworded the cockpit scribe references to state current rules and tone down emphasis.

## [chronicle 0.17.4] - 2026-09-29

_tracks tag `chronicle-v0.17.4`_

### Changed

- Reworded chronicle and OpenCode agent prompts as current rules with less stacked emphasis, and re-synced the Claude, Codex and OpenCode versions of lorekeeper and skald.
- The Codex skald agent now follows the same Mermaid diagram rule as the Claude skald.
- The OpenCode spawn note now covers any form of the fork-subagent instruction.

## [dispatch 5.3.4] - 2026-09-29

_tracks tag `dispatch-v5.3.4`_

### Changed

- Reworded dispatch skill and reference prompts as current rules. Autopilot's OpenCode reference now lists the SKILL.md sections that do not apply under OpenCode.
- Removed a false comment in `opencode-run.ts` claiming its defaults match relay's.

## [herdr 0.7.9] - 2026-09-29

_tracks tag `herdr-v0.7.9`_

### Changed

- Reworded the herdr references as current rules with less stacked emphasis.

## [relay 0.8.3] - 2026-09-29

_tracks tag `relay-v0.8.3`_

### Changed

- Softened the result-file contract wording ("FULL" is now lower-case); the test matches.

## [chronicle 0.17.3] - 2026-09-29

_tracks tag `chronicle-v0.17.3`_

### Fixed

- The Codex storykeeper agent no longer defaults to draft PRs, matching the Claude version.
- The OpenCode lorekeeper agent no longer tries to spawn prefixed agent names that do not exist there, and its wording is tightened.

### Changed

- Corrected stale facts in chronicle prompts: wrong step numbers, nonexistent agent names and a wrong SessionStart matcher. Release wording now follows the terminal-default asking rule.

## [dispatch 5.3.3] - 2026-09-29

_tracks tag `dispatch-v5.3.3`_

### Changed

- Autopilot's cheap roles (external review, scout, markDone, park) now default to sonnet/low instead of haiku. The fixer prompt no longer hard-codes "on Opus", since a task's Models header can override the fix model. The SKILL.md model table and orchestrator docs match.
- Fixed stale facts in dispatch docs: a commit instruction that contradicted autopilot's no-commit rule, removed flags and wrong step numbers.
- The flightplan example hand-off note now points at `/autopilot <slug>` and says autopilot derives the first ready task from the tree.
- Comments no longer call the dev-codex driver a Haiku agent (no behaviour change).

## [herdr 0.7.8] - 2026-09-29

_tracks tag `herdr-v0.7.8`_

### Changed

- Herdr docs now say `tell` defers to `ask`, since pane reads cannot prove a job completed.

## [monitor 5.1.1] - 2026-09-29

_tracks tag `monitor-v5.1.1`_

### Fixed

- Codex sessions now receive the decision-log instructions in Codex's own shape (with `--provider codex`) instead of the Claude-only fork Agent format.
- The Stop nudge no longer re-appends the silence rule on every fire, and pressure language was removed from the thoughtful and scribe prompts. Claude output is unchanged.

### Changed

- Removed a cockpit doc claim that contradicted the terminal-as-default asking rule, keeping the real reason: an unlogged ask leaves a gap in the decision trail.
- Corrected renamed functions and outdated pricing and step references in monitor docs.

## [relay 0.8.2] - 2026-09-29

_tracks tag `relay-v0.8.2`_

### Fixed

- The relay prompt now states the file scope as a requirement rather than "if possible, stay within", which some models read as permission to leave scope.

### Changed

- Corrected outdated references in relay docs.

## [relay 0.8.1] - 2026-09-29

_tracks tag `relay-v0.8.1`_

### Fixed

- Codex image prompts no longer name `gpt-image-2`. Codex routes image requests to its own built-in imagegen skill, so naming a model was unnecessary and could steer it wrong.

## [dispatch 5.3.2] - 2026-09-29

_tracks tag `dispatch-v5.3.2`_

### Changed

- Clarified when waypoint mode's leg planning asks about an impeccable visual-design pass and when it runs it, closing a gap where the timing depended on how the reviewing model read an earlier reference to another step. The design phase always runs right after the leg's directory is scaffolded, never before, avoiding a directory-already-exists error.

## [dispatch 5.3.1] - 2026-09-29

_tracks tag `dispatch-v5.3.1`_

### Added

- `hop` gained an optional visual-design step, mirroring flightplan's: when the work touches UI, the interview now asks whether to run an impeccable design pass before execution, recommended for a new screen or layout change and skippable for a small tweak.

## [relay 0.8.0] - 2026-09-28

_tracks tag `relay-v0.8.0`_

### Fixed

- Headless Codex delegate and review calls now actually honor a chosen model. Previously `--model` was silently dropped outside live mode, so a request for a specific model quietly ran on the default one instead.

## [dispatch 5.3.0] - 2026-09-28

_tracks tag `dispatch-v5.3.0`_

### Changed

- `hop`'s review step now asks which harness (Claude, Codex, or OpenCode) and which model should perform the review, instead of always reviewing with Claude's opus at high effort. Picking a Codex model requires relay 0.8.0 or later.

## [monitor 5.1.0] - 2026-09-28

_tracks tag `monitor-v5.1.0`_

### Fixed

- `/monitor:install` no longer churns `settings.json` on every plugin update: the statusline collector path now wires from the version-less marketplace clone instead of a version-pinned cache path, so a wired path stays valid across updates instead of going stale.

### Changed

- Session-start migration no longer re-points or reports the statusline collector path — it now only cleans up a stale cockpit-channel entry.

## [dispatch 5.2.3] - 2026-09-27

_tracks tag `dispatch-v5.2.3`_

### Fixed

- Fixed autopilot's orchestrator failing to load on large plans: handing the ~1,500-line orchestrator script inline could get garbled in transcription. It's now baked to a file inside the plan's working directory before autopilot runs it, which also lets the script carry its explanatory comments without any transcription cost.

## [chronicle 0.17.2] - 2026-09-27

_tracks tag `chronicle-v0.17.2`_

### Changed

- Chronicle's scratch files (commit-message temp files and other transient state) now live under `/tmp/q-lab/chronicle` instead of `/tmp/chronicle`, avoiding collisions with any other tool using that shared root.

## [dispatch 5.2.2] - 2026-09-27

_tracks tag `dispatch-v5.2.2`_

### Fixed

- Fixed a bug where autopilot's judge could pick up a stale rationale or score file left over from a previous run on the same plan, because those scratch files used a predictable, reused path. Judge notes, the external driver's instructions, and cross-vendor review files now each get a freshly created, unique temp directory, so a rerun of the same plan can no longer collide with leftovers from an earlier run.

### Changed

- Autopilot and flightplan scratch now lives under `/tmp/q-lab/dispatch/<skill>/<project>/<slug>/` instead of loose `/tmp/rationale-*`, `/tmp/scores-*`, and `/tmp/flightplan-*` paths.

## [guard 0.5.2] - 2026-09-27

_tracks tag `guard-v0.5.2`_

### Changed

- Guard's state directory now lives under `/tmp/q-lab/guard` instead of `$TMPDIR/q-lab-guard`, matching the shared repo-wide scratch convention.

## [herdr 0.7.7] - 2026-09-27

_tracks tag `herdr-v0.7.7`_

### Changed

- Herdr's `ask` scratch directory now lives under `/tmp/q-lab/herdr/ask` instead of `$TMPDIR/herd-ask`, matching the shared repo-wide scratch convention.

## [relay 0.7.2] - 2026-09-27

_tracks tag `relay-v0.7.2`_

### Changed

- Relay's scratch root now lives under `/tmp/q-lab/relay/relay` instead of `/tmp/relay`, so a different tool sharing that name can no longer collide with relay's temp files.

## [chronicle 0.17.1] - 2026-09-27

_tracks tag `chronicle-v0.17.1`_

### Added

- `chronicle:commit` now accepts an opt-in `exclude` list, so pre-existing modified files unrelated to the current work can be left out of a run instead of forcing you to stash or commit them anyway. Excluded paths are reported separately as `excluded` (not lumped in with `leftover`), and every run that excludes files warns that HEAD may not build if the committed code depends on one of them. Exclude is refused while a merge or cherry-pick is in progress, since that would risk smuggling a staged excluded file into the merge commit.

### Changed

- Raised the Lawspeaker agent's turn budget from 12 to 20 (Claude Code `maxTurns` and OpenCode `steps`) after a real run hit the old cap while hunting for an exclude option that didn't exist yet.

## [chronicle 0.17.0] - 2026-09-26

_tracks tag `chronicle-v0.17.0`_

### Changed

- `chronicle:pr` now opens pull requests ready for review by default instead of as a draft, so reviewers are notified and CI starts immediately. Pass `draft:true` when you actually want a draft.

## [dispatch 5.2.1] - 2026-09-26

_tracks tag `dispatch-v5.2.1`_

### Fixed

- Autopilot's external-CLI driver (`devExternal`) moves from a cheap, no-effort model to opus at low effort. It doesn't write code itself, but it turns a task file into the instruction file that codex or opencode implement from — a judgment call, not a translation — and the Haiku driver had been caught paraphrasing a critical rule out of the instructions it produced. The review-relay driver is unaffected.

## [dispatch 5.2.0] - 2026-09-26

_tracks tag `dispatch-v5.2.0`_

### Changed

- Retuned autopilot's default model/effort split per Terminal-Bench 3.0 data showing effort buys verification and edge-case hunting, not a fix for a wrong approach: implementation dev rungs now default to opus/low instead of opus/medium, with a fixed opus/high last Claude dev rung (`MODEL.devLast`) so the final pass doesn't quietly lose rigor now that earlier rungs run cheaper — a task's own `Models` `dev=` header still raises one step above that rung. Final review's quality lenses (reuse, leanness, efficiency) now run at high effort, including when `reviewLensModel` is `fable`, while the final review fixer drops from opus/high to opus/medium since the lenses now do the hunting and the fixer just applies it.
- flightplan Step 7's Opus review pass now runs through `/relay:claude-cli review --model opus --effort high` instead of an Agent spawn, since Agent has no effort parameter. This requires relay 0.7.1 or newer.
- Rewrote the per-task `Models` header guidance to pick effort by where a task would fail rather than how hard it looks: dense hidden edge cases (sanitizers, parsers, concurrency, numerical code, storage migrations, brownfield fixes, behaviour-preserving refactors) now call for `dev=opus/high`, while an ambiguous approach should be resolved by pinning the intended reading in the task's notes or acceptance criteria instead of raising effort, since higher effort was measured to make a wrong reading worse.

### Added

- hop gains an optional Step 6: a high-effort relay review of `git diff <base>` against the plan, run once the user has confirmed the direction is right. Step 5 now records the base commit up front so this diff is available even when work was committed in stages.

## [relay 0.7.1] - 2026-09-26

_tracks tag `relay-v0.7.1`_

### Added

- New `--effort <low|medium|high|xhigh|max>` flag, passed through to the claude backend on both its headless and live-pane paths. The codex and opencode backends reject it with an explicit error instead of silently dropping it.

### Fixed

- The claude backend's headless invocation now passes `--model`. Previously only the live-pane path did, so a headless call requesting a specific model silently ran on the CLI's default instead.

## [dispatch 5.1.1] - 2026-09-26

_tracks tag `dispatch-v5.1.1`_

### Changed

- Flightplan's design phase grounds each mock in the project's real UI (a screenshot, its real colours and assets) and loads impeccable's `craft-floor.md` before drawing. Every page is rendered in a browser and its screenshot inspected before you see it, and again after each revision.
- The impeccable engine is pre-warmed with one run at the maximum Bash timeout before the skill starts, so a slow first download can finish. If it still fails, the phase follows impeccable's "Launcher unavailable" path instead of retrying in a loop.
- The design phase passes the interview summary into `shape`, so it confirms purpose, users, and states instead of asking them again.
- The design phase is code-led. Images come from `relay:codex image` first, then impeccable's `generate-image` API once you agree to its cost, and otherwise the card is drawn in HTML alone.
- When impeccable's decision page already picked the direction, `options.html` compares only layout structures within it, so you never pick a direction twice.
- Design edits are reconciled back into `PLAN.md`, and adding tasks asks first.
- The fork revert step diffs a `git status --short -uall` snapshot taken before the spawn, so new files inside untracked directories are caught too.
- `_context/design.md` must hold every value the mock uses. The plan reviewer reads Markdown only, so the human side-by-side check is the only guard against drift between the mock and `design.md`.

## [dispatch 5.1.0] - 2026-09-26

_tracks tag `dispatch-v5.1.0`_

### Added

- Flightplan's interview can now offer an optional visual-design phase, powered by impeccable, when the plan touches UI and impeccable is available. It's asked as part of Step 3, right alongside the other planning questions.
- When enabled, the design phase runs after scaffolding and before the plan and context files are written, producing an approved `mock.html` that `_context/design.md` is derived from (in impeccable's DESIGN.md format, with layout and component states spelled out).
- Every UI task lists `_context/design.md` as required reading, and the task that first makes the UI visible carries a human side-by-side check against `mock.html`.

### Changed

- Fork-join revert no longer deletes `PRODUCT.md` or `.impeccable/`, since impeccable writes those outside `docs/<slug>/` and an undo shouldn't touch them.

## [dispatch 5.0.0] - 2026-09-25

_tracks tag `dispatch-v5.0.0`_

### Added

- Autopilot now runs each non-final task in its own git worktree, so parallel tasks no longer share a working tree and can no longer step on each other's uncommitted edits. `worktree.ts` creates, lands, rebases, unlands, fingerprints, and removes these worktrees automatically as a wave progresses, and sweeps stale ones left behind by an interrupted run.
- When the main tree changed after a task's worktree was created, autopilot re-runs that task's Verification in the main tree right after landing it ("reverify"). A reverify failure unlands the change, rebases the worktree, and retries with dev instead of letting a stale pass stand.
- A task file can now declare a `> **Models**:` header to override which model and effort level run its dev, verify, judge, or fix step, on top of the plugin's own defaults (dev: Opus/medium, verify: Opus/low, and so on for every other role).

### Changed

- Landing a task's worktree into the main tree is now serialized under a lock. A land conflict rebases the worktree onto the current main tree and retries (counted as one attempt) instead of failing the task outright.
- A run now halts as an infrastructure failure when the main tree changes outside a land (an agent writing through a main-tree path instead of its worktree). It lists the changed paths and reverts nothing.
- The old shared-tree sibling-interference machinery (`SUSPECTED SIBLING INTERFERENCE` deferral and requalification) is gone now that per-task worktrees make that kind of cross-task interference impossible. OpenCode's hand-driven loop still runs on a shared tree and is unaffected.
- Serializing on "max parallel" now only applies to external live resources shared across tasks (a shared dev server, for example); tasks isolated in their own worktrees no longer need to queue behind it.

### Fixed

- Autopilot's live dev delegate command silently dropped the model flag, so a dev model chosen at the flight brief was ignored in favor of the relay engine's own config default. It now passes the model through, matching the headless and live-review delegate paths.

## [dispatch 4.3.2] - 2026-09-19

_tracks tag `dispatch-v4.3.2`_

### Fixed

- Autopilot no longer dies in a wave with `"maxParallel" is not null or a positive integer (got undefined)` when its Haiku scout drops the trailing `maxParallel` field while transcribing `next-ready.ts`'s summary. The scout now returns `maxParallel` as its own structured field, and the orchestrator reads the cap from it. A missing structured value, or one that contradicts stdout, still escalates as a scout failure rather than being read as "no cap".

## [guard 0.5.1] - 2026-09-18

_tracks tag `guard-v0.5.1`_

### Fixed

- comment-sweep's Stop-hook report was labeled identically to comment-guard's own, so a user couldn't tell which hook had flagged a comment block. Sweep reports now carry their own "🧹 comment-sweep" label, distinct from comment-guard's "💬 comment-guard".

## [guard 0.5.0] - 2026-09-18

_tracks tag `guard-v0.5.0`_

### Added

- A new turn-level comment-sweep hook now catches comment blocks written through `Bash` (`sed -i`, heredocs, codegen) — previously only `Edit`/`Write` calls were checked, so a comment slipped in through a shell command went unreviewed. The sweep shares comment-guard's own rules (re-indenting isn't an addition, a 3-line threshold, the file header is exempt) and tracks what's already been asked so a block edited then swept isn't asked twice. A turn touching more than 20 guarded files is skipped, since that pattern is a checkout, pull, or formatter rather than authored comments.

## [dispatch 4.3.1] - 2026-09-18

_tracks tag `dispatch-v4.3.1`_

### Added

- A new `flightlog.ts progress` command derives where a parked autopilot task should resume from — the step, the attempt, and the evidence behind that choice — instead of requiring a hand count of attempts from the raw JSONL trail. Autopilot's single-task resume and escalation-resume flows now both use it. It never proposes resuming at the judge step, since skipping the gate is a human sign-off no trail can substitute for.

## [dispatch 4.3.0] - 2026-09-18

_tracks tag `dispatch-v4.3.0`_

### Added

- A flightplan gate item can now be tagged `- [ ] (human) ...` to declare that no command can check it. Autopilot's verifier skips a tagged item instead of failing the task for it, and reports it as still owed once the run ends — so a correct task with one real-person check (a pointer sweep, a toggle click) no longer burns every attempt and parks the whole tree. A new `human-gate` lint rule rejects a gate section where every item is tagged, so a binary gate always keeps at least one machine-checkable item.
- `/autopilot <slug> --task <ref> --from dev|verify|judge` re-enters a single parked task's pipeline at a named step, skipping the scout and the wave loop over the rest of the tree. A `judge` re-entry requires `--attest <file>` naming which gate items a person actually performed, quoted verbatim from the task file — a free-text evidence string is rejected, since once any wording can stand in for the gate, no later reader can tell an honest attestation from a convenient one.

### Fixed

- A resumed task's attempt counting now keys off the ladder's actual last attempt instead of its cap, so a resumed run's retry loop executes instead of silently reading as "tried again, still failed," and a resumed Claude ladder no longer skips straight to Opus and triples cost.

## [dispatch 4.2.1] - 2026-09-18

_tracks tag `dispatch-v4.2.1`_

### Fixed

- Autopilot's no-ask rule for external engines (codex, and the cross-vendor review lens) now actually reaches every run. It previously traveled through a paraphrasing instruction-writer, which could drop or reword it away. The live path now passes it as relay's own `--no-ask` flag instead of asking a driver to relay it in its own words, and the headless path prepends a fixed, unconditional contract to every codex and opencode spawn.

## [relay 0.7.0] - 2026-09-18

_tracks tag `relay-v0.7.0`_

### Added

- New `--no-ask` flag for live delegates appends an unattended contract to the prompt, so a delegate can't stall a run waiting on a question nobody is there to answer. It's off by default, since a human watching a live pane may want to field a real question.

## [dispatch 4.2.0] - 2026-09-18

_tracks tag `dispatch-v4.2.0`_

### Added

- `codex-run.ts` now accepts a pinnable, per-mode model: a `--model` flag or `CODEX_MODEL` env var overrides the default, and delegate and review runs get different defaults out of the box (the cheap model writes, the strong one reviews). Previously every codex delegate and review silently ran on whatever `~/.codex/config.toml` happened to say.

### Changed

- Autopilot's ask flow now asks about the codex model choice too, mirroring the existing opencode model question, and only when a role actually resolves to codex — splitting the questions across two rounds so dependent choices are never asked blind and the four-question cap still holds.

### Fixed

- External engines delegated to by autopilot (codex, and the cross-vendor review lens) can no longer ask the user a question or wait on a reply mid-flight; a banned-tool rule now travels with their prompts, closing a gap where an engine could hang forever waiting for input that never comes in an unattended run.
- Autopilot's per-agent usage reporting no longer reads N/A starting from the second wave. Claude Code 2.1.274 splits a workflow agent's opening prompt across two turns, which made membership detection miss every agent after the first wave; detection now waits for the first assistant reply before deciding.

## [dispatch 4.1.0] - 2026-09-18

_tracks tag `dispatch-v4.1.0`_

### Added

- PLAN.md now supports a `> **Max parallel**: N | unlimited` header, so a plan whose tasks share a resource the working tree can't isolate (for example, a SwiftPM target that compiles every file together) can declare a serial cap. `next-ready`'s `--summary` output and the tree linter both read it, flag a malformed or unreadable header as a violation, and raise a `[serial-undeclared]` advisory when serial-sounding prose has no header backing it up.

### Changed

- Autopilot's wave loop now caps concurrent task pipelines at the plan's declared max parallel, scoped to the whole pipeline — dev, verify, requalify, and judge — instead of just writer windows. This fixes a race where a verifier ran build or test commands against a sibling task's tree while that sibling was still mid-edit. A parked or failed task always releases its slot, and a scout snapshot missing the cap value is now treated as a scout failure rather than silently running a serial plan unbounded.
- The autopilot pre-flight checklist, flightplan's tree-lint instructions, and the opencode manual loop now document and honor the new header, including acting on a `[serial-undeclared]` advisory before flying.

## [herdr 0.7.6] - 2026-09-17

_tracks tag `herdr-v0.7.6`_

### Fixed

- Fixed a gap in `protocol-check` where responses decoded straight into a typed struct went untracked because their type string never appeared as a literal in source. The baseline now also credits a response when it's the result of a method the client actually sends, so coverage no longer depends on incidental literal usage — herdr-workbench's tracked responses went from 8 to 17 with no code changes of its own.

## [herdr 0.7.5] - 2026-09-17

_tracks tag `herdr-v0.7.5`_

### Changed

- Updated the herdr skill's reference docs to track herdr 0.9.1: the new global `--machine` prefix, `pane split`'s calling-pane default (and its exception to the UI-focused-pane rule), the `letta` agent kind, the Claude integration's narrower SessionStart matcher, the 30s observer disconnect, and case-sensitive `session delete` are now documented. The socket API reference reflects the new `pane.link.resolve` method and `pane.focused` firing on manual selection, and config docs note that sidebar token rules accept `hide = true`.

## [guard 0.4.0] - 2026-09-12

_tracks tag `guard-v0.4.0`_

### Changed

- `comment-guard` now judges a Claude Code edit by the actual diff (`structuredPatch`) instead of the raw tool input, fixing several false positives: rewriting a whole file with `Write` no longer re-asks about every existing comment, a `replace_all` Edit that lands in several places is counted once instead of once per hit, and lines are no longer mismarked when two comments share the same text. Re-indenting code (wrapping it in an `if`/`try`/loop) no longer flags every comment inside as newly added.
- A no-op `Write` over an unchanged file no longer re-reports every comment block in it.
- A blank line inside a comment run no longer splits one authored block into two smaller pieces that each fall under the reporting threshold.
- Path matching is stricter: guarded paths match on path segments rather than a loose `/docs/` substring, `vendor`/`node_modules` and `.min.js`/`.min.css` files are excluded, and syntax lookup is case-insensitive so files like `Dockerfile.DEV` are recognized.
- OpenCode and file-creating Writes (which carry no diff) still fall back to the previous text-comparison path.

## [chronicle 0.16.3] - 2026-09-12

_tracks tag `chronicle-v0.16.3`_

### Changed

- ADR triage now runs as a deterministic script (`triage.ts`) instead of the `gleaner` and `reckoner` agents, across Claude Code, Codex, and OpenCode — clustering, batching, and merging happen in-process, and batches are fanned out to `judge` directly, cutting agent round-trips out of the curation flow.
- `judge` now screens candidates from lightweight skeletons itself, and `lorekeeper` drops its `collect` phase, matching the new triage topology.

### Removed

- The `gleaner` and `reckoner` agents are gone from all three runtimes (Claude Code, Codex, and OpenCode), replaced by `triage.ts` and `archive-stale.ts`.

### Fixed

- `archive-plan`'s CLI now refuses to run when the cwd has no `.cockpit` trail or every session comes back missing, instead of silently producing an empty "all missing" plan and exiting successfully.

## [chronicle 0.16.2] - 2026-09-10

_tracks tag `chronicle-v0.16.2`_

### Added

- New `judge` agent dispositions ADR candidate batches (promote/watch/skip) from full record content, biased toward `watch` since a wrong watch only costs a re-review while a wrong promote becomes a permanent ADR.

### Changed

- `reckoner` now only screens clusters from lightweight skeleton evidence and hands its shortlist to parallel `judge` batches for the real disposition call, instead of fetching full bodies and deciding by itself — so ADR curation scales past what one agent can read serially.

## [chronicle 0.16.1] - 2026-09-10

_tracks tag `chronicle-v0.16.1`_

### Added

- `release` now flags when a run is standing off the branch it's about to commit to, so a feature-branch run can't strand the version bump on the wrong branch while the actual work stays behind.

### Changed

- `release`'s version, branch-handling, and push-confirmation questions now surface together in one prompt instead of three separate interruptions, so an unattended run stalls once instead of three times.

## [chronicle 0.16.0] - 2026-09-10

_tracks tag `chronicle-v0.16.0`_

### Changed

- A bare `/chronicle:release` now pushes by default instead of stopping after the changelog entry — `local` stops before push, `prepare` keeps the old default of stopping at the entry, and `auto`/`auto push` remain aliases for the new default.
- Release now asks for an explicit go-ahead before it pushes, on every run — no version or component token skips this question anymore. Declining downgrades the run to stop at the tag instead.
- Release's own scripts now print a short digest (4-5 lines) instead of a wall of JSON, so a version gate no longer buries the one or two facts it needs in a ~100-line blob; the full JSON is still available with `--full`/`--json`.
- Commit's three-agent flow (an orchestrator plus two workers) collapsed into a single agent that runs the analysis and commit scripts itself, cutting the cold-start and round-trip cost of every commit; commit no longer needs a raised subagent-spawn-depth setting.

### Removed

- Skirnir, release's relay agent, is retired — release now runs its three scripts directly instead of spawning a separate agent just to shuttle their output back.

## [monitor 5.0.2] - 2026-09-10

_tracks tag `monitor-v5.0.2`_

### Changed

- Cockpit's SessionStart and Stop hooks now resolve the parent session id themselves and bake the literal id into the scribe-fork spawn instructions they print, so the agent no longer has to run a separate lookup command before forking a scribe session.
- The scribe-fork spawn prompt shrank to a single line (`Run /cockpit scribe --session <id>`), since the fork already inherits the full conversation and no longer needs the work re-described to it.
- Hook guidance now explicitly tells the agent to stay silent about the scribe flow — no announcing before a spawn, no announcing a skip, and no relaying what the fork wrote back.

## [monitor 5.0.1] - 2026-09-10

_tracks tag `monitor-v5.0.1`_

### Fixed

- Fixed a false "install source drifted" warning that appeared every session when both Claude Code and Codex had the same monitor release cached under their own separate cache roots — the two harnesses were repeatedly overwriting each other's statusline path in the shared settings file. A genuine version mismatch is still detected and reported.

## [herdr 0.7.4] - 2026-09-09

_tracks tag `herdr-v0.7.4`_

### Fixed

- Corrected the herdr CLI reference to note that neither CLI discovery surface (the `herdr pane` group listing or a subcommand's own `--help`) is complete, and that each truncates different options.
- Documented that `workspace close` refuses on a primary workspace with `workspace_group_close_required`, and that passing `--group` is the caller's decision, not an automatic fix.
- Documented the same discovery caveat for `worktree remove --trust-repository`, plus the `pane read --source detection` and `pane report-agent-session --session-start-source` options.

## [herdr 0.7.3] - 2026-09-09

_tracks tag `herdr-v0.7.3`_

### Changed

- The herdr skill's reference docs now track herdr 0.9.0 instead of 0.8.2, verified against the running 0.9.0 CLI rather than copied from release notes. Socket API reference moves from protocol 20 to 22.
- Documents the new `herdr machine *` command family for remote installations.
- Documents that `workspace close` no longer implicitly closes linked worktree workspaces: `--group` (CLI) or `close_group` (socket) is now required, and the socket call rejects with `workspace_group_close_required` without it. Also documents the new `--trust-repository` flag on every `worktree` verb.
- Documents config changes: `kitty_graphics` moved from `[experimental]` to `[terminal]` and now defaults on; `pane_borders` is now a tri-state string (`"auto"|"always"|"off"`, old booleans still map); sidebar rows may be style tables with value-based `rules`; and new `[theme.custom.light]` / `[theme.custom.dark]` layers.
- Documents socket API growth from 91 to 102 methods, the new `capabilities.endpoint_protocol_generation`, and the two-connection subscribe-then-snapshot ordering now required since `events.subscribe` no longer replays retained events.
- Removes documentation for `--no-session` and the CLI-level `detection` pane-read source, both dropped in 0.9.0 (`detection` survives only on `agent read`).

### Fixed

- Corrected a stale internal comment describing `agent prompt --wait`: it does not settle on every lifecycle state as previously noted, only on observed `working` or `blocked` activity, matching herdr 0.9.0's actual behavior. No runtime behavior changed.

## [relay 0.6.10] - 2026-09-09

_tracks tag `relay-v0.6.10`_

### Fixed

- Corrected a stale comment describing `--until`'s wait semantics: the list is a ceiling, not a floor. An agent that reaches `done` without a visible `working` phase still reports `agent_prompt_stalled`, regardless of how wide the `--until` list is. No runtime behavior changed.

## [guard 0.3.0] - 2026-09-09

_tracks tag `guard-v0.3.0`_

### Added

- `comment-guard` now covers 75+ file extensions, up from about 25 — including the C++ family, C#, PHP, Swift, Kotlin, Scala, Dart, Zig, Elixir, Perl, Haskell, Proto, the JS/TS variants (`.mjs`/`.cjs`/`.mts`/`.cts`), CSS preprocessors, Terraform/HCL, and the shell and config families.
- Extensionless build files are guarded too: `Rakefile`, `Gemfile`, `Makefile`, `Dockerfile`, `Procfile`, and friends now match by filename, with a stem fallback so `Dockerfile.dev` is caught as well. Previously a file needed an extension to be considered at all.
- The OpenCode-side prefilter regex was synced to the same expanded language list, so OpenCode users get the same coverage instead of silently missing the hook on every newly supported language.

### Changed

- Multi-line comment blocks are now counted correctly for every language that uses paired open/close markers, not just `/* */`. An HTML `<!-- ... -->` block or a Lua `--[[ ... ]]` block previously counted as a single line no matter how long it ran; both now count their full height.
- ERB's `<%# ... %>` comment is now treated as a full block, so a multi-line ERB comment no longer under-reports its size.
- `.vue`, `.svelte`, and `.astro` files now also recognize `<!-- -->` comments in their template markup — previously only script-style comments (`//`, `/* */`) were seen, so template comments were invisible to the guard.
- Plain `.css` no longer treats `//` as a comment, since that isn't valid CSS syntax. The preprocessor dialects (`.scss`, `.sass`, `.less`, `.styl`) still allow it.
- Haml/Slim's indentation-scoped comments and Python's `"""docstring"""` blocks remain known, deliberate gaps: Haml/Slim comments are still reported only by their opening line, and docstrings aren't detected at all, since `"""` can't reliably be told apart from an ordinary multi-line string.

## [guard 0.2.0] - 2026-09-08

_tracks tag `guard-v0.2.0`_

### Changed

- `comment-guard` no longer flags every added comment line — too noisy to live with. It now reports a comment only when it sits inside a block of 3 or more contiguous comment lines that this edit actually touched, and the block isn't a file header, cutting flags to the cases worth a second look.
- Detection now reads the block from the file on disk instead of the edit fragment, so a block that gets cut across the edge of an `Edit` is judged whole rather than truncated — and an unreadable file quietly reports nothing instead of showing misleading `?` line numbers.
- `/** ... */` docblocks now count at their full height. Previously only the opening `/**` line registered as a comment, so a JSDoc block was invisible to the guard no matter how long it ran. A stateful open/close scan handles the continuation lines, which is what lets them count without treating a bare `*` as a comment marker and misreading `*ptr = 0` or a wrapped multiplication.
- The reason shown to the model is now in English, matching the user-facing strings in the rest of these plugins.

## [guard 0.1.0] - 2026-09-08

_tracks tag `guard-v0.1.0`_

### Added

- New `guard` plugin, its first release. It enforces the "comment why, never what" rule automatically instead of leaving it to review: the `comment-guard` hook fires after every `Edit` or `Write`, finds the comment lines the change added, and hands each one back to the model with one question — does this say why, or does it say what? It never judges the answer itself, so it can't be gamed by rephrasing around a fixed heuristic.
- Detection is precise about what counts as "added": it diffs comment lines as a multiset, so moving an existing comment elsewhere in the file is never flagged, while rewording one is. Only line-leading comment markers trigger it, so a marker sequence sitting inside a string (like a URL) is left alone.
- Ships for both Claude Code and Codex with matching `PostToolUse` hook wiring.

## [dispatch 4.0.0] - 2026-09-08

_tracks tag `dispatch-v4.0.0`_

**Breaking:** `/preflight` no longer does what it used to. If you want the old behaviour, it's still there under a new name: `/hop`.

### Changed

- `preflight` — interview, plan, and execute now, in one conversation — is renamed to `hop`. Its behaviour is unchanged, only the name moved.
- The name `preflight` now belongs to a new, different skill: a short interview that captures what you want as `docs/<slug>/INTENT.md`, then stops. It refuses to answer "how", writes that one file, and never executes — so typing `/preflight` out of habit no longer plans or builds anything. Its SKILL.md opens with a "Route first" section that hands off by name to `hop`, `flightplan`, or `waypoints`, so the change surfaces as a redirect instead of a silent no-op.
- The tier ladder is now `preflight` → `hop` → `flightplan` → `autopilot`, with `waypoints` still sitting above `flightplan`. The `dispatch-flow.svg` diagram was redrawn for the five-card ladder.

### Added

- `flightplan`'s interview step now reads an existing `INTENT.md` first: it pre-fills whatever dimensions INTENT.md already answers and interviews only the gaps. INTENT.md stays the frozen baseline — flightplan never generates the task tree from it alone, and never edits it to match a later plan; contradictions go into PLAN.md's `## Context` section instead.
- `scaffold.ts --check` now recognizes a directory holding only an `INTENT.md` as safe to merge into (reported as `INTENT: <path>`) instead of flagging it as a collision, so running `preflight` and then `flightplan` on the same slug no longer trips the collision guard.

## [monitor 5.0.0] - 2026-09-08

_tracks tag `monitor-v5.0.0`_

### Changed

- The dashboard's `/api/stats` request dropped from 17.1s to about 550ms. It used to re-read all 12,643 Claude transcripts (2.2GB) and 1.4GB of Codex rollouts on every load; a session ledger now lives in the existing rollup database, filled by the tail-parse that already runs, so the request path only lists directories. Codex rollouts get their own summary cache.
- A cold dashboard load now transfers 996KB instead of 8,593KB, and a warm reload just 12.8KB. This comes from gzip and ETag/304 revalidation on `/api/stats` and static assets, direct CSS links instead of a 12-deep chained `@import` chain, parallel loading of dashboard partials that used to fetch one at a time, and recompressed images (3.8MB down to 184KB — two of which turned out to be PNGs wearing a `.jpg` extension).
- Tool-call counts in the rollup are now deduplicated per session instead of per file or globally, correcting both an over-count and an under-count present in 4.1.0.
- A session's project path now resolves to the earliest-timestamped working directory, so sessions that `cd`'d into a subdirectory now display the repo root.

**Breaking:** the rollup database migrates from schema v2 to v3 on first run of this version (a one-time ~16-22s pass; the old file is backed up to `<db>.v2.bak` first) and does not support downgrade. Opening a v3 rollup with an older monitor build now refuses with `Unsupported rollup schema version` instead of risking corruption — running old and new monitor builds against the same rollup database is not supported.

## [monitor 4.1.0] - 2026-09-08

_tracks tag `monitor-v4.1.0`_

### Changed

- `rollup-update.ts --rebuild` no longer wipes your usage rollup. The rollup is the only surviving record of token history once Claude Code deletes a transcript past `cleanupPeriodDays`, and a rebuild — or a routine schema upgrade on a plugin update — used to erase it outright (one real-world case went from 18.95B tokens across 47 projects down to 7.83B across 29). A rebuild now rewinds read cursors and replays instead of resetting, keeping everything already counted; the trade-off is that a rebuild can no longer be used to correct a prior over-count.
- Opening a rollup database written by a newer plugin version than the one currently running now refuses instead of silently mis-migrating it, and an old (v1) database upgrades in place instead of being dropped and rebuilt.

### Fixed

- usage-dashboard no longer crashes about 30 seconds after startup when reading a multi-gigabyte session transcript; large transcripts (verified up to 2.4 GB, 6.1 GB total across projects) now stream instead of loading whole into memory.
- Cockpit no longer shows a session with a blank title when its transcript is large — finding the first message now streams instead of silently failing and returning nothing.
- Cockpit's live transcript view no longer loses the start of a rotated or truncated transcript, and no longer floods the client by replaying a rotated file's entire history at once.

## [dispatch 3.26.2] - 2026-09-08

_tracks tag `dispatch-v3.26.2`_

### Fixed

- Autopilot no longer silently loses token totals for long-running agents. Reading a large agent transcript or flightlog in one allocation could decode to an empty string, so the run counted zero lines for that agent and moved its cursor past the file with no error — the token figure just vanished. Reads are now chunked, so long-running agents keep their token totals.

## [dispatch 3.26.1] - 2026-09-06

_tracks tag `dispatch-v3.26.1`_

### Added

- Flightdeck's fleet panel now shows which model produced each agent row: a Claude row shows the family name (opus, sonnet, haiku), and a codex row shows its engine id with dashes turned to spaces (e.g. `gpt 6 astra`). Previously a row showed only a token figure, so an expensive row gave no clue which engine burned it.

### Changed

- The fleet panel's role cell is now a two-column table pairing each engine with its own spend, instead of a single stack of lines — a Claude row shrinks from three lines to two, a codex row from five to three, and the redundant `cdx` prefix is gone since the engine name now sits right beside its figure. A codex run whose rollout reports no model now labels that line `codex` instead of leaving the figure unattributed.

## [dispatch 3.26.0] - 2026-09-06

_tracks tag `dispatch-v3.26.0`_

### Added

- New `deckplan` skill: a reference-only guide for authoring flightdeck Workflow scripts, including nine authoring rules, a normative graph-contract spec, and a five-task example walkthrough covering all task states.
- flightdeck now accepts graph-based Workflow plans (`graph.json`) alongside the existing task-tree layout, auto-detecting which shape a given run uses.
- flightlog gained a `state` command to declare a task's final state (done/blocked/failed) directly, independent of score/note tracking.
- Autopilot's dashboard now preserves your declared lane order for graph-based plans instead of always sorting lanes alphabetically.

### Fixed

- Autopilot's transcript-based token attribution now correctly matches transcripts stored outside the git repo (e.g. under `~/.local/share/q-lab`), and updates live when a run's graph changes.

## [herdr 0.7.2] - 2026-09-05

_tracks tag `herdr-v0.7.2`_

### Added

- `herd` now has built-in help: run `herd help`, `herd --help`, or `herd <verb> --help` to see usage for any command instead of having to read the source.

## [herdr 0.7.1] - 2026-09-05

_tracks tag `herdr-v0.7.1`_

### Changed

- Simplified and de-duplicated the `herdr`, `tell`, and `ask` skill docs — cross-file repetition (like `$SKILL_DIR` resolution, the flag-before-fragment rule, and `tell`'s fallback chain) now lives in one canonical place, and the flag-placement requirement (flags must come before the fragment or they're silently swallowed) is now documented up front to prevent that failure mode. No behavior changed.

## [herdr 0.7.0] - 2026-09-05

_tracks tag `herdr-v0.7.0`_

### Added

- New `ask`/`collect` skill lets one agent hand a question to another and get an answer back, instead of only firing one-way messages with `tell`. `ask` addresses a target the same way `tell` does, waits for the reply (default 10 minutes), and spawns a fresh pane automatically if no live agent matches. If it times out, it returns a `collect` command to redeem the answer later instead of failing outright.
- `tell` now finds a target project even when no agent is open for it: it falls back to herdr-workbench's project registry, then to zoxide's frecency index, and can auto-spawn a new workspace with an agent already running there. A new `--new-workspace` flag opens the agent in that fresh workspace instead of the caller's.

### Fixed

- `tell` no longer silently picks the wrong agent when two live agents are open at the same resolved directory — it now refuses with the same ambiguity error used elsewhere, listing every matching pane.
- The recovery command printed after an `ask` times out now uses an absolute path, so it actually works when run from a different project's directory instead of only resolving from herd.ts's own script location.

## [chronicle 0.15.1] - 2026-09-04

_tracks tag `chronicle-v0.15.1`_

### Changed

- Chronicle's agent instructions (messenger, runesmith, skald, watcher) no longer run a preflight `test -f` guard before reading a referenced file. Bun's own "Module not found" error is clearer and, unlike the guard, it surfaces an unsubstituted `{SKILL_DIR}` placeholder instead of masking it as a generic missing-file failure.

## [herdr 0.6.1] - 2026-09-04

_tracks tag `herdr-v0.6.1`_

### Changed

- The `tell` skill no longer requires checking for `HERDR_ENV` up front — `tell` validates itself and its own error message now guides you instead. "No Herdr means stop" guidance moved into the skill's Rules section, `list` is called out as needed only when you explicitly ask for it, and the advice on resolving address fragments is streamlined to prefer the fullest fragment and let errors correct a bad guess.

## [monitor 4.0.9] - 2026-09-04

_tracks tag `monitor-v4.0.9`_

### Changed

- Cockpit's opencode and scribe reference docs no longer carry a preflight file-existence guard — the same simplification applied across chronicle's agent instructions, relying on the underlying error message instead.

## [relay 0.6.9] - 2026-09-04

_tracks tag `relay-v0.6.9`_

### Changed

- **Breaking:** `relay codex image` now requires `--out`. A call without it used to silently write `relay-image.png` into the current directory; it now exits with an error instead. Any script or habit relying on the old default output path needs an explicit `--out <path>` added.

## [herdr 0.6.0] - 2026-09-04

_tracks tag `herdr-v0.6.0`_

### Added

- New `tell` command hands a prompt off to an agent running in a different project, fire-and-forget — address it by workspace (project name) and tab label, narrow with a `/` when needed, and it refuses to guess on an ambiguous match.
- Ambiguous agent addresses can now be resolved precisely by pane ID: it's listed alongside every candidate in the error message and in `list` output as the guaranteed-unique fallback.
- Agent disambiguation now shows each candidate's status and cwd, so a full match is possible without a follow-up round trip.

### Fixed

- Pane-ID matching no longer produces false positives from substring matches — addressing `w6:p1` could previously match `w6:p10` too.

### Changed

- Clarified the `herdr` and `tell` skill docs and tightened the cross-references between them.

## [dispatch 3.25.3] - 2026-09-04

_tracks tag `dispatch-v3.25.3`_

### Changed

- Internal test-fixture cleanup only (anonymized a sample path, clarified a code comment) — no user-facing change.

## [dispatch 3.25.2] - 2026-09-04

_tracks tag `dispatch-v3.25.2`_

### Changed

- Autopilot's dashboard now renders a judge's rationale as formatted markdown instead of raw plaintext, so headings and bold text read as intended rather than showing `##`/`**` noise — worthwhile now that a rationale can run to hundreds of words. It also gets its own reading typography (larger text, looser leading, a comfortable line measure) instead of the small caption style used elsewhere.
- Both the fleet and lanes panels now preserve your scroll position across their 2-second auto-refresh, instead of resetting to the top on every tick.

### Fixed

- Numbered step lists in a judge's rationale that started at a number other than 1 now keep that starting number, instead of always restarting at 1.
- Continuation lines that wrapped onto a new paragraph no longer split a single numbered list into several lists that each restart from 1.

## [dispatch 3.25.1] - 2026-09-04

_tracks tag `dispatch-v3.25.1`_

### Added

- Autopilot's flightdeck dashboard now shows a "Waves left" readout in the header, so you can see at a glance how many dispatch rounds remain instead of reading the task tree by hand. The count includes the wave already in flight, and a task with a dependency cycle or a `Depends on` naming a task not in the tree paints in the alert colour rather than silently vanishing from the total.

## [herdr 0.5.4] - 2026-09-04

_tracks tag `herdr-v0.5.4`_

### Fixed

- Corrected `herdr-browser`'s documentation on viewport and zoom: a pane that rendered noticeably oversized was caused by the terminal's own cell-zoom scaling, not by the skill or the `emulate` override, and the fix is a terminal key command rather than anything over CDP. Also fixed a false claim that the `emulate` override was permanent — it outlives the command that set it, but any navigation drops it, and setting the pane's own size back undoes one.

## [chronicle 0.15.0] - 2026-09-03

_tracks tag `chronicle-v0.15.0`_

### Added

- `chronicle:pr` now asks whether the pull request needs review before it opens one, and passes the answer down through the Storykeeper to the Messenger. When review is waived, `request-creator.ts` appends a `[skip-review]` marker to the title — the stamp lives in the script rather than in the drafting agent's prose, so review automation can rely on a fixed string appearing exactly once.

## [dispatch 3.25.0] - 2026-09-02

_tracks tag `dispatch-v3.25.0`_

### Added

- Autopilot now records the rubric judge's full reasoning for every task, not just the ones that fail. The judge's prose already fed retry feedback and the attempt-cap escalation, but a passing attempt used to leave no trace of why it passed — `RUNLOG.md` now folds that rationale into a collapsed details block under the verdict, so the audit trail is no longer thinnest exactly where an auditor looks first.
- The flightdeck dashboard surfaces the same rationale: expanding a task card's or a fleet row's rubric now shows the judge's write-up beneath the dimension meters, in a capped, scrollable panel so a long rationale doesn't stretch the layout.

### Changed

- `score-task.ts` takes the rationale through a new `--rationale-file <path>` flag instead of an inline argument, since a rationale can run to hundreds of words of markdown. A missing or unreadable file only logs a warning — it never blocks a passing task from being recorded.

## [dispatch 3.24.0] - 2026-09-02

_tracks tag `dispatch-v3.24.0`_

### Added

- Flightplan's plan review no longer ends at its round cap. A review still finding blockers there switches to a narrow phase for up to five more passes, which reports only what would actually stall an executor — at most five findings, with a clean verdict treated as a legitimate result. A long review is usually the broad prompt manufacturing findings against an already-revised plan, not a broken plan, and the narrow phase is what lets one finish instead of being handed back unresolved.

### Changed

- A plan review that stops converging before the cap now enters the same narrow phase, rather than stopping and handing the open findings back.

## [monitor 4.0.8] - 2026-08-31

_tracks tag `monitor-v4.0.8`_

### Added

- Decision-log hooks now recognize when a session is a Codex delegate nobody is watching and quietly skip their SessionStart guidance and Stop nudge, so an unattended delegate no longer pollutes the shared decision trail or spends tokens scribing itself.

## [relay 0.6.8] - 2026-08-31

_tracks tag `relay-v0.6.8`_

### Added

- Relay's live Codex pane now marks itself as a delegation for the whole time it runs, closing the gap where Codex's interactive TUI (which never sees the `RELAY_DELEGATED` env var) could still get nudged and re-prompted by monitor as if a person were watching.

## [dispatch 3.23.1] - 2026-08-31

_tracks tag `dispatch-v3.23.1`_

### Changed

- Autopilot's headless Codex and OpenCode dev wrappers now flag their own sessions as delegated, so monitor's session hooks correctly treat them as unattended instead of nudging them like an interactive session.

## [dispatch 3.23.0] - 2026-08-30

_tracks tag `dispatch-v3.23.0`_

### Added

- Flightplan lint now flags oversized tasks during authoring — a task declaring more than 11 files gets an advisory, since field data shows tasks that large retry 70-89% of the time versus 43% for smaller ones. Autopilot's own lint calls stay unaffected, so existing plans keep flying as before.

### Fixed

- Autopilot's external dev delegates now receive and run the task's fixed verification commands and keep working until they pass, instead of skipping verification entirely.

## [dispatch 3.22.6] - 2026-08-29

_tracks tag `dispatch-v3.22.6`_

### Fixed

- Codex usage tracking no longer drops or double-counts token usage for drivers still waiting on their rollout, including when multiple drivers run concurrently.

## [dispatch 3.22.5] - 2026-08-29

_tracks tag `dispatch-v3.22.5`_

### Fixed

- The flightplan graph panel no longer loses hover highlighting during polling refreshes — the hovered dependency route now stays visible and the graph no longer dims unexpectedly while a route is highlighted.

## [dispatch 3.22.4] - 2026-08-29

_tracks tag `dispatch-v3.22.4`_

### Added

- Each berth on the dependency graph now shows its wall-clock elapsed time, updating live once a second while the task runs, so you can see how long a task has been going without leaving the panel.

### Fixed

- The dependency graph no longer draws backwards or zero-length crossovers — a berth now always sits past every task it depends on, so a dependency line reads left-to-right instead of doubling back on itself. The panel runs slightly wider as a result, which is the tradeoff for edges that read correctly.

## [dispatch 3.22.3] - 2026-08-29

_tracks tag `dispatch-v3.22.3`_

### Fixed

- Autopilot's external dev driver no longer runs its own verification pass alongside the independent verifier — it now only lints the task and reports which files changed, so a task's pass/fail verdict comes from one source instead of two agents potentially disagreeing.

## [dispatch 3.22.2] - 2026-08-29

_tracks tag `dispatch-v3.22.2`_

### Added

- Hovering a berth on the dependency graph now also lights a travelling pulse that runs downstream along its route, the way a real interlocking panel shows a live route rather than just the track's lineage.
- Autopilot now folds Codex spend into its usage accounting, so dev steps that delegate to Codex no longer vanish from the plan's cost picture. Codex figures show separately from Claude token counts wherever a surface answers "which side spent what" (the fleet table, lane cards), and combine with them wherever it answers "what did this cost" (the header stat, graph berth plates).

### Fixed

- Flightdeck's headline token metric switched from raw output tokens to fresh (cache-creation) tokens, the only formula that matched a live 11-agent run to the digit on 9 of 11 panel rows; the old metric ran at 0.6-1.1% of the actual billed spend.
- Budget-tier thresholds are recalibrated to the new metric so a plan's colour coding reflects real usage again — the old thresholds, inherited from the output-token era, flagged over 90% of agents as warn-or-worse with no real signal.
- The fleet table's message column now renders full PASS/FAIL verdict text instead of truncating it, with commit SHAs, timestamps, and other bare identifiers tinted for readability.

## [dispatch 3.22.1] - 2026-08-29

_tracks tag `dispatch-v3.22.1`_

### Changed

- A task on the dependency graph now carries its ref and token count _inside_ its berth, on one line, instead of hanging them beneath as two floating labels — the state colour and the task's identity no longer have to be paired up by eye before a berth can be read. Berths are taller and sized to the longest ref in the plan, and state is now lit down a berth's leading edge rather than filling it, so the text inside stays legible.
- Cross-bucket dependencies are now drawn as curves rather than 45-degree diagonals. A curve changes road inside the single gap reserved for it, whatever the distance between the two tracks; the diagonal had to spend its own vertical drop in horizontal reach, so on a tall plan most dependencies could not fit and fell back to a straight line.
- Berths sit further apart, which gives each crossover room to read as a curve. A dense plan therefore reaches the graph panel's horizontal scroll sooner than it used to.

### Fixed

- The fleet table's column header no longer leaves a blank band under the title bar in a narrow pane.

## [dispatch 3.22.0] - 2026-08-29

_tracks tag `dispatch-v3.22.0`_

### Added

- Autopilot's flightdeck dashboard now tracks token usage: per-agent counts in the fleet panel, per-task and plan-wide totals on the lane, graph, and header panels, and warn/danger coloring in the fleet once one agent crosses a budget threshold. Task and plan totals stay uncolored — they sum several agents, so per-agent thresholds would light them on any real run.

### Changed

- The dependency graph is now flightdeck's default view, redesigned as a railway-signalling interlocking panel: buckets read as tracks, tasks as berth segments, cross-bucket dependencies as diagonal crossovers, and gates as signal heads, replacing the previous flat node-graph look.
- In the fleet view, each agent's token count now sits under its role chip instead of occupying its own column.

### Fixed

- The graph panel no longer overflows or clips content at wide viewports — it now sizes itself to the pane's actual space instead of a fixed band.
- A lit route on the graph now stays lit end to end instead of breaking at every berth boundary, and a blocked berth is now visually distinct from open track.
- Streamed token usage is no longer double-counted across incremental transcript reads, and aggregate multi-agent token totals no longer get colored as if a single agent had used them.
- `flightplan-lint` now reports a missing task or plan path as its own error instead of folding it into a generic lint failure, with clearer path and working-directory diagnostics.

## [dispatch 3.21.2] - 2026-08-27

_tracks tag `dispatch-v3.21.2`_

### Fixed

- An abandoned `commit` or `scout` agent that died before finishing stayed pinned atop the Agent Fleet panel forever, its timer still running. These two roles share one reference with no attempt count, so the existing stale-row cleanup silently skipped them; a second pass now closes them out based on start order.

## [dispatch 3.21.1] - 2026-08-27

_tracks tag `dispatch-v3.21.1`_

### Changed

- Autopilot's external dev-driver instructions can no longer paste ready-to-run code for a task, wave away a failed acceptance check by adding staging steps around it, or assert a prior attempt was already correct without re-checking it. Retry feedback may now only add requirements — it can no longer drop a verification command or excuse a rejected attempt.

## [chronicle 0.14.3] - 2026-08-27

_tracks tag `chronicle-v0.14.3`_

### Changed

- `chronicle:commit`'s simple-mode path no longer runs a full atomic-split analysis just to throw it away. The watcher now stops right after reading the diff, writing one group covering every path plus a `changeSummary`, so the commit message is written from that summary instead of blind.

## [dispatch 3.21.0] - 2026-08-27

_tracks tag `dispatch-v3.21.0`_

### Fixed

- The flightplan review loop could spin past 19 rounds without converging. Findings already banked as "Known gaps" in `tasks/README.md` were excluded from the review bundle, so the reviewer kept re-reporting them as new P1s every pass; non-convergence detection also compared P1 wording, which never matched across rounds because the plan text changes each pass.

### Added

- A `--prior-findings <file>` flag lets a review pass carry forward the previous round's findings, so a reviewer only re-reports something if the current files still show the defect.
- Review depth tiers (Light/Standard/Deep) now cap at 4/8/12 rounds; any P1 still open when the cap is hit is banked into Known gaps and called out in the closing recap, instead of the loop running unbounded.

## [chronicle 0.14.2] - 2026-08-24

_tracks tag `chronicle-v0.14.2`_

### Fixed

- Codex setup no longer leaves obsolete Chronicle release-role files installed, eliminating malformed-role warnings while preserving unrelated custom roles.

## [dispatch 3.20.2] - 2026-08-24

_tracks tag `dispatch-v3.20.2`_

### Fixed

- The flightplan CLIs that take flag values (`score-task`, `flightlog`, `codex-run`, `opencode-run`) now reject a malformed invocation like `--log --attempt 3` instead of silently treating the next flag as the value.

### Changed

- The lint hook that runs on every Edit/Write now filters non-task-file calls in bash before spawning `jq`, cutting its overhead on those calls.

## [chronicle 0.14.1] - 2026-08-24

_tracks tag `chronicle-v0.14.1`_

### Changed

- The branch-check hook that runs before every Bash call now skips its JSON parsing for commands other than `git commit`, cutting its per-call overhead from about 18ms to about 14ms.
- Release remote checks (tag-on-remote lookups and the behind-remote fetch) are now batched and run concurrently, cutting a 5-component coordinated release's remote-checking time from about 14s to about 3s.

## [herdr 0.5.3] - 2026-08-24

_tracks tag `herdr-v0.5.3`_

### Fixed

- The CDP transport no longer mistakes a protocol error for a result: a failed `eval` used to print an empty line as if it had succeeded, and `screenshot` / `click-ref` blamed the wrong cause when the browser itself reported the failure. These now surface as real errors.
- A socket that dropped mid-command no longer hangs the CLI forever — a pending call now fails instead of waiting on a connection that's already gone.
- Commands now carry a send deadline: 30s normally, 120s for calls whose cost scales with page size (full-page screenshot, whole accessibility tree, large response bodies). A renderer stuck behind a modal dialog now times out instead of hanging. `eval` with an awaited promise is exempt, since its duration is the caller's own expression to decide.

## [monitor 4.0.7] - 2026-08-24

_tracks tag `monitor-v4.0.7`_

### Changed

- `/api/stats` now caches its result and reuses one file walk across the stats build and the rollup update, cutting a warm dashboard load from about 6 seconds to 0.14-0.19 seconds. Two tabs opening at once share the same in-flight rebuild instead of each triggering their own.
- `rollup-update.ts` now reads only the bytes appended to a transcript since the last ingest instead of re-reading the whole file, which matters most for long-running sessions whose transcripts reach tens of MB.
- The Codex live-sessions query gained a time floor that cuts its per-call cost roughly 20x, with no change to which sessions show up in the live panel.
- Consolidated duplicated logic across cockpit and the dashboard onto shared helpers (env-int parsing, path containment, cache paths, error messages, liveness checks), closing a few drift risks where three copies of the same literal could silently disagree — including one where the install drift watch could report "not wired" forever.
- The install script's statusline collector path is now defined in one place, so `--apply` and the drift check can no longer point at different values.
- `scribe-nudge.ts` checks its throttle before doing any work, removing four `git` calls and four file reads from the common no-op path on every turn end.

### Fixed

- Hourly usage payloads no longer carry three always-zero fields (`messages`, `sessions`, `toolCalls`) that the frontend never read and that were always overwritten anyway.

## [relay 0.6.7] - 2026-08-24

_tracks tag `relay-v0.6.7`_

### Fixed

- Image generation now prefers the PNG actually produced by the current run over a path merely mentioned in the tool's output, so a stale or unrelated image can no longer get copied out by mistake. Falls back to the parsed path only when no freshly generated file is found.

### Changed

- Removed a dead decision point (`Backend.strategy()`) that always returned the same value per mode across all three backends; call sites now branch directly on mode.
- The Codex backend now uses standard library calls (`mkdirSync`, `copyFileSync`, `readdirSync({recursive: true})`) instead of subprocess calls and a hand-rolled recursive directory walk.
- A live-pane pre-spawn failure that falls back to the headless path now reuses the already-built prompt instead of re-running git and file reads a second time.

## [herdr 0.5.2] - 2026-08-21

_tracks tag `herdr-v0.5.2`_

### Added

- `screenshot --full` captures the entire page height instead of just the visible viewport, using Chrome DevTools Protocol's `captureBeyondViewport`.

### Changed

- SKILL.md now warns that `--full` can fail silently on pages with scroll-triggered content, returning blank bands or double-composited output, and recommends viewport-by-viewport shots instead. It also notes Chromium's 16384px cap on full-page captures and that an emulated viewport override stays sticky afterward.

## [herdr 0.5.1] - 2026-08-21

_tracks tag `herdr-v0.5.1`_

### Added

- New `references/auth.md` guide for herdr-browser: how login persistence works through terminal-browser's shared Chromium profile, and how to snapshot and restore authenticated state.

### Changed

- SKILL.md now warns that `cookies clear` wipes cookies for every open pane, not just the site you're working on — the browser profile is shared, not per-site.

## [herdr 0.5.0] - 2026-08-21

_tracks tag `herdr-v0.5.0`_

### Added

- `open` now gives a new browser its own Herdr tab instead of splitting the pane you are working in. `--split` becomes an opt-in flag for the old behaviour, and closing the browser removes only a tab the skill created itself.
- New `raw -- <agent-browser command>` escape hatch, forwarding straight to terminal-browser's full surface: network route, HAR, traces, video, Core Web Vitals, and axe-core accessibility checks. Anything this skill does not expose natively is still one command away. PDF is the one exception neither path can reach — Electron's Chromium does not implement `Page.printToPDF`.
- Native `cookies` (get/set/clear) and `headers` commands over CDP, closing a gap `eval` couldn't reach — `document.cookie` never sees an httpOnly cookie and can't write one either. A cookie rejected for the wrong domain now throws instead of silently doing nothing.

### Changed

- `raw` errors no longer echo the whole forwarded command line back, which on a wrong selector was most of the message.
- `--ratio` without `--split` now fails instead of being silently ignored.

## [herdr 0.4.0] - 2026-08-21

_tracks tag `herdr-v0.4.0`_

### Added

- New `--split right|left|down|up` and `--ratio` flags for `open`, plus `--output` for `screenshot`.

### Changed

- Every page operation (`snapshot`, `goto`, `click`, `eval`, `console`, and the rest) now runs over the Chrome DevTools Protocol directly instead of forwarding to a CLI. Output shrinks sharply as a result — a page snapshot now runs 5-18x smaller than the equivalent `agent-browser snapshot` on the same page.
- `console` now reports uncaught exceptions, which it previously could not: a fresh CDP attach replays the page's whole console buffer, including `Runtime.exceptionThrown`.
- `snapshot` now lists elements in document order instead of Chromium's internal serialization order, so a link-dense page no longer buries the first real item under the footer.
- Tab row numbers now come from terminal-browser's own tab strip instead of CDP, which ordered by recency and could make `close 1` close the wrong tab.
- Any command that changes a tab (`open`, `new-tab`, `activate`, `close`) now re-reads the tab strip after acting, instead of printing a snapshot taken before the change — `open` on an already-live browser no longer reports the new page while still showing the old URL in the active row.

### Removed

- **Breaking:** the herdr-browser plugin backend is gone; terminal-browser is now the only backend. It was kept on the belief that it spawned the _system_ Chrome and so carried real profiles, extensions, and logged-in sessions — its own source in fact launches Chrome with `--headless=new`, a throwaway per-session `--user-data-dir`, and `--disable-extensions`, borrowing only the Chrome binary, never its state.
- **Breaking:** the `--placement tab|split|overlay|zoomed` flag (added in 0.3.1) is gone with the plugin backend. Use `--split right|left|down|up` and `--ratio` instead.

### Fixed

- A `goto` to an unresolvable host used to report success while loading an error page; it now fails loudly.
- `activate` was a silent no-op, `new-tab` returned a 500 on Electron, and `open --new` could report the wrong browser when two panes held the same URL. All three are fixed.
- Closing the last tab closes its pane, which used to surface as an error; it now reports `closed <view>`.
- Selector and `eval` failures now report one line instead of a full JS stack from the injected wrapper.

## [monitor 4.0.6] - 2026-08-21

_tracks tag `monitor-v4.0.6`_

### Fixed

- Codex's rate-limit windows now slot by their actual duration instead of position, so a dropped 5-hour window no longer causes the weekly window to be mislabeled as "5hr." The usage-limit grid also switches to `auto-fit` columns so a single remaining window no longer gets stranded at 25% width.
- Rate-limit window labels are now derived from each window's real duration rather than a hardcoded slot name, fixing mislabeled windows and giving non-canonical lengths (like 30d, 4hr, 15m) a sensible display name.

## [herdr 0.3.1] - 2026-08-21

_tracks tag `herdr-v0.3.1`_

### Added

- `herd.ts`'s `send()` gained an optional third argument (`{wait, status, timeoutMs}`) that confirms a prompt actually landed, driven by Herdr 0.8.2's `agent prompt --wait`. A prompt that was accepted but never acted on now surfaces as its own stalled state instead of looking identical to an agent that's simply still idle.

### Fixed

- `spawn --task` and `agent start` could both strand a pane the caller had no handle to close: `spawn --task` threw after already creating the pane if a blocked screen was detected on the initial send, and `agent start` rethrew on a not-ready signal even when the agent was actually live. Both paths now always hand the pane's name back to the caller, even when a downstream step errors.

### Changed

- All five `herdr` reference docs and the skill's own guidance are refreshed for Herdr 0.8.2: the updated socket protocol (19 to 20) and its new `pane.input.set` method, new CLI surface (`pane input --right-click`, `api snapshot`, `server reload-agent-manifests`, the renamed `antigravity-cli` agent kind), the full current config surface, and corrected agent-orchestration guidance now that 0.8.2 waits internally after `agent start` instead of needing a manual settle wait.

## [relay 0.6.6] - 2026-08-21

_tracks tag `relay-v0.6.6`_

### Changed

- relay's initial bootstrap send now confirms the prompt actually landed before proceeding, using Herdr's new wait/confirm support — a stalled send is caught immediately at submit time instead of surfacing later through a delayed poll. A failed confirmation is logged and passed over rather than treated as fatal, so the existing nudge/self-heal retry still catches a genuine miss; only a fully blocked send (nothing delivered) stops the bootstrap outright.

## [chronicle 0.14.0] - 2026-08-19

_tracks tag `chronicle-v0.14.0`_

### Added

- `chronicle:release` gained an optional `artifacts` stage that runs between the version bump and the changelog entry. It checks each configured artifact's `--version` output against the target version and rebuilds it when a `build` command is configured, so a committed binary (or similar build output) can no longer drift out of sync with the version you just bumped.
- The version gate now surfaces version-file drift up front: if a unit's bumped manifest has a companion file (like a lockfile) missing from its `versionFiles`, the release reports it at the version gate and offers the edit, instead of leaving it for you to notice later — the kind of gap that once forced a commit amend and a force-pushed tag on a peer repo.

### Changed

- `versionInOutput()` now matches on digit/dot boundaries, so checking for `0.8.0` in an artifact's version output no longer false-matches inside `0.8.01` or `10.8.0`.

## [monitor 4.0.5] - 2026-08-19

_tracks tag `monitor-v4.0.5`_

### Added

- monitor now watches for configuration drift on every session start: another install claiming the statusline, a stale hand-wired cockpit channel entry, missing q-lab permission patterns, or an unparseable `settings.json`. It reports what it finds instead of silently staying broken.

### Changed

- The `SessionStart` hook now runs in two clearly separated phases: a repair phase (still marker-gated, still auto-fixes on a version bump) and a read-only drift watch that always runs afterward. Drift caused by an upgrade is fixed automatically; drift you caused yourself is only reported, never silently changed for you. Repeated notices for the same unresolved drift are throttled so you aren't nagged every session.

## [herdr 0.3.0] - 2026-08-17

_tracks tag `herdr-v0.3.0`_

### Added

- New `herdr:herdr-browser` skill drives Herdr's browser/CDP plugin from inside a live Herdr session — open pages, read text/snapshots, click by reference, watch, and emulate — migrated in from a personal skill so it ships with the plugin instead of living outside it.
- Both plugin manifests and the marketplace registry now advertise the browser/CDP capability, so Claude Code and Codex can discover and load `herdr-browser`.

## [chronicle 0.13.4] - 2026-08-17

_tracks tag `chronicle-v0.13.4`_

### Fixed

- Subagent prompts that referenced skill paths with `$VAR`-style tokens could silently expand to an empty string in a child's shell — a child pasting `$SKILL_DIR` into Bash would run against an unintended path, which had already caused `/chronicle:commit` runs to complete with zero commits staged. All agent and skill docs now hand children literal absolute paths through `{VAR}`-style placeholders instead, so a missed substitution fails loudly with the token name intact rather than silently expanding to nothing.

## [chronicle 0.13.3] - 2026-08-16

_tracks tag `chronicle-v0.13.3`_

### Added

- adr, commit, install, pr, and release gained OpenCode compatibility documentation, so an OpenCode session can resolve chronicle's own scripts and agents.

### Changed

- OpenCode-only instructions for commit, pr, release, and adr moved out of each skill's main SKILL.md into a dedicated `references/opencode.md`, so Claude Code and Codex sessions no longer load OpenCode-specific behavior they never use.
- Normalized OpenCode-only section wording and headings, replacing several copy-pasted phrasings with one canonical line.

## [dispatch 3.20.1] - 2026-08-16

_tracks tag `dispatch-v3.20.1`_

### Added

- autopilot gained OpenCode compatibility documentation, so an OpenCode session can drive the same dev/verify/judge loop.

### Changed

- autopilot's OpenCode-only instructions moved out of SKILL.md into a dedicated `references/opencode.md`.
- Normalized OpenCode-only section wording and headings across the skill's docs.

## [herdr 0.2.5] - 2026-08-16

_tracks tag `herdr-v0.2.5`_

### Added

- herdr and herdr-protocol-upgrade gained OpenCode-facing documentation, clarifying how scripts resolve under OpenCode.

### Changed

- Normalized OpenCode-only section wording and headings across the skill's docs.

## [monitor 4.0.4] - 2026-08-16

_tracks tag `monitor-v4.0.4`_

### Added

- cockpit, install, and usage-dashboard gained OpenCode compatibility documentation, so an OpenCode session can resolve monitor's scripts and agents.
- cockpit gained a `references/opencode.md`, filling the missing third provider reference alongside `claude-cli.md` and `codex.md`.

### Changed

- cockpit's OpenCode-only behavioral sections moved out of SKILL.md into `references/opencode.md`, and the OpenCode notes scattered through `claude-cli.md`, `pilot.md`, `restart.md`, and `scribe.md` were folded into it — cockpit's SKILL.md is a thin router and is now half its former size.
- Normalized OpenCode-only section wording and headings across the skill's docs.

## [relay 0.6.5] - 2026-08-16

_tracks tag `relay-v0.6.5`_

### Changed

- OpenCode's default models moved to the Deepseek v4 family: delegate now defaults to `opencode-go/deepseek-v4-light` and review to `opencode-go/deepseek-v4-pro`; delegate also now passes `--variant max` on both headless and live-pane invocations, running the lighter default model at its maximum reasoning setting to offset the change.
- `relay/backends.md` was shortened, consolidating outdated manual-install instructions now that `opencode/install.ts` is the install method.
- Normalized OpenCode-only section wording and headings across the skill's docs.

## [relay 0.6.4] - 2026-08-14

_tracks tag `relay-v0.6.4`_

### Added

- The opencode backend now supports opencode 1.18.18, both live and headless.

### Fixed

- Headless opencode runs (`opencode run`) no longer silently drop approval-gated operations. `--dangerous` now maps to opencode's `--auto` flag on the headless path too, not just the live TUI, so unattended runs don't auto-reject prompts that need approval.
- A task prompt containing flag-like text (leading `-`/`--`) no longer gets misparsed as a CLI option; the prompt is now appended after a `--` separator so opencode's own parser stops treating it as flags.

### Changed

- Corrected the relay docs' description of opencode's `--auto`: it is not a full permission bypass like Codex's equivalent flag, since explicit deny rules still apply. Also documented that `-m/--model` is optional and that the hidden `--yolo`/`--dangerously-skip-permissions` aliases collapse to the same boolean, and replaced the stale "`--agent` deferred" note with the real reason it stays unwired — the referenced profile would need to exist in every machine's opencode config.

## [dispatch 3.20.0] - 2026-08-14

_tracks tag `dispatch-v3.20.0`_

### Added

- Flightplan now asks for the review engine and review depth up front, in one question alongside the interview's other run options, instead of leaving them buried later in the flow.

### Changed

- Flightplan's approval step (ExitPlanMode) now restates the chosen review options next to the finished task index, so approving the plan also confirms those choices and nothing asks about them again afterward.
- The review loop's stopping rule no longer relies on a fixed round limit. Findings are now labelled by severity, and the loop keeps going as long as a P1 issue is open; the previous round cap becomes a checkpoint that escalates fix tactics instead of cutting the review short.
- The reviewer only declares a plan unable to converge after two consecutive checkpoint passes repeat fixes it already tried, and that verdict is now surfaced in the run's closing recap.

## [chronicle 0.13.2] - 2026-08-12

_tracks tag `chronicle-v0.13.2`_

### Added

- `commit.ts` gained a `propose --file <path>` command: the watcher now writes its proposed commit groups straight to a file the Lawspeaker names, instead of relying on its final chat reply. A watcher that answers in prose no longer strands the commit flow.

### Fixed

- Fixed a macOS-only bug where the outside-repo guard could be fooled by the `/var` ↔ `/private/var` symlink, letting a hand-off file _inside_ the repo pass as if it were outside.

### Changed

- The old `shape` subcommand is gone, replaced end to end by the file-backed `propose` hand-off; the Lawspeaker and watcher agents (both Claude and Codex configs) and the commit skill docs now describe this protocol instead.

## [chronicle 0.13.1] - 2026-08-10

_tracks tag `chronicle-v0.13.1`_

### Added

- The ADR validator now catches a body's `ADR-NNNN` citations in ordinary prose, not just its `Supersedes:` / `Superseded by:` lines. Deleting a referenced record now surfaces a warning on every draft still citing it, instead of leaving a dangling pointer with no signal.

### Changed

- ADR drafting now follows a restate-then-cite rule: a citation should point to a source, not carry the fact itself, so a draft's argument still stands even if the cited record is later removed. The template, the codifier's drafting guidance, and ADR-0003 were all updated to this pattern.

## [chronicle 0.13.0] - 2026-08-10

_tracks tag `chronicle-v0.13.0`_

### Added

- The ADR gate page can now run as a background command with `--serve --open`: the browser page posts its answer straight back to a one-shot local loopback server, so submitting no longer needs a manual copy-paste. The command exits on submission (or on usage error, missing browser, or a 30-minute timeout by default), and `SKILL.md` documents the exit codes so the agent resumes correctly. The copy-button fallback still works when `--serve` isn't used or the published page's send button is unreachable.

### Fixed

- A placeholder-substitution bug in the gate page's client script could leak the placeholder name into a submit URL that happened to contain `$&`; substitution now uses a function replacer instead of a plain string replace.

## [chronicle 0.12.1] - 2026-08-09

_tracks tag `chronicle-v0.12.1`_

### Changed

- The commit flow's grouping check now catches a case the ordering rule alone missed: a file and the file that imports from it, both changed together, where neither commit order leaves a codebase that builds in between. Those files are now merged into one commit instead of being split across two, in both the watcher and the Lawspeaker's own review pass.

### Fixed

- `git status` parsing could misread a real filename as two entries, or as part of a rename, whenever that filename happened to contain a newline or the literal text `->`. Every path-reading git call now uses the `-z` stream format, which cannot be confused this way, so the commit plan's file coverage check no longer rejects a correct plan.

## [chronicle 0.12.0] - 2026-08-09

_tracks tag `chronicle-v0.12.0`_

### Added

- The commit skill's mechanical steps — deciding simple vs. atomic, staging, committing, and verifying — now run through a single tested script (`commit.ts`) instead of agent prose. An interrupted commit run resumes from wherever it actually left off, read straight from the git log, instead of re-doing or skipping work.
- A commit's emoji is now derived automatically from its type when the plan doesn't supply one, so a missing emoji is no longer possible.
- The Lawspeaker returns as the commit flow's orchestrator: it orders the commits and writes the plan file's prose, while the script still owns shape, staging, and verification.

### Changed

- The watcher agent now hands back commits already in the order they should land, with reasons — including the rule that removing a reference must land before removing what it references.
- The runesmith agent is now a thin errand-runner that only executes the plan; it no longer writes commit prose.

### Fixed

- Non-ASCII filenames could be silently mangled when read from `git status`; the commit script now reads paths with `core.quotePath=false` so they parse correctly.
- A rename staged as a split commit (add and delete separated across commits) is now rejected before it lands, instead of producing a broken commit only caught after the fact.

## [chronicle 0.11.2] - 2026-08-09

_tracks tag `chronicle-v0.11.2`_

### Fixed

- Releasing a Rust crate left `Cargo.lock` behind: the commit bumped `Cargo.toml` alone, so the tag pointed at a tree whose manifest and lockfile disagreed. Both now move together, including in Cargo workspaces where one lockfile tracks several crates. The lock update is anchored to the crate's own package name, so a bump can never rewrite another dependency's version.
- A config written before this fix lists only `Cargo.toml`. Detection runs once, so add the `Cargo.lock` entry to `.chronicle/release.json` by hand — the format is in `references/release-config.md`.

## [chronicle 0.11.1] - 2026-08-09

_tracks tag `chronicle-v0.11.1`_

### Added

- A new `skirnir` agent now runs the release scripts on the main agent's behalf, so their raw output — including the repo's full tag list, git logs, and stack traces — no longer floods the conversation. Skirnir decides nothing; it just runs the script and hands back the distilled result.

### Changed

- The release plan now carries the CHANGELOG path directly instead of the raw release config, an internal cleanup with no visible effect.

## [chronicle 0.11.0] - 2026-08-09

_tracks tag `chronicle-v0.11.0`_

### Changed

- The release skill's five-agent orchestration (seer, oathkeeper, smith, hammerbearer, annalist) is replaced by a script that drives an ordered list of stages — bump, entry, commit, merge, tag, back-merge, push. Each stage decides whether it has already happened by reading the repo, so a run resumes wherever the last one stopped, and re-running a release that already finished now does nothing instead of erroring or duplicating work. Only the annalist remains, since turning commits into user-facing prose is the one judgment a script can't make.
- A release now blocks instead of proceeding when a tag already points at a different commit, or when local `main` is behind its remote — matching the refusal the other release paths already had.
- One release run now loads about a quarter of the instructions it used to, and spawns at most one agent instead of four.

### Fixed

- A release stopped after prepare mode (version bumped, CHANGELOG entry written, nothing committed) had no correct way to finish: the internal "prepared" state could only ever be recorded in a way that either wrote a duplicate CHANGELOG heading on finish, or cut a tag on a commit that didn't actually contain the version it claimed. `/chronicle:release auto` now finishes a stopped prepare run correctly.

## [monitor 4.0.3] - 2026-08-08

_tracks tag `monitor-v4.0.3`_

### Fixed

- `cockpit log --help` used to silently write a blank decision record instead of printing usage: the argument parser's catch-all for unrecognized flags treated `--help` as an ordinary flag and swallowed the next token as its value. Unrecognized flags on `log` and other writing subcommands now fail with an error instead of being written into the trail.
- `--help` / `-h` now short-circuits before any subcommand runs and prints a usage block, so a mistyped invocation is caught before it can touch the decision log.
- `cockpit config --answer-here on|off` kept working after the flag-parsing tightened; `--answer-here` is now a declared flag rather than reaching the command only through the old loose catch-all.

## [chronicle 0.10.6] - 2026-08-08

_tracks tag `chronicle-v0.10.6`_

### Added

- The release skill now recognizes a release already prepared on the feature branch: version bumps and CHANGELOG entries landed, only the tag is missing. It resolves the version gate at the existing bump without asking for a new one, verifies the bump instead of reapplying it, and cuts the tag directly, skipping a duplicate CHANGELOG entry.
- A repo whose version files were bumped with no CHANGELOG entry behind them is now caught and stopped rather than guessed at, so the release doesn't silently pick the wrong half to finish. A repo with no prior tag is never treated this way, since a missing entry there is just the normal first-release state.

### Fixed

- Re-running a release at a version whose tag already exists now fails before the commit and merge happen, instead of after — matching the other release paths, which already refused to touch the repo in that case.
- The Codex side of the release orchestrator now returns the same field names as the Claude side, fixing a mismatch that could point Codex-side callers at the wrong data.

### Changed

- Agent instructions were trimmed of about 260 restated words, so each rule now lives in exactly one place instead of being repeated across prompts.

## [relay 0.6.3] - 2026-08-07

_tracks tag `relay-v0.6.3`_

### Fixed

- The codex backend's `workspace-write` sandbox was blocking relay's routine delegated writes and network fetches. Both the headless delegate and the live-pane invocation now request `-s danger-full-access` instead, so delegated work no longer stalls on sandbox denials. This only lifts the sandbox restriction — approval prompts are unaffected, and the live TUI still surfaces its usual approval prompts in the pane. The opt-in `--dangerous` (YOLO) switch is unchanged, and `codex review` is untouched since it accepts no `-s` flag.

## [chronicle 0.10.5] - 2026-08-07

_tracks tag `chronicle-v0.10.5`_

### Changed

- Depersonalized shipped plugin documentation, replacing the repo owner's name with generic "the user" phrasing in the `adr` skill guide and its codifier agent specs. No behaviour change.

## [monitor 4.0.2] - 2026-08-07

_tracks tag `monitor-v4.0.2`_

### Changed

- Depersonalized a code comment in the cockpit dashboard's permission modal to use generic user phrasing. No behaviour change.

## [chronicle 0.10.4] - 2026-08-07

_tracks tag `chronicle-v0.10.4`_

### Changed

- ADR's two human review gates now render a fixed, purpose-built local page instead of markup the main agent hand-assembled each run. The main agent now supplies only the review data; the page's layout, wording, and consistency checks stay stable across runs instead of drifting between them.
- The gate page is written to a local temp file and opened with the platform's default browser rather than hosted anywhere, since the page is fully self-contained and review data never needs to leave the machine.
- When no browser is available, the gate falls back to the Artifact tool, then to structured markdown in the transcript. This cascade is chosen by whether a browser is present, not by which harness is running — Codex goes through the same script as Claude.
- `cockpit wait` and the `needs_your_call` handoff were dropped from both ADR gates. The wait step only ever succeeded with the answer-here switch on and a subscribed browser tab, and a gate carrying up to twelve full decision records didn't fit a cockpit card anyway.

## [chronicle 0.10.3] - 2026-08-07

_tracks tag `chronicle-v0.10.3`_

### Changed

- ADR promotion now handles a whole batch of decisions in one run instead of one at a time: the codifier drafts every record in a single pass, the lorekeeper runs its phases across the batch, and the barrowkeeper writes the full batch behind the existing two-gate confirmation.
- The `adr` skill's collect phase gained a documented contract, including gate-1 fallback behavior and automatic re-planning when a decision's disposition changes mid-flow.
- The reckoner's shortlist logic now accounts for batch promotion.
- Codex's `adr` agents (codifier, lorekeeper, barrowkeeper) were brought in line with the Claude agent definitions so both harnesses share the same batch contract.

## [dispatch 3.19.0] - 2026-08-06

_tracks tag `dispatch-v3.19.0`_

### Changed

- Autopilot's closing Final review now runs a different set of Claude quality lenses. `simplification` and `altitude` are gone; `reuse` and a new `leanness` lens take their place, alongside the existing cross-vendor engine lens (codex/opencode) and `efficiency`. `altitude` used to flag both over-engineering and under-engineering on the same span of code, so it could ask the fixer to inline an abstraction and extract a helper at once — the fixer reads every findings file with no arbitration rule, so a self-contradicting lens left it guessing. The new split gives each direction its own lens: `reuse` owns "needs more structure" and is the only lens that may ask for more code, while `leanness` is cut-only, tagging findings `delete:` / `stdlib:` / `native:` / `yagni:` / `shrink:` and closing with a `net: -N lines possible.` summary. `leanness` also covers ground neither predecessor did — `reuse` searches for reuse only _inside_ the codebase, so nothing used to catch a hand-rolled standard-library function or a dependency doing what the platform already ships. That is what its `stdlib:` and `native:` tags are for. This is visible under `.flightlog/review/attempt-N/<lens>.md` (renamed files) and in `CFG.reviewLensModel`, which now governs three lenses instead of four — one fewer parallel Opus agent per Final review attempt.
- Flightplan now reserves a `review` bucket for the closing Final review task, fixed at `tasks/review/01-<slug>.md`. `lint-task.ts` enforces the location with a new `final-review-location` violation.
- **Upgrade note:** any existing plan tree whose Final review task lives in a feature bucket (for example `ui/05`) now fails the whole-tree lint, and autopilot's Step 1 runs that lint before flying. Move the closing task to `tasks/review/01-<slug>.md` before flying an older plan.

### Added

- The Final review task's rubric can now carry an optional, low-weight Leanness axis matching the new lens. It scores judgement, not a line count.

## [chronicle 0.10.2] - 2026-08-06

_tracks tag `chronicle-v0.10.2`_

### Fixed

- The `chronicle:adr` skill's `lorekeeper` subagent could fail to resolve its own scripts. It relied on a "Base directory" banner shown only at the main agent's load time, which a subagent never sees. `skills/adr/SKILL.md` now hands `lorekeeper` all four script paths explicitly as absolute paths, and every chronicle subagent role spec (`lorekeeper`, `gleaner`, `reckoner`, `watcher`, and the Codex `lorekeeper` config) is now forbidden from searching for a missing script — a missing path now returns a clear refusal instead of guessing.
- Fixed a contradiction in `lorekeeper`'s commit phase: the exception that skips promotion when there is no new ADR or metadata update no longer accidentally waives the requirement for the plan, validator, and archiver paths, which stay mandatory in every case.

## [monitor 4.0.1] - 2026-08-06

_tracks tag `monitor-v4.0.1`_

### Fixed

- Asking Claude to open the usage dashboard now works instead of appearing to hang and fail. The old launch instructions chained the precheck and the server into one command; since the server never exits, the chain blocked until the agent's tool timed out and reported a failure — even though the dashboard was actually running fine. The two steps are now separate: the precheck runs in the foreground so its exit code and failure hints still gate the launch, and only the server itself moves to the background.
- Documented the one launch failure that survives the precheck: another process already holding port 5938, which makes the server print an `EADDRINUSE` line and exit. This is now distinguished from a port already held by a previous dashboard instance, which is reused or superseded normally.

## [chronicle 0.10.1] - 2026-08-06

_tracks tag `chronicle-v0.10.1`_

### Fixed

- Documentation-only fix: the `commit`, `pr`, `release`, and `adr` skills now hold their internal agent topology more reliably. Each skill's guidance previously banned only direct forking, but left a loophole — an orchestrator could still fan out via team-mode (naming a child, spawning it directly, or batching two agents in one message), which could break the required order of steps (for example, an analysis step running before or alongside the decision step it's supposed to inform). All four skills now close that loophole explicitly.
- The `adr` skill's internal orchestrator was missing the "child protocol" instructions its three siblings already had; it now has them, so `chronicle:adr` runs are as consistent as the rest of the suite.

## [chronicle 0.10.0] - 2026-08-06

_tracks tag `chronicle-v0.10.0`_

### Added

- A new `chronicle:adr` skill turns cockpit's decision trail into a triage inbox: it surfaces past decisions worth writing down and helps you promote them into Architecture Decision Records under `docs/adr/`, or mark an existing one superseded. Three modes — `triage`, `promote`, `supersede` — each pause for your confirmation before anything is written or moved.
- ADR promotion never deletes evidence. Triaged sessions move into an archive under `.cockpit/archive/`, and every move is re-validated and re-checked against live sessions immediately before it happens.
- A shared decision-log reader (`cockpit-trail.ts`) now backs both `chronicle:pr` and `chronicle:adr`, so decision context stays consistent across both skills.

## [monitor 4.0.0] - 2026-08-06

_tracks tag `monitor-v4.0.0`_

### Removed

- **Breaking:** `cockpit prune` and its supporting tooling are gone. It expired un-triaged decision logs after 14 days, deleting sessions before anyone had a chance to review them. Log retention now belongs to `chronicle:adr`, which archives rather than discards.

### Changed

- The cockpit dashboard now hides sessions whose decision log has already been triaged and archived by `chronicle:adr`, instead of showing a row that can only ever render an empty trail. A session missing its log for any other reason, or still live, keeps showing normally. Sidebar project counts update to match.
- This behaviour needs a reinstall of the plugin and a `cockpit restart`, since the running daemon serves from the cached plugin code.

## [herdr v0.2.4] - 2026-08-05

_tracks tag `herdr-v0.2.4`_

### Added

- A protocol-upgrade checker now compares the running Herdr API only with the methods and response shapes a plugin actually uses, so compatible protocol updates can be assessed without manually reviewing the full schema.

### Changed

- Herdr guidance and references now cover the 0.8.0 CLI and protocol 19, including stable workspace-qualified IDs, `interactive_ready`, and the conditions for reading alternate-screen history.

### Fixed

- The `herd` wrapper now returns plain-text agent reads correctly, preserves structured errors such as `agent_not_idle`, and drains process output streams concurrently so commands cannot stall.

## [relay v0.6.2] - 2026-08-05

_tracks tag `relay-v0.6.2`_

### Changed

- Relay documentation now makes clear that a marker-terminated result file remains the authoritative completion signal: Herdr pane reads can be unavailable, visible, or truncated and cannot prove a delegate's final answer is complete.

## [dispatch 3.18.8] - 2026-08-03

_tracks tag `dispatch-v3.18.8`_

### Added

- **A verify agent that meets a sibling task's half-written working tree can now defer instead of guessing.** Autopilot runs a wave's tasks in one shared working tree, so a verifier can catch a still-in-progress sibling mid-write. Rather than fail (or worse, improvise around it), the verifier can now DEFER: a wave-scoped tree watch counts live writers, the deferred task waits for the next moment no one else is writing, then re-runs its verification commands once in a strict "requalify" mode whose verdict is final. A defer consumes no attempt and can never waive a genuinely failing (non-zero-exit) command. The audit trail stays strictly binary — a granted postponement shows up only as the requalify row's existence, a new role recognized by the flightlog label parser and the fleet dashboard.

### Changed

- **The ban on destructive git commands (`checkout` / `restore` / `reset` / `clean`) now covers every agent that chooses its own commands, not just the ones that write source.** It was previously baked into three prompts; it's now a single-sourced constant applied to those three plus the verifier, the judge, the review lenses, and the commit instructions — including propagating into the instruction file handed to an external review CLI. This closes a real incident: a verifier met a sibling task's uncommitted work, ran `git reset --hard` on its own initiative, and then reported PASS over two tests that were actually still failing, attributing the failures to the sibling.

### Fixed

- **A fully green Final review round no longer gets parked as an infrastructure failure.** A Haiku verifier ran every check and wrote its PASS flightlog row, but text-emitted its result instead of calling the required StructuredOutput tool, which threw and discarded the otherwise-complete round. Schema-bound prompts now close with an explicit instruction to return by calling the tool, and `resilient()` retries a thrown schema call once on Sonnet. The rubric judge and the commit agents are excluded from that retry, for the same underlying reason — both persist something before they return, so a second run is not free. The judge appends a verdict row keyed by ref+attempt, and only the first row for a key is kept, so a silent retry would leave the audit trail contradicting the decision it records; a commit retried after a partial commit writes a second, incoherent one.

Test coverage grew from 198 to 227 tests across the two batches; both suites are green (227 pass / 0 fail on autopilot scripts, 61 pass / 0 fail on dashboard modules).

## [dispatch 3.18.7] - 2026-08-03

_tracks tag `dispatch-v3.18.7`_

### Fixed

- **The Flightdeck agent fleet no longer leaves dead agents running forever.** When a replacement step for the same task starts, an earlier agent that never logged its end is now marked abandoned instead of staying in-flight at the top of the fleet and keeping the run timer alive. Abandoned rows remain visible as unfinished work without inventing a completion time or verdict.

## [dispatch 3.18.6] - 2026-08-03

_tracks tag `dispatch-v3.18.6`_

### Fixed

- **The dependency graph's reserved lanes (added in 3.18.5) could land in the wrong place.** On a real 30-task plan, 10 of 40 reserved lanes sank below every task in the graph, stretching a band of long horizontal runs underneath the diagram and sending long edges on a needless detour down and back up before heading to their target. The layer-ordering sweep was rebuilding its position index only once per pass, so a reserved row could travel at most one layer per pass — a lane whose edge spanned more layers than there were passes never learned where its edge started and stayed stuck at the bottom. Rebuilding the index after every layer fixes it: on that same plan, stranded lanes went from 10 of 40 to zero, vertical travel dropped by roughly a third, and the graph got shorter. Edges still never cross a node's box. Dashboard-only: the plan format, lint rules, and execution loop are unchanged.

## [dispatch 3.18.5] - 2026-08-03

_tracks tag `dispatch-v3.18.5`_

### Fixed

- **A passing verify step could render red on the flightdeck dashboard.** Verify-row colouring scanned a verifier's whole message for the word "fail," so a message like `"PASS — bun test (7 pass, 0 fail)"` matched on its own passing test summary and showed as a rejection — the reverse could also happen, with a failing message showing green. The dashboard now reads the leading `PASS`/`FAIL` verdict a verifier's message is contracted to start with, falling back to the old prose scan only for off-contract messages.

### Changed

- **The dependency graph on a large flightplan is now readable.** Watching a real 30-task plan render surfaced a tangle of crossing lines; four fixes address it: the graph now draws its transitive reduction (edges implied by other edges are dropped, cutting a measured 53 declared edges to 44 drawn with reachability unchanged), each layer orders its nodes by their neighbours' positions so a node sits near its parents (vertical travel down 28%, straight edges up from 11 to 15), edges that skip a layer get a reserved lane instead of running through an intermediate node's box (12 of 44 edges down to zero), and edges are drawn as rounded paths with each crossing fanned into its own column instead of stacking on one. The graph itself is shorter too, 756px down to 490px.
- **Hovering a task now separates its direct dependencies from the wider lineage.** The direct parent's edge and ring highlight amber, the direct child's highlight violet, and the rest of the ancestry/descendants are quieted — so "what's holding this up" and "what moves when this lands" are answered at a glance instead of by tracing lines.

Both changes are dashboard-only: the plan format, lint rules, and execution loop are unchanged.

## [dispatch 3.18.4] - 2026-08-03

_tracks tag `dispatch-v3.18.4`_

### Fixed

- **A task could fail its own scope check because of a sibling's work.** Autopilot runs all tasks in a parallel wave in one shared working tree, but a verification step like "run `git status --short` and expect only these files" reads the whole tree — so a sibling task's correct, uncommitted edits showed up and made an otherwise-passing task report itself in violation. One live run failed a task three times and parked it despite 7/7 acceptance criteria and 245 passing tests, purely on paths that belonged to the task running alongside it. The `scope-git-status` lint rule now requires every `git status` inside "## Acceptance criteria" or "## Verification" to name a path (e.g. `git status --short -- src/state.rs`); `task-template.md`'s example, which used to teach the unscoped form, is rewritten. Autopilot also lints the whole plan up front in Step 1, and the dev agent is no longer allowed to reword a gate just to make it pass.

  **Upgrade note:** flightplan trees generated before this release will start failing this lint. Fix is per task file — narrow each `git status` with a `--` pathspec naming that task's own files.

- **A single parked task no longer blocks every later commit in the run.** The inter-wave commit gate refused to commit anything once any escalation had occurred, and the only escalation that reached it without stopping the run was a flaky (commit) failure — so one bad commit attempt silently disabled commits for the rest of the run, letting uncommitted changes pile up across every remaining wave. The gate is now scoped: a parked task's declared files are held back and left uncommitted (its task file still commits, since `Status: blocked` is real state), while everything else keeps committing normally.

## [dispatch 3.18.3] - 2026-08-02

_tracks tag `dispatch-v3.18.3`_

### Fixed

- **Autopilot no longer stalls with a misleading message when a parallel wave rolls back a sibling task's file.** A live run had stalled at 7/11: one task's writer ran `git checkout` over a task file that a sibling task had already confirmed done, reverting its `Status: done` line. The wave loop kept trusting its in-memory completed list, so the reverted task could never be re-dispatched, and several waves later it died with a generic "no ready task" message instead of naming the real cause. The shared no-commit rule given to every writer agent now explicitly forbids the working-tree-restore family (`git checkout`, `git restore`, `git reset`, `git clean`) as its own rule, separate from the (still allowed) case of editing a shared source file under a different task. The wave loop also now checks for memory/disk divergence before building the ready set, so a run stops immediately and names the affected task file instead of stalling later with no explanation.
- **A flightplan's "Known gaps" now reach the executor again.** The 3.18.2 token-efficiency trim of `SKILL.md` accidentally dropped two of the seven mentions of `tasks/README.md`, both in the Step 6 review-loop instructions — exactly the step where gaps get produced. With no destination named there, a clean-session run wrote Known gaps into `PLAN.md` instead, which an executor never opens. The build-readme step now names both human-authored sections (`## Where to start` and `## Known gaps`) and says to revisit them after the review loop as well as after the interview.

## [dispatch 3.18.2] - 2026-08-02

_tracks tag `dispatch-v3.18.2`_

### Changed

- **Documentation-only release: no change to how flightplan behaves.** The flightplan skill's execution model and subagent guidance were clarified — repairable errors vs. unrecoverable scaffold failures, when to fork a subagent vs. write inline, and why reviewers start context-less to avoid self-bias.
- **`SKILL.md` was trimmed 25% (3871 → 2892 words)** by removing text duplicated in `references/interview-guide.md` and `references/task-template.md`, and moving the rarely-used waypoint branch into a new `references/waypoint-mode.md`. Every command, flag, path, and constraint carried over unchanged, so flightplan loads fewer tokens per run with an identical planning flow.

## [herdr 0.2.3] - 2026-08-02

_tracks tag `herdr-v0.2.3`_

### Added

- **`herd wait` can now wait for `done`, and take repeated `--status` flags** to wait on more than one target state at once (e.g. done or blocked). It throws on an empty status list instead of silently falling back, so a misconfigured call fails loudly rather than hanging forever. The default stays `idle` on purpose: widening it to include `blocked` was considered and rejected, since `blocked` means the agent is parked on a human approval — a wait that quietly returned there would hand a stuck pane to a caller with nobody watching.

### Changed

- **The `parseArgs` helper now supports repeatable flags** rather than keeping only the last value for a flag passed more than once, which the new multi-status `wait` depends on.

### Docs

- **A new `references/socket-api.md` documents herdr's underlying Unix-socket protocol.** Measurement showed the CLI is a thin, faithful pass-through over the socket (identical JSON payloads and error envelope), so migrating the wrapper to talk to the socket directly was evaluated and declined — the one capability the CLI still can't reach is `events.subscribe`. SKILL.md and `plugin-development.md` now point to the new reference.

## [relay 0.6.1] - 2026-08-02

_tracks tag `relay-v0.6.1`_

### Fixed

- **`references/live.md` no longer contradicts itself about how to wait on a live pane.** One passage told readers to block with `herd wait`, another told them to prefer `collect`; the guidance is now consistent, and the real reason to prefer `collect` is spelled out — it verifies the result-file marker, which a plain status wait can't stand in for.

## [dispatch 3.18.1] - 2026-08-02

_tracks tag `dispatch-v3.18.1`_

### Changed

- **Autopilot's `SKILL.md` was streamlined.** The intro is now one sentence, the "when to use vs doing it by hand" section is gone, Steps 1-4 are condensed, and detailed technical reasoning moved into `references/orchestrator.md`. The bundled-scripts list now covers only the three user-facing tools (`next-ready.ts`, `lint-task.ts`, `flightlog.ts report`), and verbose escalation/infrastructure-failure explanations were removed.

## [dispatch 3.18.0] - 2026-08-01

_tracks tag `dispatch-v3.18.0`_

### Added

- **The closing cross-vendor review lens can now run in a visible herdr live pane**, the same way the dev delegate already could (`CFG.liveReviewEngine`). It's gated only on `CFG.relayPath`, not on the dev-side live settings, because the review lens runs an external vendor on every flight — even an all-Claude one. It passes `--dangerous` since a live pane has no sandbox flag: without it, an unwatched approval prompt would stall the lens through the whole wait-and-collect cycle and then report a false unreachable result. Read-only mode still enforces prompts as before. Verified end-to-end on a live smoke flight.
- **Flightdeck's dependency graph now lays out left-to-right at full readable size** instead of scaling every label down to fit a fixed box — a wide task tree scrolls instead. Type size is fixed at 14px and every other dimension (box, gaps, padding, arrowheads) scales from it. Edges now show arrowheads, and node labels use near-black ink on the light state fills for contrast.
- **Hovering a node in flightdeck's dependency graph highlights its whole lineage** — everything it depends on and everything that depends on it — while dimming the rest of the tree.
- **Flightdeck's Agent fleet panel can collapse to its heading**, and the header now shows total flight time, from the earliest agent start to now while a run is in progress, or frozen at the last finish once it's done.
- **A new `dashboard/dist/playground.html`** lets you tune flightdeck's graph colours and box geometry against the real renderer and copy the resulting values back into the source.
- **Fleet rows for a failed verify or judge step now render in the alert colour** instead of looking like a clean finish, so a scan of the fleet panel surfaces failures at a glance.

### Fixed

- **No dev step was ever explicitly told not to commit its own work.** A shared no-commit rule is now included in the Claude dev prompt, the external driver's prompt, the instruction it writes for its own CLI, and the final-review fixer — since only the dedicated commit agents should be committing, and an external engine writes outside the harness where no hook can catch it.
- **A new lint rule catches a task whose scope-check can never pass under autopilot** — one that gates on `git status --short` expecting a single changed path, when the runner itself edits the task file as part of running it. This trap bit a real flight, where a delegate "fixed" its own failing gate by reverting the very status change that was supposed to mark it done. The task template now documents the trap and the working form.
- **Flightdeck's fleet column header no longer overlaps the panel title on scroll.** The header offset was a hardcoded pixel value that no longer matched once the fleet panel gained a collapse toggle; both offsets now come from a single shared value.

### Changed

- **The state palette was retuned for contrast**, and the "done" state colour was desaturated — it's used for lane fills, fleet role badges, and verdict text throughout flightdeck, not just node fills, so the change is visible across the dashboard.

## [dispatch 3.17.0] - 2026-08-01

_tracks tag `dispatch-v3.17.0`_

### Added

- **A tree that owns a test suite can no longer ship a Final review task that runs no test at all.** A new lint rule checks the Final review task's `## Verification` section against every test command declared elsewhere in the tree, and a companion advisory report prints each task's test paths on every tree lint.
- **Two opt-in stopping behaviours for autopilot, both off by default.** `CFG.lastShotEngine` lets a failing Claude-Opus retry ladder end with one genuine cross-vendor attempt instead of giving up. `CFG.budgetFloor` lets a run with a declared token budget stop cleanly between waves once it's within a set floor of running out, rather than starting a wave it can't finish.

### Changed

- **The scout now only transcribes, it no longer interprets.** It echoes `next-ready.ts --summary` output verbatim; all parsing and shape validation moved into the orchestrator itself, ahead of the checks that decide whether a run is actually finished. A new guard also makes sure a genuinely empty tree can never be mistaken for a completed one.
- **A failed inter-wave commit now surfaces as a real escalation instead of failing silently.** The commit step runs as its own tracked call with a clear success/failure result and a matching audit-log entry.
- **A retried task now sees the full history of prior attempts**, not just the most recent rejection — so if a fix is rejected twice, the third attempt sees what both earlier attempts were told, instead of repeating a mistake it was already warned about.

### Fixed

- **A subagent that never returns its structured result no longer swallows an otherwise-finished wave.** Autopilot previously read this failure mode inconsistently across its scout and commit steps; it's now handled the same way everywhere and always reported instead of silently dropped.

## [dispatch 3.16.0] - 2026-08-01

_tracks tag `dispatch-v3.16.0`_

### Added

- **`next-ready.ts --summary` returns a whole-tree snapshot** — `{ready, counts, unfinished, invalid, errors}` — so autopilot's wave loop can tell a genuinely finished tree from a stalled one instead of guessing from partial reads.
- **A new `invalid` task state is surfaced end-to-end.** A task marked `Status: done` while an Acceptance-criteria or Verification box is still unticked is now flagged as malformed, reported by `lint-task.ts`, blocked from unlocking dependents by `next-ready.ts`, and shown with its own count in the flightdeck dashboard.

### Changed

- **Malformed "done" tasks now fail loudly instead of passing quietly.** Previously an agent could write a decorated Status line that silently failed to register as done while every gate checkbox still ticked green, and autopilot would report clean completion with a task subtree actually stranded. An existing task tree carrying this pattern will now fail lint and readiness checks the next time it's touched.
- **`mark-done.ts` is now one atomic status transition:** it validates the task header first and writes nothing at all on failure, instead of leaving the file half-updated. The duplicated status-line regex is gone — `matchStatusLine()`/`parseStatusValue()` in `lib/parse-task.ts` are now the single source of truth.
- **`flightplan-lint.sh` now recognizes the annotated Required-reading header** flightplan scaffolds actually use, instead of silently skipping every current task file.
- **Infrastructure failures now survive the pipeline instead of vanishing.** Task thunks are wrapped before running in parallel and reconciled by index; a verifier or judge that returns no structured result now parks and escalates immediately, distinct from an ordinary quality failure (`passed: false`), which still retries as before.

### Fixed

- **Autopilot no longer false-stalls on a resumed run**, because wave-loop termination is now read directly off the on-disk task-count snapshot rather than inferred.

## [monitor 3.22.0] - 2026-08-01

_tracks tag `monitor-v3.22.0`_

### Added

- **Cockpit now detects and reports split scribe decision logs**, so a decision trail that got divided across multiple log files is surfaced instead of silently appearing incomplete.

## [relay 0.6.0] - 2026-08-01

_tracks tag `relay-v0.6.0`_

### Added

- **New `relay collect` command reattaches to a pending live delegate run.** If a delegate is still working when you'd otherwise time out or walk away, you can now come back and keep waiting on it instead of the attempt being counted as failed.

## [chronicle 0.9.6] - 2026-07-28

_tracks tag `chronicle-v0.9.6`_

### Added

- **`analyze-changes.ts` gains a `verify` subcommand.** It checks a completed commit plan against what actually landed in git, catching both a planned file that never made it into any commit (`missing`) and a changed file the plan never accounted for (`leftover`). Exits non-zero on either mismatch.

### Fixed

- **`/chronicle:commit` no longer silently drops files staged with `git add -N` (intent-to-add).** Such a file previously reached the commit flow as nothing at all — it landed in no commit while the flow still reported success, leaving a feature commit that couldn't build. The watcher agent now recognizes `status: "added"` with `staged: false` as covering both untracked and intent-to-add files, so it's grouped and committed like any other new file.
- **A false "success" report is no longer possible.** The runesmith now records a base commit sha before its first commit and runs the new verify check after its last, and the lawspeaker refuses to report success unless that check comes back clean — so a plan that silently fails to land is caught instead of reported as done.

## [monitor 3.21.0] - 2026-07-28

_tracks tag `monitor-v3.21.0`_

### Added

- **New "Ask me here" switch for cockpit's decision gate.** A toggle pill in the dashboard's Decision Log column header, plus `cockpit config --answer-here on|off` / `get-answer-here`, lets you choose whether an agent should pause and wait for you on the dashboard. It's off by default.

### Changed

- **`needs_your_call` now only parks an agent on the cockpit dashboard when someone is actually there to answer.** Previously, `cockpit wait` blocked the agent for up to 240 seconds per question regardless of whether the dashboard was open. Now it only waits there if "Ask me here" is on _and_ a cockpit tab has that session selected; otherwise the agent asks in your terminal instead and the answer still gets recorded into the decision trail. The decision card is logged either way, so the trail stays complete.

### Fixed

- **The permission approval modal is no longer dead on deep-linked cockpit tabs.** Opening cockpit via a deep link — exactly how usage-dashboard's "Live now" rows open it — left the permission stream unsubscribed, so a permission request could never surface a card to approve.

## [chronicle 0.9.5] - 2026-07-28

_tracks tag `chronicle-v0.9.5`_

### Fixed

- **A newly-created file staged with `git add -N` (intent-to-add) is no longer dropped from commit analysis.** Chronicle's change analyzer skipped these files entirely, so a commit could get planned around a brand-new module that was never actually staged. The analyzer now reports the file's worktree-side addition, and still avoids double-reporting an unmerged (`AA`) conflict.

## [monitor 3.20.0] - 2026-07-28

_tracks tag `monitor-v3.20.0`_

### Changed

- **Cockpit's per-project decision trail is now anchored to the repo, not the working directory.** In a monorepo, an agent whose working directory drifted into a subpackage used to start a second, separate trail there — splitting one repo's history across several `.cockpit/` folders that showed up as unrelated "projects" in the dashboard sidebar. Storage now walks up from the current directory to find an existing `.cockpit/`, bounded by the git root, and falls back to the git root itself (or the working directory outside a repo). A deliberately hand-made `.cockpit/` in a subpackage still keeps its own trail as an escape hatch. Existing split trails are not merged automatically — this only changes where new activity is recorded.

## [chronicle 0.9.4] - 2026-07-28

_tracks tag `chronicle-v0.9.4`_

### Changed

- **Chronicle's agents now carry a reasoning-effort tier tuned to their job.** The purely mechanical executors (messenger, seer, watcher, smith, hammerbearer, runesmith) run at low effort; the orchestrators that just sequence child spawns (oathkeeper, storykeeper) run at medium; the agents making real judgment calls (lawspeaker, annalist, skald) keep the default. No behavior change for users — this only affects how much the agents "think" per step.

## [chronicle 0.9.3] - 2026-07-28

_tracks tag `chronicle-v0.9.3`_

### Added

- **The release skill now detects a repo's branching workflow — git-flow or GitHub Flow.** The analyzer reads branch structure and hands the result to the release agents (Seer, Oathkeeper, Hammerbearer), so a coordinated release finishes correctly under either workflow instead of assuming git-flow.
- **The branch-guard hook no longer blocks a GitHub Flow release commit.** `check-branch.sh` now recognizes a release commit made under GitHub Flow and lets it through without the git-flow confirmation prompt, while still guarding plain commits to `main`/`master`.

### Changed

- **Release skill docs now explain git-flow vs. GitHub Flow** — branch naming and merge-strategy differences are spelled out so a reader picks the right release path for their repo.
- **All 11 agent definitions, 4 skills, and 5 references were rewritten to a plain, one-instruction-per-sentence style.** Sentences over 20 words dropped from 355 to 108 repo-wide; wording only, no trigger phrases or frontmatter changed. Four adversarial codex review rounds caught eight real defects the mechanical checks alone couldn't see — broken inline code spans, lost scope qualifiers, and a few spots where splitting a sentence had quietly turned a preference into a prohibition.

### Fixed

- **A truncated sentence in the release orchestrator's instructions is now complete.** `agents/seer.md` used to cut off mid-clause ("...already exists, and it."); it now correctly describes that `config` is the parsed `.chronicle/release.json`, `null` when the file doesn't exist.

## [dispatch 3.15.4] - 2026-07-28

_tracks tag `dispatch-v3.15.4`_

### Changed

- **All four skills (`preflight`, `flightplan`, `waypoints`, `autopilot`) and their nine reference docs were rewritten to a plain, one-instruction-per-sentence style.** The 5,600-word autopilot orchestrator spec saw the biggest gain — long sentences (20+ words) fell from 26 to 9. Wording only; no trigger phrases or frontmatter changed.

## [herdr 0.2.2] - 2026-07-28

_tracks tag `herdr-v0.2.2`_

### Changed

- **The herdr skill and all four reference docs (config, CLI, plugin development, agent orchestration) were rewritten to a plain, one-instruction-per-sentence style.** Wording only; no trigger phrases or frontmatter changed.

## [monitor 3.19.7] - 2026-07-28

_tracks tag `monitor-v3.19.7`_

### Changed

- **Cockpit's six reference docs, the `install` and `usage-dashboard` skills, and all three commands (`/monitor:nudge`, `/monitor:prune-logs`, `/thoughtful`) were rewritten to a plain, one-instruction-per-sentence style.** Wording only; no trigger phrases or frontmatter changed.

### Fixed

- **The scribe reference no longer points auto-logging at a step that doesn't exist.** `references/scribe.md` told the scribe agent to check "the sweep in Step 4", but that file only has three steps and the sweep is actually in Step 2 — a dangling reference that shipped in every version from 3.18.10 through 3.19.6.

## [relay 0.5.9] - 2026-07-28

_tracks tag `relay-v0.5.9`_

### Changed

- **The relay command docs (`/relay:claude-cli`, `/relay:codex`, `/relay:opencode`) now state the delegation protocol more explicitly**, reducing ambiguity about how a delegated run reports back.
- **The relay skill, both reference docs (`backends.md`, `live.md`), and all three command docs were rewritten to a plain, one-instruction-per-sentence style.** Wording only; no trigger phrases or frontmatter changed.

## [herdr 0.2.1] - 2026-07-24

_tracks tag `herdr-v0.2.1`_

### Fixed

- **`herd read` no longer crashes on a settled or idle pane.** Reading a pane whose agent had already gone quiet could throw `null is not an object (…).read'`, since a settled pane's agent read returns a null envelope. `read()` now falls back to a plain pane-buffer read (resolving the pane id via the pane list) so the buffer still surfaces instead of erroring out.

## [relay 0.5.8] - 2026-07-24

_tracks tag `relay-v0.5.8`_

### Changed

- **A killed live run can now be reattached and recovered.** relay prints the `result.md` path and the `herd read <agent>` recovery command to stderr _before_ the long poll begins, instead of only after it completes. If the foreground process gets cut off mid-run (e.g. by an exec time cap) rather than exiting cleanly, those recovery handles are already on screen — and, thanks to the herdr 0.2.1 fix above, `herd read` against the now-settled pane actually works.

## [herdr 0.2.0] - 2026-07-22

_tracks tag `herdr-v0.2.0`_

### Fixed

- **Spawn works again against herdr 0.7.5.** That release split spawning into a pane/tab creation step followed by a separate `agent start`, but the newly created pane isn't always ready to host an agent the instant it appears — spawn could fail outright with `agent_pane_busy`. Spawn now retries until the pane is ready. This also silently broke relay's live-pane mode, which was quietly falling back to headless execution instead of opening a visible pane — that path is fixed too.

### Added

- **Agent panes and tabs opened by `spawn` no longer show the shell startup banner by default** (a caller can still opt back in). Agent panes aren't meant for a human to read, and the banner was cluttering `herd read` output.

## [herdr 0.1.8] - 2026-07-22

_tracks tag `herdr-v0.1.8`_

### Changed

- **The `herd.ts` wrapper now tracks herdr 0.7.5's CLI surface.** `send()` uses `agent prompt` for prompt injection instead of a manual send-plus-Enter, and `spawn()` explicitly sequences `pane split` then `agent start --pane` for correct pane lifecycle. Reference docs and tests were updated to match.

## [chronicle 0.9.2] - 2026-07-22

_tracks tag `chronicle-v0.9.2`_

### Fixed

- **Chronicle's commit, PR, and release flows could fail outright with "Agent exists but is not enabled in this context" — no commit, nothing staged, nothing released.** Claude Code 2.1.217 changed nested sub-agent spawning to be disabled by default, and Chronicle's whole topology is orchestrator-shaped (main agent → orchestrator → children), so every flow tripped the new limit. Chronicle now owns this prerequisite itself: a new `SessionStart` hook writes `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` into `~/.claude/settings.json` whenever it's missing or too low, and only ever raises the value — never lowers it, since the setting is shared globally and shrinking it could break other plugins. **The fix needs a restart to take effect:** the env var is read once at session start, so the very session whose hook performs the write is still running without it — running a Chronicle command again in that same session will still fail and can look unfixed.

### Added

- **The install skill can now repair the spawn-depth setting by hand, not just via the automatic hook.** `check` / `dry-run` / `apply` modes let you inspect or apply the fix yourself instead of waiting on the next session start.

## [chronicle 0.9.1] - 2026-07-22

_tracks tag `chronicle-v0.9.1`_

### Fixed

- **Chronicle's commit, PR, and release flows declared their orchestrators' spawn permission using a scoped form** — `tools: ["Agent(chronicle:watcher)", …]`. All three roles (Lawspeaker, Storykeeper, Oathkeeper) now declare unscoped `tools: ["Agent", "Read"]` instead. _Correction (chronicle 0.9.2): this entry originally claimed the scoped form left the orchestrators read-only and unable to spawn at all. A later live probe on Claude Code 2.1.217 showed that's wrong — the scoped form does grant the Agent tool; it just doesn't restrict which agent types can be spawned. The orchestrators' actual breakage was the harness's new nested-subagent-spawn-depth default, fixed in chronicle 0.9.2, not this frontmatter. Switching to the unscoped form is still the right shape — the scoped form reads as a guarantee it doesn't provide — it just wasn't a fix for the read-only symptom originally described here._

### Changed

- **Orchestrator spawn scope is now governed by each agent's `## Child protocol` prose** ("spawn exactly one X, then one Y; never spawn helpers, replacements, or both children together") rather than by frontmatter. This is not a loosening — the scoped frontmatter form never enforced anything; it only appeared to.

## [chronicle 0.9.0] - 2026-07-20

_tracks tag `chronicle-v0.9.0`_

### Added

- **Commit analysis now applies a diff budget on large changesets.** When a change set produces a very large diff, the commit skill's analysis engine now caps how much diff it feeds into downstream decision-making instead of passing the whole thing through unbounded, avoiding slow or degraded analysis on big commits.

### Changed

- **More reliable agent orchestration across commit, pr, and release.** All six chronicle agent roles (Claude and Codex definitions alike) now consistently handle the asynchronous nature of agent spawning — a spawn returns a launch receipt rather than an immediate result, and the agent resumes only once notified — reducing the chance of a hang or a silent no-op being mistaken for success.
- **Skill guides now include ground-truth verification steps.** The commit, pr, and release skill docs spell out how to independently confirm a run actually did what it claims, making it easier to catch a bad result before trusting it.

## [monitor 3.19.6] - 2026-07-19

_tracks tag `monitor-v3.19.6`_

### Fixed

- **`/thoughtful` auto-logging could write decision-trail entries to the wrong session.** The background fork running `/cockpit scribe` used to resolve the live session itself, but a background fork can get its own transcript (and on Codex its own newer thread), so entries sometimes landed on that child session instead of the one you were actually working in. The parent session id is now resolved before the fork spawns and passed to every scribe call explicitly; a fork that's missing this id now fails loudly instead of silently logging to the wrong place. Manual `/cockpit scribe` invocations are unaffected.

## [relay 0.5.7] - 2026-07-19

_tracks tag `relay-v0.5.7`_

### Fixed

- **`/relay` live mode no longer refuses to run when relaying from a sibling repo or a different project.** Cross-project callers used to fall back to a strict cwd match that couldn't succeed, losing the visible live tab. Relay now also accepts an inherited Herdr workspace/tab/pane identity when it uniquely matches one active agent of the expected type, even if the cwd differs — while still falling back to the cwd check (and refusing) on any id mismatch or ambiguous match, preserving the original stale-id protection.

## [monitor 3.19.5] - 2026-07-17

_tracks tag `monitor-v3.19.5`_

### Fixed

- **Codex Stop hooks no longer fail when the cockpit scribe emits a reminder.** Monitor now uses Codex's supported `systemMessage` output under `PLUGIN_ROOT` while preserving Claude Code's `additionalContext` schema.

## [relay 0.5.6] - 2026-07-17

_tracks tag `relay-v0.5.6`_

### Fixed

- **`/relay` no longer fails to spawn a live Herdr pane when invoked from a nested working directory.** Herdr reports the _pane's_ cwd (where it was opened), while relay runs from wherever the agent actually is — often a subdirectory or sub-agent cwd underneath it. Caller resolution previously required an exact cwd match and rejected these valid nested cases, including ones with a perfectly good inherited pane ID; it now matches "pane cwd is an ancestor of (or equal to) the caller cwd," picking the deepest containing pane, while still hard-failing on genuine equal-depth ambiguity.

## [monitor 3.19.4] - 2026-07-17

_tracks tag `monitor-v3.19.4`_

### Changed

- **Session-start guidance and scribe nudges now also run under Codex**, via a bundled Codex-specific hooks manifest, matching the behaviour Claude Code sessions already had. The Stop-hook nudge is now guarded against firing recursively when a Stop hook re-triggers itself.

## [herdr 0.1.7] - 2026-07-16

_tracks tag `herdr-v0.1.7`_

### Added

- **Herdr popup terminals are now fully documented for custom keybindings and plugins.** The reference covers `popup` commands and placement, cell or percentage sizing, half-terminal defaults, and session-modal input behavior.

### Changed

- **Herdr guidance now reflects the 0.7.4 CLI and configuration surface.** Updated references cover new terminal, metadata, detection, integration, UI, and remote-keybinding options, and clarify that popups are not Herdr panes and cannot be targeted through pane or agent APIs.

## [herdr 0.1.6] - 2026-07-16

_tracks tag `herdr-v0.1.6`_

### Fixed

- **Relay can now identify the active Herdr caller even when inherited pane or workspace values are stale.** Herdr exposes the foreground agent directory so live delegation follows the current caller instead of an outdated pane.

## [relay 0.5.5] - 2026-07-16

_tracks tag `relay-v0.5.5`_

### Fixed

- **Live Relay sessions now open in the active caller's Herdr workspace.** Relay validates inherited pane IDs against current Herdr state, recovers from stale values when there is one clear match, and safely avoids spawning when the caller is ambiguous.

## [chronicle 0.8.2] - 2026-07-14

_tracks tag `chronicle-v0.8.2`_

### Changed

- **Skill manifests restructured for more precise triggering** — `commit`, `pr`, `release`, and `install` now split `description` (one-line what) from `when_to_use` (decision boundaries), dropping redundant trigger phrases in favor of semantic matching. Re-confirmed human-invoked-only guards on `commit`/`pr`/`release`; `install` is now labelled `[codex only]`.

## [dispatch 3.15.3] - 2026-07-14

_tracks tag `dispatch-v3.15.3`_

### Changed

- **Skill manifests restructured for more precise triggering** — `preflight`, `flightplan`, `waypoints`, and `autopilot` now split `description` from `when_to_use`, spelling out how the four skills hand off to each other (preflight → flightplan → autopilot, with waypoints above flightplan) instead of relying on trigger-phrase lists.

## [herdr 0.1.5] - 2026-07-14

_tracks tag `herdr-v0.1.5`_

### Changed

- **Skill manifest restructured for more precise triggering** — `description` now states what herdr help covers; `when_to_use` separately states config/CLI/plugin-dev help vs. in-pane agent orchestration (gated on `HERDR_ENV=1`).

## [monitor 3.19.3] - 2026-07-14

_tracks tag `monitor-v3.19.3`_

### Changed

- **`cockpit`, `install`, and `usage-dashboard` skill manifests restructured for more precise triggering** — each now splits `description` from `when_to_use`, dropping redundant trigger-phrase lists in favor of semantic matching; existing behavioral guards (opt-in only for `cockpit`, command-triggered only for `install`) are unchanged but restated more clearly.

## [relay 0.5.4] - 2026-07-14

_tracks tag `relay-v0.5.4`_

### Changed

- **Skill manifest restructured for more precise triggering, and the capability matrix fixed** — `when_to_use` now correctly states `image` is codex-only and inverts a previously-backwards negative-trigger boundary (asking another harness to do work now fires the skill; a passing mention like "codex said…" doesn't); `argument-hint` updated to match.

## [chronicle 0.8.1] - 2026-07-14

_tracks tag `chronicle-v0.8.1`_

### Changed

- **`/commit` and `/release` now show argument hints in slash-command autocomplete** — `commit [simple]` and `release [auto|auto push] [version|component...]` — so you can see the expected shape before typing. No behavior change.

## [dispatch 3.15.2] - 2026-07-14

_tracks tag `dispatch-v3.15.2`_

### Changed

- **`/preflight`, `/flightplan`, `/waypoints`, and `/autopilot` now show argument hints in slash-command autocomplete** — `preflight [topic]`, `flightplan [topic]`, `waypoints [project]`, `autopilot <slug|path>` — so you can see the expected shape before typing. No behavior change.

## [monitor 3.19.2] - 2026-07-14

_tracks tag `monitor-v3.19.2`_

### Changed

- **`/cockpit` now shows an argument hint in slash-command autocomplete** — `cockpit [scribe|restart]` — so you can see the expected shape before typing. No behavior change.

## [relay 0.5.3] - 2026-07-14

_tracks tag `relay-v0.5.3`_

### Changed

- **`/relay` now shows an argument hint in slash-command autocomplete** — `relay <codex|opencode|claude> <delegate|review|image> [task]` — so you can see the expected shape before typing. No behavior change.

## [monitor 3.19.1] - 2026-07-14

_tracks tag `monitor-v3.19.1`_

### Added

- `/cockpit restart` is now documented as a first-class skill mode (the CLI command already worked — agents just weren't taught it). The new procedure covers running it in the foreground, `--port`/`--no-open` flags, how to read exit codes, and a caveat: restarting refreshes the daemon only, not an already-running session's cockpit channel process.

### Removed

- Dropped two stale cockpit docs — an unbuilt backlog wishlist and a README that had drifted out of sync with the root README. Cockpit setup docs now live in one place: the root README plus the skill's `SKILL.md`.

## [chronicle 0.8.0] - 2026-07-14

_chronicle is independently versioned; this entry tracks the `chronicle-v0.8.0` tag._

### Added

- **Chronicle now opens correct PRs when you're working from a fork.** It detects fork remotes, qualifies the head ref as `owner:branch`, resolves the real push-remote URL, and can target an explicit repo — so cross-fork PRs no longer land on the wrong branch or repo.
- **PR and release workflows register their own Codex agent roles.** Both flows now work even when the Codex runtime only exposes generic nested agents.
- **Chronicle remembers each repository's PR workflow choices.** Once you've picked a workflow, the choice is persisted (as a locale-neutral config commit) and honored by branch guards on future runs.

### Changed

- **PR base branch selection is now correct by default.** The base is resolved from the branch's real fork point, `hotfix/` and `release/` branches are routed to `main`, and an explicit base is now required rather than silently falling back — the `--base auto` behavior moved into the analyzer.
- **The skald's Mermaid diagrams are now constrained to syntax GitHub can actually render.** An earlier regex-based lint attempt was withdrawn after turning out to be unsound.

### Fixed

- **Reading cockpit's decision log no longer discards sibling entries when one log file is unreadable.**

## [monitor 3.19.0] - 2026-07-14

_monitor is independently versioned; this entry tracks the `monitor-v3.19.0` tag._

### Added

- **A stale monitor process reaper now runs on session start**, cleaning up leftover monitor processes without ever touching the usage dashboard.

### Fixed

- **Fixed a cockpit channel process leak and an inbox ping-pong CPU spin.**
- **Real messages no longer wait behind the poll floor**, so they're delivered promptly.
- **Stale sessions no longer roll configuration back**, preventing lost settings changes.

## [relay 0.5.2] - 2026-07-14

_relay is independently versioned; this entry tracks the `relay-v0.5.2` tag._

### Changed

- **Clarified relay's `--scope` behavior for code review tasks**: docs now correctly note that Claude's `/code-review` drops `--scope` rather than enforcing it, and that `--scope` is only advisory on opencode.
- **Unified how relay handles review tasks internally across backends**, for more consistent behavior going forward.

## [monitor 3.18.10] - 2026-07-13

_monitor is independently versioned; this entry tracks the `monitor-v3.18.10` tag._

### Fixed

- **Long session titles no longer stretch the Cockpit flight container.** Title labels are capped at 288px, still shrink responsively, and retain their existing single-line ellipsis behavior.

## [monitor 3.18.9] - 2026-07-13

_monitor is independently versioned; this entry tracks the `monitor-v3.18.9` tag._

### Fixed

- **Cockpit session titles now persist after sessions end.** Existing registry entries receive one provider-specific historical lookup when empty, misses are remembered to prevent repeated transcript scans, and a later live title can still refresh the stored value.

## [monitor 3.18.8] - 2026-07-12

_monitor is independently versioned; this entry tracks the `monitor-v3.18.8` tag._

### Added

- **Cockpit’s session rail now shows provider-native session titles.** Claude, Codex, and OpenCode sessions are easier to identify at a glance, while long titles stay on one line with an ellipsis and remain available in full on hover.

## [chronicle 0.7.1] - 2026-07-12

_chronicle is independently versioned; this entry tracks the `chronicle-v0.7.1` tag._

### Fixed

- **Codex commit workflows now work when the runtime exposes only generic nested agents.** Chronicle preserves the Lawspeaker, Watcher, and Runesmith boundary by loading each role from its stable installed TOML instead of requiring a named-role selector.

## [monitor 3.18.7] - 2026-07-12

_monitor is independently versioned; this entry tracks the `monitor-v3.18.7` tag._

### Changed

- **The cockpit flight panel now uses a wider responsive footprint.** More dashboard space is available for flight details without changing the surrounding workflow.

## [chronicle 0.7.0] - 2026-07-11

_chronicle is independently versioned; this entry tracks the `chronicle-v0.7.0` tag._

### Added

- **Chronicle commit workflows can now use native Codex named agents.** The Lawspeaker, Watcher, and Runesmith roles have dedicated Codex model mappings and an idempotent install skill that preserves existing configuration while registering the trio at stable paths.

### Changed

- **`/chronicle:commit` now routes Codex through the same delegated topology as Claude.** Missing roles produce a clear install instruction instead of silently falling back while claiming named-agent execution.

## [monitor 3.18.6] - 2026-07-11

_monitor is independently versioned; this entry tracks the `monitor-v3.18.6` tag._

### Fixed

- **Decision-log reminders now stay out of automated work.** Relay workers, SDK/headless sessions, and subagents skip both SessionStart guidance and Stop nudges, while interactive main sessions keep the reminder.

## [relay 0.5.1] - 2026-07-11

_relay is independently versioned; this entry tracks the `relay-v0.5.1` tag._

### Fixed

- **Relay now marks both headless and live delegated processes explicitly.** Claude workers can suppress interactive-only hooks without losing inherited environment such as `PATH` or `HOME`.

## [chronicle 0.6.0] - 2026-07-09

_chronicle is independently versioned; this entry tracks the `chronicle-v0.6.0` tag._

### Added

- **`/chronicle:commit` gained a `simple` mode.** Say "simple", "one commit", "single commit", or "快速 commit" and it forces a single commit for the whole change set, skipping the usual automatic simple-vs-atomic decision tree.

## [monitor 3.18.5] - 2026-07-09

_monitor is independently versioned; this entry tracks the `monitor-v3.18.5` tag._

Internal tooling hardening only — no user-facing behaviour change. The cockpit diagram lint now validates Mermaid source through a real parser (via happy-dom) instead of an approximation, and the install skill's setup gained a matching happy-dom precheck.

## [monitor 3.18.4] - 2026-07-08

_monitor is independently versioned; this entry tracks the `monitor-v3.18.4` tag._

### ✨ Added

- **New `cockpit prune [--days N] [--dry-run]` CLI command** cleans up decision-log clutter: cockpit's registry already reaps stale entries every 14 days, but the on-disk `.cockpit/logs/*.jsonl` files were never removed, so orphaned logs piled up without bound. Prune now trashes log files whose last signal (registry heartbeat or file mtime, whichever is newer) is older than the cutoff, and drops matching or dangling registry entries — always via `trash`, never a hard delete.
- **New `/monitor:prune-logs` slash command** fronts the CLI with a safe confirmation flow: it always previews the plan with `--dry-run` first and only deletes after you confirm.

## [chronicle 0.5.3] - 2026-07-08

_chronicle is independently versioned; this entry tracks the `chronicle-v0.5.3` tag._

### 🐛 Fixed

- **`/chronicle:release`'s changelog step now correctly diffs from the previous release** instead of silently falling back to the entire repo history — `lastTag` is now threaded all the way through the release skill's internal handoff.
- **Release-fact gathering no longer breaks on paths containing spaces or shell metacharacters**, and a git failure while counting commits is now surfaced as a real error instead of being reported as "no changes."
- **Version bumps in minified JSON files no longer touch the wrong `"version"` field** when a nested `"version"` key appears before the top-level one.
- **Tag-template matching now respects the configured pattern precisely**, so version-first or non-terminal `{version}` tag templates (not just simple trailing-version ones) resolve to the correct previous tag.
- Internal cleanup: an unused raw shell helper was removed, and the release fact-gathering step now returns only its computed results instead of an extra raw tag list.

## [chronicle 0.5.2] - 2026-07-07

_chronicle is independently versioned; this entry tracks the `chronicle-v0.5.2` tag._

### 🔧 Changed

- **Internal sub-agent names were renamed to Norse mythology (e.g. `manager` → `lawspeaker`, `writer` → `runesmith`), aligning with the odin plugin family's naming.** Purely internal — no user-facing behaviour changed.

## [chronicle 0.5.1] - 2026-07-07

_chronicle is independently versioned; this entry tracks the `chronicle-v0.5.1` tag._

### ✨ Added

- **`/chronicle:release` can now cut coordinated multi-component releases natively.** A single invocation drives several components through one shared version gate and produces one bump commit plus one `develop → main` merge carrying all of the scoped tags together — replacing the previously hand-driven, one-component-at-a-time coordination. The pure version-analysis core is untouched, so its existing test coverage still holds.
- **New branch-guard hook (`check-branch.sh`)** asks for confirmation before a `git commit` lands directly on the git-flow production branch, helping catch an accidental commit to `main`/`master`. It fails open when `jq` isn't installed and respects a configured `gitflow.branch.master`, falling back to `main`/`master` otherwise.

## [monitor 3.18.3] - 2026-07-07

_monitor is independently versioned; this entry tracks the `monitor-v3.18.3` tag._

### 🔧 Fixed

- **Cockpit's Mermaid diagram linter now catches unterminated parallelogram/trapezoid shapes** — labels like an unquoted slash command (`[/release]`) no longer slip past the diagram-lint check silently; the case is now flagged with test coverage and a note in the diagram reference guide.

## [chronicle 0.5.0] - 2026-07-07

_chronicle is independently versioned; this entry tracks the `chronicle-v0.5.0` tag._

### ✨ Added

- **New `/chronicle:release` skill** — cuts a release end-to-end: bumps version files, writes the CHANGELOG entry, and (in auto mode) commits, merges, tags, and pushes. Auto-detects whether the repo is versioned whole-repo or per-component and remembers the shape in a committed `.chronicle/release.json` after a one-time interview, so every later run just reads it instead of re-guessing.
- **Three modes from the invocation**: `/chronicle:release` (prepare — bump + changelog + verify, then stop for review); `auto` (also commits, merges `develop → main`, tags, and merges back — local only); `auto push` (the above plus pushing branches and the tag). A version or component token can follow any mode to skip that part of the gate.
- **Capture-group version-file patterns** (Rails-friendly) let a release unit's version live in files beyond `plugin.json`, e.g. a Ruby `VERSION = "x.y.z"` constant, via a configurable regex with a capture group.
- **Nested no-Bash orchestrator** mirroring the existing commit/pr skills: a `releaser` custom agent spawns `surveyor` (read-only release-fact gathering), `bumper` (persists config + applies + verifies version bumps), `chronicler` (writes the Keep-a-Changelog entry from `git log`), and `finisher` (commit/merge/tag/push in auto mode) — keeping git and script output out of the main conversation.

## [monitor 3.18.2] - 2026-07-07

_monitor is independently versioned; this entry tracks the `monitor-v3.18.2` tag._

### ✨ Added

- **Cockpit prep mode** for orchestration setup.

### 🔧 Changed

- **Cockpit dashboard body font-size bumped from 14px to 16px** for better readability.

### 📖 Docs

- **Cockpit reference restructure** — usage-dashboard docs consolidated into a README, Mermaid diagram guidance extracted into its own cockpit reference, the `claude.md` reference renamed to `claude-cli.md` (avoids a macOS case-collision with `CLAUDE.md`), and the codex reference now points at the selected mode reference (`pilot.md` / `scribe.md`) instead of the shared `SKILL.md`.

## [herdr 0.1.4] - 2026-07-07

_herdr is independently versioned; this entry tracks the `herdr-v0.1.4` tag._

### 🔧 Changed

- **New agent tabs now open in the caller's workspace, not the focused one.** `herd.ts`'s new-tab spawn (`startInNewTab`) defaults `tab create --workspace` to the caller's `HERDR_WORKSPACE_ID` when no explicit `workspace` is given. Previously a tab spawned while you were viewing a _different_ herdr workspace landed in that workspace; now it stays pinned to where the delegating agent lives (fixes relay live-pane delegations opening in the wrong workspace). An explicit `opts.workspace` still wins.

## [dispatch 3.15.1] - 2026-07-07

_dispatch is independently versioned; this entry tracks the `dispatch-v3.15.1` tag._

### 🔧 Changed

- **autopilot live dev driver waits longer before giving up.** The live delegate now passes `--wait-timeout 900000` (15 min, up from relay's 10-min default). Since relay's poll loop returns the instant the result lands, the bigger budget costs nothing for normal-speed tasks and only extends patience for genuinely-long ones — so a `pending` outcome now reliably means a pathological/runaway task (correctly retried/escalated) rather than a slow-but-fine one being killed prematurely.

## [relay 0.5.0] - 2026-07-07

_relay is independently versioned; this entry tracks the `relay-v0.5.0` tag._

### ✨ Added

- **`--keep-pane` flag** — keep a successful live pane open for follow-up conversation. Without it, relay now closes the pane after collecting a verified result.

### 🔧 Changed

- **Live pane closes by default after a verified result.** Previously a successful live run always left the pane open; now relay closes it once the agent has settled and the result-file marker verifies the answer (best-effort — a close failure never downgrades a verified success). Failures and pending timeouts still leave the pane open for postmortem.
- **Status-aware timeout.** At the poll timeout, relay now checks the agent's herdr status: a still-`working`/`blocked`/unknown pane returns `pending` as before, but a pane that has already settled (`idle`/`done`) without a verified result returns a failure instead of misreporting "still running".

### 📖 Docs

- **Live-vs-headless guidance** added to `references/live.md` + `SKILL.md`: editing capability is identical, so `--headless` needs a genuine reason (nested delegation / no live seam / no pane surface); and relay is a single blocking call, so don't poll its output while it runs.

## [dispatch 3.15.0] - 2026-07-07

_dispatch is independently versioned; this entry tracks the `dispatch-v3.15.0` tag._

### ✨ Added

- **autopilot live dev engine (opt-in).** When the external dev engine (codex/opencode) is selected and the session runs inside herdr (`HERDR_ENV=1` + a resolvable `relay.ts`), autopilot can run the dev step in a visible herdr live pane via relay instead of the headless `<engine>-run.ts` wrapper. Gated by `CFG.liveDevEngine` + absolute `CFG.relayPath`, surfaced as a scout-time question; **headless stays the default** and the fallback path is byte-identical. The review lens always stays headless.

### 🔧 Changed

- **Pending semantics for the live dev driver.** A relay pending report is treated as a failed gate attempt (logged with the agent name and a pane-left-open-for-postmortem note); the task's `## Verification` remains the real correctness gate. Relay's default 10-minute poll budget is kept as-is — decomposed flightplan tasks are small by design, so needing longer signals decompose-further or escalate-to-Opus.

## [herdr 0.1.3] - 2026-07-07

_herdr is independently versioned; this entry tracks the `herdr-v0.1.3` tag._

### 📖 Docs

- **`herd.ts` docblock verb count fixed** — corrected to say seven verbs, not five.
- **herdr 0.7.1 verification headers** added to `cli.md`, `config.md`, and `plugin-development.md` references.
- **Agent-orchestration spawn recipe fixed** and `SKILL.md` trigger docs trimmed.

## [relay 0.4.0] - 2026-07-07

_relay is independently versioned; this entry tracks the `relay-v0.4.0` tag._

### ✨ Added

- **`relay config set-model <backend> <mode> <model>`** — a new subcommand that validates the backend against the registry and the mode against `delegate|review|image`, then merge-writes the default model into `~/.config/q-lab/cc-plugins/relay/config.json` (preserving existing keys). Replaces error-prone agent hand-edits of the config JSON with deterministic script work.

### 📖 Docs

- **Live-pane mode docs extracted** from `SKILL.md` into a dedicated `references/live.md`.
- **Renamed `/relay:claude` command to `/relay:claude-cli`** to avoid an APFS case-insensitive filename collision with `CLAUDE.md`.

## [dispatch 3.14.0] - 2026-07-07

_dispatch is independently versioned; this entry tracks the `dispatch-v3.14.0` tag._

### ✨ Added

- **`score-task --json`** — the flightplan scoring gate now supports a `--json` flag (`toJsonResult()` helper) that emits a machine-readable verdict, so callers no longer need to parse human-facing text.
- **`next-ready` returns task file paths.** `ReadyRef` gains a `path` field (sourced from a new `pathByRef` map), so callers get a ready task's file location directly instead of re-deriving it.

### 🔧 Changed

- **autopilot orchestrator drops inline scoring.** The orchestrator's `scoreInline()` helper is gone; gate decisions now call `score-task.ts --json` directly. `JUDGE_SCHEMA` was reshaped to carry scores plus a nested `verdict` object instead of the full rubric, and `READY_SCHEMA` now requires the `path` field sourced from `next-ready`.
- **flightplan and waypoints docs** updated to document the new `--json` flag and `path` field, with outdated inline-scoring prose removed.

## [chronicle 0.4.0] - 2026-07-07

_chronicle is independently versioned; this entry tracks the `chronicle-v0.4.0` tag._

### ✨ Added

- **Bounded diffs in the commit analyzer.** `analyze-changes.ts` now caps unified diffs at 400 lines (`capDiff()`, with a truncation footer noting total +/- counts) and skips inlining untracked files over 256 KiB, so a single huge file or diff can no longer blow up the commit-analysis payload. Also adds a `summary` field to the analysis result.
- **Branch analyzer error handling.** `analyze-branch.ts`'s `main()` now captures the actual error (`fallbackPayloadForError()`) instead of swallowing it silently, so a failed analysis reports why in its fallback payload and JSON output instead of just going blank.

### 📖 Docs

- **`DESIGN.md`** documents the current agent-spawn topology (Manager as a custom agent with the `Agent` tool; analyst/writer as Haiku leaves) and the rationale behind it. Agent prompts and the commit `SKILL.md` were trimmed to match.

## [monitor 3.18.1] - 2026-07-06

_monitor is independently versioned; this entry tracks the `monitor-v3.18.1` tag._

### 🐛 Fixed

- **Pricing refresh no longer 500s.** `POST /api/pricing/refresh` (the dashboard's "refresh pricing" button) threw `ReferenceError: dirname is not defined` on every call — `refreshPricingOverride` in `usage-dashboard/scripts/api.ts` used `dirname()` to create the override directory, but only `join` was imported from `node:path`. Added `dirname` to the import. The bug only surfaced on the code path that creates `~/.config/cc-dashboard/` when it doesn't yet exist, which is why it looked intermittent. Note: Fable 5 and Opus 4.8 aren't in the static `pricing-defaults.json` — they resolve via the OpenRouter live fetch and land in the user override once a refresh succeeds.

## [monitor 3.18.0] - 2026-07-05

_monitor is independently versioned; this entry tracks the `monitor-v3.18.0` tag._

### ✨ Added

- **Write-time lint for `--diagram` Mermaid source.** `cockpit log` / `cockpit scribe` now lint the diagram before anything is written (new `scripts/diagram-lint.ts`): unknown diagram-type first line, unbalanced brackets, unknown `:::` classes, and unquoted `()` inside `[...]` labels each exit non-zero with a fix hint. This closes a real feedback gap — Mermaid's parser is DOM-bound, so a broken diagram used to fail silently at render time where the authoring agent could never see it; now the author fixes it on the spot. Deliberately conservative: sequence async arrows (`-)`), cylinder shapes (`[(db)]`), quoted labels, frontmatter, and mindmap cloud/bang shapes all pass. The type whitelist is the vendored mermaid v11 bundle's complete keyword set, drift-guarded by a test that checks every entry against the bundle.
- **Download a decision-card diagram as SVG.** The diagram lightbox gained an "SVG ⤓" button: it exports the exact sanitized SVG on display (no re-render), bakes the Night Flight card surface colour onto the root so the dark ink stays readable outside the dashboard (GitHub READMEs, PR bodies), and names the file from the card headline (`cockpit-<title>.svg`).
- **Diagram authoring guidance in the cockpit references** (inspired by reviewing the archify skill): a shape→Mermaid-type selection table (state machine → `stateDiagram-v2`, call chain → `sequenceDiagram`, decision tree → `flowchart TD`, before/after → two `subgraph`s) and layout discipline for glance-sized decision-card diagrams — one main path, sparse event-like edge labels, detail in `--facet`/`--text` rather than extra arrows, ~12-edge budget.

## [dispatch 3.13.0] - 2026-07-04

_dispatch is independently versioned; this entry tracks the `dispatch-v3.13.0` tag._

### ✨ Added

- **waypoints** — a fourth dispatch skill: a rolling-wave milestone-roadmap tier above flightplan. Writes
  `docs/<proj>/WAYPOINTS.md` (milestones + `[x]`/`[~]`/`[ ]` status), a `waypoints.ts` CLI
  (`active` / `leg-scaffold` / `advance`), and a flightplan "waypoint mode" that plans one leg at a time
  into `docs/<proj>/legs/NN-slug/`. Tracks the scoped tag `dispatch-v3.13.0`.

### 🔧 Changed

- **flightplan** (0.6.0) — gains waypoint mode; `flightplan-lint.sh` now lints nested leg task files.

## [dispatch 3.12.2] - 2026-07-04

_dispatch is independently versioned; this entry tracks the `dispatch-v3.12.2` tag._

### ✨ Added

- **autopilot — choose the model for the final-review `/simplify` lenses.** New `CFG.reviewLensModel` option (`'opus'` default, or `'fable'` for Claude Fable 5), surfaced as a Step-2 pick alongside the dev engine and cross-vendor reviewer. It routes through the orchestrator's `MODEL.reviewLens`, so it affects **only** the four final-review quality lenses (reuse / simplification / efficiency / altitude); the fixer and rubric judge stay Opus, keeping the dev≠judge gate stable. Named for its true blast radius (`reviewLensModel`, not `finalReviewModel`).

## [chronicle 0.3.2] - 2026-07-04

_chronicle is independently versioned; this entry tracks the `chronicle-v0.3.2` tag._

### 🐛 Fixed

- **`chronicle:commit` no longer crashes on commit-less repositories.** `analyze-changes.ts` ran `git log --oneline -10` inside a `Promise.all`; in a freshly `git init`'d repo with no commits, git exits non-zero ("your current branch does not have any commits yet") and Bun's `$` shell rejects, so the whole analysis aborted with exit 128 — blocking the first commit on any new project. The `git log` call now `.catch(() => "")`s, so a missing history resolves to an empty `recentCommits` array and the changeset analysis proceeds normally.

## [monitor 3.17.0] - 2026-07-04

_monitor is independently versioned; this entry tracks the `monitor-v3.17.0` tag._

### ✨ Added

- **Optional remote usage export — push your Claude + Codex quota snapshot to an external dashboard.** The statusline collector gained a tertiary trigger, `nudgePush()`, that spawns a detached, 2-min-throttled `push-usage.ts` worker to POST the latest usage-window snapshot (`{ capturedAt, claude, codex }`) to a remote relay such as an n8n webhook — so an external display (e.g. a TRMNL e-ink dashboard) can show current quota/usage without running the dashboard. It exports **only** usage-window data — never transcripts, message content, or project/session lists. Fully opt-in: nothing runs unless `LLM_QUOTA_INGEST_URL` is set, so existing users see zero behavior change. `LLM_QUOTA_INGEST_SECRET`, if set, is sent as the `X-Auth-Token` header. Like the rollup nudge, the push is detached + throttled so statusline rendering never waits on (or fails because of) the network call or the Codex usage API. `readUsageLimits()` / `readCodexUsageLimits()` are now exported from `api.ts` so the worker reuses the existing cache logic instead of duplicating it.

## [herdr 0.1.2] - 2026-07-02

_herdr is independently versioned; this entry tracks the `herdr-v0.1.2` tag._

### ✨ Added

- **New-tab spawns are now labelled.** `spawn({ newTab: true })` labels the tab it creates (via `tab create --label`) so you can tell at a glance what each tab is for. Defaults to the generated agent name (e.g. `relay-codex-delegate-8b6f` — encodes role + a unique suffix); override with `tabLabel` / `herd spawn --tab-label "PR #42 review"`. relay live runs get labelled tabs for free (no relay change needed).

## [herdr 0.1.1] - 2026-07-02

_herdr is independently versioned; this entry tracks the `herdr-v0.1.1` tag._

### ✨ Added

- **`spawn({ newTab: true })` / `herd spawn --new-tab` — start an agent in its own tab, not a split.** herdr has no "start an agent in a fresh empty tab" primitive, so the wrapper does the dance: capture the focused tab → `tab create --no-focus` → `agent start --tab <new>` → close the leftover shell root pane → restore focus (`agent start --tab` steals focus despite `--no-focus`). The caller's pane keeps its full size.
- **`keys` verb — send bare key chords with no text.** `herd.keys(target, "enter")` submits whatever already sits in the input box; `herd.keys(target, "ctrl+a", "ctrl+k")` clears a line. Wraps `pane send-keys` (re-resolving name → pane id first), filling the gap left by `send`, which always types text before the Enter.

### 🐛 Fixed

- **`herd.send` no longer races the TUI: a settle pause before pressing Enter.** Submitting immediately after writing the prompt text could get the Enter swallowed by a TUI still processing the pasted input (seen live with codex: the bootstrap sat in the input box, never submitted, and the agent idled forever). `send` now waits 400 ms between the text write and the `pane send-keys … enter` — tune or disable via `HERD_SUBMIT_SETTLE_MS`. Applies to `spawn --task` too (it submits through the same path).

## [relay 0.3.0] - 2026-07-02

_relay is independently versioned; this entry tracks the `relay-v0.3.0` tag._

### ✨ Added

- **Live-pane execution inside herdr — delegates and reviews you can watch and take over.** When relay runs inside herdr (`HERDR_ENV=1`), `delegate` and `review` now spawn the backend's **interactive TUI** (`codex` / `claude` / `opencode`) in a visible sibling pane instead of a blocking headless spawn, driven through the herdr plugin's `herd.ts` wrapper. The full prompt rides a `live-prompt.md` file (a one-line bootstrap is all the pane receives — multi-line TUI sends submit prematurely), and the answer comes back via a result-file contract: the delegate writes its complete final markdown to `result.md` ending with an exact end-marker line, and relay polls for agent-**settled** (`idle` _or_ `done` — codex parks at `done` after answering) + marker, and self-heals a lost bootstrap delivery (pane never leaves idle, no result file → re-send the whole bootstrap line, at most twice; covers both a swallowed Enter and text the TUI dropped while starting up). stdout stays the clean answer; live metadata (agent name, keep/close hint) rides stderr. In live mode, review always uses the prompt strategy — a git-ref scope becomes a produce-the-diff-yourself instruction (`git diff <ref>...` / `git show <sha>`). `image` stays headless/native.
- **`--headless` and `--wait-timeout <ms>` flags.** `--headless` forces the classic flow even inside herdr (essential for nested delegation — a live-delegated agent inherits `HERDR_ENV=1`); `--wait-timeout` bounds the live poll (default 10 min). A run that outlives the timeout is **not a failure**: relay exits 0 with a `pending` report of copy-pasteable follow-ups (`herd wait/read/close` + `cat result.md`) and never kills or closes the pane. Pane lifecycle after success is the calling agent's call (AskUserQuestion close-or-keep, per SKILL.md).
- **No hard herdr dependency.** `herd.ts` is resolved at runtime (`HERD_SCRIPT_PATH` override → repo-sibling checkout → both harnesses' plugin caches, newest version first) and dynamically imported only when the live path is taken; anything unresolvable degrades to one stderr note + the unchanged headless flow, so relay stays portable to machines without the herdr plugin. Headless fallback is double-run-safe: a spawn that throws after partially creating its pane is detected via an agent-list diff (new `relay-<backend>-<mode>-*` name), and relay then reports the error instead of re-running the task headless (found by a codex live review of this very change).
- **Live runs open their own tab, not a split.** The live pane now spawns via `herd.spawn({ newTab: true })`, so your working pane keeps its full size instead of being halved by a `--split down`. (`split: "down"` is still passed as a graceful fallback for an older `herd.ts` that predates `newTab`.)
- **`--dangerous` is now a uniform YOLO switch across all three live backends.** codex → `--dangerously-bypass-approvals-and-sandbox`, claude → `--dangerously-skip-permissions`, and **opencode → `--auto`** (its "auto-approve permissions not explicitly denied" flag, accepted by the interactive TUI) — previously opencode had no unattended-live story and stalled on permission prompts. Without `--dangerous`, no bypass flag is passed and approval prompts surface in the pane for a human to answer; with it, an unwatched pane runs to completion.

### 🔧 Changed

- `executeRelay` is now async (the headless runner stays sync internally); backends gained a pure optional `invokeLive` seam describing their TUI launch (model/dangerous flag mapping).
- **Input-state-aware bootstrap nudge.** When the pane never leaves idle and no result file appears, relay no longer blindly re-sends the whole bootstrap (which could submit the read-this-file instruction _twice_). It now reads the pane's visible input box first: full line present but unsubmitted → press **Enter only**; line lost entirely → **re-send**; partial paste → **clear the line (`ctrl+a ctrl+k`) then re-send**. Uses herdr 0.1.1's new `keys` verb.

## [herdr 0.1.0] - 2026-07-02

_herdr is independently versioned; this entry tracks the `herdr-v0.1.0` tag._

### ✨ Added

- **New `herdr` plugin — reference + in-session agent orchestration for the [Herdr](https://herdr.dev) terminal workspace manager.** Migrated the standalone `/herdr` reference skill (config, CLI, plugin development, live pane/agent recipes) into its own marketplace package rather than folding it into `relay` — the reference is _knowledge_, distinct from relay's _executor_ role. Ships to both the Claude and Codex marketplaces at `0.1.0`.
- **`herd` wrapper (`scripts/herd.ts`) — a typed Bun layer over the raw `herdr` CLI.** Collapses herdr's multi-step recipes into five verbs — `spawn` / `send` / `wait` / `read` / `list` / `close` — for driving agents in sibling panes when running inside herdr (`HERDR_ENV=1`). Handles the CLI's sharp edges, all verified live against herdr 0.7.1: addresses agents by a collision-resistant generated **name** (pane ids renumber and aren't durable), `send` writes literal text **and presses Enter** to submit (raw `agent send` doesn't), `read` defaults to `--source visible` because agent TUIs render into the alternate screen and leave scrollback empty, and the runner honors `HERDR_BIN_PATH`. Exposed as a `createHerd(run)` factory so `relay` can consume the same layer for a future live-pane strategy. Backed by 15 unit tests (mocked runner) plus a codex-reviewed argument parser.

## [monitor 3.16.2] - 2026-07-02

_monitor is independently versioned; this entry tracks the `monitor-v3.16.2` tag._

### 🔧 Changed

- **Cockpit's DESIGN button now shows the selected project's design doc, not cockpit's own.** The dashboard's `/api/design-system` endpoint reads the selected project's `DESIGN.md` (or `design.md`) instead of a fixed path to cockpit's checked-in file, and the DESIGN toggle hides entirely when the selected project has no design doc (no fallback to cockpit's own). The endpoint is confined to registry-known projects and realpath-confined to the project root — mirroring the existing `project-info.ts` hardening — so a crafted deep link can't make the daemon read arbitrary `DESIGN.md` files. The frontend availability probe also captures-and-compares the selected project after its await, so a slow probe for a since-changed selection can't clobber current UI state.

## [monitor 3.16.1] - 2026-07-01

_monitor is independently versioned; this entry tracks the `monitor-v3.16.1` tag._

### 🐛 Fixed

- **`parseCodexUsage()` now includes Codex threads with no rollout_path in cost summaries.** Threads with token usage but no on-disk rollout_path were silently omitted from the per-model cost summary and per-project totals (though they still appeared in the hourly chart and recent-activity ledger). The four aggregate maps now include these threads, matching the existing accumulation pattern.

### 🔧 Changed

- **Extracted shared utility modules to eliminate duplicated logic.** `paths.ts`, `session-files.ts`, `shared/scripts/path-inside.ts`, and `shared/scripts/static-server.ts` consolidate path constants, session-file reading (with validation), path-containment checks, the static file server + MIME table, JSON response helpers, OpenCode timestamp normalization, and the daily-activity/daily-hour-count merge loops that were spread across `api.ts`/`live.ts`/`atlas-server.ts`/`cockpit/scripts/cockpit-server.ts`. `OPENCODE_DIR`/`OPENCODE_DB` resolution now respects the `COCKPIT_OPENCODE_DB` env override (previously ignored). Added a 5s TTL cache to two file reads on the 3-second `/api/live` poll path (`cockpitSessionKeys`/`cockpitDaemonPort`).

## [monitor 3.16.0] - 2026-06-28

_monitor is independently versioned; this entry tracks the `monitor-v3.16.0` tag._

### ✨ Added

- **`/monitor:nudge` — a multi-scope kill switch for the scribe auto-log reminders.** The 💭 "spawn a fork to run /cockpit scribe" nudge that the `Stop` hook re-surfaces at the end of each turn can now be silenced (or re-enabled) at three scopes — `session` (TTL-pruned file, one week idle), `project` (keyed by git root), and `user` (global default) — via `cockpit nudge [on|off|toggle|clear|status] [--scope session|project|user]`. The most-specific _defined_ scope wins (`session → project → user → default: on`), so a broad `off` can be re-enabled at a narrower scope — e.g. mute everywhere with `nudge off --scope user`, then hear them in just one session with `nudge on`. Project and user opinions persist in the one global cockpit config (the project opinion is keyed by its git root, never a repo dotfile); `status` prints the effective result plus the per-scope breakdown. The `Stop` hook consults this toggle before nudging, so an all-unset setup stays enabled (unchanged behaviour).

## [monitor 3.15.2] - 2026-06-21

_monitor is independently versioned; this entry tracks the `monitor-v3.15.2` tag._

### ✨ Added

- **"Fetch latest pricing" button in the dashboard's Pricing confidence panel.** A square refresh button (bottom-right of the panel) pulls live per-model pricing from OpenRouter and writes it into your override file (`~/.config/cc-dashboard/pricing.json`), then reloads the stats so the panel updates in place. Entries are keyed by the raw model name — no harness prefix — so a model used across Claude/Codex/OpenCode collapses to one price, and your hand-set override entries are preserved. A status note ("Saved to … — N models priced") auto-dismisses after 5 seconds.

### 🔧 Changed

- **Model→price matching is now harness-agnostic and tolerant of id formatting.** A new normalization step lets used models resolve to live OpenRouter prices that previously fell through to the conservative fallback: it bridges provider prefixes (`anthropic/`, `minimax/`…), version dot-vs-dash (`claude-opus-4-5` ↔ `claude-opus-4.5`), trailing `-YYYYMMDD` snapshot dates, and `:free`/`:thinking` routing tags. Exact matches still win first, so curated defaults and overrides are never repriced; normalization only rescues models that would otherwise have no price. On a real account this took the "fallback in use" count to zero with no mismatches.

### 🐛 Fixed

- **Removed a stale `claude-opus-4-5` default price (15/75 per 1M).** It now resolves to the correct live OpenRouter price (5/25) via the normalization above, instead of a wrong hard-coded value.

## [monitor 3.15.1] - 2026-06-21

_monitor is independently versioned; this entry tracks the `monitor-v3.15.1` tag._

### 🐛 Fixed

- **The cockpit "thoughtful" scribe nudge no longer fires in headless `claude -p` runs.** The `Stop` hook that re-surfaces the auto-logging reminder fires in print/SDK mode too — so relay's `delegate`/`review` backends (and any SDK app) had a `/cockpit scribe` nudge injected into every turn, where there is no interactive cockpit and no human to ever act on it. `scribe-nudge.ts` now bails at the top of `main()` when `CLAUDE_CODE_ENTRYPOINT` starts with `sdk` (headless runs report `sdk-cli`; SDK apps `sdk-*`; the interactive TUI reports `cli`), verified against a live Stop hook probe. Interactive cockpit sessions are unaffected.

## [chronicle 0.3.1] - 2026-06-19

_chronicle is independently versioned; this entry tracks the `chronicle-v0.3.1` tag._

### 🐛 Fixed

- **`chronicle:commit` no longer launches its writer before the analyst returns.** The Commit Manager was emitting the `chronicle:analyst` and `chronicle:writer` spawns in the _same_ turn, so the writer ran in parallel and received an empty plan — the manager builds the `CommitPlan` from the analyst's facts, a hard data dependency. `manager.md` described a sequential flow but never forbade same-turn batching, so the model followed the harness's default "batch independent tool calls" guidance. It now states the two `Agent()` calls are strictly sequential and must never be batched in one turn (the batch-parallel guidance doesn't apply to dependent calls), with a reminder at the writer step to spawn only after the analyst returns.

## [chronicle 0.3.0] - 2026-06-18

_chronicle is independently versioned; this entry tracks the `chronicle-v0.3.0` tag._

### 🔧 Changed

- **Both the commit and PR flows were rebuilt onto a nested-manager topology.** They previously ran as context-inheriting `fork`s, but a fork is a leaf the harness forbids from spawning subagents — so `chronicle:commit` silently never delegated to its Haiku analyst/writer (it ran git inline), and `chronicle:pr`'s fork could open a PR on its own. Both are now driven by nested custom orchestrators that hold `Agent` + `Read` but **no `Bash`/`gh`**, so they _must_ delegate: `chronicle:commit` → `chronicle:manager` → `chronicle:analyst` + `chronicle:writer`; `chronicle:pr` → `chronicle:editor` → `chronicle:drafter` (bun-only, no `gh` — structurally can't create) + `chronicle:publisher` (the only agent that opens the request, auto-creating as a draft by default). Orchestrators run on Sonnet (Haiku mishandles the synchronous spawn loop); the leaf workers stay on Haiku.

### ✨ Added

- **PR/MR bodies can lead with a synthesized overview diagram.** When the change has a shape, the drafter opens "What changed" with one cohesive Mermaid diagram of the whole PR, distilled from the cockpit decisions + diff. It uses inline `classDef` for colour, since GitHub/GitLab render with their own default Mermaid (no cockpit theme).

### 🐛 Fixed

- **`chronicle:pr` now actually reads the cockpit decision trail.** Branch-scoping compared decision timestamps as raw strings, but cockpit logs UTC (`…Z`) while git `%cI` emits a local offset (`…+08:00`) — so for any non-UTC user every in-branch decision was silently dropped (`hasCockpit:true` but `decisions:0`, with a context-inheriting fork masking the dead path). Timestamps are now compared as parsed instants; a mixed-timezone regression test guards it.

## [monitor 3.15.0] - 2026-06-18

_monitor is independently versioned; this entry tracks the `monitor-v3.15.0` tag._

### ✨ Added

- **Cockpit diagrams now colour nodes by meaning.** A Night Flight `themeCSS` palette gives Mermaid six semantic node classes — `:::ok` / `:::bad` / `:::fix` / `:::info` / `:::warn` / `:::start` — so a decision diagram's success path, failure path, and the fix read at a glance instead of rendering in one flat accent. Scribe/pilot guidance now tags nodes with these classes; the palette is additive, so untagged diagrams still render.

### 🔧 Changed

- **`/monitor:install --apply` now pre-approves the marketplace's own scripts.** It adds `Bash(bun **/q-lab-marketplace/*/skills/*/scripts/*.ts)` to `permissions.allow` so plugin scripts run without a permission prompt. This is required for deeply-nested sub-agents (e.g. chronicle's drafter under its editor): a nested agent can't surface a permission prompt to be answered, so an un-allowlisted `bun` call is otherwise silently denied. (Wired into `--apply` only, not the SessionStart migrate path, which never fresh-wires.)

## [monitor 3.14.3] - 2026-06-18

_monitor is independently versioned; this entry tracks the `monitor-v3.14.3` tag._

### 🐛 Fixed

- **Scribe entries now actually follow the configured decision-log language.** The language requirement lived only in scribe.md's "Step 5 — Language", which sat _after_ the write step (Step 4) — so a fork wrote every entry in its inherited (often English) context first and met the rule too late. Language resolution now happens up front in Step 1 and is enforced at the point of writing in Step 4, with explicit wording that it overrides the conversation/prompt language; Step 5 becomes a final sanity-check. The `SessionStart` auto-logging guidance also now reminds that the fork writes in the configured language, which may differ from the chat.

## [monitor 3.14.2] - 2026-06-18

_monitor is independently versioned; this entry tracks the `monitor-v3.14.2` tag._

### 🐛 Fixed

- **The cockpit registry no longer grows without bound.** `registry.json` only ever upserted sessions by id and never dropped ended ones, so it accumulated an entry per session forever — bloating the file, keeping long-dead projects in the dashboard's project list, and making every `/api/sessions` poll `stat()` every historical session's log. Writes now route through a single path that reaps any entry whose last activity signal (heartbeat or log mtime) is older than 14 days — which doubles as the dashboard's "recent projects" look-back window. (`scribe-nudge.json` already self-pruned at 24h and is unchanged.)

## [monitor 3.14.1] - 2026-06-18

_monitor is independently versioned; this entry tracks the `monitor-v3.14.1` tag._

### 🔧 Changed

- **The thoughtful-logging nudge is now terse and diagram-first.** The `Stop`-hook reminder no longer repeats the full fork how-to every turn (that boilerplate is taught once at `SessionStart`); it is now a one-line poke in two tiers by change size — light vs structural — each carrying only the essential `subagent_type:"fork"` token so it stays actionable even after the session is compacted. Both tiers, and the `scribe` reference itself, now lead **diagram-first**: prefer attaching a Mermaid `--diagram` whenever the insight has a shape (flow / sequence / state / fan-out), falling back to prose only for genuinely flat facts.

## [monitor 3.14.0] - 2026-06-18

_monitor is independently versioned; this entry tracks the `monitor-v3.14.0` tag._

### ✨ Added

- **Thoughtful auto-logging now gets nudged at the right moment.** A new `Stop` hook (`scribe-nudge.ts`) re-surfaces the decision-log reminder at the end of each turn — the natural "a chunk of work just finished" boundary — via the hook's `additionalContext`, which fixes the old `SessionStart`-only guidance that got buried as the session grew. It stays high-signal rather than naggy: it nudges only when code actually changed since the last nudge (a git signature over HEAD + numstat + porcelain), throttles repeats, and fires once per distinct code-state. When the change looks structural (many files / many lines, untracked files included), the reminder also encourages attaching a Mermaid `--diagram`.

### 🔧 Changed

- **The global cockpit home moved to a standard XDG path.** `~/.cockpit` (holding `daemon.json` / `registry.json` / `atlas.json`) is now resolved under `~/.local/share/q-lab/cockpit` via `XDG_DATA_HOME`, matching the rollup DB's location. A single shared `cockpitHome()` helper replaces the dozen inlined definitions and performs a one-time, race-safe migration of any legacy `~/.cockpit` on first resolve. `COCKPIT_HOME` still works as an explicit override, and project-local `.cockpit/` decision logs are unchanged.

## [chronicle 0.2.1] - 2026-06-18

_chronicle is independently versioned; this entry tracks the `chronicle-v0.2.1` tag._

### 🔧 Changed

- **Follows the cockpit home move to XDG.** The PR skill's decision-trail reader now resolves the cockpit registry under `~/.local/share/q-lab/cockpit` (via `XDG_DATA_HOME`) instead of `~/.cockpit`, mirroring monitor 3.14.0 so PR enrichment keeps finding the trail. `COCKPIT_HOME` still overrides.

## [monitor 3.13.0] - 2026-06-18

_monitor is independently versioned; this entry tracks the `monitor-v3.13.0` tag._

### ✨ Added

- **Usage history now outlives Claude Code's cleanup.** A new persistent SQLite rollup DB (`rollup-db.ts` + `rollup-update.ts`, stored under `~/.local/share`) tail-ingests `~/.claude` transcripts into billing-deduped hourly buckets, so the dashboard's token/cost history survives `cleanupPeriodDays` deleting the underlying transcripts. `api.ts` now sources its aggregate maps from the rollup (with a live-walk fallback), and the statusline collector fires a throttled, fail-silent background nudge to keep it fresh. The `/api/stats` output shape and live-pricing cost are unchanged.

## [chronicle 0.2.0] - 2026-06-18

_chronicle is independently versioned; this entry tracks the `chronicle-v0.2.0` tag._

### ✨ Improved

- **The commit skill is now driven by one Commit Manager.** The old two-phase flow (an analyze fork, then a write fork, both on your model) is replaced by a single context-inheriting Commit Manager fork that owns the whole run: it spawns a fresh Haiku `chronicle:analyst` to gather changeset facts, decides simple vs atomic itself, then spawns a fresh Haiku `chronicle:writer` to stage and commit. The grunt work drops to Haiku while the Manager keeps the conversation's "why" — which it distills into each commit's `whyBrief` and passes down, since the fresh children don't inherit the conversation. This threads three Claude Code constraints (a fork can't spawn another fork; fresh agents honor a per-call model override; children don't inherit context), and keeps all diff/git output inside the Manager subtree so the main conversation only sees the final `git log`.

## [chronicle 0.1.2] - 2026-06-17

_chronicle is independently versioned; this entry tracks the `chronicle-v0.1.2` tag._

### 🐛 Fixed

- **Commit messages stay terse now that a fork writes them.** The context-inheriting write fork holds far more "why" than belongs in a commit, which bloated bodies into essays and turned the 繁中 summary into a line-by-line re-translation. The template now carries a length guardrail — body capped at ~3–4 one-line bullets, summary at 1–3 summarizing sentences — echoed in the Phase B spawn note.

## [monitor 3.12.3] - 2026-06-17

_monitor is independently versioned; this entry tracks the `monitor-v3.12.3` tag._

### ✨ Improved

- **Sharper thoughtful-mode auto-logging guidance.** The `SessionStart` thoughtful hook is reframed as a clearer "DECISION LOG ACTIVE" nudge: the four worth-recording triggers are listed inline, the bar is kept high (missing some is fine) so it doesn't fire forks on trivial turns, and the spawn prompt uses the full "distill the work we just completed" phrasing with an explicit `"fork"` reminder. The scribe reference now also asks whether an insight is structural enough to draw, so the fork reaches for a `--diagram` when the "what" is a shape rather than a sentence.

## [chronicle 0.1.1] - 2026-06-17

_chronicle is independently versioned; this entry tracks the `chronicle-v0.1.1` tag._

### 🐛 Fixed

- **Chronicle's commit and PR skills now spawn context-inheriting forks.** Both skills described their analyze/write phases as a generic "sub-agent", which would start fresh, context-less agents — so commit bodies degraded to diff-plus-template and a PR's **Why** section lost the in-session rationale. The phases are now explicit `subagent_type: "fork"` (Codex `fork_context: true`) spawns that inherit the conversation "why" while keeping diff/git output out of the main context, with a warning against omitting the fork type.

## [monitor 3.12.2] - 2026-06-17

_monitor is independently versioned; this entry tracks the `monitor-v3.12.2` tag._

### ✨ Added

- **Enlarge a cockpit diagram.** Click (or press Enter/Space on) a rendered decision-card diagram to blow it up in a lightbox at near-full-viewport, with a hover ⤢ hint — dense instrument panels are finally readable. Close with the backdrop, the ✕, or Esc. The lightbox reuses the already-sanitized SVG (no re-render) and sits below the permission modal so a needs-your-call prompt still wins.

### 🐛 Fixed

- **The "off the cockpit" invite no longer lingers once a session gets logged.** When a session started untracked and a later scribe entry arrived, the invite card stayed pinned below the real decision cards. Its `display:grid` was outranking the `[hidden]` attribute; the invite now hides correctly as soon as a decision lands.
- **Thoughtful auto-logging and statusline repair now cover resumed, cleared, and compacted sessions.** Both `SessionStart` hooks were firing on a cold launch only; they now also run on `resume`, `clear`, and `compact`, so continuing or compacting a session no longer drops the auto-log nudge or the version-drift statusline fix.

## [chronicle 0.1.0] - 2026-06-17

_chronicle is independently versioned; this entry tracks the `chronicle-v0.1.0` tag._

### ✨ Added

- **Chronicle joins the marketplace as an independently-versioned plugin.** The new `commit` skill unifies simple and atomic commit flows into one decision tree, while the `pr` skill authors PR/MR descriptions enriched by the cockpit decision trail when available. Chronicle ships to both Claude Code and Codex marketplaces at version `0.1.0`.

## [3.12.1] - 2026-06-17

### ✨ Added

- **Restart the cockpit daemon without restarting your Claude session.** A new `cockpit restart [--port N] [--no-open]` command bounces the dashboard daemon onto the current plugin code — useful for picking up a plugin update or a working-tree edit mid-session. It kills the running daemon, rebinds on the same port, and confirms it won the race past the channel MCP's auto-respawn before returning.

## [3.12.0] - 2026-06-17

### ✨ Added

- **Cockpit decision entries can now include diagrams.** Run `cockpit log --diagram` or `cockpit scribe --diagram` to attach a Mermaid diagram to any decision card. The diagram renders inline as a Night Flight-themed SVG (lazy-loaded; falls back to showing the source text if Mermaid can't render it) and is sanitized through DOMPurify's SVG profile.

### 🐛 Fixed

- **Cockpit auto-logging fork now inherits conversation context.** The thoughtful/scribe guidance was corrected to spawn the auto-log fork with `subagent_type: "fork"` (Codex: `fork_context: true`). Previously, omitting it spawned a context-less fresh agent that had no knowledge of the ongoing session.

## [3.11.0] - 2026-06-16

### ✨ Added

- **Cockpit auto-logging is on by default on Claude Code.** A new `SessionStart` hook turns on thoughtful logging for every Claude session, so the cockpit decision trail fills in as you work — no setup, no per-session toggle. (Codex sessions stay manual: run `/thoughtful` when you want logging.)
- **A new `/thoughtful` command** replaces the old skill, giving you a single, explicit way to opt a session into auto-logging.
- **Global, XDG-aware cockpit config.** Your preferred log language now lives in one place — `~/.config/q-lab/cockpit/config.json` — and is shared across all projects. Set it with `cockpit config --log-language <lang>` and read it back with `cockpit config get-language`.

### 🔄 Changed

- **Cockpit is now one skill instead of three.** The old `cockpit`, `cockpit-scribe`, and `thoughtful` skills are collapsed into a single `cockpit` router skill (`SKILL.md` dispatching to `pilot.md` and `scribe.md`), making the cockpit simpler to reason about and maintain.
- **The needs_your_call / wait / send bridge is preserved** — the UI-to-agent handoff you rely on works exactly as before.

### 🔥 Removed

- **Goal tracking is gone.** Both the per-session goal and the per-project goal have been retired — cockpit now focuses purely on the live decision trail. `project-meta.md` and the `cockpit start` command were removed along with them.
- **Per-project cockpit config** is replaced by the single global `log_language` setting (see above); all other knobs were dropped.

## [3.10.3] - 2026-06-16

### ✨ Added

- **OpenCode sessions now appear in the live dashboard.** The usage dashboard's "Live now" panel discovers recent OpenCode sessions from the local SQLite store, so active OpenCode work shows up alongside Claude and Codex sessions in real time.
- **Cockpit can view OpenCode transcripts.** OpenCode sessions are now fully supported in cockpit — click any live OpenCode session row to open its transcript, powered by the existing DB-backed transcript viewer.
- **Cockpit can send messages to OpenCode.** The cockpit send box is now enabled for reachable OpenCode sessions. A new bridge layer discovers a running `opencode serve` instance (or starts one) and delivers messages via the official `/session/:id/prompt_async` API. Authenticated servers (with `OPENCODE_SERVER_PASSWORD`) and TUI-mode control (via `/tui/append-prompt` + `/tui/submit-prompt`) are both supported.

### 🐛 Fixed

- **OpenCode transcript shows file reads correctly.** `Read` tool parts are now converted into transcript tool-result entries with proper file labels and syntax highlighting inferred from the file path — no more raw JSON blobs in the transcript.
- **Empty OpenCode messages are filtered out.** Assistant rows with no parts or usable fallback content are silently dropped, keeping the cockpit backlog clean.
- **OpenCode deep links work in cockpit.** Cockpit now accepts OpenCode session IDs in `?session=…&provider=opencode` deep links (e.g. from the dashboard "Live now" panel) and validates the provider query param before selecting a session.
- **OpenCode transcript no longer shows internal step metadata.** Step lifecycle events (start/end markers) are hidden from cockpit transcripts; patch parts are rendered as compact changed-file summaries instead of raw diff blobs.
- **OpenCode bridge auth is stable.** A 401 from the bridge now triggers a token refresh and retry. Basic auth headers are forwarded when `OPENCODE_SERVER_PASSWORD` is set. TUI bridge requests are covered by tests.
- **OpenCode sends route to the TUI correctly.** Messages are delivered through the `/tui/append-prompt` + `/tui/submit-prompt` path. Fixed-port TUI processes are discovered while ignoring headless `serve`/`web` backends that aren't visible control targets.
- **OpenCode bridge uses the official prompt API shape.** Delivery was switched from a custom payload to `/session/:id/prompt_async` with `parts`-structured text, matching the documented OpenCode server and SDK interface. Servers are probed via `/global/health`; sessions via `/session/:id`.

## [3.10.2] - 2026-06-16

### ✨ Added

- **Flightplan's plan review is now engine-selectable.** Step 6's review→fix→re-review loop defaults to **Codex** (unchanged) but can now run on **OpenCode** or **Opus**. `review-plan.ts` gained `--engine codex|opencode` (+ `--model` for OpenCode) and a `--print` mode that emits the exact instructions+bundle so all engines share one source of review criteria. The **Opus** engine spawns a **fresh, independent reviewer subagent** for each pass — never the main agent that wrote the plan — preserving the reviewer ≠ author anti-bias split. A missing CLI skips the gate gracefully (exit 0 + warning), same as before.

## [3.10.1] - 2026-06-15

### ✨ Added

- **Autopilot can fly with OpenCode** as its dev engine and/or its cross-vendor review lens, alongside the existing Claude and Codex options. Dev engine (`CFG.devEngine`) and cross-vendor reviewer (`CFG.reviewEngine`) are now **two independent axes** — you can have OpenCode write and Codex review, or any mix. A new `opencode-run.ts` wrapper (the OpenCode counterpart of `codex-run.ts`) drives the `opencode` CLI: `delegate` writes code, `review` runs prompt-enforced read-only (OpenCode has no sandbox read-only, so the wrapper prepends a hard "analyze only" guard). Pick the OpenCode model per role via `CFG.opencodeDevModel` / `CFG.opencodeReviewModel` (default `opencode-go/kimi-k2.7-code` for dev, `opencode-go/qwen3.7-max` for review).

### ♻️ Changed

- **Autopilot's external-engine plumbing generalized** behind an `ENGINES` map, so codex and opencode share one parametrized dev-driver and review-lens path; adding a future engine is a single entry. (Internal to the orchestrator; no change to the Claude default flight.)

### 🐛 Fixed

- **`codex-run.ts` docstring** corrected to match the code — it described the long-removed `-a never` flag and a `git diff --stat` summary, but the wrapper drops `-a never` (codex ≥ 0.139) and prints `git status --short` (so newly-created files show up).

## [relay 0.2.0] - 2026-06-15

_relay is independently versioned; this entry tracks the `relay-v0.2.0` tag._

### 🔄 Changed

- **Consolidated relay's slash commands around the `relay:relay` skill**: removed the standalone `/relay` command — the generic entry is now the `relay:relay` skill, and the three backend aliases (`/relay:codex`, `/relay:opencode`, `/relay:claude`) forward to it via `/relay:relay <backend> …`. One source of truth for the routing logic and fewer command files to keep in sync.

### 🐛 Fixed

- **Relay script path now resolves for installed users**: `SKILL.md` previously hard-coded `bun packages/relay/skills/relay/scripts/relay.ts`, which only exists inside the source repo and broke for anyone running relay as an installed plugin. It now resolves `relay.ts` from the skill's load-time "Base directory for this skill" banner (the repo's `$SKILL_DIR` convention) with a file guard, and documents why `${CLAUDE_PLUGIN_ROOT}` isn't relied on (not reliably set in agent Bash, empty under Codex).

### 📖 Documentation

- **`/relay` → `/relay:relay` throughout**: SKILL.md and the backends reference now consistently use the actual slash entry after the command consolidation.

## [3.10.0] - 2026-06-15

### ✨ Added

- **Relay plugin** — cross-harness task delegation via `/relay <codex|opencode|claude> <delegate|review|image>`. A backend-agnostic mode layer with per-harness backends (claude, codex, opencode), capability-gated dispatch, and a functional superset of odin-codex. Alias shorthand commands (`/relay claude`, `/relay codex`, `/relay opencode`) let you target a specific harness directly without specifying a mode. Relay is independently versioned at 0.1.0 and ships as part of this marketplace release.
- **Custom-file review routing in relay**: reviews can now be directed at specific files rather than always defaulting to the current diff, enabling targeted code review across harnesses.

### 🐛 Fixed

- **Relay backend output parsing** (caught by end-to-end smoke tests): opencode backend switched to `--format json` + `parseJsonl` (was raw-trim on default format); codex backend dropped the `-a` flag removed in codex ≥ 0.139; claude delegate now extracts `.result` from the JSON events array instead of dumping the raw stream.
- **Codex review deduplication**: deduplicate codex review output and improve format selection so repeated findings no longer stack up across review passes.

### 📖 Documentation

- **Autopilot CFG absolute-path requirement**: clarified that `CFG.scratch` and `CFG.log` paths must be absolute (relative paths split the flightlog across different agent `cwd` contexts, breaking the audit trail).

## [3.9.1] - 2026-06-11

### ✨ Added

- **Flightplan artifacts are written in English, with a localized review summary**: PLAN.md, `_context/`, and task files are now an explicit English-by-default execution blueprint (a sub-agent picks them up cold, so English keeps them portable) — the interview can still be held in any language, and writing-topic plans whose deliverable is another language may use it for content samples. At handoff (Step 7), the agent hands back a quick summary in the user's reply language (zh-TW for a zh-TW user) — goal, buckets/task counts, execution order, Known gaps — so you can sanity-check the plan's shape without opening every file.

## [3.9.0] - 2026-06-10

### ✨ Added

- **Autopilot now asks which dev engine to fly with**: before calling Workflow, autopilot prompts you to pick **Claude** (default — Sonnet→Opus) or **Codex** (the OpenAI codex CLI writes each task, Claude judges) instead of silently defaulting to Claude. Picking Codex makes the `codex --version` check load-bearing for every task, with an offer to fall back to Claude if codex is unreachable.
- **`codex-run.ts` wrapper** (in `flightplan/scripts/`): a thin wrapper over the `codex` CLI used by both the codex dev engine and the closing codex review lens. `delegate` runs `codex exec -s workspace-write` and appends a `git status --short`; `review` runs `codex exec -s read-only`. It captures codex's clean last message, prints it, and deletes its own scratch — so the driver reads one deterministic stdout and there is **no temp transcript left to mine**.
- **Flightplan Codex review now iterates to convergence**: Step 6 is a review → fix → re-review loop instead of a single pass. The first pass catches the loud problems; the revised plan then exposes deeper issues, and Codex (non-deterministic) surfaces different findings each run. Floor of 2 cycles, keep going while passes yield material findings, stop when a pass comes back clean, ceiling ~4–5 (remaining items banked as Known gaps).

### 🐛 Fixed

- **Codex dev step no longer fully depends on the odin-codex plugin**: the dev engine and review lens now shell out to the `codex` CLI directly via `codex-run.ts` rather than the `/codex delegate` and `/codex review` skills — only the `codex` binary is required (already version-checked in scouting).
- **No more lingering codex scratch files**: the Haiku driver used to search codex's `/tmp/odin/codex-skill/` output to reconstruct what changed. The wrapper prints the result and cleans up after itself, so there is nothing to search.
- **Correct codex flags + clean exits** (caught by a real end-to-end smoke test): dropped the invalid `-a never` flag (`codex exec` is already non-interactive in current codex), fixed a scratch-dir leak on the error path (cleanup now always runs), and switched the changed-files summary from `git diff --stat` to `git status --short` so newly-created files show up.

## [3.8.0] - 2026-06-10

### ✨ Added

- **Autopilot codex dev engine (`CFG.devEngine`)**: a new opt-in option to delegate each task's dev step to the OpenAI codex CLI. Default stays `'claude'` (Sonnet→Opus). Set `CFG.devEngine: 'codex'` and the dev step becomes a cheap Haiku driver that runs `/codex delegate` (`codex exec -s workspace-write`) so codex writes the implementation, while the verify→judge→score pipeline stays Claude — turning the dev≠judge split into a cross-vendor one. The last attempt before the cap still falls back to Claude-Opus, and if codex is unreachable the driver reports failure rather than fabricating code.

## [3.7.4] - 2026-06-10

### 🐛 Fixed

- **Autopilot inter-wave commits now actually run**: the wave loop called the `odin-git:atomic-commit` skill, but a Workflow agent has no `Agent` tool — the skill's `vör`/`bragi` sub-agents couldn't spawn, and its analysis script (in a different plugin's cache) was unresolvable. The atomic-commit contract — grouping principles + the full commit-message template (emoji/type subject, English body, zh-TW summary) — is now inlined into the orchestrator as a `COMMIT_INSTRUCTIONS` prompt, so each wave commits over plain git.
- **flightplan lint false positive**: the sibling-task-reference check no longer misflags deeper file paths like `src/images/02` or `foo-bar/01` as task references (added a path-aware lookbehind).

### 💄 Polish

- **flightplan self-containment guidance**: lint violations now spell out how to fix them (it's a dependency → `Depends on`; the executor needs it → inline or move to `_context/`), and the task template gains a sharp ❌/✅ on naming the _thing_ (the API client, the schema) instead of a sibling task id like `frontend/01`.

## [3.7.3] - 2026-06-09

### ✨ Added

- **OpenCode integration in usage dashboard**: ingest OpenCode sessions and messages from JSON storage (`~/.local/share/opencode/`) and SQLite (`opencode.db`); add OpenCode to the provider filter (All / Claude / Codex / OpenCode); parse token usage and cost data; extend project detail modal and CSV export with OpenCode fields; add color palette and styling for the OpenCode provider.
- **flightplan `review-plan` script**: collects all plan files (PLAN.md, `_context/*.md`, `tasks/**/*.md`) and pipes them to `codex review` for content-quality assessment. Exports `collectPlanFiles()` and `buildReviewPrompt()` as pure functions. SKILL.md updated to document Step 6: mandatory Codex review gate after lint passes.

### 🐛 Fixed

- **OpenCode zero-cost fallback**: preserve absent recorded costs so the pricing fallback can run; use recorded costs only when greater than zero; cover mixed recorded-and-computed cost aggregation.

## [3.7.2] - 2026-06-03

### ✨ Added

- **Autopilot commits as it flies**: autopilot now runs as a true wave loop and makes an atomic commit between waves, plus a closing commit after the final review. Instead of one giant end-of-run diff, a flight leaves a clean, reviewable per-wave history — and the final-review lenses diff against the captured base ref, so they see every committed task change rather than an empty working tree.

### 💄 Polish

- **Cockpit decision cards refresh**: refined decision-card styling and source-badge presentation in the cockpit decision trail, so kind and origin read more clearly at a glance.

### 📖 Docs

- **Dispatch README + flow diagram updated**: the README and the dispatch-flow SVG now document autopilot's wave loop and its inter-wave / post-loop atomic commits.

## [3.7.1] - 2026-06-02

### 💄 Polish

- **Thoughtful logging now uses all four lenses**: in practice `/thoughtful` and `cockpit-scribe` were biasing toward `decision` entries, so `rationale`, `learning`, and `caveat` rarely showed up in the decision trail. The scribe now sweeps all four lenses before writing, treats `learning`/`caveat` as first-class (not consolation prizes for when there's no decision), and dedups across lenses instead of collapsing to a single entry — so the trail reflects the full reasoning, not just the choices made.

## [3.7.0] - 2026-06-02

### ✨ Added

- **Cockpit "thoughtful" auto-logging mode**: a new opt-in mode that keeps the cockpit decision trail flowing without manual logging. Turn it on with `/thoughtful` and the main agent will, at natural decision points, fork a lightweight background `cockpit-scribe` pass that captures what was decided and why — keeping you in the loop with minimal ceremony and zero blocking of the work in progress.
- **`cockpit-scribe` skill**: the background scribe that powers thoughtful mode. It gathers `diff` and diff-vs-branch context, dedupes against recent entries before writing, and records high-signal, typed decision entries asynchronously so the main agent never stalls.
- **`cockpit scribe` CLI + typed decision records**: a new `cockpit scribe` subcommand logs decision records with a `kind` (decision / rationale / learning / caveat) and `source: scribe`, auto-registers the session on first write, supports a `--recent` flag for dedup lookups, and adds a concurrency-safe persistence guard. The `DecisionRecord` schema stays backward compatible — `kind` and `source` are optional.

### 💄 Polish

- **Decision-card kind badges + scribe source indicator**: cockpit decision cards now show per-kind accent badges (decision / rationale / learning / caveat) and a distinct visual marker for auto-logged (scribe) entries, so you can tell at a glance what each entry is and where it came from. The empty-state CTA now points to `/thoughtful` for the automated logging mode.

## [3.6.5] - 2026-06-02

### 💄 Polish

- **Token Atlas model colors**: Claude Haiku, Sonnet, and Opus now use distinct, stable colors across charts, legends, toggles, and ledger markers, making model mix easier to scan at a glance.

## [3.6.4] - 2026-06-02

### ✨ Added

- **autopilot — closing multi-lens Final review**: the Final-review round now fans out 5 parallel reviewers — `codex /codex review` for cross-vendor bug review plus the four `/simplify` lenses (reuse / simplification / efficiency / altitude) — each writing independent findings to `.flightlog/review/`, after which an Opus fixer applies them. The round re-loops until clean, bounded by a default of 2 attempts.
- **flightplan — `mark-done.ts`**: a deterministic done-transition that sets a task's `Status: done` and ticks every checkbox in its `## Acceptance criteria` and `## Verification` sections when the task passes. autopilot now uses it instead of editing status by hand.
- **flightplan — `next-ready.ts --json` mode**: the scout can now emit structured JSON (`[{ref,finalReview}]`, or `[]` when nothing is ready) so a per-wave run can't misread empty output as "everything ready", and it surfaces the `finalReview` flag per task.

## [3.6.3] - 2026-06-02

### Fixed

- **autopilot**: the orchestrator now bakes its config (slug, paths, scriptsDir, plan goal) into a CFG literal block instead of relying on the Workflow `args` global, which didn't reach the script — previously the scout ran `bun undefined/next-ready.ts` and the run silently completed with no work done. Scout failures now escalate instead of breaking silently.

## [3.6.2] - 2026-06-02

### Fixed

- **autopilot**: corrected the flightplan scripts path in SKILL.md — it used `${CLAUDE_PLUGIN_ROOT}/../flightplan/scripts/` (which resolved outside the installed plugin) instead of `${CLAUDE_PLUGIN_ROOT}/skills/flightplan/scripts/`, so the scout step (next-ready.ts) and flightlog report failed to locate the scripts.

## [3.6.1] - 2026-06-02

### 📝 Documentation

- **Dispatch plugin is now fully English**: the rubric system (dimensions, pass-line phrasing, table headers), reference templates, SKILL docs, test fixtures, and the dispatch-flow diagram were translated from Chinese. No behavior change, all tests green.

## [3.6.0] - 2026-06-02

### ✨ Added

- **Dispatch `autopilot` skill — fly a flightplan task tree end to end**: autopilot takes a blueprint written by flightplan (`PLAN.md` + a `tasks/` tree) and executes it with a multi-agent Workflow. A wave-loop scout finds every ready task, runs them in parallel, and drives each one through a dev → verify → judge → score quality gate that retries until the task's own acceptance criteria and rubric pass — grounding correctness on real verification evidence rather than vibe. Blocked tasks park and continue once you unblock them, and the closing **final-review** task gates the whole tree before ship.
- **Flightlog audit layer**: every autopilot verdict is now recorded to a self-gitignored audit trail under `docs/<slug>/.flightlog/` (created automatically, never committed). `flightlog.ts` provides `log` (agent narratives) and `report` (a `RUNLOG.md` summary), and `score-task --log` persists rubric verdicts deterministically into the trail.
- **Final-review closing gate for flightplan**: each plan must end with one task marked `Final review: true` whose transitive `Depends on` reaches every other task, so the whole tree is gated before a final review can begin. lint-task enforces this at the tree level (single-task plans are exempt; cherry-picked files skip the check).

### 📝 Documentation

- **Dispatch registered and documented in the README**: the README now covers the full dispatch pipeline (preflight → flightplan → autopilot → final review → ship) with a three-skill overview and installation instructions for both Claude Code and Codex. The `dispatch-flow.svg` pipeline diagram moved into a shared `assets/` directory.

## [3.5.3] - 2026-05-29

### 📝 Documentation

- **Install command examples use explicit Bash expansion**: the install skill's documentation now uses `${CLAUDE_PLUGIN_ROOT}` instead of `$CLAUDE_PLUGIN_ROOT` across all code examples, for clearer and more defensive variable expansion.

## [3.5.2] - 2026-05-28

### ✨ Added

- **Token Atlas window navigation**: the usage dashboard now supports movable rolling usage windows. A floating side control panel and a bottom range pill let you pan the visible period forward and backward. Keyboard navigation (arrow keys) is supported with synchronized droplet motion on the timeline.

### 🐛 Fixed

- **Atlas window navigation hardened**: window offsets are reset when switching providers, range bounds are now provider-aware for sparse daily data, provider ledger bounds are cached for reliable keyboard navigation, global event listeners are cleaned up on unmount, and duplicate range pill hover styles are removed.

### 💄 Polish

- **Atlas navigator glass preserved on disabled state**: floating navigator buttons retain their glass styling when disabled (at the boundary of available data).
- **Atlas navigator buttons positioned farther out**: floating side controls are tucked further outside the chart area to reduce overlap with content.

## [3.5.1] - 2026-05-27

### ✨ Added

- **Token Atlas "Last 24 hours" range**: the usage dashboard now offers a rolling 24-hour view alongside the existing ranges. Its overview cards, model mix, heatmap, and the previous-period comparison are all aggregated over the same rolling window.
- **Hourly trend chart for the 24h range**: when "Last 24 hours" is active, the trend chart breaks down into 24 hourly buckets (with hourly chart title and aria labels), so you can see usage shape across the day instead of a single daily total.
- **Cockpit "jump to latest" controls**: live transcript and decision-log panes now show a floating jump-to-bottom control when new content arrives while you're scrolled away, with a CRT-style reveal animation. One shared pinned threshold keeps both columns consistent.

### 🐛 Fixed

- **Atlas 24h totals now agree across the page**: overview tokens, cost, model totals, and the trend chart are all built from the same hourly usage buckets, so the summary cards and the chart no longer disagree. Session, message, and tool-call counts stay deduped from the rolling ledger window.
- **Codex hourly usage matches thread totals**: Codex token-count events are now stored as cumulative snapshots and hourly buckets are derived from adjacent deltas, so the hourly trend sums to the same token semantics as the thread totals.
- **No more double-minus deltas**: summary delta percentages are formatted from absolute values with the sign driven only by direction, fixing the doubled negative sign on declines.
- **Atlas auto-refresh stays recoverable**: stats and live fetches now have timeouts, overlapping live polls no longer stack up, and stats refresh immediately when the tab returns to the foreground — so a stalled fetch no longer wedges the dashboard.
- **Cockpit active-project / active-session counts**: the manifest readout now counts only projects and sessions that are actually active, so ended sessions no longer inflate the displayed flight count.

### 💄 Polish

- **Cockpit mobile layout**: on narrow screens the decision log sits above the live transcript, stays compact by default so the latest card is visible, and expands to half the viewport after you scroll or touch it.
- **Cockpit dashboard refinements**: stabilized Atlas selected-project cards (non-layout corner indicator + inset rings), aligned instrument header heights, enlarged and clarified project-rail carets, made the whole projects bar a toggle target, simplified session rows, and moved the send box under the Live Transcript column.

### 📝 Documentation

- **Cockpit backlog & enhancement roadmap** added (`packages/monitor/skills/cockpit/BACKLOG.md`): `@`-file mentions in the send box, a skill-list panel, spawning new sessions from cockpit, and a note on slash-command constraints — captured from Permission Relay testing.

## [3.5.0] - 2026-05-27

### ✨ Added

- **Permission Relay — answer permission prompts from the cockpit**: when a running Claude Code session hits a tool-permission prompt (e.g. "Allow this Bash command?"), the cockpit dashboard now surfaces it as a modal with **Allow / Deny** buttons, so you can decide right there in the windshield without switching back to the terminal. The verdict is relayed back to the running session through the cockpit channel.
  - A new **permission broker** in the cockpit daemon fans inbound permission requests out to the UI and rounds the verdict back to the waiting session.
  - The cockpit channel carries the permission prompts inbound and the Allow/Deny verdicts outbound.
  - The permission modal **auto-dismisses on a TTL** so a stale prompt doesn't linger after the session has moved on.
- **Attention cues for permission prompts**: a new attention module raises a **browser notification**, **flashes the tab title**, and **badges the favicon** when a permission prompt is waiting, so you notice it even when the cockpit tab is in the background.

### 🐛 Fixed

- **Ghost permission modals and a wedged relay**: rapid or superseded permission prompts could leave a "ghost" modal hanging and deadlock the relay. The channel now aborts the prior in-flight pull when a new request arrives and enforces a bounded pull budget; the daemon supersedes the old pending request and resolves it from transcript progress, waking the parked pull with `{abandoned: true}`; and a proactive expiry timer sweeps orphaned watchers.

### 📝 Documentation

- **Permission Relay feature spec + task system** added under `docs/permission-relay/` (PLAN, layered backend/channel/UI tasks, shared context, and the wire protocol), with live findings recorded and tasks marked done.
- **`<plugin-root>` resolution clarified**: it must be derived from the skill's load-time base-directory banner, not the `${CLAUDE_PLUGIN_ROOT}` env var (which is never available in shell commands).

## [3.4.5] - 2026-05-27

### ♻️ Internal

- **The cockpit channel no longer force-starts the usage dashboard**: the channel MCP server now ensures only the cockpit daemon (its real dependency — it owns `/api/inbox`), not the 5938 usage dashboard. The dashboard is independent of the channel and is started on demand by its own skill, so a channel-flagged session no longer spins up a dashboard server the user may not want.

### 💄 Polish

- **Re-running a server now always opens the browser**: both the cockpit daemon and the usage dashboard open the browser on reuse (an already-running instance), not just on a fresh start — so re-invoking the skill reliably lands you on the page even when the daemon was started headless (e.g. by the channel MCP). Honors `--no-open`.

### 📝 Documentation

- **Skills reframed as "ensure + open"** and a dev note added for running an isolated daemon (`--port` + `COCKPIT_HOME`) when a live channel session is respawning the cached daemon.

## [3.4.3] - 2026-05-27

### 🐛 Bug Fixes

- **Cockpit dashboard crashes when stepping between sessions**: the channel send form used `<template v-else>` / `<template v-if>` siblings, which made petite-vue throw `insertBefore: s is null` (and a downstream TDZ on `s`) while re-rendering, blanking the cockpit. The conditionals are now flattened to sibling elements each carrying an independent `v-if` (`!channelNeedsRelaunch`), so the send form and relaunch hint render without the template-block crash.

## [3.4.2] - 2026-05-27

### 🐛 Bug Fixes

- **Cockpit send box stays disabled even when launched with the channel flag**: the channel server was resolving its own session id by guessing the newest-mtime transcript in the project — a guess latched once at MCP startup that races sibling sessions in the same project, so it would silently poll the wrong session's inbox and the real session never lit up (`channel: false`). It now resolves the id authoritatively by walking ancestor pids to `~/.claude/sessions/<pid>.json` (keyed by the Claude CLI pid that spawned the channel), falling back to the mtime guess only when no session file matches.

## [3.4.1] - 2026-05-27

### ♻️ Internal

- **The cockpit-channel is now packaged in the plugin manifest**: instead of a hand-written `~/.claude.json` entry, the cockpit-channel MCP server is declared directly in `.claude-plugin/plugin.json` (`mcpServers` + `channels`), so it ships with the plugin and registers automatically. `monitor-up.ts` now references the packaged channel via `plugin:monitor@q-lab-marketplace` rather than `server:cockpit-channel`.
- **`monitor:install` no longer fresh-wires the channel**: the install/setup flow only cleans up stale hand-wired channel entries left by older versions, never registering the channel itself (the manifest handles that now). The `--apply-channel` flag was removed; `--apply` now covers statusline wiring plus stale-channel cleanup.

### 📝 Documentation

- **Updated install skill docs and tests** to reflect the manifest-packaged channel and the cleanup-only install flow.

## [3.4.0] - 2026-05-27

### ✨ New Features

- **Send cockpit messages to Codex sessions, not just Claude**: the cockpit send box now works for Codex too — messages start a real Codex turn through the managed remote-control socket (falling back to direct app-server mode when needed), so Codex is no longer observe-only. The box is gated on a real resume-readiness probe, so it only lights up when the session can actually receive a message.
- **Relaunch hint for sessions missing a live channel**: when a Claude session lacks a cockpit channel attachment, the dashboard now shows a copyable relaunch command (with the right channel flags) in place of the send form — one click to copy, with a brief "Copied" confirmation — so you can reconnect a stranded session.
- **Self-healing install paths**: `monitor:install` now treats a config as "wired" only when it points at the _exact_ current plugin version path, so version drift (old cache dirs like `monitor/3.1.0/…` lingering after an update) is detected and re-pointed. A `SessionStart` hook runs a marker-gated `--session-check` once per version to silently re-point drift, or nudge a fresh install to run `/monitor:install` — it never fresh-wires, so initial opt-in stays manual. Adds `setup.ts --migrate` to re-point drift on demand.

### 🐛 Bug Fixes

- **Codex turns no longer get cut off**: cockpit now waits for turn completion before closing the app-server transport, routes active threads through turn/steer with the expected turn id, and acknowledges sends after submit instead of blocking on completion — so messages aren't dropped, resubmitted, or left hanging.

### ♻️ Internal

- **Install logic consolidated into a dedicated `install` skill**: `install.ts`, `setup-statusline.ts`, and `statusline-decision.ts` moved out of usage-dashboard into a new `install` skill with a unified `setup.ts` entry point that checks both skills and wires both configs (cockpit-channel MCP + statusline collector). Tests consolidated to remove duplication.
- **Codex control probe** added for the remote-control send path, kept separate from the runtime send.

### 📝 Documentation

- **Updated cockpit docs** to reflect that `send` now supports both Claude (via the channel MCP) and Codex (via managed remote-control), with setup notes and readiness gating. Removed completed spike/task-planning docs for the cockpit-channel and Codex-control work.

## [3.3.0] - 2026-05-26

### ✨ New Features

- **Talk to a running session straight from the cockpit dashboard**: the Decision Log column now ends in a send box, so you can drop a note or steer the agent without leaving the cockpit. The agent's replies show up inline in the live transcript — one place to watch and one place to type.

### 🐛 Bug Fixes

- **The cockpit send box no longer flickers**: channel presence is now held across the gaps between inbox polls (a short TTL window) instead of dropping to "no channel" for a beat, so the send box stays put rather than blinking in and out while a session is connected.

### ♻️ Internal

- **The live transcript is now the single source for agent→UI output**: the separate channel reply tool and its SSE fan-out / ticket-auth subsystem were retired. Agents write to the session log directly and the dashboard reads the transcript, removing a whole duplicate path and the reply strip that went with it.

### 📝 Documentation

- **Clearer `needs_your_call` guidance**: the cockpit skill now states that autonomous decision-making is the default and `needs_your_call` is reserved for genuine forks only you can settle — with a caution against turning every decision into a question (which buries the reasoning trail).

## [3.2.0] - 2026-05-26

### ✨ New Features

- **Cockpit reads each session's live status at a glance**: sessions now surface a fine-grained live state (working, waiting on you, idle, …) rendered as LED variants, a status pill, and a breathing activity bar — so a quick look tells you what every session is actually doing, not just "busy / idle".
- **The "⊕ N agents" badge now counts live sub-agent delegations — for both Claude and Codex**: cockpit detects in-flight Agent/Task delegations and shows how many are running. Claude is read from the sub-agent sidechain transcript; Codex from its spawn-edge table, cross-checked against each child's completion so finished delegations drop off.
- **Answer a `needs_your_call` straight from chat**: if you reply in the agent UI/chat while a session is parked on a `needs_your_call`, that message is now recorded as the answer through the cockpit bridge and the card is closed — no need to repeat it in the dashboard.

### 🐛 Bug Fixes

- **Codex sub-agent threads no longer masquerade as separate sessions**: spawned child threads are excluded from the live rail and the session picker, so a delegation counts only under its parent's badge instead of cluttering the list.

### ♻️ Internal

- **Shared Codex DB helpers**: access to Codex's `state_5.sqlite` (spawn-edge filtering and friends) was extracted into one module reused by live-sessions, find-session, and the delegation counter.

## [3.1.0] - 2026-05-25

### ✨ New Features

- **Decision cards now carry self-labeled reasoning "facets"**: A new repeatable `--facet "LABEL: text"` flag on `cockpit log` lets you attach distinct reasoning dimensions to a decision (e.g. `REJECTED`, `CONSTRAINT`, `ASSUMPTION`, `RISK`, `PRIOR-ART`). Each facet renders in the dashboard as a labeled instrument chip with a type glyph, so the _why_ behind a call is captured alongside the call itself.

### 💄 Polish

- **The decision log is now a "flight path"**: Decisions are laid out along a vertical aurora route, each with its own waypoint node — cool for autopilot, warm-pulse for `needs_your_call`, green for resolved — making the shape of a session readable at a glance.
- **Plain autopilot decisions get a "lit readout" card**: Routine autopilot entries now render on a calm light-purple surface, visually distinct from the warmer `needs_your_call` cards.

## [3.0.1] - 2026-05-25

### 🐛 Bug Fixes

- **Cockpit `needs_your_call` answers no longer cross-talk between cards**: Each wait is now bound to its specific call, so answering one decision card can never wake a wait parked on a different (stale) card. Only the latest open call is ever active — answering an older, superseded call no longer reopens it.
- **Stale cockpit daemon paths resolved after a plugin move or update**: The daemon now records where it was launched from and only reuses an existing daemon when the paths match; a moved or updated install supersedes the old one instead of serving stale files (404 static, 200 API).
- **`cockpit log` verifies entries persisted**: A read-back guard catches silent drops so logged decisions are durable.

### ♻️ Internal

- **usage-dashboard internals refactored into testable pure modules**: The filesystem/network-bound scripts now delegate their logic (billing dedup, per-project cost, daily activity merge, live-session enrichment, statusline decisions) to pure modules. Behavior is unchanged, verified end-to-end.
- **usage-dashboard now has a test suite (0 → 56 tests)**: Covers the newly extracted modules plus `api.ts` helpers (cost, token/key/date math), bringing the full monitor suite to 167 passing.

## [3.0.0] - 2026-05-24

### ⚠️ Breaking

- **Token Atlas and Cockpit are now one plugin: `monitor`**: The two separate plugins have merged into a single `monitor` plugin that ships both as skills (`usage-dashboard` + `cockpit`). **You must reinstall** — remove the old `token-atlas` and `cockpit` plugins, then install `monitor@q-lab-marketplace` (Claude Code) / `monitor@q-lab-marketplace` (Codex). One install, one version line, one marketplace card.
- **Skill rename**: `dashboard` → `usage-dashboard`. Invocation namespaces are now `monitor:usage-dashboard` and `monitor:cockpit`; the in-skill trigger phrases (e.g. `/token-atlas`, `/cockpit`) still work.

### ♻️ Internal

- **Both skills now ship to Codex**: previously only Cockpit was on the Codex marketplace; `monitor` exposes both skills (`skills: "./skills/"` auto-discovers them). The `usage-dashboard` skill's run paths were made runtime-neutral (`<plugin-root>`) so they resolve under Codex as well as Claude Code.
- **Packaging-only merge**: the two web servers stay independent (usage-dashboard on 5938, cockpit daemon on 5858) — no runtime/daemon merge in this release.

## [2.6.1] - 2026-05-24

### 💄 Polish

- **The "Live now" cockpit-down notice points at the command**: When Cockpit's daemon isn't running, Token Atlas now tells you to run `/cockpit` to start it, instead of a raw port hint.

## [2.6.0] - 2026-05-24

### ✨ New Features

- **Cockpit is the single live transcript view**: Token Atlas's "Live now" rows now open the running session straight in Cockpit (deep-linked by URL) instead of rendering a transcript in-app, and Cockpit can open any running session — tracked or not. One transcript renderer, no drift between the two dashboards.
- **Live sessions across every project in the Cockpit manifest**: The manifest mirrors what's actually running (from `~/.claude/sessions` and the Codex state DB), so genuinely-live sessions show up even from projects you never ran `/cockpit` in; sessions without a goal trail appear as "untracked".
- **Session prev/next navigator**: The Cockpit manifest bar's ‹ › are now real controls that step the selection through active sessions (wrapping, cross-project), with keyboard ←/→ support and a "2 / 3" position readout.
- **Know which sessions are worth opening in Cockpit**: Token Atlas tags live sessions that already have a Cockpit decision trail with a "cockpit" badge, and flags when the Cockpit daemon isn't running so clicking a row never opens a dead tab.
- **A `/cockpit` invite for untracked sessions**: Opening a session Cockpit isn't tracking now shows a gentle Decision Log card inviting you to run `/cockpit` and start a trail, instead of a blank "No decisions logged yet."
- **Scroll-to-top history in the Cockpit transcript**: The live transcript reverse-paginates older entries as you scroll up, keeping the viewport anchored where you were reading.
- **Subagent notifications read as their own role**: Agent and task completion messages render with a distinct subagent role and accent instead of looking like one of your own messages.

### 🐛 Bug Fixes

- **Live rows open Cockpit's real port**: Token Atlas opens transcripts on the port Cockpit actually bound (read from `daemon.json`) rather than a hardcoded 5858, so a Cockpit started on a custom `--port` no longer opens a dead tab.
- **Wide code no longer overflows the transcript**: Long single-line JSON and code blocks scroll within their column instead of spilling past it and being clipped.
- **Diff lines wrap again**: Long diff lines soft-wrap in the Cockpit transcript instead of widening the column and clipping the +/- gutter.

### 💄 Polish

- **Cockpit dashboard aligned to the Night Flight design system**: the untracked-session invite drops the reserved nebula color for a tonal card with an aurora accent, the navigator arrows use an on-scale radius and the standard ease-out curve, and em dashes were removed from UI copy.

### ♻️ Internal

- **Distinct dashboard server filenames**: Cockpit's and Token Atlas's servers were renamed to `cockpit-server.ts` and `atlas-server.ts`, so a `pkill -f "serve-dashboard.ts"` can no longer take down both daemons at once.

### 📝 Documentation

- **`/cockpit-start` is now `/cockpit`**: the cockpit skill's invocation was shortened.
- **Marketplace docs cover both plugins**: CLAUDE.md now describes Token Atlas and Cockpit as siblings, documents the dynamic Cockpit port, and corrects the release process to the three version files that must be bumped together.

## [2.5.1] - 2026-05-24

### 🐛 Bug Fixes

- **No more missed Cockpit call answers on cold start**: The broker now stashes a `needs_your_call` answer that arrives before the agent has parked its wait, so responses sent during the startup race are delivered instead of lost. Stashed answers are single-use and time-bounded so they can't leak into an unrelated later call.
- **Hero stays raised while you're being asked**: The cockpit hero viewport no longer collapses while a session is awaiting your input — it holds open on an open `needs_your_call`, stays raised for a 60-second grace period after you answer, and skips viewport moves during backlog replay so it only reacts to live activity.

### ⚡ Performance

- **Faster Cockpit dashboard loads**: Registry log files are now read with a bounded 64KB head instead of being slurped whole, and each project's goal metadata is read once per build (cached across sessions and projects) instead of repeatedly — cutting redundant file I/O on busy projects.

### ♻️ Internal

- **Shared HTTP response helpers**: Duplicate `jsonResponse()` / `jsonError()` helpers across the broker, project-info, dashboard server, and SSE tailer were consolidated into a single `http.ts` module.

### 📝 Documentation

- **Lighter Cockpit terminology**: Dropped the "windshield" metaphor from the cockpit skill docs in favor of plainer "heading" / "cockpit" wording.

## [2.5.0] - 2026-05-24

### ✨ New Features

- **Resilient Cockpit live streams**: The log and transcript SSE streams now share a watch-first, poll-backed tailer that waits for a not-yet-created file instead of dead-ending on a 404, falls back to polling when `fs.watch` never fires, and re-binds watchers after atomic file replacement (inode change) — no more blank or stale live panels.
- **Authoritative Cockpit session resolution**: Session lookup now trusts the live `CLAUDE_CODE_SESSION_ID` first and only falls back to the most-recently-modified transcript when it's absent, so decisions are no longer misfiled to a stale or concurrent session. `cockpit log` auto-resolves the current session when `--session` is omitted.

### 🐛 Bug Fixes

- **No duplicate call responses**: A `needs_your_call` card is marked resolved immediately after a successful dashboard response, and the Send control stays disabled to guard against duplicate click or Enter submits.

## [2.4.4] - 2026-05-24

### ✨ New Features

- **Safer Cockpit call responses**: `needs_your_call` options now select first instead of sending immediately, so the final answer is only delivered when Send is pressed.
- **Additional instructions field**: Replaced the custom-answer input with a one-line auto-growing textarea, allowing `Shift+Enter` line breaks and optional comments to be sent alongside a selected option.

> Token Atlas runtime is unchanged in this release; the version bump keeps marketplace plugins aligned at 2.4.4.

## [2.4.3] - 2026-05-24

### 📝 Documentation

- **Marketplace README refresh**: Clarified the positioning of Token Atlas as the usage-history view and Cockpit as the active-session control surface, and tightened install notes for the current Claude Code and Codex marketplace entries.
- **Demo dashboard previews**: Replaced README screenshots with demo/fake-data previews for both plugins, so the above-the-fold screenshots show key features without exposing local usage traces.
- **Sharper preview assets**: Switched dashboard previews to PNG assets to keep UI text, labels, and fine lines crisp in README rendering.

> Runtime behavior is unchanged in this release; the version bump keeps marketplace plugins aligned at 2.4.3.

## [2.4.2] - 2026-05-24

### 📝 Documentation

- **Cockpit needs-your-call guidance**: Clarified that when a Cockpit session is already running, any workflow that needs to ask the user should route that question through `needs_your_call` and wait for the cockpit answer.
- **Shared user-facing wording**: Generalized Cockpit and Token Atlas product/skill wording from project-specific operator language to neutral `user` / `users` wording, while preserving author metadata, marketplace ids, install commands, and task-history docs.

> Token Atlas runtime is unchanged in this release; the version bump keeps marketplace plugins aligned at 2.4.2.

## [2.4.1] - 2026-05-24

### ✨ New Features

- **Cockpit Design System panel**: Added a dedicated dashboard panel for the Cockpit design system so `DESIGN.md` renders as its own focused reference surface instead of being buried in Project Info.
- **Faster-feeling hero animation**: Increased the hero starfield density, added more visible star variants and gradient trails, lengthened the tails, and kept the moving beacon following the warped vanishing point for a stronger cockpit-in-motion feel.
- **Automatic hero quieting**: The Cockpit hero now auto-collapses after 60 seconds and pauses the starfield animation, while still allowing manual reopening.

### 💄 Improvements

- **Cleaner dashboard chrome**: Removed the Project Info panel and flight-row toggle now that the Design System panel owns the design reference workflow.
- **Quieter default panels**: `CLAUDE.md` and `AGENTS.md` Project Info sections now start collapsed by default when that legacy data path is used.

### 🐛 Bug Fixes

- **Clearer Design panel route failures**: The dashboard now distinguishes an unavailable design-system route from a missing design file, making stale daemon restarts easier to diagnose.

> Token Atlas is unchanged in this release; the version bump keeps marketplace plugins aligned at 2.4.1.

## [2.4.0] - 2026-05-24

### ✨ New Features

- **New plugin: cockpit**: A new marketplace plugin that gives each project a live mission-control view of your coding agents. Capture a per-project goal and a running decision log behind a `/cockpit-start` human gate, then watch live transcripts, decisions, and "needs your call" prompts as your agents work — with respond-from-the-dashboard buttons that send your answer straight back to the waiting session.
- **Claude Code and Codex sessions side by side**: Cockpit discovers and streams both Claude Code and Codex sessions, with provider badges and per-provider transcript streaming so you can supervise mixed-agent work from one dashboard.
- **Per-project decision-log language**: `cockpit start` accepts a `--log-language` flag (asked for at start) so each project's decision trail can be recorded in your preferred language; the setting persists across re-runs.
- **Project Info modal**: View a project's goal, metadata, `CLAUDE.md`, `AGENTS.md`, and `DESIGN.md` design tokens in a modal triggered from the project rail, with path-confined reads of the assistant instruction files.

### 🎨 Design

- **"Night Flight" deep-space flight deck**: Cockpit ships a distinctive deep-space dashboard — a HUD viewport with a forward warp starfield, rotating destination beacon, leader callouts, collapsible projects manifest, and screen-styled instrument panels for the live transcript and decision log. Deep-space OKLCH palette with a cool aurora navigation accent and a warm signal reserve held back for "needs your call" dock alerts.

### 🐛 Bug Fixes

- **Non-destructive start**: Re-running `cockpit start` on an existing session now refreshes only the leading goal record and preserves the full decision/response trail instead of wiping it.
- **Robust wait/send bridge**: The wait/send commands now surface daemon errors (bad token, invalid session) instead of misreporting, fail fast on repeated stale-daemon connection failures, keep long-polls and SSE streams alive under the daemon idle timeout, and no longer kill a foreign process holding the port.
- **Stable decision-log dedupe**: Decision-log cards are deduped by durable record id (content-based fallback for legacy logs) so EventSource reconnects no longer re-render the backlog as duplicates, and relative timestamps refresh periodically instead of freezing.
- **Hardened security**: `CLAUDE.md` reads are confined to the exact project-root path, rejecting symlinks that resolve elsewhere inside the project.

### 📝 Documentation

- **Provider-neutral cockpit skill**: Refactored the cockpit skill into a shared, provider-neutral core with deltas-only `claude.md` / `codex.md` references (plugin-root resolution, find-session command, wait policy), documented the dashboard daemon lifecycle and a session-id discovery helper, and added Codex marketplace + install documentation.

> Token Atlas is unchanged in this release; the version bump unifies all marketplace plugins at 2.4.0.

## [2.3.4] - 2026-05-23

### 💄 Improvements

- **Larger live transcript text**: Bumped the streamed conversation prose to a larger font size for more comfortable reading of live transcripts.

### 📝 Documentation

- **Token Atlas design system reference**: Documented the Sunrise Atlas design language as a `DESIGN.md` color/typography spec and a machine-readable `DESIGN.json` token set (tonal ramps and color metadata) for the dashboard skill.

## [2.3.3] - 2026-05-23

### 🐛 Bug Fixes

- **Live transcript layout for wide content**: Wide blocks like tables and code blocks in the live transcript now scroll horizontally within their chat bubble instead of bursting out of the panel, and tool-segment entries line up cleanly with regular assistant and user messages.

## [2.3.2] - 2026-05-22

### 🐛 Bug Fixes

- **Live diff wrapping**: Long lines in live file diffs now soft-wrap inside the diff block instead of clipping or overflowing the panel, so wide edits stay fully readable.

## [2.3.1] - 2026-05-22

### 🐛 Bug Fixes

- **Version sync**: Bumped the plugin manifest (`plugin.json`) to match the marketplace version, which was missed in the 2.3.0 release so the marketplace and the installed plugin reported different versions.

### 📝 Documentation

- Updated the README and project guide to reflect Codex live sessions, GFM Markdown rendering, syntax highlighting, and inline file diffs, and documented that both version files must be bumped together on release.

## [2.3.0] - 2026-05-22

### ✨ New Features

- **Codex live sessions**: The Live now panel now surfaces your active Codex threads alongside Claude sessions, with click-to-open transcripts that stream Codex messages, tool calls, and results in the same modal.
- **Live file diffs**: File edits now appear inline in the live transcript as collapsible, color-coded diff views — Codex `apply_patch` edits and Claude Edit / MultiEdit / Write calls render with a unified, aligned format that highlights added, removed, and context lines for quick scanning.
- **Richer transcript rendering**: Live Markdown is now rendered with a proper Markdown engine and sanitized for safety, adding GFM tables, more heading levels, and safer external links. Code blocks in transcripts and tool output now get syntax highlighting based on the detected language.

### 🔧 Improvements

- **Consistent tool-block styling**: Claude and Codex tool calls and results now share the same visual treatment, so the live transcript reads consistently regardless of which assistant produced it.
- **Cleaner transcript layout**: Messages now read as conversation bubbles with larger, more readable text, while tool and result blocks stay visually distinct and collapse by default to cut noise. File-change blocks default to expanded for visibility.
- **Cleaner notification cards**: Claude task notifications and Codex subagent notifications now render as compact result cards instead of raw XML or JSON, hiding internal ids and metadata.

### 🐛 Bug Fixes

- **No more duplicate Codex messages**: Fixed Codex assistant and tool messages showing up twice in the live transcript by using a single display source.
- **Stable diff layout**: Fixed live diffs overflowing the modal or stretching too wide, and tightened spacing so blank diff rows no longer look oversized — long lines now scroll inside the diff block.
- **More robust live parsing**: Hardened transcript parsing so escaped entities stay literal, vanished session files are skipped gracefully, and active Codex sessions sort ahead of idle ones.

## [2.2.0] - 2026-05-22

### ✨ New Features

- **Live now panel**: A new dashboard panel surfaces your currently active Claude sessions with live status dots, project names, and relative timestamps, refreshing automatically as sessions come and go.
- **Live transcript modal**: Click any live session to open a streaming transcript that follows along in real time — backed by a server-sent-events stream that tails the session as it's written.
- **Reverse-scroll history**: Scroll to the top of a live transcript to load earlier messages on demand, paging backward through the session without loading the whole file at once.
- **Rich transcript rendering**: Transcript entries render as Markdown prose with collapsible code blocks for tool calls, results, and JSON, plus clear role labels and styled thinking blocks for terminal-style readability.

### 🔧 Improvements

- **Faster live polling**: Transcript indexing now uses a short-lived cache and incremental file reads instead of rescanning the full session tree on every poll, with hidden-tab updates skipped to save work.
- **Smarter auto-scroll**: The transcript modal only auto-scrolls when you're pinned to the bottom, so reading earlier messages no longer yanks you back down.
- **Quieter reconnects**: Brief stream disconnections stay silent — errors only surface after 15 seconds — and retry state clears cleanly when the stream recovers.
- **Better accessibility & layout**: Live transcript styling adds focus-visible outlines for keyboard navigation, active-state feedback, and an improved responsive grid.

### 🐛 Bug Fixes

- **Transcript deduplication & pairing**: Fixed dropped text and tool-use blocks that shared an identity key, paired tool results back into their originating tool calls for clean terminal-style output, and capped blockquote nesting to prevent overflow on deeply nested quotes.

## [2.1.1] - 2026-05-21

### ✨ New Features

- **Hero wave settles into calm**: The animated hero wave now gently eases to a gentle stop after 60 seconds of inactivity, using a smooth quintic decay so the dashboard relaxes into a restful state instead of looping forever. Fully respects `prefers-reduced-motion`.

## [2.1.0] - 2026-05-21

### ✨ New Features

- **Live usage-limits panel**: New dashboard panel that surfaces your real-time quota windows so you can see how close you are to hitting limits at a glance.
- **Claude rate limits from the statusline**: Token Atlas now reads your Claude Code rate limits via a lightweight statusline collector and shows your 5-hour and weekly usage windows live.
- **Codex live usage limits**: The same panel now pulls live rate limits for Codex too, displaying Claude and Codex windows side by side with provider-specific states and empty states.
- **One-step statusline setup**: A new setup flow can auto-wire the statusline collector into your Claude Code settings (with backup and your approval), and re-discovers the installed plugin path after cache updates — no manual config editing.

### 🔧 Improvements

- **Redesigned usage-limits panel**: Circular gauges replace horizontal bars, and Claude and Codex now sit in separate, clearly badged sub-panels for easier reading.
- **Smarter limit visuals**: Meters use severity-encoded fills (amber to magenta), a time-elapsed marker that reveals when you're burning faster than the window pace, and a projected-at-reset indicator with safe/warn/over levels.
- **Better dashboard pacing**: The Monthly budget panel now sits directly above the Usage shifts panel, keeping spend-pacing and anomaly questions next to each other.
- **Accessibility**: Usage meters now expose ARIA progressbar attributes for screen readers.

## [2.0.4] - 2026-05-18

### 🔧 Improvements

- **Dashboard HTML maintainability**: Split the generated dashboard shell into focused partial files and added a lightweight loader so the shipped interface stays easier to maintain without changing runtime behavior.

### 📖 Documentation

- **README feature overview**: Simplified the feature list into clearer grouped sections and removed visual direction copy so marketplace readers can scan the plugin capabilities faster.

## [2.0.3] - 2026-05-18

### 🔧 Improvements

- **Dashboard preview in README**: Added the Token Atlas dashboard screenshot so marketplace visitors can see the current Sunrise Atlas experience before installing.
- **Install guidance polish**: Clarified the automatic precheck behavior and fixed marketplace/CLI install syntax so setup instructions match the current plugin workflow.
- **Dashboard asset organization**: Split the shipped dashboard runtime and styles into focused modules, making future updates easier to maintain without changing the user-facing dashboard behavior.

## [2.0.2] - 2026-05-17

### 🔧 Improvements

- **Auto-precheck before launch**: `SKILL.md` now chains the install precheck in front of `serve-dashboard.ts`, so the dashboard only starts once the environment is verified. Failed checks surface verbatim with their hints — no silent auto-fixes.
- **Required vs optional install checks**: `install.ts` now distinguishes required failures (`✗`, exit 1) from optional ones (`○`, exit 0 with a notice). Missing `history.jsonl` — common for fresh Claude Code installs without chat history — no longer blocks the dashboard; the project ranking section just stays empty.

### 🐛 Bug Fixes

- **Plugin manifest version drift**: `token-atlas/.claude-plugin/plugin.json` was stuck at `1.0.0` while the marketplace tracked `2.0.x`. Both files now agree on the released version.

## [2.0.1] - 2026-05-17

### 📖 Documentation

- **README refresh for Sunrise Atlas**: Updated feature list to reflect the v2.0.0 dashboard — daily burn hero, monthly budget tracker, project drilldown modal, session ledger, anomaly panel, token composition & cache efficiency, data health diagnostics, light/dark themes, pointer-tracking bloom, animated hero wave, current-view export, and persisted preferences. Added a one-line note that the visual direction is "Sunrise Atlas — Big Sur dawn palette over a calm working surface".
- **CLAUDE.md updates for contributors**: Documented the theme system (`[data-theme]` tokens + View Transitions cross-fade), the Sunrise Bloom delight (cursor-tracking radial glow on panels/cards — with a reminder to register new panel-shaped classes in both the CSS selector list and the JS `SELECTOR` constant), and the hero wave mask animation. Added CHANGELOG.md to the project tree and switched the PRODUCT.md description from "Nordic-inflected" to "Sunrise Atlas".

## [2.0.0] - 2026-05-17

### ✨ New Features

- **Sunrise Atlas redesign**: Complete visual overhaul of the Token Atlas dashboard with a warm dawn-to-dusk palette inspired by Big Sur. Cost is now the hero metric, set against a layered animated wave band.
- **Light & dark themes**: Theme toggle that respects `prefers-color-scheme` on first load, persists your choice, and cross-fades smoothly between Dawn (light) and Dusk (dark) modes.
- **Daily burn metric**: Primary cost card now shows your average daily spend with a sparkline trend and comparison delta against the previous period.
- **Monthly budget tracker**: Configure a monthly budget and see month-to-date spend, remaining budget, and projected burn rate alongside a sunrise-spectrum progress meter.
- **Project drilldown**: Selectable project cards open a viewport-safe modal with a provider-aware model breakdown for each project.
- **Session ledger**: Unified, sortable, filterable table of recent Claude sessions and Codex threads in one place.
- **Usage anomaly panel**: Detects elevated usage days from your active baseline and surfaces which models drove the spike.
- **Token composition & cache efficiency**: New dashboard sections that break down where your tokens go and how much your prompt cache is saving you.
- **Export current view**: One-click JSON or CSV exports scoped to the active provider and date range, grouped under a single export dropdown.
- **Data health diagnostics**: Compact footer panel showing the status of each local data source (Claude, Codex, pricing) — non-fatal failures no longer block the dashboard.
- **Persisted preferences**: Your filter, range, and view choices now stick across reloads.
- **Variance comparison**: Selected ranges show deltas against the prior equivalent period, with pricing-confidence metadata so you know how solid an estimate is.
- **Loading overlay**: Animated full-screen sunrise overlay during initial data fetch, with staggered "Reading local traces" title and layered breathing waves.
- **Pointer-tracking glow**: Subtle cursor-following radial glow on interactive surfaces — fully respects `prefers-reduced-motion`.

### 🔧 Improvements

- **Typography overhaul**: Self-hosted Fraunces variable font for editorial display headings, SF Pro Rounded for hero metric values, system stack for body — full offline support.
- **Refined visual tokens**: Normalized heading sizes, panel spacing, radii, and motion tokens across the dashboard.
- **Big Sur sunrise wallpaper**: New translucent dawn and dusk background veils replace the previous Nordic-themed asset.
- **Chart palette refresh**: Claude pulls warm dawn hues (coral/amber/gold), Codex pulls cool dusk hues (violet/magenta/indigo/sky).
- **Hero wave motion**: Three-layer animated waves with organic, out-of-phase drift and skew — restrained 5–8px amplitudes.
- **Cost-first hierarchy**: Dashboard reordered so cost reads first — hero → KPI strip → budget → trend → per-model table → usage shifts → activity → ledger → data health.
- **Qwen pricing defaults**: Added qwen pricing defaults and external pricing alias resolution.

### 🐛 Bug Fixes

- **Dark mode badges**: Fixed status badges and modals showing cold-blue residue in dark mode — they now read as warm-tinted patches.

### 📖 Documentation

- **Brand pivot to Sunrise Atlas**: Rewrote PRODUCT.md brand personality from Nordic mythology to "warm, composed, watching the sun come up over your data"; added SHAPE.md design brief covering layout, states, and interaction model.

## [1.1.0] - 2026-05-13

### 🔧 Improvements

- **Dashboard sync**: Updated Token Atlas dashboard runtime and data engine to stay in sync with the latest odin-dashboard improvements — includes refined API logic and frontend presentation tweaks

## [1.0.1] - 2026-05-05

### Added

- Installation instructions for Claude plugins (CLI and TUI methods)
- Prerequisite check command for dashboard setup
- Documentation for stats-cache.json seeding via /stats command

## [1.0.0] - 2026-05-05

### Added

- Initialize Claude Code plugin marketplace with plugin registry
- Add token-atlas plugin: local web dashboard for Claude Code & Codex usage analytics
  - Overview cards, daily trends, model distribution, activity heatmap, top projects
  - Bun-based backend with zero-build frontend (petite-vue + Chart.js)
  - Pricing engine: defaults + OpenRouter live fetch + user overrides
  - Data sources: ~/.claude/ stats & history, ~/.codex/ sessions

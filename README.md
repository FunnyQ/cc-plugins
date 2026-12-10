# cc-plugins

A local Claude Code, Codex, and OpenCode plugin marketplace for a personal coding workflow. It ships eleven plugins: **monitor** turns local traces into useful dashboards — the _usage-dashboard_ skill is the rear-view mirror for usage history, and the _cockpit_ skill is the windshield for the session currently in flight; **dispatch** is interview-driven planning you can then execute — spec the work, write a blueprint to disk, and fly it with a quality loop, or map a whole project into milestone legs and plan each one just-in-time; **relay** delegates a task _out_ to another harness's CLI (codex, opencode, or claude) — delegate work, request a review, or generate an image — then captures the result and reports back; **chronicle** authors your git history — ADRs from the cockpit decision trail, commits (auto simple/atomic), reviewer-legible PRs/MRs, and config-first releases that bump versions, write the changelog, and cut the tag; **herdr** is reference plus orchestration for driving agents across panes in the [Herdr](https://herdr.dev) terminal workspace manager, herdr-app and [Rex](https://www.superlogical.com/rex); **guard** turns coding rules into hooks the harness enforces, plus an on-demand comment sweep; **browsers** drives Firefox, Zen, Chrome, and Safari from the terminal; **atelier** tunes visual effects with live controls; **mimir** keeps a knowledge wiki in your home repo and reflects on sessions; **runes** is a set of switchable UI mods for Claude Code only; **tslsp** is a TypeScript LSP for Claude Code only that starts the server matching the project.

## Development Workflow

This repository uses GitHub Flow. Create feature and fix branches from `main`, then open pull requests back into `main`. There is no `develop` branch. Chronicle records this machine-readable PR policy in [`.chronicle/pr.json`](./.chronicle/pr.json).

## Plugins

**monitor** bundles three skills:

| Skill                                                        | Description                                                                                                                                                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [usage-dashboard](./packages/monitor/skills/usage-dashboard) | Local usage dashboard for Claude Code, Codex, and OpenCode: sessions, tokens, cost, model mix, and project activity, plus live sessions for all three                |
| [cockpit](./packages/monitor/skills/cockpit)                 | Per-project work cockpit for Claude Code, Codex, and OpenCode: goal capture, decision log, live transcript, needs-your-call bridge, and a send box for live sessions |
| [install](./packages/monitor/skills/install)                 | One-stop prerequisite check and permission wiring for the whole plugin, command-triggered                                                                            |

**dispatch** bundles six skills:

| Skill                                               | Description                                                                                                                                                                                                                                     |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [preflight](./packages/dispatch/skills/preflight)   | Short interview that captures what you want as `docs/<slug>/INTENT.md`, before anyone decides how to build it — writes one file and stops, never executes                                                                                       |
| [hop](./packages/dispatch/skills/hop)               | Lightweight interviewer that gathers requirements into a single in-conversation plan to approve and execute                                                                                                                                     |
| [flightplan](./packages/dispatch/skills/flightplan) | Heavyweight interviewer that writes a multi-file blueprint to disk — `PLAN.md` + a `tasks/` tree of self-contained task files for sub-agents                                                                                                    |
| [autopilot](./packages/dispatch/skills/autopilot)   | Executes a flightplan tree in parallel waves — a dev→verify→judge→score loop gated on each task's Eval rubric, an atomic commit between waves, then the closing final-review gate, leaving an audit trail                                       |
| [waypoints](./packages/dispatch/skills/waypoints)   | Rolling-wave milestone-roadmap tier _above_ flightplan — writes only `docs/<proj>/WAYPOINTS.md` plus a `waypoints.ts` CLI (`active` / `leg-scaffold` / `advance`) so each leg's flightplan is planned just-in-time after the previous leg lands |
| [deckplan](./packages/dispatch/skills/deckplan)     | Reference-only guide to authoring Workflow scripts whose runs can be watched on flightdeck — runs no interview and scaffolds nothing                                                                                                            |

**relay** is a single portable skill:

| Skill                                  | Description                                                                                                                                                                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [relay](./packages/relay/skills/relay) | Delegate a task to another harness's CLI (codex / opencode / claude): `delegate` (do work), `review` (analysis only), or `image` (codex only) — capture the result, smart-apply when safe, and report back |

**chronicle** bundles five skills:

| Skill                                          | Description                                                                                                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [adr](./packages/chronicle/skills/adr)         | Triage the cockpit decision trail as an inbox and promote the decisions that mattered into Architecture Decision Records under `docs/adr/`                 |
| [commit](./packages/chronicle/skills/commit)   | Craft git commit(s) for the current changes — auto-decides between one simple commit and an atomic split                                                   |
| [pr](./packages/chronicle/skills/pr)           | Open a reviewer-legible PR/MR for the current branch, enriched by the cockpit decision trail when present                                                  |
| [release](./packages/chronicle/skills/release) | Cut a release — bump version files, write the CHANGELOG entry, then commit, merge, tag, and push; `local` stops before the push, `prepare` after the entry |
| [install](./packages/chronicle/skills/install) | Set up chronicle's prerequisites — the named agent roles on Codex (Claude Code needs none)                                                                 |

**herdr** bundles six skills:

| Skill                                                                    | Description                                                                                                                                                                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [herdr](./packages/herdr/skills/herdr)                                   | Reference for the [Herdr](https://herdr.dev) terminal workspace manager (config, CLI, plugin dev) plus a typed `herd` wrapper to spawn and drive agents in sibling panes when running inside herdr |
| [herdr-app](./packages/herdr/skills/herdr-app)                           | Drive herdr-app (the Herdr desktop window) and herdr-core's `hc`: agents, spaces, tabs, panes, layouts, keys, settings, and mods                                                                   |
| [tell](./packages/herdr/skills/tell)                                     | Hand a job to another project's agent, fire-and-forget — an open one, or one spun up on demand                                                                                                     |
| [ask](./packages/herdr/skills/ask)                                       | Ask another project's agent a question and get its answer back                                                                                                                                     |
| [herdr-browser](./packages/herdr/skills/herdr-browser)                   | Open web pages in a terminal browser pane, read and drive them, and attach Playwright or other CDP clients                                                                                         |
| [herdr-protocol-upgrade](./packages/herdr/skills/herdr-protocol-upgrade) | Check whether a Herdr protocol upgrade broke a Herdr plugin, then raise its minimum-protocol constant                                                                                              |

**guard** is hooks plus one skill (Claude Code and OpenCode only; Codex gets the hooks alone):

| Skill                                                      | Description                                                                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [comments-reaper](./packages/guard/skills/comments-reaper) | Scan code comments with a fresh-eyes reviewer subagent and delete the ones that restate the code; with no paths, scans the changes since HEAD |

**browsers** bundles three skills:

| Skill                                         | Description                                                                       |
| --------------------------------------------- | --------------------------------------------------------------------------------- |
| [firefox](./packages/browsers/skills/firefox) | Drive Firefox or Zen over Gecko's own Marionette protocol, with no geckodriver    |
| [chrome](./packages/browsers/skills/chrome)   | Drive an isolated headless Chrome over the Chrome DevTools Protocol               |
| [safari](./packages/browsers/skills/safari)   | Drive Safari over the `safaridriver` that ships with macOS, in one visible window |

**atelier** is a single skill:

| Skill                                  | Description                                                                                                                                                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tune](./packages/atelier/skills/tune) | Fine-tune a visual effect or animation with live controls — sliders, colour, cubic-bezier, spring — then hand the values back to the agent; isolated on a stage, or injected into your running dev server page |

**mimir** has three skills over one home repo:

| Skill                                            | Description                                                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| [setup](./packages/mimir/skills/setup)           | Set up the home repo and the other mimir settings, or change them later                                      |
| [wiki](./packages/mimir/skills/wiki)             | Ingest, query, lint, and remove sources in an LLM-owned wiki that lives in your home repo                    |
| [reflection](./packages/mimir/skills/reflection) | Review a session and propose what to keep, each item routed to one destination; writes only what you approve |

Run `/mimir:setup` first, or let the first run of wiki or reflection start it. It asks for a home repo, a language, and an optional global-rules directory, then writes `~/.config/q-lab/cc-plugins/mimir/config.json` and an empty wiki. Run `/mimir:setup` again to change them, or edit the file:

```json
{
  "home": "~/path/to/home-repo",
  "wiki": "wiki",
  "decisions": "decisions",
  "language": "English",
  "standards": ".reflection/review-instructions.md",
  "backlog": ".reflection/backlog",
  "notes": ".reflection/notes",
  "globalRules": {
    "dir": "~/.claude/rules/shared-rules/global",
    "maxRules": 40,
    "maxWords": 700
  }
}
```

Only `home` is required. Write `home` and `globalRules.dir` as absolute or `~/` paths. `wiki` is a subdirectory of `home`; `decisions` is a subdirectory of each repo reflection runs in. `language` sets the language of wiki pages and decision files. `standards` is the review-only instruction file in each repo, `.reflection/review-instructions.md` by default. Reflection routes judgement rules there and points to it from one line in `CLAUDE.md` or `AGENTS.md`, so reviewers read the rules and every other session pays for one line. Set it to `"REVIEW.md"` in a repo that uses Claude Code's managed Code Review. `backlog` is the directory where reflection files follow-up work it cannot finish, one Markdown file per item, for you to turn into tickets. `notes` is the directory for repo-specific facts and gotchas, one topic per file, each reached through one pointer line in the instruction file; the wiki keeps knowledge that holds across repos. Run `/mimir:reflection audit` to review existing rules, checks, and backlog items for deletion without a session. Reflection opens a local review page in your browser: each item shows its quote beside the change it proposes, you approve, reject, or edit it, and Apply hands the decisions back to the agent, which writes only what you approved and shows each write's result on the page. The page follows `language`; when it cannot open, reflection asks in the chat instead. The wiki's mechanical lint is a script, `skills/wiki/scripts/lint.ts <wiki dir>`, which exits 1 on findings, so it can run as a pre-commit hook or CI step in the home repo.

**runes** has no skill. It is a Claude Code function-hooks mod, toggled with `/runes on|off|status` or `/runes <rune> on|off`; its first rune is the Clawd mascot. It has no Codex manifest.

**tslsp** has no skill. It is a Claude Code LSP plugin that starts the TypeScript language server matching the project. It needs `bun` on `PATH` and TypeScript 7, as the global `tsc` or installed in the project; a project on TypeScript 6 or earlier needs `typescript-language-server` on `PATH` instead. Disable the official `typescript-lsp` plugin before you use it. See [`packages/tslsp/README.md`](./packages/tslsp/README.md).

## Claude Code Installation

### CLI

```bash
claude plugins marketplace add FunnyQ/cc-plugins
claude plugins install monitor@q-lab-marketplace
# Any of these plugin ids works: monitor, dispatch, relay, chronicle, herdr, guard, browsers, atelier, mimir, runes, tslsp
```

### TUI

1. Open Claude Code
2. Type `/plugins` to open the plugin manager
3. Select **Add Marketplace** → enter `FunnyQ/cc-plugins`
4. Select **Install Plugin** → choose the plugin you want

The usage-dashboard skill runs a prerequisite check automatically before launching the dashboard, so there's no manual setup step. If something is missing, the hint is surfaced in the terminal. The most common case is `stats-cache.json` not existing yet; run `/stats` once in Claude Code to seed it.

If you want to run the precheck yourself:

```bash
bun $CLAUDE_PLUGIN_ROOT/skills/install/scripts/install.ts
```

## Codex Installation

Codex reads this marketplace from `.agents/plugins/marketplace.json`. The registry lists nine plugins, every one but runes and tslsp, and each is installed by id.

```bash
codex plugin marketplace add FunnyQ/cc-plugins
codex plugin add monitor@q-lab-marketplace
# Any of these plugin ids works: monitor, dispatch, relay, chronicle, herdr, guard, browsers, atelier, mimir (runes and tslsp are Claude Code only)
```

Check the install:

```bash
codex plugin list | rg 'q-lab-marketplace|monitor'
```

After installing a Codex plugin, start a new Codex session so the skill list is refreshed.

## OpenCode Installation

There is no plugin registry step. The repo is the single source of truth: `opencode/install.ts` symlinks skills, agents, commands, and the plugin module straight into `~/.config/opencode/`, so an update to the checkout is live immediately — no reinstall, no rebuild.

**Requires OpenCode 2.x.** The plugin module targets OpenCode's V2 plugin API (`{ id, setup(ctx) }`). OpenCode 1.x cannot load that shape. The cockpit send and relay's opencode backend target 2.x too. The installer links the module into `~/.config/opencode/plugins/` and raises `experimental.subagent_depth`. It removes the V1 link in `plugin/`, because 2.x loads both directories and refuses a duplicate plugin ID.

```bash
bun opencode/install.ts --check     # report what is and is not wired
bun opencode/install.ts --apply     # symlink everything, raise subagent_depth
bun opencode/install.ts --unlink    # remove only what --apply created
```

`--dry-run` also exists — it prints the same plan as `--apply` without writing anything.

`--apply` installs:

| Installs         | Count  | Target                                  |
| ---------------- | ------ | --------------------------------------- |
| Skills           | 26     | `~/.config/opencode/skills/<name>/`     |
| Plugin module    | 1      | `~/.config/opencode/plugin/q-lab.ts`    |
| Chronicle agents | 6      | `~/.config/opencode/agents/<name>.md`   |
| Commands         | 2      | `~/.config/opencode/commands/<name>.md` |
| `subagent_depth` | 1 edit | `~/.config/opencode/opencode.json`      |

**The `subagent_depth` prerequisite.** `--apply` raises `subagent_depth` to **at least 2** in `~/.config/opencode/opencode.json`, the one config file it touches outside symlinks. The edit is raise-only — every other key in that file is preserved, and a value already `≥ 2` is left alone. OpenCode ships defaulting `subagent_depth` to `1`, which blocks nesting outright, so this isn't a hypothetical edge case — it's the shipped default. Chronicle no longer needs it — none of its agents spawns a child — but dispatch's `autopilot` does: below the required depth its driver simply stops mid-run with no error naming the config, and the failure reads exactly like a plugin bug. Anyone hand-editing `opencode.json` instead of running `--apply` needs to set this key to `2` themselves.

**Which config file gets the edit.** OpenCode merges three global config names in order — `config.json`, then `opencode.json`, then `opencode.jsonc` — so the last one present wins. The installer patches whichever of those already exists, highest precedence first, and creates `opencode.json` only when none does. Two consequences: an existing `opencode.jsonc` is the file that gets raised, and a config carrying **comments** is read but never rewritten, because re-serializing it would delete them — `--check` and `--apply` report `manual` and print the line to add by hand.

**Works under OpenCode:**

- All 29 skills, discovered from `~/.config/opencode/skills/`.
- usage-dashboard reads OpenCode data natively — the shared reader already handles `~/.local/share/opencode/opencode.db`.
- cockpit **reads and sends** for OpenCode sessions. Precondition: OpenCode must be running (the TUI or `opencode serve`), or `OPENCODE_SERVER_URL` must be set before cockpit starts.
- relay `delegate` and `review`.
- The five ported hook behaviors: decision-log start, the scribe nudge, the chronicle branch guard, the dispatch flightplan lint, and the guard comment check.
- Both monitor commands.
- Chronicle's subagents, spawned through the task tool.

**Does not work under OpenCode:**

- The statusline. It is a Claude-only concept with no OpenCode equivalent, and there is no plan for one.
- relay `image` — codex-only, and it fails at the capability gate before any CLI runs.
- Workflow-driven autopilot. There is no Workflow tool, so [autopilot](./packages/dispatch/skills/autopilot) runs as a manual task-tool wave loop instead: behaviorally close, but with no automatic parallel-wave scheduling.
- monitor's `setup.ts --session-check`. It is deliberately not ported because it is inert outside Claude Code — it returns immediately without `CLAUDE_PLUGIN_DATA`, and its actual work is statusline-path migration and reaping orphaned Claude processes.

## Windows

Windows support is a work in progress. Plugins load without hook errors. The roadmap is [docs/windows-support/WAYPOINTS.md](./docs/windows-support/WAYPOINTS.md).

**Works on native Windows:** chronicle, dispatch, guard and relay. Their test suites, and the OpenCode layer's (`opencode/`), pass in CI's blocking `required` job on windows-latest. A `smoke` CI job runs commit, release (local mode), flightplan scaffold and lint, worktree create and land, and the comment sweep on Linux, macOS and Windows. The agent-driven flows (such as `/chronicle:commit`, `/autopilot` and the guard reviewer) are not yet verified on a real Windows machine.

**Still pending:** monitor (the cockpit and the usage dashboard); monitor skips its cockpit hooks on native Windows. See the browser/UI boundaries below for the implemented leg-3 behavior and its remaining verification.

**Supported runtimes:**

- The Claude Code CLI on native Windows.
- The Claude Code Desktop app's **Local** session.

Claude Code inside WSL is expected to behave like Linux, but is not yet verified. The Desktop app's WSL sessions do not load plugins.

**Requirements on native Windows:**

- Put `bun` on `PATH`. monitor, guard, runes, tslsp, and Chronicle/Dispatch's Codex hooks call it.
- Install Git for Windows (recommended). Without it, Claude Code runs hooks through PowerShell, which these plugins also tolerate.
- If you use OpenCode, put Git for Windows' `bash` on `PATH`. The OpenCode flightplan lint hook spawns `flightplan-lint.sh` through `bash`.
- If you use Chronicle's Codex branch guard, put `bash` and `jq` on `PATH`. Review and trust the plugin hooks in Codex before relying on them.

Scratch files go under `%TEMP%\q-lab\<plugin>\` on native Windows (the `join(tmpdir(), "q-lab", …)` root), not under `/tmp/q-lab`.

Inside WSL, URL openers use `wslview` when it is installed, and fall back to `cmd.exe /c start "" <url>`.

The OpenCode layer's tests pass on Windows in CI, and relay's opencode backend no longer passes prompts in argv. The OpenCode layer's flightplan lint and comment guard hooks run on Windows. Its cockpit hooks do not, because no Windows cockpit binary ships. Codex and OpenCode on Windows are otherwise not verified on a real Windows machine.

## Browser and UI platform boundaries

Use Bun on `PATH` for browser and Herdr scripts and runes runtime children. Use Claude Code for runes; it is a function-hooks mod, with no Codex manifest.

| Browser       | macOS     | Linux, including WSL  | Native Windows                      |
| ------------- | --------- | --------------------- | ----------------------------------- |
| Chrome        | supported | supported             | supported                           |
| Firefox / Zen | supported | supported             | refused: `not supported on Windows` |
| Safari        | supported | refused: `macOS only` | refused: `macOS only`               |

Read [Chrome discovery](./packages/browsers/skills/chrome/SKILL.md), [Firefox/Zen discovery](./packages/browsers/skills/firefox/SKILL.md) and [Safari requirements](./packages/browsers/skills/safari/SKILL.md) before launching. Use installed executables in the documented search locations; arbitrary portable installations are not promised. On WSL, use Linux-installed browsers only, never Windows browsers. When discovery fails there, follow the diagnostic `Install a Linux build of <browser> inside WSL.` Report missing prerequisites without automatically installing them. Preserve Safari's visible live-test opt-in, `SAFARI_LIVE=1`.

For explain completion and history reopen, use the system file opener: `open` on macOS, `xdg-open` on Linux, and `cmd.exe /d /c start` on Windows, with a fixed PowerShell opener for paths containing shell metacharacters. On WSL, try `wslview`, then convert the file path with `wslpath -w` before the Windows fallback. Preserve URL-aware decoding of file URLs. For raw Markdown and image previews, preserve macOS Quick Look (`qlmanage -p`, raised through `osascript`); use the same system opener elsewhere. Retain completed HTML and report opening failures.

For the runes checker on WSL, use Linux Chrome discovered on `PATH` (`google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser`). When absent, skip checking and still attempt to open the explanation. Resolve runes home from `HOME`, falling back to `USERPROFILE` on native Windows. Keep config at `<home>/.config/q-lab/cc-plugins/runes/config.yaml` and HTML at `<home>/.local/share/q-lab/runes/explain`. For recoverable deletion, require `trash` on macOS, `trash-put` or `gio trash` on Linux/WSL, and `powershell.exe` with the native recycle operation on Windows. If recycling is unavailable, retain the page and report the failure.

For Herdr panes, require compatible installed `herdr` and `terminal-browser` binaries. Read [Herdr browser requirements](./packages/herdr/skills/herdr-browser/SKILL.md) for `HERDR_BIN_PATH`, workspace targeting and view selection. This repository wraps their CLIs; it does not port the host binaries or supply a verified Windows installer. Keep Windows/WSL pane operations owed until measured on those hosts.

Run these commands from the repository root:

```sh
bun test packages/browsers packages/herdr
bunx --bun tsc --noEmit
claude plugin test packages/runes
claude plugin validate packages/runes
(cd packages/runes && bun test ./hooks/platform.spec.ts ./hooks/explain/themes.spec.ts)
bun .github/scripts/browser-smoke.ts
bun .github/scripts/browser-smoke.ts --check-prerequisites
```

Distinguish the evidence layers in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml): the three-OS `required` job runs Bun contracts for browsers/Herdr and the isolated runes platform/theme contracts, plus native browser smoke. The separate `smoke` job exercises core workflow operations. Run the complete runes mod suite through Claude Code locally; the root TypeScript configuration excludes runes, so a passing root typecheck does not validate the mod. Injected platform fixtures do not establish real Windows/WSL behavior.

Require installed Chrome on every native smoke host and Firefox on macOS/Linux. Preserve nonzero diagnostics for missing prerequisites. Record selected paths and measured versions with actual results; `--check-prerequisites` measures availability and versions without running browser interactions. Optional local live-test skips are not equivalent evidence. Keep Windows/WSL rendering, pane operations, Zen live runs and the remote implementation PR results in [OWED-CHECKS.md](./docs/windows-support/legs/03-browser-ui/OWED-CHECKS.md). Preserve the leg-2 debts and the active leg-3 state in [the roadmap](./docs/windows-support/WAYPOINTS.md).

## usage-dashboard

A single-page dashboard that reads local `~/.claude/`, `~/.codex/`, and OpenCode data and visualizes usage in a browser. No telemetry, no cloud; everything stays on your machine.

![Token Atlas dashboard preview](./assets/token-atlas-dashboard.png)

### Features

- **Live now (Claude, Codex, OpenCode)** — a panel of your currently-active Claude, Codex, and OpenCode sessions with live status; click one to open it in cockpit's live transcript view (token-atlas links out rather than rendering transcripts itself). When cockpit's daemon isn't running the panel says so and the rows stay inert, so a click never opens a dead tab
- **Cost + usage overview** — sessions, interactions, tokens, estimated spend, daily burn, and monthly budget projection
- **Persistent history** — Claude usage is rolled into a local SQLite store (`~/.local/share/q-lab/token-atlas/`), so your token/cost/model history survives Claude Code's automatic transcript cleanup (`cleanupPeriodDays`) instead of disappearing as old sessions age out
- **Model analysis** — daily trend, model distribution, and per-model token/cost breakdown
- **Project insights** — project rankings with drilldown details for model mix and cost
- **Session ledger** — recent Claude and Codex sessions side by side
- **Anomaly detection** — flags days that break from your recent baseline
- **Token composition** — input, output, cache-read, cache-write, and reasoning token shares
- **Activity timeline** — hourly and daily activity patterns from local session data
- **Data health diagnostics** — non-fatal source-read failures and record counts
- **Filters + export** — provider/range filters, persisted preferences, and JSON/CSV export

### Prerequisites

- At least one Claude Code session (the `cockpit` shim fetches its release binary on first run)
- For Claude usage totals, run `/stats` once to seed `stats-cache.json`

### Quick Start

```bash
packages/monitor/skills/cockpit/bin/cockpit atlas serve   # [--port N] [--no-open]
```

As JSON instead: `cockpit atlas stats` (dashboard data), `cockpit atlas live` (active sessions), `cockpit atlas rollup-update [--rebuild]` (rollup DB).

Opens `http://localhost:5938` in your default browser.

### Options

```
--port <n>    Use a different port (default: 5938)
--no-open     Don't auto-open browser
```

### Pricing

Token costs are estimated using bundled defaults (`references/pricing-defaults.json`). On startup, live prices are fetched from OpenRouter (3s timeout, silent fail). You can override with a custom file:

```
~/.config/cc-dashboard/pricing.json
```

```json
{
  "models": {
    "claude-opus-4-7": {
      "input": 5.0,
      "output": 25.0,
      "cacheRead": 0.5,
      "cacheWrite": 6.25
    }
  }
}
```

## cockpit

Cockpit is a per-project dashboard and skill for active work. Start with a session goal, keep a distilled decision log, stream the current Claude Code or Codex transcript, and park on `needs_your_call` so a button click in the dashboard wakes the session.

![Cockpit dashboard preview](./assets/cockpit-dashboard.png)

### Quick Start

In Claude Code or Codex, invoke the cockpit skill and confirm the proposed goals. From a development checkout, the dashboard can also be started directly:

```bash
packages/monitor/skills/cockpit/bin/cockpit server
```

Opens `http://localhost:5858` in your default browser.

### Provider Support

- Claude Code transcripts resolve from `~/.claude/projects/**/<session>.jsonl`.
- Codex transcripts resolve from `~/.codex/state_5.sqlite` thread rows and rollout files under `~/.codex/sessions`.
- OpenCode transcripts resolve via the `opencode` provider in `packages/monitor/cockpit-rs/src/server/transcript.rs`, reading the same `~/.local/share/opencode/opencode.db` the usage-dashboard uses.
- Decision logs live per-project under `.cockpit/`; the registry and wait/send bridge are shared through `~/.local/share/q-lab/cockpit/`.

### Send box

The send box at the bottom of the Decision Log column can send text into a running session.

- **Claude Code** uses the monitor mod's inbox poll, described below. The agent's answer comes back through the live transcript.
- **Codex** uses the managed Codex remote-control daemon. Cockpit connects to the local app-server control socket, resumes the selected thread, and submits or steers a turn. Direct app-server is only a fallback when remote-control is unavailable.
- **OpenCode** uses the background service, not the mod: it discovers the service from `OPENCODE_SERVER_URL` or `~/.local/state/opencode/service.json` and delivers through `POST /api/session/{id}/prompt` (`delivery: "queue"`). Start OpenCode first (the TUI or `opencode serve` both count); an admitted prompt is the delivery receipt, and the answer rides the transcript.

A monitor mod (`hooks/register.ts`) delivers Claude Code sends. On session start it long-polls the cockpit daemon's inbox over HTTP and submits each message as a new turn once the session is idle. The same mod relays permission dialogs to the dashboard. It needs a Claude Code build with function-hook mods, and a plain `claude` session gets both:

```bash
claude
```

If an older version left a hand-wired `cockpit-channel` entry in `~/.claude.json`, `/monitor:install` removes it. See the [cockpit skill](./packages/monitor/skills/cockpit/SKILL.md) for the full setup.

For Codex send support, install and enable the managed standalone Codex remote-control daemon:

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
codex app-server daemon enable-remote-control
```

Cockpit checks `/api/codex-control/status` before enabling the Codex send box, so stale or non-resumable threads stay disabled instead of failing only after send.

## dispatch

Interview-driven planning you can execute. Four skills form one arc — capture what you want, gather the spec, commit a blueprint to disk, then fly it with a multi-agent quality loop. A fifth, `waypoints`, sits _above_ it for whole-project rolling-wave planning, and a sixth, `deckplan`, is a reference for authoring Workflow scripts that flightdeck can watch.

![Dispatch flow: preflight, hop, waypoints, flightplan, autopilot, final review, ship](./assets/dispatch-flow.svg)

- **preflight** — a short interview that captures what you want as `docs/<slug>/INTENT.md`, before anyone decides how to build it. Writes one file and stops; never executes.
- **hop** — a lightweight interview that produces a single in-conversation plan and executes it. Best when you'll execute now, in one session. Formerly named `preflight`.
- **flightplan** — a thorough interview that writes `docs/<slug>/PLAN.md` plus a `tasks/` tree of self-contained task files (each with its own `## Eval rubric`). Best when the work spans sessions or hands off to sub-agents.
- **autopilot** — executes that tree in **waves**. Each wave re-scouts the ready set (`next-ready`) and runs those tasks in parallel; for each task it runs Dev → an independent binary gate (re-runs the task's Verification) → a rubric judge → a deterministic score gate, retrying until the task passes its rubric. Between waves it makes an **atomic commit** of the completed work, so the run leaves a clean per-wave history rather than one giant diff. The `Final review` task depends transitively on every other task, so the wave loop naturally schedules it last as the whole-tree gate — a closing multi-lens review round (cross-vendor `codex` + four `/simplify` lenses → an Opus fixer), followed by a final commit of its fixes. Every verdict lands in a self-gitignored `docs/<slug>/.flightlog/` audit trail (`RUNLOG.md`).
- **waypoints** — the tier _above_ flightplan for large builds. It writes only a milestone **roadmap** (`docs/<proj>/WAYPOINTS.md`, legs tracked with `[x]`/`[~]`/`[ ]`); each leg's detailed flightplan is generated **just-in-time** after the previous leg lands, so every plan starts from what actually shipped rather than one oversized up-front guess. A `waypoints.ts` CLI collapses the lifecycle into three verbs — `active` (rolling-wave digest), `leg-scaffold` (nest a leg's tree under `docs/<proj>/legs/NN-slug/`), and `advance` (land the active leg; writing requires `--outcome` as the confirmation gate). `flightplan` gains a narrow **waypoint mode** that plans one leg at a time. Human-in-loop by design — one leg lands before the next is planned.

### Installation

```bash
# Claude Code
claude plugins install dispatch@q-lab-marketplace

# Codex
codex plugin add dispatch@q-lab-marketplace

# OpenCode
bun opencode/install.ts --apply
```

(Add the marketplace first if you haven't — see the monitor install steps above.)

## relay

One portable skill that delegates a task _out_ to another harness's CLI, then captures the output and reports back — a multi-backend generalization of the codex-only `odin-codex` skill.

```
/relay <codex|opencode|claude> delegate <task>
/relay <codex|opencode|claude> review [task]
/relay codex image <prompt> --out <path>
```

- **delegate** — ask a backend to _do_ something (implement, refactor, debug); smart-applied when safe.
- **review** — analysis only, no edits. No task reviews uncommitted changes; a provided task is followed as written.
- **image** — generate an image via codex (gpt-image-2). codex-only; `opencode`/`claude` fail fast at the capability gate.

A capability gate rejects unsupported (backend, mode) pairs before any CLI runs. Every run captures full output to `/tmp/relay/<ts>/last.md` and prints it. Models resolve by precedence: `--model` flag > config file (`~/.config/q-lab/cc-plugins/relay/config.json`) > built-in defaults. Per-CLI invocation details, headless output handling, and the OpenCode symlink install live in the [backend reference](./packages/relay/skills/relay/references/backends.md).

**Live-pane mode** — inside [herdr](https://herdr.dev) (`HERDR_ENV=1`), herdr-app (`HC_TERMINAL_ID`) or [Rex](https://www.superlogical.com/rex) (`REX_BLOCK`), delegate/review automatically run the backend's interactive TUI in a visible, take-over-able pane opened in **its own new tab** (so your working pane keeps its full size), via the herdr plugin's `herd.ts`, dynamically imported — no hard dependency; under herdr-app and Rex relay drives `hc` or `rex` directly. The answer is captured through a result-file contract; stdout stays the clean answer, live metadata rides stderr. `--dangerous` makes it a **YOLO / unattended** run (auto-approves permissions: codex/claude bypass flags, opencode `--auto`); without it, approval prompts surface in the pane for a human to answer. A run that outlives `--wait-timeout` (default 10 min) exits 0 with a "still running" report and leaves the pane alive. `--headless` opts out; outside all three the classic headless flow is unchanged.

### Installation

```bash
# Claude Code
claude plugins install relay@q-lab-marketplace

# Codex
codex plugin add relay@q-lab-marketplace

# OpenCode
bun opencode/install.ts --apply
```

If you previously ran the old manual symlink (`ln -s .../packages/relay/skills/relay ~/.claude/skills/relay`), remove it. `opencode/install.ts --apply` installs `relay` under `~/.config/opencode/skills/`, and OpenCode scans `~/.claude/skills/` as well — leaving the old symlink in place surfaces two skills both named `relay`. `--check` warns about it.

## chronicle

Chronicle authors your git history — what a commit says, what a pull request argues, and what a release ships. A thin `SKILL.md` sends the bulky reading to an agent — a diff, a branch, a range of commits — and keeps the decisions where you can see them. Diff-reading and git output stay out of your conversation.

- **adr** — triages the cockpit decision trail as an inbox: judge agents screen clustered entries, you confirm, and the decisions that mattered become Architecture Decision Records under `docs/adr/`.
- **commit** — one agent reads the changeset, cuts it into commits that each build on their own, and writes the messages; a script decides whether the split is worth keeping and does the staging. Pass `simple` to force one commit.
- **pr** — reads the branch, harvests the cockpit decision trail when one exists, and opens a GitHub PR or GitLab MR with a title and a five-section body in the language you pick — a decision block of blast radius, reversibility and your open calls first — and an optional Mermaid overview diagram. The trail is an enrichment, not a requirement; an unrecognized remote stops the flow rather than guessing.
- **release** — config-first: detects whole-repo vs per-component layout, remembers it in a committed `.chronicle/release.json`, then bumps the version files and writes the CHANGELOG entry, commits, tags, and pushes. Pass `local` to stop before the push, or `prepare` to stop after the entry.
- **install** — registers the named agent roles on Codex. Claude Code and OpenCode need no setup step.

### Installation

```bash
# Claude Code
claude plugins install chronicle@q-lab-marketplace

# Codex
codex plugin add chronicle@q-lab-marketplace

# OpenCode
bun opencode/install.ts --apply
```

## herdr

Reference and in-session agent orchestration for [Herdr](https://herdr.dev), a terminal workspace manager with workspaces, tabs, split panes, and agent detection. Two halves:

- **Reference** — a knowledge skill that answers questions about Herdr's `config.toml`, CLI, keybindings, and plugin development. Detail lives in `references/`; the skill reads only the relevant file.
- **`herd` wrapper** — a typed Bun wrapper (`scripts/herd.ts`) over the raw `herdr` CLI, for when you (an agent) are running _inside_ a herdr pane (`HERDR_ENV=1`) and want to spawn and drive other agents in sibling panes or their own tabs (`spawn --new-tab`). It collapses herdr's multi-step recipes into seven verbs and handles the sharp edges: it addresses agents by a **collision-resistant generated name** (pane ids renumber), its `send` writes the prompt **and presses Enter** (raw `agent send` only writes literal text), its `keys` verb sends bare key chords (submit / clear the input box), and its `read` defaults to the visible screen (agent TUIs leave scrollback empty).

```bash
HERD="$CLAUDE_PLUGIN_ROOT/skills/herdr/scripts/herd.ts"   # or the skill's load-time base dir

bun "$HERD" spawn reviewer --agent codex --task "review the diff in src/api/"
bun "$HERD" send reviewer-a3f9 "now check error handling"
bun "$HERD" wait reviewer-a3f9 --status idle --timeout 120000
bun "$HERD" read reviewer-a3f9 --lines 60
bun "$HERD" list
bun "$HERD" close reviewer-a3f9
```

All verbs print JSON except `read` (prints the pane's text). The wrapper honors `HERDR_BIN_PATH` and fails fast when not inside herdr.

### Installation

```bash
# Claude Code
claude plugins install herdr@q-lab-marketplace

# Codex
codex plugin add herdr@q-lab-marketplace

# OpenCode
bun opencode/install.ts --apply
```

## atelier

A token-cheap tuning playground. The agent writes a small JSON spec of tunable values; atelier serves the page, the controls, and the return path, so a tuning run costs the spec in and one line of JSON out.

- **isolated** — the effect renders alone on a stage (light, dark, or checker ground) with replay, loop, and 0.1×–1× speed.
- **in-situ** — a one-line loader, pasted into the DevTools console of your dev-server tab, injects the same panel into the real page, so `.vue` components and Tailwind tune in place.

```bash
T="$CLAUDE_PLUGIN_ROOT/skills/tune/scripts/tune.ts"   # or the skill's load-time base dir

bun "$T" open spec.json   # prints url, dir, and for in-situ the inject line
bun "$T" wait             # blocks until Apply; prints the values; exit 3 on timeout
bun "$T" stop
```

### Installation

```bash
# Claude Code
claude plugins install atelier@q-lab-marketplace

# Codex
codex plugin add atelier@q-lab-marketplace

# OpenCode
bun opencode/install.ts --apply
```

## Adding a New Plugin

1. Create a directory with `.claude-plugin/plugin.json` and/or `.codex-plugin/plugin.json`
2. Add skills under `skills/<skill-name>/SKILL.md`
3. Register Claude plugins in `.claude-plugin/marketplace.json`
4. Register Codex plugins in `.agents/plugins/marketplace.json`

## License

MIT

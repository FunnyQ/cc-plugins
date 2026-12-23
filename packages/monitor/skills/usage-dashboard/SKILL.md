---
name: usage-dashboard
description: >-
  Launch a local web dashboard that visualizes Claude Code, Codex, and OpenCode
  usage — sessions, tokens, cost, model mix, activity heatmap, top projects.
when_to_use: >-
  When the user wants a visual breakdown of their AI coding usage, cost, or
  project activity — beyond the built-in /stats text output. Also known as
  "token atlas".
---

# AI Code Stats Dashboard

A single-page dashboard using petite-vue with hand-written SVG charts is served by `cockpit atlas serve`, a subcommand of the monitor plugin's Rust `cockpit` binary. It reads `~/.claude/stats-cache.json`, `~/.claude/history.jsonl`, `~/.claude/projects/`, `~/.codex/state_5.sqlite`, `~/.codex/sessions/`, and OpenCode data under `${OPENCODE_DATA_DIR:-~/.local/share/opencode}/opencode.db`, with a legacy JSON fallback from `storage/` plus `project/*/storage/`. By default the dashboard is local-only. It performs no usage export unless `LLM_QUOTA_INGEST_URL` is explicitly configured. The dashboard consults OpenRouter opportunistically for live pricing; a failure there stays silent.

## Run

Run the precheck in the **foreground**. Its exit code is the gate.

```bash
bun <plugin-root>/skills/install/scripts/install.ts
```

If it exits 0, launch the server **detached**, in a foreground shell call.

```bash
mkdir -p /tmp/q-lab/monitor/usage-dashboard
nohup <plugin-root>/skills/cockpit/bin/cockpit atlas serve >/tmp/q-lab/monitor/usage-dashboard/atlas.log 2>&1 &
```

`skills/cockpit/bin/cockpit` is the plugin's shim: it runs the `cockpit` binary
for this plugin version, downloading it on first use. Call it directly, not
through `bun`.

The server must outlive this session, because other machines pull usage from it.
Keep the `nohup … &`, even where the harness prefers its own background tasks.
Do not pass `run_in_background: true`: Claude Code stops its background tasks
when the session ends, and the server stops with them.
Never chain the precheck and the launch with `&&` — that puts the precheck in
the background too and throws away the gate.

The server opens the browser itself. After launching, read `atlas.log` once,
then report the URL and stop. Do not poll the port and do not tail the log — the
process stays open by design.

One failure survives the precheck: a foreign process already holding the port.
The server prints `atlas: port <n> is in use by another process` and exits 1.
If you see that line, surface it and offer `--port <n>`. A port held by a
previous dashboard is not this case — the server reuses or supersedes it and
prints the URL as usual.

**`<plugin-root>`** resolves per runtime. Under Claude Code, it is the "Base
directory for this skill" path with `/skills/usage-dashboard` removed. Under
Codex, resolve it from the installed skill root that contains this skill. In a
development checkout of this repository, use `packages/monitor` from the repo
root.

**OpenCode only** — skip on Claude Code and Codex: follow
`~/.config/opencode/skills/usage-dashboard/references/opencode.md`. The path is
absolute because OpenCode prints no skill base-directory banner.

The precheck (`install.ts`, owned by the sibling `install` skill) verifies `bun`, vendor files, and Claude data sources. It distinguishes **required** failures (`✗`, exit 1) from **optional** ones (`○`, exit 0 with a notice). Optional gaps do **not** block the dashboard. A typical optional gap is a missing `history.jsonl`, because the user has not used Claude Code chat yet. The affected sections simply show empty.

If the precheck exits non-zero, surface the failed `✗` lines and their `→ hint` to the user verbatim. Then stop. Do **not** attempt to auto-fix: no `bun install`, no file fetches. The hints are actionable steps the user takes themselves, for example installing bun or running `/stats` once in Claude Code to seed `stats-cache.json`.

Default port: `5938`. This behavior is an idempotent **ensure + open**. A PID file tracks the live instance. Re-running reuses an already-running dashboard, or supersedes a stale one from an out-of-date install. Either way, it opens `http://localhost:5938` in the default browser. On a machine that shares its usage (`cockpit atlas host listen`), `cockpit ensure-daemon` starts the server again when a Claude Code session starts and the server is gone or older. On any other machine nothing else starts it, so this skill owns its lifecycle.

Flags:

- `--port <n>` — pick a different port. Ignored while a dashboard from the same install is running: the command opens that one on its own port and exits 0. A dashboard from another install path is stopped and replaced. To run a second one beside it, set `COCKPIT_HOME` to a scratch directory
- `--no-open` — skip auto-open (just print URL)

## Live Usage Limits

The usage-window panel (5hr / weekly) reads
`~/.cache/token-atlas/rate-limits.json`. On Claude Code, the monitor mod's
`session.measure` hook fills it. The engine fires that hook after each
main-thread turn and whenever a rate-limit window moves a whole point. The
hook pipes the windows to `cockpit atlas measure`, which writes the cache.
Nothing needs wiring, and your statusline stays yours.

When you import other machines (`cockpit atlas host add`), the panel shows the
newest capture among this machine and the imported ones. It uses only captures
from the Claude account and organization this machine is logged in to. Update
monitor on every machine, then finish one Claude Code turn on each, because a
capture written by an older version names no account and is not shared.

A statusline wired by an older plugin version still runs the retired
collector (`cockpit atlas statusline`). monitor's SessionStart hook unwraps it
once, on the first session after the plugin updates, back to the command it
forwarded to. It never adds a statusline you did not have.

## Optional Remote Usage Export

`cockpit atlas measure` can also push the latest Claude + Codex usage-window
snapshot to a server, for example an n8n webhook. An external dashboard, for
example TRMNL, can then display current quota and usage information. This
export is opt-in. It runs only when `LLM_QUOTA_INGEST_URL` is set in Claude
Code's environment, which the hook's child process inherits.

When enabled, the detached background worker POSTs JSON containing:

- `capturedAt` — the export timestamp
- `claude` — the cached Claude usage limits
- `codex` — the Codex usage limits from the local cache or Codex usage API

It does not send transcripts, message content, or project/session lists. If
`LLM_QUOTA_INGEST_SECRET` is set, the worker sends it as the
`X-Auth-Token` header.

## Codex Usage Archive

Codex usage outlives its rollout file, the same way Claude token usage outlives its transcript. Every dashboard load and every `cockpit atlas rollup-update` copies each Codex thread's usage into the `codex_thread_archive` table of `rollup.db`, keyed by thread ID. The monitor mod's `session.measure` hook runs `rollup-update` at most every 5 minutes after a Claude Code turn.

A captured row stores the token totals and breakdown, the timed token events behind the hourly buckets, the effective model, project, timestamps, and message and tool-call counts. It stores no transcript and no tool content. Unlike a Claude transcript's ledger row, a Codex thread keeps its ledger row after its rollout is gone.

Before you delete rollouts, check coverage:

1. Open the dashboard or run `cockpit atlas rollup-update`, so the newest usage is captured.
2. Run `cockpit atlas codex-archive --older-than 30 --dry-run`. Use `--thread <id>` (repeatable) to check threads by ID instead of by age.
3. Review the age cutoff and the list before deleting. Select only `unchanged` threads with live rollout paths. Keep every `would-archive`, `unstable`, `incomplete`, or `unresolved` rollout.

Deletion is permanent. For one covered thread, run `codex delete --force <uuid>`. Codex removes the rollout file and thread index row. To delete a reviewed age range, use the same cutoff in the command below (30 days in this example):

```sh
cockpit atlas codex-archive --older-than 30 --dry-run |
  jq -r '.threads[] | select(.status == "unchanged" and (.paths | length) > 0) | .threadId' |
  while IFS= read -r id; do codex delete --force "$id" || break; done
```

After deletion, run `cockpit atlas codex-archive --thread <uuid> --dry-run`. Expect `unchanged` with reason `archived; no live source` and an empty `paths` list.

Run the command without `--dry-run` to capture the listed threads immediately.

| Status          | Meaning                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------ |
| `unchanged`     | The archive already holds this usage or more. Safe to delete.                                    |
| `would-archive` | The rollout holds usage the archive lacks.                                                       |
| `archived`      | Written by this run, outside `--dry-run`.                                                        |
| `unstable`      | The rollout changed while it was read. Rerun later.                                              |
| `incomplete`    | No parsed token usage, only the index's `tokens_used` estimate. Never archived.                  |
| `unresolved`    | No stable thread ID, the index and rollout disagree on it, or the ID is unknown. Never archived. |

Reports merge live and archived threads by thread ID and count each thread once. A readable rollout with at least the archived usage wins, so a resumed thread shows its new usage. An index row without its rollout never displaces an archived record.

Deleting a rollout has costs the archive does not cover. `codex resume` cannot reopen the thread, because the rollout is the conversation. Cockpit cannot show its transcript. Data health's Codex file and index-row counts drop. A rollout deleted before any capture saw its last turn loses that last turn's usage.

## Pricing

Defaults ship in `references/pricing-defaults.json`. On startup, the server tries OpenRouter's `/api/v1/models` endpoint (3s timeout). It merges any live prices it gets. User overrides win. Drop a JSON file at `~/.config/cc-dashboard/pricing.json`:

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

For external (non-Anthropic) models without dedicated cache pricing, the dashboard counts cache tokens as input.

## Troubleshooting

- **Empty dashboard / "Missing or unreadable: stats-cache.json"** — open Claude Code. Run `/stats` once to seed the cache.
- **Port in use** — a previous dashboard is reused or superseded automatically; a foreign process makes the server exit 1. Pass `--port <n>` with a free port.
- **No projects shown** — `history.jsonl` may be missing, or you've used Claude Code for less than a few sessions.
- **All costs look identical / wrong** — drop a custom pricing override at `~/.config/cc-dashboard/pricing.json`.

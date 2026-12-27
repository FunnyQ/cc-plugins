# Flightdeck

<!-- impeccable:product-schema 1 -->

**flightdeck** is the dashboard `dispatch:autopilot` serves while a plan is flying. It shows the plan as a map of task plates above a sea of clouds, beside a reader that opens any agent's transcript.

## Platform

web

## Users

One engineer watching a run they started, usually at night, beside the terminal that started it. They arrive with three questions about a plan in motion: **what is holding this task up**, **what starts moving when it lands**, and **what has it cost**.

flightdeck ships inside the dispatch plugin, so that engineer is not only its author — it is anyone who installed dispatch and either ran `autopilot` over a task tree or authored their own `graph.json` workflow through `deckplan`. A first-time reader has to be able to answer the three questions from the deck alone.

Once a task or an agent looks wrong, they have a fourth question: **what did this agent actually do**. The reader answers it.

## Product Purpose

Render a multi-agent plan while it runs: a map of the task graph beside a log of the agents working it, with each agent's transcript one step deeper.

The deck reads four things and joins them. Topology comes from either a flightplan `tasks/` tree or a `graph.json` declared before the run. Progress comes from `.flightlog/run.jsonl`, which the agents themselves append to over the `flightlog` CLI. Spend comes from the agents' own Claude Code transcripts and, when a task drove an external engine, from that engine's rollout. The detail comes from the same Claude Code transcripts, read on demand when the reader opens an agent.

Success is the reader answering the first three questions from the map and the run log, and the fourth without leaving the page or reading a raw transcript file.

## Positioning

Progress is **reported by the agents, not inferred by a supervisor.** The orchestrating Workflow script has no filesystem access, so there is no process watching the work and guessing at its state; each agent announces itself and declares its own completion, and the deck reads what they wrote. A supervisor that inferred state would have to guess at an agent that died mid-flight; the deck instead shows the start that was never closed.

The second half is the token join. Spend is attributed per agent and per task by matching an agent's opening prompt to its transcript, and an external engine's spend is kept **beside** its driver's rather than merged into it — a cheap driver plus an expensive delegate stays legible as two figures, not one very expensive agent.

## Operating Context

- Launched as `bun flightdeck.ts --plan <absolute run directory>`. It binds `127.0.0.1` and opens a browser.
- Two run shapes: an autopilot tree under `docs/<slug>/`, and a deckplan-authored graph run under `~/.local/share/q-lab/flightdeck/<slug>/`.
- Read for long stretches, by day or at night, beside the terminal and editor that the run is happening in.
- It is one of three surfaces and owns the narrowest job. The terminal owns the run. `monitor:cockpit` owns the transcripts of your own live sessions, the decision trail, and the wait/send bridge. flightdeck owns the picture of the plan and the transcripts of the agents that flew it.

## Capabilities and Constraints

- The HTTP surface is four GET endpoints — `/api/health`, `/api/tree`, `/api/events` (SSE) and `/api/transcript`. There is no write endpoint.
- **Read-only is a product constraint, not a gap.** Nothing on the deck can stop, retry, or edit a task. Control belongs to the terminal and to cockpit. A proposal for a write endpoint has to overturn this line first.
- **Localhost-only is a product constraint.** There is no hosted build and no shared-run view. `/api/transcript` returns what agents read and wrote, so it also refuses any `Host` other than `127.0.0.1` or `localhost`, which blocks DNS rebinding.
- A transcript step body is cut at 4,000 characters. The reader loads the whole text of one step on request.
- An agent whose opening prompt matched no transcript shows its message and score only, and says so.
- No build step: `dashboard/dist/` is committed as it ships, vendored libraries included.
- Bun-only runtime. No runtime npm dependencies. petite-vue is the only vendored library.
- A run is identified by a one-line `run.id` written beside the graph before it starts. Token attribution matches an agent's **first** message, so a prompt missing the run directory or the run id yields a row with no spend — indistinguishable from an agent that used no tokens.
- A node's completion is a `state` entry in the trail. An agent's own end note is not a completion declaration.
- The daemon record is global: one launch stops whatever deck was already running. This is current behaviour, not a decision anyone has defended.

## Brand Commitments

The dispatch plugin names its skills in aviation: `preflight`, `hop`, `flightplan`, `autopilot`, `waypoints`, `deckplan`, and the `flightlog` trail. `flightdeck` belongs to that set and the name is binding.

The aviation theme dresses the frame, never the data: refs stay `bucket/NN`, and roles keep the names the agents reported.

## Evidence on Hand

- Four real runs, each with a `.flightlog/run.jsonl` in the author's checkout, not in git: `docs/flightdeck/`, `docs/flightdeck-mod/`, `docs/flightdeck-tokens/`, `docs/flightdeck-workflow-contract/`.
- A synthetic run for the manual browser gate: `docs/flightdeck/FIXTURE-FLIGHT.md` and `scripts/usage-fixture.ts`. It writes Claude assistant lines only and no codex rollout, so an external-engine row is covered by unit tests and has never been eyeballed against the fixture.
- The normative format lives at `references/graph-contract.md`, beside the loader that parses it, because the reader owns the format.
- There is no usage research, no analytics, and no data from anyone else's install. Future work must not invent adoption numbers, user quotes, or benchmarks.

## Product Principles

1. **The deck reports; it never commands.** Anything that changes a run belongs to the terminal or to cockpit.
2. **Absence and zero are different facts.** An unmeasured figure renders as unavailable, never as nothing spent, and a measured zero is never hidden.
3. **Declared before, appended during.** The graph is fixed before the run; the trail is append-only inside it. Nothing in flight rewrites either.
4. **A reading is attributed or it is dropped.** Spend is never spread across a plan to make a total look complete — an unjoinable codex run is discarded rather than charged to whichever task happened to be running.
5. **Gist first, evidence on request.** A transcript opens as the agent's thoughts, with tool calls folded. Failures stay visible at every depth.
6. **The map stays while you read.** Opening a task or an agent never takes the plan away, unless the reader widens the sheet.

## Anti-goals

- No control that changes a run. See the first principle.
- No theatrical space: no neon, no scanlines, no fake telemetry.
- No free-form node editor: no drag handles, no arrowheads.
- No emoji as status indicators. An icon and a word carry state beside the colour.
- No second vendored library. petite-vue is the only one; everything else is hand-rolled or dropped.
- No effect that carries meaning alone. The deck must read the same with the sky off.

DESIGN.md holds the look: colour, type, depth, motion and the sky.

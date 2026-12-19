# SYNC-02: Pull and import remote hosts, setup docs

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/data-model.md`
> - `../_context/api-contract.md`
>
> **Depends on**: sync/01
> **Blocks**: engine/03
> **Status**: done
> **Models**: dev=opus/high

## Goal

A machine whose config lists remotes pulls each remote's `GET /api/export` in the background and keeps one self-contained imported DB per remote at `<data>/hosts/<host-id>.db` plus a status file `<data>/hosts/state.json`, so the stats layer can merge them; the usage-dashboard README and `CLAUDE.md` explain the setup.

## Files to create / modify

- `packages/monitor/cockpit-rs/src/atlas/remote.rs` (new) — pull client, import into `hosts/<id>.db`, `hosts/state.json` writer, unit tests.
- `packages/monitor/cockpit-rs/src/atlas/mod.rs` (modify) — the `pub mod remote;` line only.
- `packages/monitor/cockpit-rs/Cargo.toml` (modify) — add `"gzip"` to reqwest's `features` list only. No other crate, no other feature.
- `packages/monitor/cockpit-rs/Cargo.lock` (modify) — only the entries the `gzip` feature pulls in.
- `packages/monitor/skills/usage-dashboard/README.md` (modify) — a "Multiple machines" section.
- `CLAUDE.md` (modify) — the "Monitor: dashboard internals" section only.

## Implementation notes

### What already exists (use, do not re-create)

- `crate::atlas::host` (in `src/atlas/host.rs`): `host_id() -> anyhow::Result<String>` (this machine's UUID v4), `load_config() -> Config`, `display_name(&Config) -> String`, `home_relative(project: &str, home: &str) -> String`. `Config { name: Option<String>, listen: Option<Listen { addr, token }>, remotes: Vec<Remote { url: String, token: String }> }`. A missing config file is an empty config.
- `crate::paths` (`src/atlas/paths.rs`): `atlas_data_dir()` (`<XDG_DATA_HOME or ~/.local/share>/q-lab/token-atlas`), `atlas_config_path()`, `hosts_dir()` (= `<data>/hosts`). Tests override `HOME`/XDG through the existing test env helper in `paths.rs`'s tests.
- `crate::atlas::rollup_db::open_sqlite_file(path) -> anyhow::Result<Connection>` sets `journal_mode = WAL` and `busy_timeout = 5000`. It creates the file; see "Open rules" below for when that is allowed.
- `crate::atlas::model::Ctx { now_ms: i64, plugin_root: PathBuf }`.
- reqwest 0.12 (`default-features = false`, `json`, `rustls-tls-webpki-roots`), tokio (current-thread runtime in `serve`), uuid (v4), serde_json, flate2 are already dependencies. `codex.rs` has a `reqwest::Client::builder()` example to follow.
- The export endpoint (`src/atlas/export.rs`) already serves the payload below; read it to match field names exactly.

### Public API of `remote.rs`

```rust
/// Start one background refresh of every due remote. Returns at once.
/// Single-flight per process: if a refresh is already running, start none.
pub fn refresh(ctx: &Ctx);

/// Async body used by `refresh` and by tests; awaits every due remote.
pub async fn refresh_now(ctx: &Ctx) -> RefreshReport;

/// Status as stored in hosts/state.json, for `host list` and /api/stats.
pub fn read_state() -> State; // missing or unparseable file → empty

pub type State = std::collections::BTreeMap<String, HostState>; // key: host id, or url for a never-reached remote
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HostState {
    pub name: Option<String>,
    pub url: String,
    pub last_attempt_ms: i64,
    pub last_success_ms: Option<i64>,
    pub last_error: Option<String>,
}
```

`RefreshReport` may be any small struct the tests need (e.g. per-url outcome); keep it minimal. The stats handler (owned elsewhere) will call `remote::refresh(ctx)`; this task does not wire it into `server.rs`.

### Pull client rules

- A remote is **due** when `now − lastAttemptMs ≥ 5 min` (300 000 ms) for its state entry (by id, or by url when never reached); no entry → due. `now` is always `ctx.now_ms` (which honours `TOKEN_ATLAS_NOW_MS`), never a fresh wall-clock read: the same value is written as `lastAttemptMs` and `lastSuccessMs`, so a fixture that pins the clock can seed a state file the refresh finds not due.
- Pull every due remote **concurrently**. One refresh runs at a time per process: a static `AtomicBool` in-flight flag; a call that finds it set returns immediately. The flag is cleared by a drop guard owned by the refresh task, never by a line after the work, so a panic or a `JoinError` cannot leave it set and stop every later refresh.
- HTTP: `GET <url>/api/export`, header `Authorization: Bearer <remote.token>`, `Accept-Encoding: gzip` (reqwest's `gzip` feature decodes it). Timeouts: **5 s connect, 60 s total**. One request per pull. Build the client with `.redirect(reqwest::redirect::Policy::none())` and treat any 3xx response as a failed pull (`lastError` set, nothing written): a followed redirect would carry the bearer token to whatever host the remote names.
- Query: send `since=<meta.cursor>&generation=<meta.generation>` read from the existing `hosts/<id>.db`; send **neither** when that DB is missing or either meta value is missing.
- The id a url maps to is the id in its state entry (or none, the first time).
- Never put a token in a log line, an error string, or `state.json`.

### Export payload (what the remote answers)

`200`, JSON (maybe gzip):

```json
{
  "version": 1,
  "host": "<uuid>",
  "name": "<display name>",
  "home": "~",
  "generation": "<uuid>",
  "cursor": 4821,
  "full": true,
  "requests": [
    {
      "key": "",
      "session": "",
      "ts": 0,
      "hour": 0,
      "project": "~/…",
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0,
      "seq": 0
    }
  ],
  "marks": [{ "session": "", "ts": 0 }],
  "codexThreads": [
    {
      "id": "",
      "record": {},
      "input": 0,
      "cachedInput": 0,
      "output": 0,
      "reasoningOutput": 0
    }
  ],
  "opencodeHourly": [
    {
      "hour": 0,
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0
    }
  ],
  "opencodeProjects": [
    {
      "project": "~/…",
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0
    }
  ],
  "legacy": [
    {
      "hour": 0,
      "project": "~/…",
      "model": "",
      "input": 0,
      "output": 0,
      "cacheRead": 0,
      "cacheCreation": 0,
      "reasoning": 0,
      "messages": 0
    }
  ]
}
```

- `full: true` → `requests` is every row; `full: false` → only rows with `seq > since`.
- `marks`, `codexThreads`, `opencodeHourly`, `opencodeProjects`, `legacy` are always whole.
- `codexThreads[].record` is stored verbatim as JSON text; do not interpret it.
- Other answers: 401 `{"error":"unauthorized"}`, 503 `{"error":"backfill pending"}` — both are failures (record `lastError`, write no DB).

### Validation, in this order, before any DB write

1. Response status 200 and the whole body parses; otherwise failure, nothing written.
2. `host` is a canonical UUID: lowercase `8-4-4-4-12` hex (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`). Otherwise error `invalid host id from <url>`, nothing written. Never build a path from an unvalidated id.
3. `host` equals `host::host_id()` → error `host id collision: <url> reports this machine's id <id>`, nothing written.
4. `host` is already mapped (in state) to a **different url that is still in `config.remotes`** → error `host id collision: <url> and <other url> both report <id>`, nothing written. A mapping to a url no longer in config does not block.
5. This url is in config and was mapped to a **different old id** → retire the old DB: `PRAGMA wal_checkpoint(TRUNCATE)` on `hosts/<old>.db`, then rename it and its `-wal`/`-shm` sidecars (when present) to `hosts/<old>.db.replaced-<ms>` (+ `-wal`/`-shm`), and drop the old id's state entry, in the same step that writes the new one. Never delete it.

### Imported host DB — `<data>/hosts/<host-id>.db`

Schema (create on a `full: true` import; `IF NOT EXISTS`):

```sql
CREATE TABLE usage_requests (
  request_key TEXT PRIMARY KEY, session_key TEXT NOT NULL, ts_ms INTEGER NOT NULL,
  hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0, cache_creation INTEGER NOT NULL DEFAULT 0,
  reasoning INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL
);
CREATE TABLE session_origin (session_id TEXT NOT NULL, host_id TEXT NOT NULL, ts_ms INTEGER NOT NULL,
  PRIMARY KEY (session_id, host_id, ts_ms));
CREATE TABLE codex_threads (thread_id TEXT PRIMARY KEY, record TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, cached_input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL, reasoning_output_tokens INTEGER NOT NULL);
CREATE TABLE opencode_hourly (hour_ms INTEGER NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (hour_ms, model));
CREATE TABLE opencode_projects (project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (project, model));
CREATE TABLE legacy (hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
  cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, message_count INTEGER NOT NULL,
  PRIMARY KEY (hour_ms, project, model));
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); -- host_id, name, url, cursor, generation
```

Column names match the local `rollup.db` v6 `usage_requests` so the merge can read both alike. `session_origin.host_id` is the exporting host's id (the export's `host`). Projects arrive already home-relative; store them as sent.

### Import transaction (run inside `tokio::task::spawn_blocking`; the server is a current-thread runtime)

1. Read the response body with `bytes().await` on the async side; parse the JSON inside the same `spawn_blocking` closure as the import transaction (a large payload must not parse on the current-thread runtime). The body is fully parsed before any transaction opens.
2. Just before opening, re-read config (`host::load_config()`); if this url is no longer in `remotes`, drop the response (write nothing; no state entry).
3. Open rules:
   - `full: false` applies only to an **existing** DB, opened without the create flag (`OpenFlags::SQLITE_OPEN_READ_WRITE`, then `busy_timeout`), and only when its `meta.cursor` and `meta.generation` equal the values this request sent. Otherwise drop the response; the next pull is sent without `since`, so it is full.
   - Only `full: true` may create the file (`open_sqlite_file`).
4. One write transaction (`TransactionBehavior::Immediate`):
   - `full: true` → first `DELETE` every table's rows (including the old `meta.cursor`/`generation`).
   - Upsert each `requests` row by `request_key`: token fields `max(existing, incoming)`; `seq` = incoming; `session_key`, `ts_ms`, `hour_ms`, `project`, `model` keep the existing row's values (first writer).
   - Replace `session_origin`, `codex_threads`, `opencode_hourly`, `opencode_projects`, `legacy` whole (`DELETE` then insert).
   - Write `meta`: `host_id`, `name`, `url`, `cursor` (the response's `cursor`), `generation` (the response's `generation`).
   - Commit. Any error rolls back; the old data stays intact.
5. Never delete `hosts/<id>.db` for a re-pull.

### `hosts/state.json`

- Shape: `{ "<host-id>": { "name", "url", "lastAttemptMs", "lastSuccessMs", "lastError" } }` plus url-keyed entries for remotes never reached. **No cursor, no generation** (those live only in each host DB's `meta`, committed with the rows).
- Single writer: the refresh coordinator writes it **at most once per refresh, after every remote's DB commit**, atomically (write `state.json.tmp-<pid>`, then rename), and **only when the serialized content differs from what is on disk**. When config has no remotes and the file is absent, never create it. Its mtime feeds the stats fingerprint, so a rewrite that changes nothing would throw away the stats cache on every dashboard load. Before writing, re-read config and drop every entry whose url is no longer in `remotes` (this is also how `host remove` gets its entry cleaned up; the CLI does not touch `state.json`).
- On every attempt set `lastAttemptMs`. On success set `lastSuccessMs` = now, `lastError` = null, `name` = the export's `name`. On failure keep `lastSuccessMs`, set `lastError` to a short message (no token); the cached DB stays.
- A url's first successful pull moves its url-keyed entry to the id key.

### Docs

- `packages/monitor/skills/usage-dashboard/README.md`: add "Multiple machines": name every command by the shim path `<plugin root>/skills/cockpit/bin/cockpit`, and say that each machine uses its own plugin root there. On each machine that shares, `<plugin root>/skills/cockpit/bin/cockpit atlas host listen <addr>` (prints a token and an `add` line), run `<plugin root>/skills/cockpit/bin/cockpit atlas serve --no-open` there (service samples printed by `listen`, with their paths quoted); when an atlas server is already running there (`listen` prints its pid), stop it, then start the unit, because a second `serve` finds the running one and exits 0, and `Restart=on-failure` / `SuccessfulExit: false` never restart a clean exit; on the viewing machine `<plugin root>/skills/cockpit/bin/cockpit atlas host add http://<addr> <token>`; `host list` shows status; `host remove <id|url>` keeps the DB renamed. Say that only token counts, hours, home-relative projects, model ids and session ids leave a machine (no prompt, title, rollout path or message text), that export is off until `listen` is set, and that pulls run at most every 5 minutes on a dashboard load. Add one line: "Bind `listen.addr` only to a VPN or Tailscale interface address, because the bearer token travels over plain HTTP."
- `CLAUDE.md` "Monitor: dashboard internals": add the data flow (`/api/export` → `remote.rs` → `<data>/hosts/<id>.db` + `hosts/state.json`), the rule that imports never touch `rollup.db`, that a host exports only its own data, the cursor/generation/`full` handshake, and that `state.json` has one writer. Write one instruction per sentence; touch no other section.

## Acceptance criteria

- [x] `Cargo.toml` reqwest features include `gzip`: `cargo tree --manifest-path packages/monitor/cockpit-rs/Cargo.toml -e features -i reqwest | rg gzip` prints a match.
- [x] `src/atlas/mod.rs` gains exactly `pub mod remote;`.
- [x] Unit tests in `remote.rs` run a local axum server on `127.0.0.1:0` serving canned export payloads (no real remote, no user server touched) and pin each of these:
  - [x] First pull sends no `since`/`generation`, creates `hosts/<id>.db` with every table and `meta` filled.
  - [x] Second pull sends the stored `since` and `generation`; a `full: false` response upserts requests with max per field, keeps the first writer's `project`/`hour_ms`/`session_key`, and replaces marks, codex, opencode and legacy tables whole.
  - [x] A `full: true` response on an existing DB clears every table first (a row missing from the new payload is gone).
  - [x] A `full: false` response whose sent cursor/generation no longer match the DB's `meta`, or with no DB on disk, writes nothing and creates no file.
  - [x] A 302 response pointing at a second local server counts as a failure: the second server receives no request, the existing DB stays byte-for-byte, and `lastError` is set.
  - [x] Unreachable remote, 401, 503, and malformed JSON each keep the existing DB byte-for-byte, keep `lastSuccessMs`, and set `lastError` (Requirement: unreachable remote → cached data plus its old `lastSuccessMs` and its `error`).
  - [x] `host` `../rollup`, uppercase, or otherwise non-canonical → `invalid host id from <url>`; no file is created anywhere under the data dir.
  - [x] `host` equal to the local id → `host id collision: <url> reports this machine's id <id>`, nothing written.
  - [x] `host` held by another url still in config → `host id collision: <url> and <other url> both report <id>`, nothing written; held by a url no longer in config → accepted.
  - [x] A configured url reporting a new id renames the old DB and its sidecars to `.db.replaced-<ms>` and drops the old state entry.
  - [x] A url removed from config while its pull is in flight: the import writes nothing and `state.json` loses that url's entry.
  - [x] Throttle: a remote attempted under 5 minutes ago is not pulled again; at 5 minutes it is (the test advances `ctx.now_ms`, never sleeps).
  - [x] Single-flight: two concurrent `refresh` calls make one request per remote; after a refresh whose task panics, the flag is clear and the next `refresh` pulls.
  - [x] `state.json` matches the contract shape exactly (no `cursor`, no `generation`, no token anywhere in the file).
  - [x] Two consecutive refreshes with no due remote leave `state.json`'s mtime unchanged, and a refresh with no remotes in config and no `state.json` creates none.
  - [x] Three rounds of pulls of an unchanged remote leave every table of `hosts/<id>.db` identical (no accumulation).
  - [x] `rollup.db` is never touched: a successful pull and a failed pull leave a seeded `<data>/rollup.db` (and its `-wal`/`-shm`) byte-identical, and create none when the data dir holds no `rollup.db`.
- [x] README has a "Multiple machines" section: `rg -n '^## Multiple machines' packages/monitor/skills/usage-dashboard/README.md` matches, `rg -n 'skills/cockpit/bin/cockpit atlas host add' packages/monitor/skills/usage-dashboard/README.md` matches (commands name the shim path), `rg -n 'stop it, then start the unit' packages/monitor/skills/usage-dashboard/README.md` matches, and `rg -n 'plain HTTP' packages/monitor/skills/usage-dashboard/README.md` matches.
- [x] `CLAUDE.md` names `hosts/state.json` in the dashboard internals section: `rg -n 'hosts/state.json' CLAUDE.md` matches.

## Verification

- [x] `cd packages/monitor/cockpit-rs && cargo test remote::`
- [x] `cd packages/monitor/cockpit-rs && cargo test`
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`
- [x] `bun test packages/monitor/skills/usage-dashboard/contract/`
- [x] `git diff --quiet -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json packages/monitor/skills/usage-dashboard/contract/golden/sources packages/monitor/skills/usage-dashboard/contract/golden/live.json` (stats goldens unchanged).

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 5 is an automatic veto. (this task writes hosts/*.db: data-safety veto; see `../_context/rubric.md`)

| Dimension               | Weight | 0–1 (fail)                                                                           | 2–3 (below bar)                                                                             | 4–5 (pass)                                                                                                                |
| ----------------------- | ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | a failed pull loses or corrupts a host DB, or a path is built from an unvalidated id | happy path imports, but full/delta handshake, collision, retire or in-flight removal drifts | every rule above holds; a failure never changes stored data; no double counting across repeated pulls; tokens never leak  |
| Test coverage           | ×2     | no tests or only a parse test                                                        | first/second pull covered, failure and collision paths missing                              | every acceptance item pinned against a local test server, failure paths included                                          |
| Interface & readability | ×1     | network, SQL and state logic tangled in one function                                 | works but names or types are unclear                                                        | small functions: fetch, validate, import, write state; typed payload structs; nothing speculative                         |
| Assumptions & docs      | ×1     | README/CLAUDE.md untouched or wrong                                                  | docs present but miss the privacy or single-writer rules                                    | docs state setup, what leaves a machine, the handshake and the single writer; magic numbers (5 min, 5 s, 60 s) named once |

## Out of scope

- Wiring `refresh` into the `/api/stats` handler, fingerprinting `state.json`, and merging host DBs into stats — the merge and stats layer owns those.
- The `/api/export` endpoint and the listen socket — already built; read them, do not change them.
- The `host` CLI (`list`, `add`, `remove`, `listen`) and config file format — already built in `host.rs`.
- Any change to `rollup.db` or its schema — imports never touch it.
- Dashboard UI — the frontend work owns it.
- Version bumps, `CHANGELOG.md`, commits — supercruise commits; no release in this plan.

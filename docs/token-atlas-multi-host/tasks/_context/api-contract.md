# API and CLI contract

## Config — `<XDG_CONFIG_HOME or ~/.config>/q-lab/token-atlas/config.json`

```json
{
  "name": "work-mac",
  "listen": { "addr": "100.64.0.5:5939", "token": "<64 hex chars>" },
  "remotes": [{ "url": "http://100.64.0.7:5939", "token": "<64 hex chars>" }]
}
```

Every field optional; a missing file is an empty config. A `listen` whose `token` is not 64 hex characters is invalid: the server binds no second listener and answers every `/api/export` with 401. The server reads config once at start for `listen.addr`; each `/api/export` request re-reads the token from config, so `unlisten` or a new token takes effect without a restart, while a changed `addr` needs one. An unparseable file: CLI commands exit 1 naming the file; the server logs once and behaves as with no config. Write with `0600` permissions on Unix. Never log a token.

## Host id — `<data>/host-id`

One line, a UUID v4, created on first need with `0600`. Create it atomically: write a per-call unique temp file (`host-id.tmp-<pid>-<uuid>`, opened with `create_new`), then `hard_link` it to `host-id` (fails if present), remove the temp, and read back whatever `host-id` then holds, so two racing processes, or two threads of one process, agree on one id.

## `GET /api/export[?since=<cursor>&generation=<uuid>]`

- Auth first: `Authorization: Bearer <listen.token>`; missing, wrong, or no `listen` configured → 401 with `{"error":"unauthorized"}`. Constant-time comparison.
- Then, before reading, start the existing 5-minute-throttled detached `rollup-update` nudge (`measure::nudge_rollup()`), so a headless machine's export catches up without the handler reading a transcript.
- Then, while `meta.requests_backfill_pending` is `'1'`: 503 with `{"error":"backfill pending"}`, nothing else sent.
- Open `rollup.db`, check the backfill flag, build the payload, serialize it and gzip it (when accepted) inside one `tokio::task::spawn_blocking`, which returns the encoded bytes (the server runs a current-thread runtime, and `open_rollup_db` may migrate).
- Served on the normal 127.0.0.1 listener and, when `listen.addr` is set, on a second listener at that address that serves **only** this route (anything else → 404). A failed bind of `listen.addr` (address not yet up, port taken) is logged once to stderr; the server keeps serving 127.0.0.1 and retries the bind every 30 s in the background until it succeeds.
- Response `200`, `Content-Type: application/json`, gzip when the client accepts it:

```json
{
  "version": 1,
  "host": "<host-id>",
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

- `cursor` = `meta.request_seq` (0 when unset). Read the rows and the cursor in one read transaction. The client stores it and sends it back verbatim.
- `opencodeHourly` comes from `OpenCodeSource.usage`'s hourly-by-model buckets and `opencodeProjects` from its per-project, per-model totals (`opencode::load`); OpenCode has no per-hour project dimension.
- `codexThreads` comes from `codex::discover_threads` + `codex::merge_archived` (the same thread set `codex::load` aggregates), one entry per thread id, skipping every thread whose id contains a path separator (`/` or `\`; `codex.rs` falls back to the rollout file path as the id). `record` is exactly `{ "createdMs", "updatedMs", "cwd", "model", "tokensUsed", "summary" }`: the index row's created/updated times, cwd (home-relative), model and `tokens_used` estimate, and `summary` = `null` for an index-only thread, else exactly `{ "timestampMs", "cwd" (home-relative), "model", "tokenUsage", "tokenEvents" (each `{timestampMs, usage}`), "userMessages", "toolCalls" }`. The four top-level token fields are the summary's `tokenUsage` totals, 0 for an index-only thread. Never the Codex index `title`, `rollout_path`, or any message text.
- `full` is `true` and `requests` holds every row when `since` is absent, when `generation` is absent or differs from this DB's, or when `since > meta.request_seq` (the DB was recreated). Otherwise `full` is `false` and `requests` holds rows with `seq > since`.
- `marks`, `codexThreads`, `opencodeHourly`, `opencodeProjects` and `legacy` are always sent whole, with or without `since`.
- `marks` are only this host's own (`host_id` = local id); a mark row's host is implied by `host`.
- Exported data is only this host's own `rollup.db`, Codex and OpenCode sources — never `hosts/*.db`.

## Pull client rules

- Due when `now − lastAttemptMs ≥ 5 min` per remote, where `now` is `ctx.now_ms` (honours `TOKEN_ATLAS_NOW_MS`; also the value written to `lastAttemptMs`/`lastSuccessMs`); 5 s connect timeout, 60 s total; remotes pulled concurrently; never blocks a stats response. One refresh runs at a time per process (an in-flight flag; a stats request that finds one running starts none). The import transaction runs in `spawn_blocking`. Send `Accept-Encoding: gzip` (enable reqwest's `gzip` feature in `Cargo.toml`; no other new crate). Follow no redirect (`reqwest::redirect::Policy::none()`); a 3xx response is a failed pull, so the bearer token never reaches a host the remote names.
- Send `since` = `meta.cursor` and `generation` = `meta.generation` of `hosts/<id>.db`, or neither when that DB or either value is missing. Make one request per pull.
- Response `full: true` → clear and refill every table in one transaction (see data-model); `full: false` → upsert. Never delete the file first.
- `host` not a canonical UUID (8-4-4-4-12 lowercase hex) → error `invalid host id from <url>`, nothing written. The same check guards every path built from an id (`host remove` included).
- `host` equals the local id → error `host id collision: <url> reports this machine's id <id>`, nothing written. `host` already held by a **different url that is still in `config.remotes`** → same refusal naming both urls. A url in config whose reported id changed → rename the old `hosts/<old>.db` to `hosts/<old>.db.replaced-<ms>` (with its sidecars) and drop the old id's state entry, in the same step that writes the new one.
- State file `<data>/hosts/state.json`: `{ "<host-id>": { "name", "url", "lastAttemptMs", "lastSuccessMs", "lastError" } }`, plus url-keyed entries for remotes never reached. It holds no cursor and no generation; those live in each host DB's `meta`. Written atomically (temp file + rename), at most once per refresh after every remote's DB commit, by the refresh coordinator, and only when the serialized content differs from the file on disk; never created when config has no remotes and the file is absent (its mtime feeds the stats fingerprint, so a rewrite with no change would drop the stats cache). Before writing, re-read config and drop entries (and skip DB writes) for urls no longer in `remotes`.

## `/api/stats?host=<id|all>`

- Default `all`. The `host` parameter accepts exactly the ids the `hosts[]` array carries, pseudo-hosts included, matched as strings; any other value → 400 `{"error":"unknown host"}`, not cached. `hosts[]` entry: `{ "id", "name", "local": bool, "lastSuccessMs": number|null, "error": string|null }`. The dashboard computes stale itself: `lastSuccessMs` null or older than 15 minutes at render time (the payload is cached, so it carries no clock-derived field). Unattributed pseudo-hosts appear as `{ "id": "unattributed:<a>,<b>", "name": "Unattributed (<nameA>, <nameB>)", "local": false, … }`.
- `hosts[]` order: the local host first, then known remotes sorted by host id, then pseudo-hosts sorted by id.
- `dailyByHost`: `{ "<YYYY-MM-DD>": { "<host id>": costUSD } }`.
- A host is **known** when it is the local host or has a `hosts/<id>.db`. A configured remote never pulled is not known (it shows in `host list` only). Both keys are **absent** when only the local host is known. With `host=<id>`, every usage figure is that host's only; `ledger`, `sessions`, `live` stay local regardless.

## CLI — `cockpit atlas host <sub>`

- `list` — one line per known host: id, name, url, last success (or `never synced`), last error; the local host first, marked `(this machine)`. Never prints tokens. Exit 0.
- `add <url> <token>` — normalize the url (strip one trailing `/`), then append a remote (dedupe by the normalized url; replace its token). Exit 2 on a malformed url, a url whose path is anything other than empty or `/`, or a url with a query.
- `remove <id|url>` — drop the remote from config (its `state.json` entry is dropped by the refresh coordinator's next write, the single writer of that file), checkpoint `hosts/<id>.db` (`PRAGMA wal_checkpoint(TRUNCATE)`) and rename it with its `-wal`/`-shm` sidecars to `hosts/<id>.db.removed-<ms>` (kept, never deleted). Exit 1 when nothing matched.
- `listen <addr>` — set `listen.addr`, generate a 32-byte hex token if none (two `uuid::Uuid::new_v4().simple()` strings concatenated: 64 hex chars from the OS RNG), save. When the atlas server's state file names a live pid, print that pid and `stop it, then start the unit` (a second `serve` finds the live one and exits 0, which `Restart=on-failure` and `SuccessfulExit: false` never restart); print only, never stop it. Then print: the token, the line `Bind `listen.addr` only to a VPN or Tailscale interface address, because the bearer token travels over plain HTTP.`, the `<plugin root>/skills/cockpit/bin/cockpit atlas host add http://<addr> <token>` line for other machines (the other machine runs it with its own plugin root in place of this one's), the `<plugin root>/skills/cockpit/bin/cockpit atlas serve --no-open` command (plugin root from `paths::plugin_root()`; never `current_exe()`, the cached binary under `cockpit-bin/<version>/`, where `serve` cannot find its plugin root), a systemd user unit sample (`Restart=on-failure`) and a launchd plist sample (`KeepAlive` `{SuccessfulExit: false}`), both running that shim path with `COCKPIT_PLUGIN_ROOT=<plugin root>` set. Never restart always: after a plugin update an old-root service and a new-root dashboard would supersede each other. The plugin root path is versioned, so re-run `host listen` after a plugin update. Exit 2 on an unparseable addr.
- `unlisten` — remove `listen`; print that a running server keeps the socket until restart but refuses exports at once. Exit 0.

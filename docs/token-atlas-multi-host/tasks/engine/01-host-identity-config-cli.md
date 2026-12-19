# ENGINE-01: Host identity, config and host CLI

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/baseline.md`
> - `../_context/api-contract.md`
> - `../_context/data-model.md`
>
> **Depends on**: none — foundation task
> **Blocks**: mod/01, sync/01, sync/02, engine/03
> **Status**: done

## Goal

Every machine running token atlas has a stable UUID host id, a hand-editable config file, and a `cockpit atlas host` CLI to list, add, remove remotes and to turn the export listener on or off.

## Files to create / modify

- `packages/monitor/cockpit-rs/src/atlas/host.rs` (new) — host id, config load/save, display name, home-relative paths, the `host` CLI.
- `packages/monitor/cockpit-rs/src/atlas/paths.rs` (modify) — add `atlas_data_dir()`, `atlas_config_path()`, `hosts_dir()`.
- `packages/monitor/cockpit-rs/src/atlas/mod.rs` (modify) — only: `pub mod host;`, a `Some("host") => host::run(rest)` arm in `run`'s match, and `host` added to the `USAGE` string.
- `packages/monitor/skills/usage-dashboard/contract/host.contract.test.ts` (new) — black-box tests of `cockpit atlas host …` against the release binary.

## Implementation notes

### Paths (`src/atlas/paths.rs`)

The file already has a private `rollup_dir()` returning `<XDG_DATA_HOME or ~/.local/share>/q-lab/token-atlas` (empty `XDG_DATA_HOME` counts as unset, via `non_empty_var`). Expose it rather than duplicating:

```rust
pub fn atlas_data_dir() -> PathBuf;   // = today's rollup_dir(); rollup_db_path() keeps using it
pub fn hosts_dir() -> PathBuf;        // atlas_data_dir().join("hosts")
pub fn atlas_config_path() -> PathBuf; // <XDG_CONFIG_HOME or ~/.config>/q-lab/token-atlas/config.json
```

`rollup_db_path()` and `codex_cache_path()` must return exactly what they return today (the existing `rollup_and_codex_cache_fallbacks` test keeps passing). Add tests beside it, using the existing `crate::paths::tests::TestEnv` (`TestEnv::new()` gives a temp `HOME`; `env.set(key, value)` sets a var for the test), covering both the fallback and the XDG override for each new function.

### Config (`host.rs`)

File: `atlas_config_path()`. Shape (every field optional, serde with `#[serde(default)]`):

```json
{
  "name": "work-mac",
  "listen": { "addr": "100.64.0.5:5939", "token": "<64 hex chars>" },
  "remotes": [{ "url": "http://100.64.0.7:5939", "token": "<64 hex chars>" }]
}
```

```rust
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Config { pub name: Option<String>, pub listen: Option<Listen>, #[serde(default)] pub remotes: Vec<Remote> }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Listen { pub addr: String, pub token: String }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Remote { pub url: String, pub token: String }

pub fn load_config() -> Config;                       // missing or unparseable file -> Config::default()
pub fn try_load_config() -> anyhow::Result<Config>;   // missing -> default; unparseable -> Err naming the file path
pub fn save_config(config: &Config) -> anyhow::Result<()>;
pub fn display_name(config: &Config) -> String;       // config.name if non-empty, else the machine hostname
pub fn listen_token_valid(token: &str) -> bool;       // exactly 64 ASCII hex chars
```

- `load_config` is what the server uses: an unparseable file behaves as no config (the server logs once; logging is the server's job, not this function's). `try_load_config` is what the CLI uses: an unparseable file makes every `host` subcommand exit 1 with an error naming the file.
- `save_config` creates the parent directory, writes to a temp file in the same directory, sets mode `0600` on Unix (`std::os::unix::fs::PermissionsExt`, `#[cfg(unix)]`), then renames over the target.
- A `listen` whose `token` is not 64 hex chars is invalid; `listen_token_valid` is the one check other code (the export server) calls.
- Hostname: no new crate. Read it with `std::process::Command::new("hostname")` and trim, falling back to `"unknown"` on any failure (or `/etc/hostname` first on Linux if you prefer; keep one path).
- Never print, log or include a token in an error message.

### Host id (`host.rs`)

```rust
pub fn host_id() -> anyhow::Result<String>;   // canonical lowercase UUID v4, from <atlas_data_dir>/host-id
pub fn is_canonical_uuid(s: &str) -> bool;    // 8-4-4-4-12 lowercase hex, nothing else
```

- File `<atlas_data_dir>/host-id`: one line, a UUID v4 (`uuid::Uuid::new_v4()`, already a dependency with the `v4` feature), mode `0600`.
- If the file exists and holds a canonical UUID (after trimming), return it.
- Otherwise create it atomically: write the new id to a per-call unique temp `host-id.tmp-<pid>-<uuid>` (`std::process::id()` plus a fresh `uuid::Uuid::new_v4().simple()`), opened with `OpenOptions::create_new` and mode `0600`, then `std::fs::hard_link(tmp, host-id)` (fails when `host-id` already exists), remove the temp file either way, then read back whatever `host-id` holds and return that. Two racing processes, or two threads of one process, therefore agree on one id. A per-call unique temp matters: `hard_link` shares the inode, so a temp name shared by two callers (a pid alone is shared by two threads) would let one caller rewrite the other's linked file.
- An existing `host-id` whose content is not a canonical UUID is an error (do not overwrite it).
- `is_canonical_uuid` is the guard for every path built from an id (`hosts/<id>.db`), here and in later work.

### Home-relative project paths (`host.rs`)

```rust
pub fn home_relative(project: &str, home: &str) -> String;
```

- When `home` is empty, return `project` unchanged.
- When `project` equals `home`, return `"~"`. When it starts with `home` followed by a path separator (`/` or `\\`), replace that prefix with `~` and convert every `\\` in the remainder to `/`. A prefix that is not followed by a separator does not match (`/home/al` must not rewrite `/home/alice/x`).
- Any other path is returned unchanged.
- Examples: `("/home/q/Projects/a", "/home/q")` → `~/Projects/a`; `("/Users/q/x", "/Users/q/")` → `~/x` (tolerate a trailing separator on `home`); `("C:\\Users\\x\\proj", "C:\\Users\\x")` → `~/proj`; `("/opt/x", "/home/q")` → `/opt/x`; `("/home/q/x", "")` → `/home/q/x`.

### CLI — `cockpit atlas host <sub>` (`host::run(args: &[String]) -> ExitCode`)

Unknown or missing subcommand: print a usage line to stderr, exit 2. Every subcommand first loads config with `try_load_config`; an unparseable file → stderr names the file, exit 1.

- **`list`** — one line per host; the local host first: `<host id>  <display name>  (this machine)`. Then one line per remote in `config.remotes`, plus any `hosts/<id>.db` whose `<id>` is a canonical UUID (a known host). For a known host with no matching `state.json` entry, read `name` and `url` from that DB's `meta` table (key/value; open read-only). For each remote, read `<hosts_dir>/state.json` when present. Its shape (written by the pull code, read-only here):

  ```json
  {
    "<host-id>": {
      "name": "",
      "url": "",
      "lastAttemptMs": 0,
      "lastSuccessMs": 0,
      "lastError": null
    },
    "<url of a remote never reached>": {
      "url": "",
      "lastAttemptMs": 0,
      "lastSuccessMs": null,
      "lastError": ""
    }
  }
  ```

  Match a configured remote to its entry by `url`. Print id (or `-` when never reached), name, url, last success as an ISO time or `never synced`, and last error when present. A missing or unparseable `state.json` shows every remote as `never synced`. Never print a token. Exit 0.

- **`add <url> <token>`** — url must parse as `http://` or `https://` with a host (a hand check of scheme and a non-empty authority is enough; no new crate), else exit 2. Normalize it: strip one trailing `/`. A url whose path is anything other than empty or `/`, or that carries a query (`?`), exits 2 with nothing saved (the pull appends `/api/export` to it). Dedupe by the normalized url: an existing entry gets the new token; otherwise append the normalized url. Save. Exit 0.
- **`remove <id|url>`** — match a remote by url, or by id through `state.json` (the id whose entry's `url` is in config), or a known `hosts/<id>.db` by id. An id argument that is not a canonical UUID and matches no url → exit 1 with nothing changed. Drop the matching remote from config and save. If `hosts/<id>.db` exists: open it with rusqlite, run `PRAGMA wal_checkpoint(TRUNCATE)`, close, then rename `hosts/<id>.db` → `hosts/<id>.db.removed-<ms>` and each existing `-wal` / `-shm` sidecar to the same name plus its suffix (`hosts/<id>.db.removed-<ms>-wal`). Never delete. Do **not** edit `state.json`: the pull code is its single writer and drops entries whose url left `remotes`. Nothing matched → exit 1.
- **`listen <addr>`** — `addr` must parse as `std::net::SocketAddr`, else exit 2. Set `listen.addr`; keep an existing valid token, else generate one as two `uuid::Uuid::new_v4().simple().to_string()` concatenated (64 hex chars from the OS RNG). Save. If the atlas server's state file `crate::paths::cockpit_home().join("atlas.json")` names a `pid` that `crate::process_alive::is_alive(pid)` reports alive, print that pid and `stop it, then start the unit`: a second `serve` started beside it (a service unit included) finds that live server, prints its address and exits 0 (`Startup::Reuse` in `server.rs`), and `Restart=on-failure` and `SuccessfulExit: false` never restart a clean exit, so the unit would stay down. Print only; never stop the process yourself. Then print, in order: the token; the line `Bind `listen.addr` only to a VPN or Tailscale interface address, because the bearer token travels over plain HTTP.`; `<plugin root>/skills/cockpit/bin/cockpit atlas host add http://<addr> <token>` for other machines, with a note that the other machine uses its own plugin root in place of this one's; `<plugin root>/skills/cockpit/bin/cockpit atlas serve --no-open`; a systemd user unit sample and a launchd plist sample. `<plugin root>` is `crate::paths::plugin_root()` (`src/paths.rs`); when it errors, print that error to stderr and exit 1 before saving. Never print `std::env::current_exe()`: that is the cached binary under `cockpit-bin/<version>/`, where `serve` fails because `plugin_root()` needs `COCKPIT_PLUGIN_ROOT` or a `plugin.json` above the exe. Both samples run that shim path with `COCKPIT_PLUGIN_ROOT=<plugin root>` set (systemd `Environment=`, launchd `EnvironmentVariables`). Quote paths in the systemd unit, since a plugin root can hold a space: `ExecStart="<plugin root>/skills/cockpit/bin/cockpit" atlas serve --no-open` and `Environment="COCKPIT_PLUGIN_ROOT=<plugin root>"`. The plist puts the shim path and each argument in its own `<string>` (XML-escaped), so it needs no shell quoting. The systemd unit uses `Restart=on-failure` and the plist `KeepAlive` `<dict><key>SuccessfulExit</key><false/></dict>`, never restart-always: after a plugin update an old-root service and a new-root dashboard would supersede each other forever. Add a note that the plugin root path is versioned, so re-run `host listen` after a plugin update. This is the one command that prints the token. Exit 0.
- **`unlisten`** — remove `listen`, save, print that a running server keeps its socket until restart but refuses exports at once. Exit 0 (also when no `listen` was set).

### Contract tests (`host.contract.test.ts`)

`launcher.ts`'s `AtlasSub` type does not include `host` and is not this task's file. Build the argv yourself from the same binary: `[process.env.COCKPIT_BIN || DEFAULT_BIN, "atlas", "host", ...args]` (`DEFAULT_BIN` is exported by `launcher.ts`). Run each case with `Bun.spawnSync` and an env whose `HOME`, `XDG_DATA_HOME` and `XDG_CONFIG_HOME` point into a fresh `mkdtemp` directory under `os.tmpdir()`, removed after the test. Use `type`, not `interface`.

## Acceptance criteria

- [x] `host_id()` called twice returns the same canonical UUID v4, and `<data>/host-id` has mode `0600` (Rust unit test).
- [x] Two threads of one process calling `host_id()` concurrently on a fresh data dir return the same id, and no `host-id.tmp-*` file remains (Rust unit test; the temp name is per call, `host-id.tmp-<pid>-<uuid>`).
- [x] An existing `host-id` with non-UUID content makes `host_id()` return an error and leaves the file unchanged (Rust unit test).
- [x] `is_canonical_uuid` accepts a lowercase v4 and rejects uppercase, braces, `../rollup`, and the empty string (Rust unit test).
- [x] `home_relative` returns the five example outputs above, and `("/home/alice/x", "/home/al")` is unchanged (Rust unit test).
- [x] `atlas_data_dir()`, `hosts_dir()`, `atlas_config_path()` follow `XDG_DATA_HOME` / `XDG_CONFIG_HOME` and fall back to `~/.local/share` / `~/.config`; `rollup_db_path()` is unchanged (Rust unit tests in `paths.rs`).
- [x] `save_config` then `load_config` round-trips a full config; the file mode is `0600`; a missing file loads as `Config::default()`; an unparseable file loads as default via `load_config` and as an error naming the path via `try_load_config` (Rust unit tests).
- [x] `display_name` returns `config.name` when set and non-empty, else a non-empty hostname (Rust unit test).
- [x] Contract: `host list` on an empty config prints one line containing the local id and `(this machine)`, exit 0; after `host add`, the remote's url and `never synced` appear and no token appears anywhere in stdout or stderr.
- [x] Contract: `host add` twice with the same url and different tokens leaves one remote with the second token in `config.json`; `host add http://h:5939/` after `host add http://h:5939` leaves one remote stored as `http://h:5939`; a malformed url, `http://h:5939/sub` and `http://h:5939/?x=1` each exit 2 and leave `config.json` unchanged.
- [x] Contract: `host remove <url>` drops the remote; with a seeded `hosts/<id>.db` and `state.json` entry, removing by id renames the DB to `hosts/<id>.db.removed-<ms>` (no file deleted) and leaves `state.json` byte-identical; an unmatched argument exits 1.
- [x] Contract: `host listen 127.0.0.1:5939` exits 0, writes a 64-hex token into `config.json`, prints that token once, a line that begins with `<plugin root>/skills/cockpit/bin/cockpit` and contains `atlas host add http://127.0.0.1:5939 <token>`, and a serve line that begins with `<plugin root>/skills/cockpit/bin/cockpit` and ends with `atlas serve --no-open` (run with `COCKPIT_PLUGIN_ROOT` set to a fixture dir, so the expected root is known); both samples contain `COCKPIT_PLUGIN_ROOT`; with a live atlas server pid in `atlas.json` (a fixture `COCKPIT_HOME` naming the test's own pid), the output names that pid and contains `stop it, then start the unit`; the systemd sample's `ExecStart=` and `Environment=` values are double-quoted; the output contains `plain HTTP`; a second `listen` keeps the same token; `listen not-an-addr` exits 2; `unlisten` removes `listen` and exits 0.
- [x] Contract: an unparseable `config.json` makes `host list` exit 1 with the file path in stderr.
- [x] `cockpit atlas` with no subcommand prints a usage line that includes `host`.

## Verification

- [x] `cd packages/monitor/cockpit-rs && cargo test`
- [x] `cd packages/monitor/cockpit-rs && cargo test atlas::host`
- [x] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`
- [x] `bun test packages/monitor/skills/usage-dashboard/contract/`
- [x] `bun test packages/monitor/skills/usage-dashboard/contract/host.contract.test.ts`
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `rg -n "pub mod host;" packages/monitor/cockpit-rs/src/atlas/mod.rs` prints one line.

## Eval rubric

> Scale 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                      | 2–3 (below bar)                                                                      | 4–5 (pass)                                                                                                       |
| ----------------------- | ------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | host id changes between calls, a token is printed by `list`, or a DB is deleted | happy paths work but the id race, the separator rule, `0600` or the exit codes drift | every CLI rule, exit code and file effect matches the contract; races and malformed inputs handled               |
| Test coverage           | ×2     | no tests for the new module                                                     | unit tests for id and config only; CLI untested or failure paths missing             | every acceptance criterion pinned, including the concurrent id, malformed url/addr and unparseable config        |
| Interface & readability | ×1     | CLI parsing tangled with file I/O, unclear names                                | usable but helpers duplicated (e.g. a second data-dir function)                      | small functions with the signatures above, one data-dir source, no option nobody needs                           |
| Assumptions & docs      | ×1     | magic numbers unexplained                                                       | the hard-link race or the per-call temp name done without a one-line why             | the one non-obvious constraint (per-call unique temp + hard_link) carries a one-line why; nothing else commented |

## Out of scope

- Serving `/api/export` or binding `listen.addr` — the export server reads this config; this task only writes it.
- Pulling remotes and writing `hosts/state.json` or `hosts/<id>.db` — the pull code is the single writer of both.
- Schema changes to `rollup.db` — owned by the schema v6 work; this task never opens `rollup.db`.
- Merging hosts or changing `/api/stats` — owned by the merge work.
- Installing a systemd or launchd service — non-goal; `listen` prints samples only.
- Editing `launcher.ts` to add `host` to `AtlasSub` — not this task's file; the test builds its own argv.

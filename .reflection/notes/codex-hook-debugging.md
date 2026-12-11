# Debugging a hook that looks stuck under Codex

Codex shows no per-hook timing, and a model request that is waiting to retry looks the same on screen as a hook that hangs. Check the log before reading hook code.

## Where to look

- `~/.codex/logs_2.sqlite`, table `logs` (`ts`, `ts_nanos`, `level`, `target`, `feedback_log_body`, `process_uuid`). It is a capped buffer of about a week.
- Hook timing: rows whose body is `app-server event: hook/started` or `hook/completed`. Pair them in order per `process_uuid`. The log does not name the hook.
- Retry waits: `target = 'codex_core::responses_retry'`. The body reads `retrying sampling request (1/5 in <seconds>s)` and ends with the cause, such as `429 Too Many Requests` or `Selected model is at capacity`. Codex waits that long in silence.
- A hook child cannot outlive its `timeout` in `.codex-plugin/hooks.json` (monitor: 20, 5 and 10 seconds). A longer stall is not the hook's own process.

## Where Codex keeps a plugin

- Installed copy: `~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/`. It is absent when the plugin is not installed, even while `[hooks.state."<plugin>@<marketplace>:…"]` entries remain in `~/.codex/config.toml`.
- Marketplace clone: `~/.codex/.tmp/marketplaces/<marketplace>/`.

## Measuring a hook by hand

- Set `PLUGIN_ROOT` and a scratch `COCKPIT_HOME` and `XDG_DATA_HOME`. Without `PLUGIN_ROOT`, `cockpit hook stop` takes the Claude Code branch and can start a billed headless `claude -p`.
- To test a stdin that never closes, feed the hook from a FIFO another process holds open. `{ echo …; sleep N; } | hook` times the `sleep`, not the hook.
- The cockpit hooks read stdin to EOF first. `setup.ts --session-check` never reads it.

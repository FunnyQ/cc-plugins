# Headless scribe 維持 `claude -p`，且不指定 model

- Date: 2026-10-31
- Status: accepted

## Context

monitor 的 headless scribe 由 Stop hook 啟動，以 `claude -p --resume <id> --fork-session` 接續父 session，寫入 decision log。argv 在 `packages/monitor/cockpit-rs/src/hook/stop.rs` 的 `build_headless_scribe`。

- 沒有 `--model` 時，scribe 沿用父 session 的 model。2026-10-19 實測，第一個 request 約 90% 從父 session 的 prompt cache 讀取（讀 266k、寫 26k tokens）。
- `--allowedTools` 只做預先核准，不限制可用工具。2026-10-31 有一個 scribe 繼承了 `auto` mode 與全部 26 個工具，接手父 session 未完成的工作，花費 $14.08；平常是 $0.20–0.70。

## Decision

- 繼續使用 `claude -p`，不加 `--model`。
- 以 `--tools Bash,Read` 限制工具，以 `--permission-mode dontAsk` 拒絕未核准的操作，以 `--max-budget-usd 2` 設定花費上限（commit `2864bdd`）。

## Rejected options

- 改用 mod 的 `$.agent.spawn({ subagentType: "fork" })`：當時試過，auto mode 的 classifier 每次都拒絕，而用 `tool.check` 自行放行會被標記為 Auto-Mode Bypass。
- 指定較便宜的 model，例如 `--model sonnet`：prompt cache 依 model 分開，換 model 就讀不到父 session 的 cache，反而更貴。

## Consequences

- 不要為了省錢替 scribe 指定 model。
- 修改 argv 時，不能只靠 `--allowedTools` 限制權限。
- 要低成本檢查 argv，可以加上 `--model bogus-model-xyz --output-format stream-json --verbose`：`init` event 會在 API 回 400 之前列出 `tools` 與 `permissionMode`（2026-10-31 的做法，之後未重驗）。
- 2026-12-22 讀程式碼時，guard 與 runes 已透過 `tool.check` 放行自己的 Agent spawn。`$.agent.spawn` 被否決的理由可能已不成立，要改走這條路需重新實測。

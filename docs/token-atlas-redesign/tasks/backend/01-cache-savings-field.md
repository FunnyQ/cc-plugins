# BACKEND-01: Cache savings field

> **Required reading** (read before starting; do not need to open other files):
>
> - `../_context/shared.md`
> - `../_context/rubric.md`
> - `../_context/data-contract.md`
> - `../_context/baseline.md`
>
> **Depends on**: none — foundation task
> **Blocks**: panels/03
> **Status**: done
> **Models**: dev=opus/high

## Goal

Every per-model usage row in the `/api/stats` payload carries `cacheSavingsUSD`, the dollars that cache reads saved against the plain input rate, so the dashboard can show money saved by caching.

## Files to create / modify

- `packages/monitor/cockpit-rs/src/atlas/pricing.rs` (modify) — add `cache_savings` and its unit tests.
- `packages/monitor/cockpit-rs/src/atlas/stats.rs` (modify) — add the field to `SerializedModelUsage` and `ModelRow`, and a serialization test.
- `packages/monitor/skills/usage-dashboard/contract/golden/stats.json` (modify) — re-record with the new key.
- `packages/monitor/skills/usage-dashboard/contract/golden/SHA256SUMS` (modify) — the `stats.json` line only.
- `packages/monitor/skills/usage-dashboard/contract/golden.ts` (modify) — only if a helper needs the new key. `STATS_KEYS` lists top-level keys, and this task adds none, so expect no edit.

## Implementation notes

Write the Rust tests first, watch them fail, then write the code.

### The function (`pricing.rs`)

```rust
pub fn cache_savings(usage: &ModelUsage, model: &str, table: &PricingTable) -> f64
```

Rules, in order:

1. `let p = price_for(model, table);` (existing: `pub fn price_for(model: &str, table: &PricingTable) -> ModelPrice`, which falls back to `table.fallback`).
2. Take `read = p.cache_read` only when it is `Some` and finite. `calc_cost` already does this with `v.filter(|x| x.is_finite())`.
3. No finite `read` returns `0.0`. `calc_cost` bills cache reads at the input rate in that case, so nothing was saved.
4. Otherwise return `(usage.cache_read_input_tokens as f64 * (p.input - read) / 1_000_000.0).max(0.0)`. A read rate above the input rate gives `0.0`, never a negative number.
5. Ignore `usage.cost_usd`. Compute from rates even when the usage row carries a precomputed cost.
6. Cache writes do not enter the number.

The shapes it reads, as they stand today:

```rust
// pricing.rs
pub struct ModelPrice { pub input: f64, pub output: f64, pub cache_read: Option<f64>, pub cache_write: Option<f64>, pub extra: serde_json::Map<String, serde_json::Value> }
pub struct PricingTable { pub models: IndexMap<String, ModelPrice>, pub fallback: ModelPrice, pub external_model_prefixes: Vec<String>, /* private cache */ }
// model.rs
pub struct ModelUsage { pub input_tokens: i64, pub output_tokens: i64, pub cache_read_input_tokens: i64, pub cache_creation_input_tokens: i64, pub cost_usd: Option<f64>, /* … */ }
```

Prices are USD per 1M tokens.

### Unit tests (`pricing.rs`, inside the existing `mod tests`)

The module already has `table()`, `price(input, output, read, write)`, and `usage(input, output, cache_read, cache_creation)`. In `table()`, `"claude-opus"` is priced input 3.0, output 15.0, cache read 0.3, cache write 3.75; `"codex:o3"` resolves to a price with no cache rates. Name every new test with the prefix `cache_savings_`, because the verification command filters on `cache_savings`.

| Case                     | Input                                                                       | Expected                                                                                         |
| ------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| distinct read rate       | `usage(0, 0, 1_000_000, 0)`, `"claude-opus"`                                | `2.7` (bit-equal to `1e6 * (3.0 - 0.3) / 1e6`)                                                   |
| no cache rate            | `usage(0, 0, 1_000_000, 0)`, `"codex:o3"`                                   | `0.0`                                                                                            |
| read rate above input    | a model inserted as `price(1.0, 1.0, Some(2.0), None)`, 1M cache reads      | `0.0`                                                                                            |
| non-finite read rate     | a model inserted as `price(3.0, 1.0, Some(f64::NAN), None)`, 1M cache reads | `0.0`                                                                                            |
| zero cache reads         | `usage(5, 5, 0, 9)`, `"claude-opus"`                                        | `0.0`                                                                                            |
| precomputed cost ignored | the first case with `cost_usd: Some(99.0)`                                  | `2.7`                                                                                            |
| unknown model            | a model name absent from the table                                          | the value the fallback price gives (`0.0` for the test table, whose fallback has no cache rates) |

### The field (`stats.rs`)

Add `cache_savings_usd: f64` directly after `cost_usd` in both structs, with `#[serde(rename = "cacheSavingsUSD")]`. Both structs use `#[serde(rename_all = "camelCase")]`, which would otherwise write `cacheSavingsUsd`.

```rust
struct SerializedModelUsage {
    input_tokens: i64, output_tokens: i64, cache_read_tokens: i64, cache_creation_tokens: i64, reasoning_tokens: i64,
    #[serde(rename = "costUSD")] cost_usd: f64,
    #[serde(rename = "cacheSavingsUSD")] cache_savings_usd: f64, // new
    provider: Provider, is_external: bool,
}
struct ModelRow {
    model: String, provider: Provider,
    input_tokens: i64, output_tokens: i64, cache_read_tokens: i64, cache_creation_tokens: i64, reasoning_tokens: i64,
    #[serde(rename = "costUSD")] cost_usd: f64,
    #[serde(rename = "cacheSavingsUSD")] cache_savings_usd: f64, // new
    is_external: bool,
}
```

Fill it at the two construction sites, and nowhere else:

- `serialize_usage_by_model`: `cache_savings_usd: pricing::cache_savings(usage, raw, table)`, beside `cost_usd: usage_cost(usage, raw, table)`. `raw` is `raw_model_from_key(model)`.
- `ModelRow::new`: the same call with its `raw`, `usage`, and `table` parameters.

Those two sites feed `daily[].usageByModel`, `hourlyUsage[].usageByModel`, `ledger[].usageByModel`, `byModel[]`, and `projects[].models[]`. If `cargo build` reports another literal of either struct, fill it the same way.

Add one test in `stats.rs`'s test module, named with the prefix `cache_savings_`, that serializes a row built by `serialize_usage_by_model` (or `ModelRow::new`) with `serde_json` and asserts the JSON object has the key `cacheSavingsUSD` with the expected number and still has `costUSD` unchanged.

### What must not change

- Every existing field keeps its name, position, and value. Do not touch `usage_cost`, `calc_cost`, sorting, or any total.
- `/api/export` and `remote.rs` carry tokens only. Do not add the field there.
- No top-level key is added, so `STATS_KEYS` in `golden.ts` stays as it is.
- Do not bump a version, edit `CHANGELOG.md`, or commit.

### Re-recording the golden (by hand)

No reference implementation remains; the golden is whatever the Rust binary prints, reviewed by a person. Steps:

1. Build: `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml`. The contract suite reads `packages/monitor/cockpit-rs/target/release/cockpit`, and a worktree's copy predates your Rust edits until you build. Run every recorder and contract command below with `COCKPIT_BIN` unset, or set to `$PWD/packages/monitor/cockpit-rs/target/release/cockpit`, so each one runs the binary built from this worktree and never another install's.
2. Run `bun test packages/monitor/skills/usage-dashboard/contract/golden.contract.test.ts` and confirm the only failures are `stats key …` tests whose diff is added `cacheSavingsUSD` keys.
3. Produce the new file from `recordStats()` exported by `packages/monitor/skills/usage-dashboard/contract/golden.ts` (it runs the binary over the fixture, normalizes paths, and strips volatile keys). Write it as `JSON.stringify(value, null, 2) + "\n"`, the format the file has now. Put any helper script in a `mktemp -d` directory under `/tmp/q-lab/monitor/usage-dashboard/`, never in the repo.
4. Read `git diff -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json`. Every changed line must be an added `"cacheSavingsUSD": <number>` line; the key sits after `costUSD` and before keys that follow it, so no neighbour line changes. Any other change means the code altered an existing value: fix the code, do not accept the diff.
5. Check the numbers: in the fixture, rows whose model has a cache-read price and `cacheReadTokens > 0` carry a value above 0; rows with `cacheReadTokens` of 0 carry `0`.
6. Replace the `stats.json` line in `packages/monitor/skills/usage-dashboard/contract/golden/SHA256SUMS` with the output of `sha256sum stats.json` run inside the `golden` directory (format: `<hash>  stats.json`, two spaces). Leave every other line alone.

## Acceptance criteria

- [x] `pub fn cache_savings(usage: &ModelUsage, model: &str, table: &PricingTable) -> f64` exists in `packages/monitor/cockpit-rs/src/atlas/pricing.rs` and follows the six rules above.
- [x] Tests named `cache_savings_*` cover the seven cases in the table, and one `cache_savings_*` test in `stats.rs` asserts the serialized key is exactly `cacheSavingsUSD`.
- [x] `SerializedModelUsage` and `ModelRow` each serialize `cacheSavingsUSD` directly after `costUSD`.
- [x] In `packages/monitor/skills/usage-dashboard/contract/golden/stats.json`, every object that has the key `cacheReadTokens` and `costUSD` also has `cacheSavingsUSD`, and no `cacheSavingsUSD` value is negative. The `bun -e` command under Verification proves it.
- [x] `git diff -- packages/monitor/skills/usage-dashboard/contract/golden/stats.json | rg '^[-+][^-+]' | rg -v cacheSavingsUSD` prints nothing (the task never commits, so the diff is against HEAD).
- [x] The `stats.json` line of `packages/monitor/skills/usage-dashboard/contract/golden/SHA256SUMS` matches the file.
- [x] No file under `packages/monitor/skills/usage-dashboard/dashboard/` and no other golden file is changed.

## Verification

Run every command below with `COCKPIT_BIN` unset, or set to `$PWD/packages/monitor/cockpit-rs/target/release/cockpit`, so the contract suite uses the binary built from this worktree.

- [x] `cargo build --release --manifest-path packages/monitor/cockpit-rs/Cargo.toml` succeeds.
- [x] `cargo test --manifest-path packages/monitor/cockpit-rs/Cargo.toml cache_savings -- --list` lists 8 or more tests, then `cargo test --manifest-path packages/monitor/cockpit-rs/Cargo.toml cache_savings` passes.
- [x] `bun test packages/monitor/skills/usage-dashboard/contract/` passes.
- [x] `bunx --bun tsc --noEmit` prints nothing.
- [x] `bun test packages/monitor/skills/usage-dashboard/dashboard/` passes.
- [x] `bun -e 'const o=await Bun.file("packages/monitor/skills/usage-dashboard/contract/golden/stats.json").json();let bad=0,pos=0;const w=v=>{if(Array.isArray(v))v.forEach(w);else if(v&&typeof v=="object"){if(v.cacheSavingsUSD>0)pos++;if("cacheReadTokens" in v&&"costUSD" in v){const s=v.cacheSavingsUSD;if(typeof s!="number"||!(s>=0)){bad++;console.error("missing or negative cacheSavingsUSD:",JSON.stringify(v).slice(0,160))}}Object.values(v).forEach(w)}};w(o);if(!pos)console.error("no object has cacheSavingsUSD above 0");process.exit(bad||!pos?1:0)'` exits 0 (it walks every object in the golden recursively and exits 1 when one has both `cacheReadTokens` and `costUSD` but no numeric `cacheSavingsUSD` of 0 or more, or when no object has `cacheSavingsUSD` above 0).
- [x] `rg -c '"cacheSavingsUSD"' packages/monitor/skills/usage-dashboard/contract/golden/stats.json` prints a number above 0, and `rg -n '"cacheSavingsUSD": -' packages/monitor/skills/usage-dashboard/contract/golden/stats.json` prints nothing.
- [x] `cd packages/monitor/skills/usage-dashboard/contract/golden && grep ' stats.json$' SHA256SUMS | sha256sum -c -` prints `stats.json: OK`.
- [x] `git status --short -- packages/monitor/cockpit-rs/src/atlas/pricing.rs packages/monitor/cockpit-rs/src/atlas/stats.rs packages/monitor/skills/usage-dashboard/contract/golden/stats.json packages/monitor/skills/usage-dashboard/contract/golden/SHA256SUMS` lists all four paths as modified.

## Eval rubric

> Scale and shared dimensions: see `../_context/rubric.md`. Each dimension 0–5; weighted average > 4.0 to pass; Correctness < 4 is an automatic veto.

| Dimension               | Weight | 0–1 (fail)                                                                                   | 2–3 (below bar)                                                                                               | 4–5 (pass)                                                                                                                    |
| ----------------------- | ------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Correctness             | ×3     | Field missing from a row type, wrong key spelling, or an existing golden value changed       | Formula right for priced models, but a negative value, a NaN rate, or a precomputed cost gives a wrong number | All six rules hold; both structs carry the key; the golden diff is additions only                                             |
| Test coverage           | ×2     | No `cache_savings_*` test                                                                    | Only the priced happy path is tested                                                                          | All seven table cases plus the serialized-key test; golden and checksum re-recorded                                           |
| Interface & readability | ×1     | Savings computed inline at each site, or the function reads state beyond its three arguments | Function exists but duplicates `calc_cost`'s rate lookup in a diverging way                                   | One pure function, reused at both construction sites, mirroring `calc_cost`'s finite-rate rule                                |
| Assumptions & docs      | ×1     | Files outside the declared list touched, or scratch left in the repo                         | Golden re-recorded without checking the diff line by line                                                     | Diff reviewed as described; scratch kept under `/tmp/q-lab/monitor/usage-dashboard/`; no comment added that restates the code |

## Out of scope

- Showing the number in the dashboard — Deferred. Reason: the cache panel owns that; a browser treats a missing field as 0.
- Savings from cache writes, or a "cost without cache" total — Deferred. Reason: the agreed field is cache-read savings only.
- Adding the field to `/api/export` or the host import — Deferred. Reason: exports carry tokens only, so price corrections apply retroactively.
- Storing savings in `rollup.db` — Deferred. Reason: the rollup stores tokens only; cost is computed downstream.

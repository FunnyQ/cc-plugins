pub mod claude;
pub mod codex;
pub mod codex_archive;
pub mod dedup;
pub mod export;
pub mod host;
pub mod jsonl;
pub mod live;
pub mod measure;
pub mod merge;
pub mod model;
pub mod opencode;
pub mod paths;
pub mod pricing;
pub mod push_usage;
pub mod remote;
pub mod remote_live;
pub mod rollup_db;
pub mod rollup_update;
pub mod server;
pub mod session_files;
pub mod stats;

use std::process::ExitCode;

const USAGE: &str =
    "usage: cockpit atlas <serve|stats|live|rollup-update|measure|push-usage|codex-archive|host>";

pub fn run(args: &[String]) -> ExitCode {
    let rest = args.get(1..).unwrap_or_default();
    match args.first().map(String::as_str) {
        Some("serve") => server::run(rest),
        Some("stats") => stats::run_cli(rest),
        Some("live") => live::run_cli(rest),
        Some("rollup-update") => rollup_update::run(rest),
        Some("measure") => measure::run_measure(rest),
        Some("push-usage") => push_usage::run(rest),
        Some("codex-archive") => codex_archive::run(rest),
        Some("host") => host::run(rest),
        _ => {
            eprintln!("{USAGE}");
            ExitCode::from(2)
        }
    }
}

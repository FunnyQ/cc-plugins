use jiff::{Timestamp, tz::TimeZone};
use std::path::{Path, PathBuf};

pub fn walk_files(dir: &Path, ext: &str, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            walk_files(&path, ext, out);
        } else if file_type.is_file() && entry.file_name().to_string_lossy().ends_with(ext) {
            out.push(path);
        }
    }
}

// Claude Code persists several snapshots per API request; input and cache fields never differ between them but output_tokens does in 16% of multi-snapshot requests.
// requestId:messageId names the request, then uuid, then a per-file index so distinct unkeyed lines never collapse.
pub fn dedup_key(
    request_id: Option<&str>,
    message_id: Option<&str>,
    uuid: Option<&str>,
    file: &str,
    seen_size: usize,
) -> String {
    match (
        request_id.filter(|id| !id.is_empty()),
        message_id.filter(|id| !id.is_empty()),
    ) {
        (Some(request_id), Some(message_id)) => format!("{request_id}:{message_id}"),
        _ => uuid.map_or_else(|| format!("{file}:{seen_size}"), str::to_owned),
    }
}

pub fn count_claude_tool_calls(content: &serde_json::Value) -> i64 {
    let Some(parts) = content.as_array() else {
        return 0;
    };
    parts
        .iter()
        .filter(|part| part.get("type").and_then(|t| t.as_str()) == Some("tool_use"))
        .count() as i64
}

#[derive(Clone, Default, Debug, PartialEq)]
pub struct BilledTokens {
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read: i64,
    pub cache_creation: i64,
}

pub fn hour_start_ms(ts_ms: i64) -> i64 {
    hour_start_ms_in(ts_ms, &TimeZone::system())
}

// jiff caches the system zone for minutes with no public reset, so tests pass the zone explicitly.
fn hour_start_ms_in(ts_ms: i64, tz: &TimeZone) -> i64 {
    if ts_ms == 0 {
        return 0;
    }
    let Ok(ts) = Timestamp::from_millisecond(ts_ms) else {
        return ts_ms;
    };
    let local = tz.to_datetime(ts);
    let Ok(hour) = local
        .with()
        .minute(0)
        .second(0)
        .subsec_nanosecond(0)
        .build()
    else {
        return ts_ms;
    };
    tz.to_ambiguous_timestamp(hour)
        .compatible()
        .map_or(ts_ms, |ts| ts.as_millisecond())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hour_start_matches_bun_across_dst() {
        // Expected values from `TZ=<zone> bun -e 'hourStartMs(<ms>)'` against dedup.ts.
        let new_york = TimeZone::get("America/New_York").unwrap();
        let taipei = TimeZone::get("Asia/Taipei").unwrap();
        let cases: &[(i64, i64, i64)] = &[
            (1793511000000, 1793509200000, 1793509200000), // 2026-11-01T05:30Z, 01:30 EDT
            (1793514600000, 1793509200000, 1793512800000), // 06:30Z, 01:30 EST — repeated hour
            (1793516399999, 1793509200000, 1793512800000),
            (1772951400000, 1772949600000, 1772949600000), // 2026-03-08T06:30Z, before the gap
            (1772955000000, 1772953200000, 1772953200000), // 07:30Z, 03:30 EDT after the gap
            (1790858096789, 1790856000000, 1790856000000),
        ];
        for &(ts, ny, tpe) in cases {
            assert_eq!(hour_start_ms_in(ts, &new_york), ny, "{ts} New York");
            assert_eq!(hour_start_ms_in(ts, &taipei), tpe, "{ts} Taipei");
        }
        assert_eq!(hour_start_ms(0), 0);
    }

    #[test]
    fn dedup_key_prefers_request_and_message_ids() {
        assert_eq!(dedup_key(Some("r"), Some("m"), Some("u"), "f", 3), "r:m");
        assert_eq!(dedup_key(Some("r"), None, Some("u"), "f", 3), "u");
        assert_eq!(dedup_key(Some(""), Some("m"), None, "f", 3), "f:3");
        assert_eq!(dedup_key(None, None, Some(""), "f", 0), "");
    }

    #[test]
    fn tool_calls_counted_in_mixed_content() {
        let content = json!([
            {"type": "text", "text": "x"},
            {"type": "tool_use", "id": "a"},
            null,
            "tool_use",
            {"type": "tool_use"},
            {"type": "tool_result"}
        ]);
        assert_eq!(count_claude_tool_calls(&content), 2);
        assert_eq!(count_claude_tool_calls(&json!("tool_use")), 0);
    }

    #[test]
    fn walk_files_filters_by_extension_recursively_in_name_order() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("a/b")).unwrap();
        std::fs::write(dir.path().join("a/b/x.jsonl"), "").unwrap();
        std::fs::write(dir.path().join("y.jsonl"), "").unwrap();
        std::fs::write(dir.path().join("z.json"), "").unwrap();
        let mut out = Vec::new();
        walk_files(dir.path(), ".jsonl", &mut out);
        assert_eq!(
            out,
            vec![dir.path().join("a/b/x.jsonl"), dir.path().join("y.jsonl")]
        );
        let mut none = Vec::new();
        walk_files(&dir.path().join("missing"), ".jsonl", &mut none);
        assert!(none.is_empty());
    }
}

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

// Plain `Option<Value>` reads an explicit null as absent, and the TS passes `"version": null` through.
fn present<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Value>, D::Error> {
    Value::deserialize(d).map(Some)
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeSessionFile {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub pid: Option<Value>,
    pub session_id: String,
    pub cwd: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub status: Option<Value>,
    pub started_at: serde_json::Number,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub updated_at: Option<Value>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub version: Option<Value>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub kind: Option<Value>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub entrypoint: Option<Value>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}

pub fn read_session_files() -> Vec<ClaudeSessionFile> {
    let Ok(entries) = std::fs::read_dir(super::paths::sessions_dir()) else {
        return Vec::new();
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|entry| entry.file_name());
    let mut out = Vec::new();
    for entry in entries {
        if !entry.file_name().to_string_lossy().ends_with(".json") {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(entry.path()) else {
            continue;
        };
        if let Ok(file) = serde_json::from_str::<ClaudeSessionFile>(&text) {
            out.push(file);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::tests::TestEnv;

    #[test]
    fn reads_valid_files_and_skips_the_rest() {
        let env = TestEnv::new();
        let dir = env.dir.path().join(".claude/sessions");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("a.json"),
            r#"{"pid":1,"sessionId":"s","cwd":"/r","status":"busy","startedAt":5,"kind":"interactive"}"#,
        )
        .unwrap();
        std::fs::write(dir.join("b.json"), "{not json").unwrap();
        std::fs::write(
            dir.join("c.json"),
            r#"{"sessionId":"s","cwd":"/r","startedAt":"5"}"#,
        )
        .unwrap();
        std::fs::write(
            dir.join("d.txt"),
            r#"{"sessionId":"s","cwd":"/r","startedAt":5}"#,
        )
        .unwrap();
        let files = read_session_files();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].session_id, "s");
        assert_eq!(files[0].kind, Some(Value::from("interactive")));
    }

    #[test]
    fn reads_files_in_name_order() {
        let env = TestEnv::new();
        let dir = env.dir.path().join(".claude/sessions");
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["9", "1", "5"] {
            std::fs::write(
                dir.join(format!("{name}.json")),
                format!(r#"{{"sessionId":"{name}","cwd":"/r","startedAt":5}}"#),
            )
            .unwrap();
        }
        let ids: Vec<String> = read_session_files()
            .into_iter()
            .map(|f| f.session_id)
            .collect();
        assert_eq!(ids, ["1", "5", "9"]);
    }

    fn read_one(text: &str) -> Vec<ClaudeSessionFile> {
        let env = TestEnv::new();
        let dir = env.dir.path().join(".claude/sessions");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.json"), text).unwrap();
        read_session_files()
    }

    #[test]
    fn skips_each_invalid_shape() {
        for text in [
            r#"{"cwd":"/r","startedAt":5}"#,
            r#"{"sessionId":1,"cwd":"/r","startedAt":5}"#,
            r#"{"sessionId":"s","startedAt":5}"#,
            r#"{"sessionId":"s","cwd":null,"startedAt":5}"#,
            r#"{"sessionId":"s","cwd":"/r"}"#,
            r#"{"sessionId":"s","cwd":"/r","startedAt":"5"}"#,
            r#"{"sessionId":"s","cwd":"/r","startedAt":5"#,
            "null",
        ] {
            assert!(read_one(text).is_empty(), "{text}");
        }
    }

    #[test]
    fn passes_unknown_keys_and_explicit_nulls_through() {
        let src = serde_json::json!({
            "sessionId": "s", "cwd": "/r", "startedAt": 5, "pid": 7,
            "name": "n", "peerFeatures": {"a": [1, {"b": true}]},
            "version": null, "status": null
        });
        let files = read_one(&src.to_string());
        assert_eq!(files.len(), 1);
        assert_eq!(serde_json::to_value(&files[0]).unwrap(), src);
    }
}

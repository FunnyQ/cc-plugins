use super::{AppState, json_error, json_response};
use axum::{
    Router, body::Bytes, extract::Query, http::StatusCode, response::Response, routing::any,
};
use serde::{Deserialize, de::IgnoredAny};
use serde_json::{Value, json};
use std::{collections::HashMap, time::Duration};
use tokio::process::Command;

mod transport;
use transport::Transport;

#[derive(Default)]
struct Report {
    ok: bool,
    control_mode: Option<&'static str>,
    resumed: bool,
    submitted: bool,
    turn_id: Option<String>,
    warnings: Vec<String>,
    errors: Vec<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Resumed {
    thread: ResumedThread,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct ResumedThread {
    status: Value,
    turns: Vec<ResumedTurn>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct ResumedTurn {
    id: Value,
    status: Value,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/codex-control/status", any(status))
        .route("/api/send-codex-message", any(send))
}

async fn status(Query(query): Query<HashMap<String, String>>) -> Response {
    let session = match super::broker::validate(
        query.get("token").map(String::as_str),
        query.get("session").map(String::as_str),
    ) {
        Ok(session) => session,
        Err(response) => return *response,
    };
    let report = run_probe(session, None).await;
    let mut value = json!({"ready": report.ok && report.resumed});
    if let Some(mode) = report.control_mode {
        value["controlMode"] = json!(mode);
    }
    value["warnings"] = json!(report.warnings);
    value["errors"] = json!(report.errors);
    json_response(StatusCode::OK, value)
}

async fn send(body: Bytes) -> Response {
    let Ok(body) = serde_json::from_slice::<Value>(&body) else {
        return json_error(StatusCode::BAD_REQUEST, "invalid json");
    };
    let session = match super::broker::validate(
        body.get("token").and_then(Value::as_str),
        body.get("session").and_then(Value::as_str),
    ) {
        Ok(session) => session,
        Err(response) => return *response,
    };
    let text = body
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if text.is_empty() {
        return json_error(StatusCode::BAD_REQUEST, "empty text");
    }
    let report = run_probe(session, Some(text)).await;
    if !report.ok || !report.submitted {
        return json_response(
            StatusCode::BAD_GATEWAY,
            json!({"error": if report.errors.is_empty() { "Codex send failed".into() } else { report.errors.join("; ") }, "warnings": report.warnings}),
        );
    }
    let mut value = json!({"delivered": true});
    if let Some(mode) = report.control_mode {
        value["controlMode"] = json!(mode);
    }
    if let Some(id) = report.turn_id {
        value["turnId"] = json!(id);
    }
    value["warnings"] = json!(report.warnings);
    json_response(StatusCode::OK, value)
}

async fn cli(args: &[&str]) -> Result<String, String> {
    let output = Command::new("codex")
        .args(args)
        .output()
        .await
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(if stderr.is_empty() {
            format!("codex exited with {}", output.status)
        } else {
            stderr
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

async fn execute_probe_requests(
    transport: &mut Transport,
    thread: &str,
    text: Option<&str>,
    report: &mut Report,
) -> Result<(), String> {
    transport.request::<IgnoredAny>("initialize", json!({"clientInfo":{"name":"cockpit-codex-control-probe","title":"Cockpit Codex Control Probe","version":"0.0.1"},"capabilities":{"experimentalApi":true,"requestAttestation":false,"optOutNotificationMethods":[]}})).await?;
    let Resumed { thread: resumed } = transport
        .request("thread/resume", json!({"threadId":thread}))
        .await?;
    report.resumed = true;
    if let Some(text) = text {
        let active = if resumed.status["type"] == "active" {
            resumed
                .turns
                .iter()
                .rev()
                .find(|turn| turn.status == "inProgress")
                .and_then(|turn| turn.id.as_str())
        } else {
            None
        };
        let input = json!([{"type":"text","text":text,"text_elements":[]}]);
        if let Some(active) = active {
            let result: Value = transport
                .request(
                    "turn/steer",
                    json!({"threadId":thread,"input":input,"expectedTurnId":active}),
                )
                .await?;
            report.turn_id = Some(
                result["turnId"]
                    .as_str()
                    .filter(|id| !id.is_empty())
                    .unwrap_or(active)
                    .to_owned(),
            );
        } else {
            let result: Value = transport
                .request("turn/start", json!({"threadId":thread,"input":input}))
                .await?;
            report.turn_id = result["turn"]["id"]
                .as_str()
                .filter(|id| !id.is_empty())
                .map(str::to_owned);
        }
        report.submitted = true;
    }
    report.ok = true;
    Ok(())
}

fn attempt_failed(report: &mut Report, message: String) -> bool {
    report.ok = false;
    if report.submitted {
        report.errors.push(format!(
            "{} failed after Codex turn was submitted: {message}",
            report.control_mode.unwrap_or("Codex control")
        ));
        return false;
    }
    if report.control_mode != Some("remote-control") {
        report
            .errors
            .push(format!("direct app-server failed: {message}"));
        return false;
    }
    report
        .warnings
        .push(format!("remote-control proxy failed: {message}"));
    true
}

async fn run_probe(thread: &str, text: Option<&str>) -> Report {
    let mut report = Report::default();
    if let Err(error) = cli(&["--version"]).await {
        report
            .errors
            .push(format!("codex --version failed: {error}"));
    }
    match cli(&["remote-control", "start", "--json"])
        .await
        .and_then(|raw| {
            if raw.is_empty() {
                Ok(())
            } else {
                serde_json::from_str::<Value>(&raw)
                    .map(|_| ())
                    .map_err(|e| e.to_string())
            }
        }) {
        Ok(()) => report.control_mode = Some("remote-control"),
        Err(error) => {
            report
                .warnings
                .push(format!("remote-control start failed: {error}"));
            report.control_mode = Some("direct-app-server");
        }
    }
    loop {
        let transport = if report.control_mode == Some("remote-control") {
            Transport::socket(
                &crate::paths::codex_dir().join("app-server-control/app-server-control.sock"),
            )
            .await
        } else {
            Transport::stdio().await
        };
        let result = match transport {
            Ok(mut transport) => {
                let result =
                    execute_probe_requests(&mut transport, thread, text, &mut report).await;
                if result.is_ok()
                    && let Some(turn) = report.turn_id.clone()
                {
                    let thread = thread.to_owned();
                    tokio::spawn(async move {
                        let _ = transport
                            .wait_for_notification(
                                |message| {
                                    let params = &message["params"];
                                    params["threadId"] == thread
                                        && ((message["method"] == "turn/completed"
                                            && params["turn"]["id"] == turn)
                                            || (message["method"] == "error"
                                                && params["turnId"] == turn))
                                },
                                Duration::from_secs(30 * 60),
                            )
                            .await;
                        transport.close();
                    });
                } else {
                    transport.close();
                }
                result
            }
            Err(error) => Err(error),
        };
        match result {
            Ok(()) => return report,
            Err(error) => {
                if !attempt_failed(&mut report, error) {
                    return report;
                }
                report.control_mode = Some("direct-app-server");
                report.resumed = false;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn submitted_turn_never_falls_back() {
        let mut report = Report {
            control_mode: Some("remote-control"),
            submitted: true,
            ..Default::default()
        };
        assert!(!attempt_failed(&mut report, "closed".into()));
        assert_eq!(
            report.errors,
            ["remote-control failed after Codex turn was submitted: closed"]
        );
        assert!(!report.ok);
    }

    #[tokio::test]
    async fn transport_stays_open_until_the_turn_completes() {
        use std::os::unix::fs::PermissionsExt;
        let env = crate::paths::tests::TestEnv::new();
        let bin = env.dir.path().join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let marker = env.dir.path().join("still-open");
        let script = bin.join("codex");
        std::fs::write(
            &script,
            format!(
                r#"#!/usr/bin/env python3
import sys, json, time, pathlib
args = sys.argv[1:]
if args == ['--version']:
    print('codex 0'); sys.exit(0)
if args[:1] == ['remote-control']:
    sys.exit(1)
for line in sys.stdin:
    request = json.loads(line)
    result = {{'turn': {{'id': 't'}}}} if request['method'] == 'turn/start' else {{}}
    print(json.dumps({{'id': request['id'], 'result': result}}), flush=True)
    if request['method'] == 'turn/start':
        time.sleep(0.5)
        pathlib.Path('{}').write_text('open')
        print(json.dumps({{'method': 'turn/completed', 'params': {{'threadId': 'thread', 'turn': {{'id': 't'}}}}}}), flush=True)
        break
"#,
                marker.display()
            ),
        )
        .unwrap();
        std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        let path = std::env::var_os("PATH").unwrap_or_default();
        let dirs = std::iter::once(bin).chain(std::env::split_paths(&path));
        env.set("PATH", std::env::join_paths(dirs).unwrap());
        let report = run_probe("thread", Some("hello")).await;
        assert_eq!(report.turn_id.as_deref(), Some("t"));
        assert!(!marker.exists());
        tokio::time::timeout(Duration::from_secs(5), async {
            while !marker.exists() {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .expect("transport closed before turn/completed");
    }
}

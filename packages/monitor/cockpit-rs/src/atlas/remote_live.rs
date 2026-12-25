use super::export::authorized;
use super::host::{self, Remote};
use super::live::{self, LiveSession};
use super::model::{Ctx, iso_ms, now_ms};
use super::paths::home;
use super::remote;
use crate::server::{json_error, json_response};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

pub(super) const LIVE_PATH: &str = "/api/live";

const TIMEOUT: Duration = Duration::from_secs(2);
const POLL_INTERVAL: Duration = Duration::from_secs(2);
const RETRY_INTERVAL: Duration = Duration::from_secs(15);
const ONLINE_FOR: Duration = Duration::from_secs(15);

#[derive(Serialize, Deserialize)]
struct Report {
    host: String,
    name: String,
    sessions: Vec<LiveSession>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(super) struct HostedSession {
    #[serde(flatten)]
    pub(super) session: LiveSession,
    #[serde(skip_serializing_if = "Option::is_none")]
    host: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    host_name: Option<String>,
}

impl HostedSession {
    pub(super) fn local(session: LiveSession) -> Self {
        Self {
            session,
            host: None,
            host_name: None,
        }
    }
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
enum HostStatus {
    Connecting,
    Online,
    Offline,
    Outdated,
    Refused,
}

#[derive(Serialize, Debug, PartialEq)]
pub(super) struct HostLine {
    name: String,
    status: HostStatus,
}

struct Seen {
    at: Instant,
    host: String,
    name: String,
    sessions: Vec<LiveSession>,
}

#[derive(Default)]
struct Entry {
    attempted: Option<Instant>,
    failure: Option<HostStatus>,
    seen: Option<Seen>,
}

impl Entry {
    fn fresh(&self, now: Instant) -> Option<&Seen> {
        self.seen
            .as_ref()
            .filter(|seen| now.duration_since(seen.at) < ONLINE_FOR)
    }

    fn is_due(&self, now: Instant) -> bool {
        let interval = if self.fresh(now).is_some() {
            POLL_INTERVAL
        } else {
            RETRY_INTERVAL
        };
        self.attempted
            .is_none_or(|attempted| now.duration_since(attempted) >= interval)
    }

    fn status(&self, now: Instant) -> HostStatus {
        if self.fresh(now).is_some() {
            return HostStatus::Online;
        }
        self.failure.unwrap_or(HostStatus::Connecting)
    }
}

#[derive(Clone, Default)]
pub(super) struct RemoteLive {
    entries: Arc<Mutex<HashMap<String, Entry>>>,
}

impl RemoteLive {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Entry>> {
        self.entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn take_due(&self, remotes: &[Remote], now: Instant) -> Vec<Remote> {
        let mut entries = self.lock();
        entries.retain(|url, _| remotes.iter().any(|remote| remote.url == *url));
        remotes
            .iter()
            .filter(|remote| {
                let entry = entries.entry(remote.url.clone()).or_default();
                let due = entry.is_due(now);
                if due {
                    entry.attempted = Some(now);
                }
                due
            })
            .cloned()
            .collect()
    }

    fn record(&self, url: &str, result: Result<Seen, HostStatus>) {
        if let Some(entry) = self.lock().get_mut(url) {
            match result {
                Ok(seen) => {
                    entry.seen = Some(seen);
                    entry.failure = None;
                }
                Err(status) => entry.failure = Some(status),
            }
        }
    }

    fn snapshot(
        &self,
        remotes: &[Remote],
        name_of: impl Fn(&str) -> String,
        now: Instant,
    ) -> (Vec<HostedSession>, Vec<HostLine>) {
        let entries = self.lock();
        let mut sessions = Vec::new();
        let mut hosts = Vec::new();
        for remote in remotes {
            let Some(entry) = entries.get(&remote.url) else {
                continue;
            };
            let seen = entry.fresh(now);
            if let Some(seen) = seen {
                sessions.extend(seen.sessions.iter().map(|session| HostedSession {
                    session: session.clone(),
                    host: Some(seen.host.clone()),
                    host_name: Some(seen.name.clone()),
                }));
            }
            hosts.push(HostLine {
                name: seen.map_or_else(|| name_of(&remote.url), |seen| seen.name.clone()),
                status: entry.status(now),
            });
        }
        (sessions, hosts)
    }

    /// Answers from the last polls and starts the due ones, so a sleeping host never holds the page.
    pub(super) fn read(&self) -> (Vec<HostedSession>, Vec<HostLine>, Vec<Remote>) {
        let remotes = host::load_config().remotes;
        if remotes.is_empty() {
            return Default::default();
        }
        let now = Instant::now();
        let due = self.take_due(&remotes, now);
        let state = remote::read_state();
        let name_of = |url: &str| {
            state
                .values()
                .find(|entry| entry.url == url)
                .and_then(|entry| entry.name.clone())
                .unwrap_or_else(|| url.split("://").last().unwrap_or(url).to_owned())
        };
        let (sessions, hosts) = self.snapshot(&remotes, name_of, now);
        (sessions, hosts, due)
    }

    pub(super) fn poll(&self, due: Vec<Remote>) {
        for remote in due {
            let live = self.clone();
            tokio::spawn(async move {
                let result = fetch(&remote).await;
                live.record(&remote.url, result);
            });
        }
    }
}

async fn fetch(remote: &Remote) -> Result<Seen, HostStatus> {
    let offline = |_| HostStatus::Offline;
    let response = reqwest::Client::builder()
        .timeout(TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(offline)?
        .get(format!("{}{LIVE_PATH}", remote.url))
        .bearer_auth(&remote.token)
        .send()
        .await
        .map_err(offline)?;
    match response.status() {
        reqwest::StatusCode::OK => {}
        reqwest::StatusCode::NOT_FOUND => return Err(HostStatus::Outdated),
        reqwest::StatusCode::UNAUTHORIZED => return Err(HostStatus::Refused),
        _ => return Err(HostStatus::Offline),
    }
    let body = response.bytes().await.map_err(offline)?;
    let report: Report = serde_json::from_slice(&body).map_err(|_| HostStatus::Outdated)?;
    let is_this_machine = host::host_id().is_ok_and(|id| id == report.host);
    if is_this_machine || !host::is_canonical_uuid(&report.host) {
        return Err(HostStatus::Refused);
    }
    Ok(receive(report, now_ms(), Instant::now()))
}

// The two clocks can disagree, so only the age the remote measured is trusted.
fn receive(report: Report, now_ms: i64, at: Instant) -> Seen {
    Seen {
        at,
        host: report.host,
        name: report.name,
        sessions: report
            .sessions
            .into_iter()
            .filter_map(|session| {
                Some(LiveSession {
                    updated_at: iso_ms(now_ms.saturating_sub(session.age_ms))?,
                    ..session
                })
            })
            .collect(),
    }
}

fn shareable(session: LiveSession, home: &str) -> LiveSession {
    LiveSession {
        cwd: host::home_relative(&session.cwd, home),
        transcript_path: None,
        version: None,
        cockpit: None,
        ..session
    }
}

pub(super) async fn handle(ctx: Ctx, headers: &HeaderMap) -> Response {
    let config = host::load_config();
    if !authorized(headers, &config) {
        return json_error(StatusCode::UNAUTHORIZED, "unauthorized");
    }
    let built = tokio::task::spawn_blocking(move || -> anyhow::Result<serde_json::Value> {
        let home = home().to_string_lossy().into_owned();
        Ok(serde_json::to_value(Report {
            host: host::host_id()?,
            name: host::display_name(&config),
            sessions: live::live_sessions(&ctx)
                .into_iter()
                .map(|session| shareable(session, &home))
                .collect(),
        })?)
    })
    .await;
    match built {
        Ok(Ok(report)) => json_response(StatusCode::OK, report),
        Ok(Err(error)) => json_error(StatusCode::INTERNAL_SERVER_ERROR, &error.to_string()),
        Err(error) => json_error(StatusCode::INTERNAL_SERVER_ERROR, &error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const URL: &str = "http://mac:5939";
    const HOST: &str = "11111111-1111-4111-8111-111111111111";

    fn remote() -> Remote {
        Remote {
            url: URL.into(),
            token: "t".into(),
        }
    }

    fn session() -> LiveSession {
        serde_json::from_value(serde_json::json!({
            "provider": "claude", "id": "s1", "projectName": "app", "cwd": "/home/q/app",
            "status": "busy", "statusSource": "session", "updatedAt": "2020-01-01T00:00:00.000Z",
            "ageMs": 5000, "isStale": false, "transcriptPath": "/home/q/t.jsonl", "version": "2"
        }))
        .unwrap()
    }

    fn seen(at: Instant) -> Seen {
        let report = Report {
            host: HOST.into(),
            name: "mac".into(),
            sessions: vec![session()],
        };
        receive(report, 1_700_000_005_000, at)
    }

    fn status(live: &RemoteLive, now: Instant) -> HostStatus {
        live.snapshot(&[remote()], str::to_owned, now).1[0].status
    }

    #[test]
    fn a_silent_host_keeps_its_sessions_briefly_then_goes_offline_and_is_polled_less() {
        let live = RemoteLive::default();
        let start = Instant::now();
        assert_eq!(live.take_due(&[remote()], start).len(), 1);
        assert_eq!(status(&live, start), HostStatus::Connecting);
        live.record(URL, Ok(seen(start)));
        live.record(URL, Err(HostStatus::Offline));

        let soon = start + Duration::from_secs(3);
        assert_eq!(status(&live, soon), HostStatus::Online);
        assert_eq!(live.take_due(&[remote()], soon).len(), 1);
        assert!(live.take_due(&[remote()], soon).is_empty());

        let late = start + Duration::from_secs(16);
        let (sessions, hosts) = live.snapshot(&[remote()], |_| "saved name".into(), late);
        assert!(sessions.is_empty());
        assert_eq!(
            hosts,
            [HostLine {
                name: "saved name".into(),
                status: HostStatus::Offline
            }]
        );
        assert!(live.take_due(&[remote()], late).is_empty());
        assert_eq!(live.take_due(&[remote()], soon + RETRY_INTERVAL).len(), 1);
    }

    #[test]
    fn a_removed_remote_is_forgotten() {
        let live = RemoteLive::default();
        let now = Instant::now();
        live.take_due(&[remote()], now);
        live.record(URL, Ok(seen(now)));
        live.take_due(&[], now);
        live.record(URL, Ok(seen(now)));
        assert!(live.snapshot(&[remote()], str::to_owned, now).1.is_empty());
    }

    #[test]
    fn a_remote_session_is_dated_by_its_age_on_this_clock() {
        assert_eq!(
            seen(Instant::now()).sessions[0].updated_at,
            iso_ms(1_700_000_000_000).unwrap()
        );
    }

    #[test]
    fn a_shared_session_names_no_home_and_no_transcript() {
        let shared = serde_json::to_value(shareable(session(), "/home/q")).unwrap();
        assert_eq!(shared["cwd"], "~/app");
        assert!(shared.get("transcriptPath").is_none());
        assert!(shared.get("version").is_none());
    }
}

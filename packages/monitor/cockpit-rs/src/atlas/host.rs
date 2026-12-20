use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use anyhow::{Context, bail};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::paths::{atlas_config_path, atlas_data_dir, host_db_path, hosts_dir};

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Config {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub listen: Option<Listen>,
    #[serde(default)]
    pub remotes: Vec<Remote>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Listen {
    pub addr: String,
    pub token: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Remote {
    pub url: String,
    pub token: String,
}

const USAGE: &str =
    "usage: cockpit atlas host <list|add <url> <token>|remove <id|url>|listen <addr>|unlisten>";

pub fn load_config() -> Config {
    try_load_config().unwrap_or_default()
}

pub fn try_load_config() -> anyhow::Result<Config> {
    let path = atlas_config_path();
    match fs::read_to_string(&path) {
        Ok(text) => {
            let config: Config = serde_json::from_str(&text)
                .map_err(|_| anyhow::anyhow!("cannot parse {}", path.display()))?;
            if config.remotes.iter().any(|r| has_userinfo(&r.url)) {
                bail!(
                    "{} has a remote url with credentials; remove them and pass the token separately",
                    path.display()
                );
            }
            Ok(config)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Config::default()),
        Err(_) => bail!("cannot read {}", path.display()),
    }
}

fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

pub fn save_config(config: &Config) -> anyhow::Result<()> {
    let path = atlas_config_path();
    let dir = path.parent().context("config path has no parent")?;
    fs::create_dir_all(dir).with_context(|| format!("cannot create {}", dir.display()))?;
    let tmp = dir.join(format!(
        "config.json.tmp-{}-{}",
        std::process::id(),
        uuid::Uuid::new_v4().simple()
    ));
    let text = format!("{}\n", serde_json::to_string_pretty(config)?);
    let written = write_private(&tmp, text.as_bytes()).and_then(|_| fs::rename(&tmp, &path));
    if written.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    written.with_context(|| format!("cannot write {}", path.display()))
}

fn hostname() -> String {
    std::process::Command::new("hostname")
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_owned())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "unknown".to_owned())
}

pub fn display_name(config: &Config) -> String {
    match config.name.as_deref() {
        Some(name) if !name.is_empty() => name.to_owned(),
        _ => hostname(),
    }
}

pub fn listen_token_valid(token: &str) -> bool {
    token.len() == 64 && token.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn is_canonical_uuid(s: &str) -> bool {
    let bytes = s.as_bytes();
    bytes.len() == 36
        && bytes.iter().enumerate().all(|(i, &b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_digit() || (b'a'..=b'f').contains(&b),
        })
}

pub fn host_id() -> anyhow::Result<String> {
    let dir = atlas_data_dir();
    let path = dir.join("host-id");
    if let Some(id) = read_host_id(&path)? {
        return Ok(id);
    }
    fs::create_dir_all(&dir).with_context(|| format!("cannot create {}", dir.display()))?;
    // hard_link shares the inode, so a temp name two callers share would let one rewrite the other's linked id.
    let tmp = dir.join(format!(
        "host-id.tmp-{}-{}",
        std::process::id(),
        uuid::Uuid::new_v4().simple()
    ));
    let linked = write_private(&tmp, format!("{}\n", uuid::Uuid::new_v4()).as_bytes())
        .and_then(|_| fs::hard_link(&tmp, &path));
    let _ = fs::remove_file(&tmp);
    if let Err(error) = linked
        && error.kind() != std::io::ErrorKind::AlreadyExists
    {
        return Err(error).with_context(|| format!("cannot create {}", path.display()));
    }
    read_host_id(&path)?.with_context(|| format!("{} vanished", path.display()))
}

fn read_host_id(path: &Path) -> anyhow::Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) if is_canonical_uuid(text.trim()) => Ok(Some(text.trim().to_owned())),
        Ok(_) => bail!("{} does not hold a host id", path.display()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => bail!("cannot read {}", path.display()),
    }
}

pub fn home_relative(project: &str, home: &str) -> String {
    let home = home.trim_end_matches(['/', '\\']);
    if home.is_empty() {
        return project.to_owned();
    }
    if project == home {
        return "~".to_owned();
    }
    match project.strip_prefix(home) {
        Some(rest) if rest.starts_with(['/', '\\']) => format!("~{}", rest.replace('\\', "/")),
        _ => project.to_owned(),
    }
}

pub fn run(args: &[String]) -> ExitCode {
    let sub = args.first().map(String::as_str);
    if !matches!(sub, Some("list" | "add" | "remove" | "listen" | "unlisten")) {
        eprintln!("{USAGE}");
        return ExitCode::from(2);
    }
    let config = match try_load_config() {
        Ok(config) => config,
        Err(error) => {
            eprintln!("cockpit atlas host: {error}");
            return ExitCode::from(1);
        }
    };
    let result = match (sub, &args[1..]) {
        (Some("list"), []) => list(&config),
        (Some("add"), [url, token]) => add(config, url, token),
        (Some("remove"), [target]) => remove(config, target),
        (Some("listen"), [addr]) => listen(config, addr),
        (Some("unlisten"), []) => unlisten(config),
        _ => {
            eprintln!("{USAGE}");
            return ExitCode::from(2);
        }
    };
    result.unwrap_or_else(|error| {
        eprintln!("cockpit atlas host: {error}");
        ExitCode::from(1)
    })
}

fn read_state() -> serde_json::Map<String, Value> {
    fs::read_to_string(hosts_dir().join("state.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default()
}

fn str_field<'a>(entry: &'a Value, key: &str) -> Option<&'a str> {
    entry
        .get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
}

pub(crate) fn known_host_ids() -> Vec<String> {
    let mut ids: Vec<String> = fs::read_dir(hosts_dir())
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let id = name.strip_suffix(".db")?;
            is_canonical_uuid(id).then(|| id.to_owned())
        })
        .collect();
    ids.sort();
    ids
}

fn meta_of(id: &str) -> (Option<String>, Option<String>) {
    let Ok(db) = rusqlite::Connection::open_with_flags(
        host_db_path(id),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ) else {
        return (None, None);
    };
    let get = |key: &str| super::rollup_db::get_meta(&db, key).ok().flatten();
    (get("name"), get("url"))
}

fn sync_text(entry: Option<&Value>) -> String {
    let success = entry
        .and_then(|e| e.get("lastSuccessMs"))
        .and_then(Value::as_i64)
        .and_then(|ms| jiff::Timestamp::from_millisecond(ms).ok());
    let mut text = match success {
        Some(at) => format!("last synced {at}"),
        None => "never synced".to_owned(),
    };
    if let Some(error) = entry.and_then(|e| str_field(e, "lastError")) {
        text.push_str(&format!("  error: {error}"));
    }
    text
}

fn list(config: &Config) -> anyhow::Result<ExitCode> {
    println!("{}  {}  (this machine)", host_id()?, display_name(config));
    let state = read_state();
    let mut shown = Vec::new();
    for remote in &config.remotes {
        let found = state
            .iter()
            .find(|(_, entry)| str_field(entry, "url") == Some(remote.url.as_str()));
        let id = found
            .map(|(key, _)| key.as_str())
            .filter(|key| is_canonical_uuid(key));
        if let Some(id) = id {
            shown.push(id.to_owned());
        }
        let entry = found.map(|(_, entry)| entry);
        let name = entry.and_then(|e| str_field(e, "name")).unwrap_or("-");
        println!(
            "{}  {name}  {}  {}",
            id.unwrap_or("-"),
            remote.url,
            sync_text(entry)
        );
    }
    for id in known_host_ids() {
        if shown.contains(&id) {
            continue;
        }
        let entry = state.get(&id);
        let (name, url) = match entry {
            Some(e) => (
                str_field(e, "name").map(str::to_owned),
                str_field(e, "url").map(str::to_owned),
            ),
            None => meta_of(&id),
        };
        println!(
            "{id}  {}  {}  {}",
            name.as_deref().unwrap_or("-"),
            url.as_deref().unwrap_or("-"),
            sync_text(entry)
        );
    }
    Ok(ExitCode::SUCCESS)
}

fn has_userinfo(url: &str) -> bool {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    rest.split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .contains('@')
}

fn normalize_url(url: &str) -> Option<String> {
    let rest = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))?;
    if rest.contains(['?', '#']) {
        return None;
    }
    let (authority, path) = rest.split_once('/').unwrap_or((rest, ""));
    if authority.is_empty()
        || !path.is_empty()
        || authority.contains(char::is_whitespace)
        || has_userinfo(url)
    {
        return None;
    }
    Some(url.strip_suffix('/').unwrap_or(url).to_owned())
}

fn add(mut config: Config, url: &str, token: &str) -> anyhow::Result<ExitCode> {
    let Some(url) = normalize_url(url) else {
        eprintln!(
            "cockpit atlas host add: url must be http(s)://host[:port] with no credentials, path or query"
        );
        return Ok(ExitCode::from(2));
    };
    match config.remotes.iter_mut().find(|r| r.url == url) {
        Some(remote) => remote.token = token.to_owned(),
        None => config.remotes.push(Remote {
            url: url.clone(),
            token: token.to_owned(),
        }),
    }
    save_config(&config)?;
    println!("added {url}");
    Ok(ExitCode::SUCCESS)
}

fn remove(mut config: Config, target: &str) -> anyhow::Result<ExitCode> {
    let state = read_state();
    let target_url = normalize_url(target).unwrap_or_else(|| target.to_owned());
    let (url, id) = if config.remotes.iter().any(|r| r.url == target_url) {
        let id = state
            .iter()
            .find(|(key, e)| {
                is_canonical_uuid(key) && str_field(e, "url") == Some(target_url.as_str())
            })
            .map(|(key, _)| key.clone());
        (Some(target_url), id)
    } else if is_canonical_uuid(target) {
        let url = state
            .get(target)
            .and_then(|e| str_field(e, "url"))
            .filter(|url| config.remotes.iter().any(|r| r.url == *url))
            .map(str::to_owned);
        (url, Some(target.to_owned()))
    } else {
        (None, None)
    };
    let db = id.map(|id| host_db_path(&id)).filter(|db| db.is_file());
    if url.is_none() && db.is_none() {
        eprintln!("cockpit atlas host remove: no remote or known host matches {target}");
        return Ok(ExitCode::from(1));
    }
    if let Some(url) = &url {
        config.remotes.retain(|r| &r.url != url);
        save_config(&config)?;
        println!("removed {url}");
    }
    if let Some(db) = db {
        retire_db(&db, "removed", jiff::Timestamp::now().as_millisecond())?;
        println!("retired {}", db.display());
    }
    Ok(ExitCode::SUCCESS)
}

pub(crate) fn retire_db(db: &Path, tag: &str, ms: i64) -> anyhow::Result<()> {
    rusqlite::Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?
        .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
    let base = format!("{}.{tag}-{ms}", db.display());
    fs::rename(db, &base)?;
    for suffix in ["-wal", "-shm"] {
        let sidecar = PathBuf::from(format!("{}{suffix}", db.display()));
        if sidecar.exists() {
            fs::rename(&sidecar, format!("{base}{suffix}"))?;
        }
    }
    Ok(())
}

fn running_atlas_pid() -> Option<i32> {
    let text = fs::read_to_string(crate::paths::cockpit_home().join("atlas.json")).ok()?;
    let value: Value = serde_json::from_str(&text).ok()?;
    let pid = i32::try_from(value.get("pid")?.as_i64()?).ok()?;
    (pid > 0 && crate::process_alive::is_alive(pid)).then_some(pid)
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn listen(mut config: Config, addr: &str) -> anyhow::Result<ExitCode> {
    if addr.parse::<std::net::SocketAddr>().is_err() {
        eprintln!("cockpit atlas host listen: {addr} is not an ip:port address");
        return Ok(ExitCode::from(2));
    }
    let root = match crate::paths::plugin_root() {
        Ok(root) => root.display().to_string(),
        Err(error) => {
            eprintln!("{error}");
            return Ok(ExitCode::from(1));
        }
    };
    let token = config
        .listen
        .as_ref()
        .map(|l| l.token.clone())
        .filter(|t| listen_token_valid(t))
        .unwrap_or_else(|| {
            format!(
                "{}{}",
                uuid::Uuid::new_v4().simple(),
                uuid::Uuid::new_v4().simple()
            )
        });
    config.listen = Some(Listen {
        addr: addr.to_owned(),
        token: token.clone(),
    });
    save_config(&config)?;
    let shim = format!("{root}/skills/cockpit/bin/cockpit");
    if let Some(pid) = running_atlas_pid() {
        println!(
            "An atlas server is running (pid {pid}): stop it, then start the unit, or it keeps serving without the export listener."
        );
    }
    println!("token: {token}");
    println!(
        "Bind `listen.addr` only to a VPN or Tailscale interface address, because the bearer token travels over plain HTTP."
    );
    println!();
    println!("On each other machine (it uses its own plugin root in place of this one's):");
    println!("  {shim} atlas host add http://{addr} {token}");
    println!();
    println!("Start the server here:");
    println!("  {shim} atlas serve --no-open");
    println!();
    println!("The plugin root path is versioned: re-run `host listen` after a plugin update.");
    println!();
    println!("systemd user unit (~/.config/systemd/user/token-atlas.service):");
    println!(
        "[Unit]\nDescription=token atlas\n\n[Service]\nEnvironment=\"COCKPIT_PLUGIN_ROOT={root}\"\nExecStart=\"{shim}\" atlas serve --no-open\nRestart=on-failure\n\n[Install]\nWantedBy=default.target"
    );
    println!();
    println!("launchd plist (~/Library/LaunchAgents/dev.q-lab.token-atlas.plist):");
    println!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n  <key>Label</key><string>dev.q-lab.token-atlas</string>\n  <key>ProgramArguments</key>\n  <array>\n    <string>{}</string>\n    <string>atlas</string>\n    <string>serve</string>\n    <string>--no-open</string>\n  </array>\n  <key>EnvironmentVariables</key>\n  <dict><key>COCKPIT_PLUGIN_ROOT</key><string>{}</string></dict>\n  <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key>\n  <dict><key>SuccessfulExit</key><false/></dict>\n</dict>\n</plist>",
        xml_escape(&shim),
        xml_escape(&root)
    );
    Ok(ExitCode::SUCCESS)
}

fn unlisten(mut config: Config) -> anyhow::Result<ExitCode> {
    config.listen = None;
    save_config(&config)?;
    println!(
        "Export listener removed. A running server keeps its socket until restart but refuses exports at once."
    );
    Ok(ExitCode::SUCCESS)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::tests::TestEnv;

    #[cfg(unix)]
    fn mode(path: &Path) -> u32 {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    #[test]
    fn host_id_is_stable_and_private() {
        let _env = TestEnv::new();
        let first = host_id().unwrap();
        assert!(is_canonical_uuid(&first));
        assert_eq!(uuid::Uuid::parse_str(&first).unwrap().get_version_num(), 4);
        assert_eq!(host_id().unwrap(), first);
        #[cfg(unix)]
        assert_eq!(mode(&atlas_data_dir().join("host-id")), 0o600);
    }

    #[test]
    fn racing_threads_agree_on_one_id() {
        let _env = TestEnv::new();
        let threads: Vec<_> = (0..8)
            .map(|_| std::thread::spawn(|| host_id().unwrap()))
            .collect();
        let ids: Vec<String> = threads.into_iter().map(|t| t.join().unwrap()).collect();
        assert!(ids.iter().all(|id| id == &ids[0]));
        let leftovers = fs::read_dir(atlas_data_dir())
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with("host-id.tmp-"))
            .count();
        assert_eq!(leftovers, 0);
    }

    #[test]
    fn corrupt_host_id_is_an_error_and_untouched() {
        let _env = TestEnv::new();
        let path = atlas_data_dir().join("host-id");
        fs::create_dir_all(atlas_data_dir()).unwrap();
        fs::write(&path, "not-a-uuid\n").unwrap();
        assert!(host_id().is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "not-a-uuid\n");
    }

    #[test]
    fn canonical_uuid_check() {
        assert!(is_canonical_uuid(&uuid::Uuid::new_v4().to_string()));
        assert!(!is_canonical_uuid("3F2504E0-4F89-41D3-9A0C-0305E82C3301"));
        assert!(!is_canonical_uuid("{3f2504e0-4f89-41d3-9a0c-0305e82c3301}"));
        assert!(!is_canonical_uuid("../rollup"));
        assert!(!is_canonical_uuid(""));
    }

    #[test]
    fn home_relative_examples() {
        assert_eq!(
            home_relative("/home/q/Projects/a", "/home/q"),
            "~/Projects/a"
        );
        assert_eq!(home_relative("/Users/q/x", "/Users/q/"), "~/x");
        assert_eq!(
            home_relative("C:\\Users\\x\\proj", "C:\\Users\\x"),
            "~/proj"
        );
        assert_eq!(home_relative("/opt/x", "/home/q"), "/opt/x");
        assert_eq!(home_relative("/home/q/x", ""), "/home/q/x");
        assert_eq!(home_relative("/home/alice/x", "/home/al"), "/home/alice/x");
        assert_eq!(home_relative("/home/q", "/home/q"), "~");
    }

    #[test]
    fn config_round_trip_and_failures() {
        let _env = TestEnv::new();
        assert_eq!(load_config(), Config::default());
        assert_eq!(try_load_config().unwrap(), Config::default());
        let config = Config {
            name: Some("work-mac".into()),
            listen: Some(Listen {
                addr: "100.64.0.5:5939".into(),
                token: "a".repeat(64),
            }),
            remotes: vec![Remote {
                url: "http://100.64.0.7:5939".into(),
                token: "b".repeat(64),
            }],
        };
        save_config(&config).unwrap();
        assert_eq!(load_config(), config);
        #[cfg(unix)]
        assert_eq!(mode(&atlas_config_path()), 0o600);
        fs::write(atlas_config_path(), "{nope").unwrap();
        assert_eq!(load_config(), Config::default());
        let error = try_load_config().unwrap_err().to_string();
        assert!(error.contains(&atlas_config_path().display().to_string()));
    }

    #[test]
    fn display_name_prefers_config() {
        let named = Config {
            name: Some("box".into()),
            ..Config::default()
        };
        assert_eq!(display_name(&named), "box");
        let blank = Config {
            name: Some(String::new()),
            ..Config::default()
        };
        assert!(!display_name(&blank).is_empty());
        assert!(!display_name(&Config::default()).is_empty());
    }

    #[test]
    fn url_credentials_are_rejected() {
        assert_eq!(normalize_url("http://user:SECRET@machine:5939"), None);
        assert_eq!(normalize_url("https://SECRET@machine"), None);
        assert_eq!(
            normalize_url("http://machine:5939/").as_deref(),
            Some("http://machine:5939")
        );
        let _env = TestEnv::new();
        fs::create_dir_all(atlas_config_path().parent().unwrap()).unwrap();
        fs::write(
            atlas_config_path(),
            r#"{"remotes": [{"url": "http://user:SECRET@machine:5939", "token": "t"}]}"#,
        )
        .unwrap();
        let error = try_load_config().unwrap_err().to_string();
        assert!(!error.contains("SECRET"), "{error}");
        assert_eq!(load_config(), Config::default());
    }

    #[test]
    fn token_check() {
        assert!(listen_token_valid(&"0a".repeat(32)));
        assert!(!listen_token_valid(&"0a".repeat(31)));
        assert!(!listen_token_valid(&"zz".repeat(32)));
    }
}

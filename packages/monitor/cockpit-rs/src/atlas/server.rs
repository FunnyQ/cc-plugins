use super::model::{Ctx, now_ms};
use super::remote_live::{self, HostedSession, RemoteLive};
use super::{export, host, live, measure, pricing, remote, rollup_db, stats};
use crate::server::{json_error, json_response, static_files};
use crate::{daemon_info, paths, process_alive};
use axum::Router;
use axum::body::Bytes;
use axum::extract::{Query, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Number, Value, json};
use std::collections::HashMap;
use std::future::Future;
use std::net::SocketAddr;
use std::ops::ControlFlow;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::OnceCell;

const DEFAULT_PORT: u16 = 5938;

const LISTEN_RETRY: Duration = Duration::from_secs(30);

fn parse_port(args: &[String]) -> u16 {
    args.iter()
        .position(|arg| arg == "--port")
        .and_then(|index| args.get(index + 1))
        .and_then(|value| crate::server::parse_port(value))
        .unwrap_or(DEFAULT_PORT)
}

fn open_browser(url: &str, no_open: bool) {
    if no_open {
        return;
    }
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    launch_opener(opener, url);
}

fn launch_opener(opener: &str, url: &str) {
    let mut command = Command::new(opener);
    command
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    process_alive::detach(&mut command);
    if let Ok(child) = command.spawn() {
        process_alive::reap_in_background(child);
    }
}

#[derive(Debug, PartialEq)]
struct AtlasInfo {
    pid: Number,
    port: Number,
    root: String,
}

#[derive(Debug, PartialEq)]
enum Startup {
    Reuse(AtlasInfo),
    Supersede(AtlasInfo),
    Start,
}

fn parse_atlas_info(raw: &str) -> Option<AtlasInfo> {
    let value: Value = serde_json::from_str(raw).ok()?;
    match (value.get("pid"), value.get("port"), value.get("root")) {
        (Some(Value::Number(pid)), Some(Value::Number(port)), Some(Value::String(root))) => {
            Some(AtlasInfo {
                pid: pid.clone(),
                port: port.clone(),
                root: root.clone(),
            })
        }
        _ => None,
    }
}

fn signal_pid(pid: &Number) -> Option<i32> {
    let pid = pid.as_f64()?;
    (pid.fract() == 0.0 && pid > 0.0 && pid <= f64::from(i32::MAX)).then_some(pid as i32)
}

fn decide_startup(
    info: Option<AtlasInfo>,
    my_root: &str,
    is_alive: impl Fn(i32) -> bool,
) -> Startup {
    let Some(info) = info else {
        return Startup::Start;
    };
    if !signal_pid(&info.pid).is_some_and(is_alive) {
        return Startup::Start;
    }
    if info.root == my_root {
        Startup::Reuse(info)
    } else {
        Startup::Supersede(info)
    }
}

// The encoded bodies, not the payload's Value tree: the tree is several times the JSON's size and
// would otherwise live for the whole process, and each 200 would re-serialize and re-gzip it.
struct StatsBody {
    json: Bytes,
    gzip: Bytes,
    models: Vec<String>,
    hosts: Vec<String>,
}

impl StatsBody {
    fn encode(payload: Value) -> anyhow::Result<Self> {
        let json = serde_json::to_vec(&payload)?;
        let gzip = static_files::gzip6(&json)?;
        Ok(Self {
            models: stats::models_in(&payload),
            hosts: stats::host_ids_in(&payload),
            json: json.into(),
            gzip: gzip.into(),
        })
    }
}

const ALL_HOSTS: &str = "all";

// tokio's OnceCell rather than a Shared future: `futures` is not a dependency.
type StatsSlot = Mutex<HashMap<String, (String, Arc<OnceCell<Arc<StatsBody>>>)>>;

async fn cached_stats<F, Fut>(
    slot: &StatsSlot,
    host: &str,
    fingerprint: &str,
    build: F,
) -> anyhow::Result<Arc<StatsBody>>
where
    F: FnOnce() -> Fut,
    Fut: Future<Output = anyhow::Result<Value>>,
{
    let cell = {
        let mut entries = slot.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        entries.retain(|_, (fp, _)| fp == fingerprint);
        entries
            .entry(host.to_owned())
            .or_insert_with(|| (fingerprint.to_owned(), Arc::new(OnceCell::new())))
            .1
            .clone()
    };
    let value = cell
        .get_or_try_init(|| async {
            let payload = build().await?;
            tokio::task::spawn_blocking(move || StatsBody::encode(payload).map(Arc::new)).await?
        })
        .await?;
    Ok(value.clone())
}

struct App {
    plugin_root: PathBuf,
    dist: PathBuf,
    boot_id: String,
    stats: StatsSlot,
    refresh_remotes: fn(&Ctx),
    remote_live: RemoteLive,
}

impl App {
    fn ctx(&self) -> Ctx {
        Ctx {
            now_ms: now_ms(),
            plugin_root: self.plugin_root.clone(),
        }
    }
}

async fn dispatch(State(app): State<Arc<App>>, req: Request) -> Response {
    let path = req.uri().path();
    if path == export::EXPORT_PATH && req.method() == Method::GET {
        return export::handle(
            app.ctx(),
            req.headers(),
            req.uri().query(),
            measure::nudge_rollup,
        )
        .await;
    }
    let result = if path == "/api/stats" {
        handle_stats(&app, req.uri(), req.headers()).await
    } else if path == "/api/live" {
        handle_live(&app).await
    } else if path == "/api/pricing/refresh" && req.method() == Method::POST {
        handle_pricing_refresh(&app, req).await
    } else {
        return static_files::serve_dir(&app.dist, req.uri(), req.headers()).await;
    };
    result.unwrap_or_else(|error| json_error(StatusCode::INTERNAL_SERVER_ERROR, &error.to_string()))
}

async fn current_fingerprint(ctx: &Arc<Ctx>) -> anyhow::Result<String> {
    let ctx = ctx.clone();
    Ok(tokio::task::spawn_blocking(move || stats::fingerprint(&ctx)).await?)
}

fn requested_host(uri: &Uri) -> Option<String> {
    let Ok(Query(mut query)) = Query::<HashMap<String, String>>::try_from_uri(uri) else {
        return Some(String::new());
    };
    query.remove("host").filter(|host| host != ALL_HOSTS)
}

async fn handle_stats(
    app: &App,
    uri: &Uri,
    request_headers: &HeaderMap,
) -> anyhow::Result<Response> {
    let ctx = Arc::new(app.ctx());
    (app.refresh_remotes)(&ctx);
    let fingerprint = current_fingerprint(&ctx).await?;
    let host = requested_host(uri);
    let etag = match &host {
        None => format!("W/\"{}-{fingerprint}\"", app.boot_id),
        Some(host) => {
            let all = cached_stats(&app.stats, ALL_HOSTS, &fingerprint, || {
                stats::build(&ctx, None)
            })
            .await?;
            if !all.hosts.contains(host) {
                return Ok(json_error(StatusCode::BAD_REQUEST, "unknown host"));
            }
            format!("W/\"{}-{fingerprint}-{host}\"", app.boot_id)
        }
    };
    let mut headers = HeaderMap::new();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    headers.insert(header::ETAG, HeaderValue::from_str(&etag)?);
    headers.insert(header::VARY, HeaderValue::from_static("Accept-Encoding"));
    if request_headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        == Some(etag.as_str())
    {
        return Ok((StatusCode::NOT_MODIFIED, headers).into_response());
    }
    let cached = cached_stats(
        &app.stats,
        host.as_deref().unwrap_or(ALL_HOSTS),
        &fingerprint,
        || stats::build(&ctx, host.as_deref()),
    )
    .await?;
    let gzip = static_files::accepts_gzip(request_headers);
    let body = if gzip {
        cached.gzip.clone()
    } else {
        cached.json.clone()
    };
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    if gzip {
        headers.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    }
    Ok((headers, body).into_response())
}

async fn handle_live(app: &App) -> anyhow::Result<Response> {
    let ctx = app.ctx();
    let remote_live = app.remote_live.clone();
    let (sessions, hosts, due, cockpit_port) = tokio::task::spawn_blocking(move || {
        let (mut sessions, hosts, due) = remote_live.read();
        sessions.extend(
            live::live_sessions(&ctx)
                .into_iter()
                .map(HostedSession::local),
        );
        sessions.sort_by(|a, b| live::live_order(&a.session, &b.session));
        (sessions, hosts, due, live::cockpit_daemon_port())
    })
    .await?;
    app.remote_live.poll(due);
    let mut body = json!({
        "sessions": sessions,
        "cockpitUp": cockpit_port.is_some(),
        "cockpitPort": cockpit_port,
    });
    if !hosts.is_empty() {
        body["hosts"] = serde_json::to_value(hosts)?;
    }
    Ok(json_response(StatusCode::OK, body))
}

async fn handle_pricing_refresh(app: &App, req: Request) -> anyhow::Result<Response> {
    let body = axum::body::to_bytes(req.into_body(), usize::MAX)
        .await
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok());
    let models: Vec<String> = body
        .as_ref()
        .and_then(|body| body.get("models"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|model| !model.is_empty())
        .map(str::to_owned)
        .collect();
    let ctx = Arc::new(app.ctx());
    let models = models_or_cached(app, &ctx, models).await?;
    let result = pricing::refresh_pricing_override(&ctx, models).await?;
    Ok(json_response(StatusCode::OK, serde_json::to_value(result)?))
}

async fn models_or_cached(
    app: &App,
    ctx: &Arc<Ctx>,
    models: Vec<String>,
) -> anyhow::Result<Vec<String>> {
    if !models.is_empty() {
        return Ok(models);
    }
    let fingerprint = current_fingerprint(ctx).await?;
    Ok(cached_stats(&app.stats, ALL_HOSTS, &fingerprint, || {
        stats::build(ctx, None)
    })
    .await?
    .models
    .clone())
}

async fn export_only(State(app): State<Arc<App>>, req: Request) -> Response {
    let path = req.uri().path();
    if path == remote_live::LIVE_PATH && req.method() == Method::GET {
        return remote_live::handle(app.ctx(), req.headers()).await;
    }
    if path != export::EXPORT_PATH || req.method() != Method::GET {
        return json_error(StatusCode::NOT_FOUND, "not found");
    }
    export::handle(
        app.ctx(),
        req.headers(),
        req.uri().query(),
        measure::nudge_rollup,
    )
    .await
}

fn listen_addr(config: &host::Config, mut log: impl FnMut(String)) -> Option<SocketAddr> {
    let listen = config.listen.as_ref()?;
    if !host::listen_token_valid(&listen.token) {
        return None;
    }
    match listen.addr.parse() {
        Ok(addr) => Some(addr),
        Err(_) => {
            log(format!(
                "atlas: cannot parse listen address {}",
                listen.addr
            ));
            None
        }
    }
}

async fn bind_with_retry(
    addr: SocketAddr,
    retry: Duration,
    mut log: impl FnMut(String),
) -> tokio::net::TcpListener {
    let mut logged = false;
    loop {
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => return listener,
            Err(error) => {
                if !logged {
                    log(format!(
                        "atlas: cannot listen on {addr}: {error} — retrying every {}s",
                        retry.as_secs()
                    ));
                    logged = true;
                }
                tokio::time::sleep(retry).await;
            }
        }
    }
}

async fn serve_export_listener(addr: SocketAddr, app: Arc<App>) {
    let listener = bind_with_retry(addr, LISTEN_RETRY, |line| eprintln!("{line}")).await;
    let router = Router::new().fallback(export_only).with_state(app);
    if let Err(error) = axum::serve(listener, router).await {
        eprintln!("atlas: {error}");
    }
}

fn write_atlas_info(home: &Path, port: u16, root: &str) -> std::io::Result<()> {
    std::fs::create_dir_all(home)?;
    let info = json!({
        "pid": std::process::id(),
        "port": port,
        "root": root,
        "rollupSchema": rollup_db::SCHEMA_VERSION,
    });
    let text = serde_json::to_string_pretty(&info).map_err(std::io::Error::other)?;
    std::fs::write(home.join("atlas.json"), format!("{text}\n"))
}

async fn serve(port: u16, plugin_root: PathBuf, my_root: String, no_open: bool) -> ExitCode {
    let listener = match tokio::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port)).await
    {
        Ok(listener) => listener,
        Err(error) if error.kind() == std::io::ErrorKind::AddrInUse => {
            eprintln!(
                "atlas: port {port} is in use by another process — stop it or pass --port <n>."
            );
            return ExitCode::FAILURE;
        }
        Err(error) => {
            eprintln!("atlas: {error}");
            return ExitCode::FAILURE;
        }
    };
    if let Err(error) = write_atlas_info(&paths::cockpit_home(), port, &my_root) {
        eprintln!("atlas: {error}");
        return ExitCode::FAILURE;
    }
    let app = Arc::new(App {
        dist: plugin_root.join("skills/usage-dashboard/dashboard/dist"),
        plugin_root,
        boot_id: uuid::Uuid::new_v4().simple().to_string(),
        stats: Mutex::new(HashMap::new()),
        refresh_remotes: remote::refresh,
        remote_live: RemoteLive::default(),
    });
    if let Some(addr) = listen_addr(&host::load_config(), |line| eprintln!("{line}")) {
        tokio::spawn(serve_export_listener(addr, app.clone()));
    }
    let router = Router::new().fallback(dispatch).with_state(app);
    let url = format!("http://localhost:{port}");
    println!("Claude Stats Dashboard → {url}");
    open_browser(&url, no_open);
    match axum::serve(listener, router).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("atlas: {error}");
            ExitCode::FAILURE
        }
    }
}

fn install_root(plugin_root: &Path) -> String {
    plugin_root
        .join("skills/usage-dashboard/scripts")
        .to_string_lossy()
        .into_owned()
}

fn read_atlas_info() -> Option<AtlasInfo> {
    parse_atlas_info(&std::fs::read_to_string(paths::cockpit_home().join("atlas.json")).ok()?)
}

pub fn ensure_export_server() {
    if listen_addr(&host::load_config(), |_| {}).is_none() {
        return;
    }
    let Ok(plugin_root) = paths::plugin_root() else {
        return;
    };
    let my_root = install_root(&plugin_root);
    let info = read_atlas_info();
    if info.as_ref().is_some_and(|info| {
        signal_pid(&info.pid).is_some_and(process_alive::is_alive)
            && !daemon_info::should_supersede_daemon(Some(&info.root), &my_root)
    }) {
        return;
    }
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let port = info.map_or_else(|| DEFAULT_PORT.to_string(), |info| info.port.to_string());
    let mut command = Command::new(exe);
    command
        .args(["atlas", "serve", "--no-open", "--port", &port])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    process_alive::detach(&mut command);
    if let Ok(child) = command.spawn() {
        process_alive::reap_in_background(child);
    }
}

fn decide_and_supersede(my_root: &str, no_open: bool) -> ControlFlow<ExitCode> {
    match decide_startup(read_atlas_info(), my_root, process_alive::is_alive) {
        Startup::Reuse(info) => {
            println!(
                "Claude Stats Dashboard already running → http://localhost:{} (pid {})",
                info.port, info.pid
            );
            open_browser(&format!("http://localhost:{}", info.port), no_open);
            return ControlFlow::Break(ExitCode::SUCCESS);
        }
        Startup::Supersede(info) => {
            println!(
                "superseding stale atlas server (pid {}, root {}) — this install is {my_root}",
                info.pid, info.root
            );
            if let Some(pid) = signal_pid(&info.pid) {
                process_alive::terminate(pid);
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        Startup::Start => {}
    }
    ControlFlow::Continue(())
}

pub fn run(args: &[String]) -> ExitCode {
    let port = parse_port(args);
    let no_open = args.iter().any(|arg| arg == "--no-open");
    let plugin_root = match paths::plugin_root() {
        Ok(root) => root,
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::FAILURE;
        }
    };
    let my_root = install_root(&plugin_root);
    if let ControlFlow::Break(code) = decide_and_supersede(&my_root, no_open) {
        return code;
    }
    match tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime.block_on(serve(port, plugin_root, my_root, no_open)),
        Err(error) => {
            eprintln!("atlas: {error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const ROOT: &str = "/install/a/scripts";

    fn alive(_: i32) -> bool {
        true
    }

    fn dead(_: i32) -> bool {
        false
    }

    fn decide(raw: &str, is_alive: fn(i32) -> bool) -> Startup {
        decide_startup(parse_atlas_info(raw), ROOT, is_alive)
    }

    fn info(root: &str) -> AtlasInfo {
        AtlasInfo {
            pid: 1234.into(),
            port: 5938.into(),
            root: root.into(),
        }
    }

    #[test]
    fn no_record_starts_fresh() {
        assert_eq!(decide_startup(None, ROOT, alive), Startup::Start);
        assert_eq!(decide("{not json", alive), Startup::Start);
    }

    #[test]
    fn dead_pid_starts_fresh() {
        let raw = r#"{"pid":1234,"port":5938,"root":"/install/a/scripts"}"#;
        assert_eq!(decide(raw, dead), Startup::Start);
    }

    #[test]
    fn missing_or_non_number_pid_starts_fresh() {
        let missing = r#"{"port":5938,"root":"/install/a/scripts"}"#;
        let string = r#"{"pid":"1234","port":5938,"root":"/install/a/scripts"}"#;
        assert_eq!(decide(missing, alive), Startup::Start);
        assert_eq!(decide(string, alive), Startup::Start);
    }

    #[test]
    fn missing_or_non_string_root_starts_fresh_not_supersede() {
        assert_eq!(decide(r#"{"pid":1234,"port":5938}"#, alive), Startup::Start);
        let number = r#"{"pid":1234,"port":5938,"root":7}"#;
        assert_eq!(decide(number, alive), Startup::Start);
    }

    #[test]
    fn alive_same_root_reuses() {
        let raw = r#"{"pid":1234,"port":5938,"root":"/install/a/scripts"}"#;
        assert_eq!(decide(raw, alive), Startup::Reuse(info(ROOT)));
    }

    #[test]
    fn alive_different_root_supersedes() {
        let raw = r#"{"pid":1234,"port":5938,"root":"/install/b/scripts"}"#;
        let expected = Startup::Supersede(info("/install/b/scripts"));
        assert_eq!(decide(raw, alive), expected);
    }

    #[test]
    fn fractional_port_is_kept_and_echoed() {
        let raw = r#"{"pid":1234,"port":5999.5,"root":"/install/a/scripts"}"#;
        let Startup::Reuse(info) = decide(raw, alive) else {
            panic!("expected reuse");
        };
        assert_eq!(info.port.to_string(), "5999.5");
    }

    #[test]
    fn signal_pid_accepts_only_positive_i32_integers() {
        for pid in ["1.5", "0", "-1", "2147483648"] {
            let pid: Number = serde_json::from_str(pid).unwrap();
            assert_eq!(signal_pid(&pid), None, "{pid}");
        }
        assert_eq!(signal_pid(&Number::from(1234)), Some(1234));
    }

    #[test]
    fn string_port_or_fractional_pid_starts_fresh() {
        let string_port = r#"{"pid":1234,"port":"5938","root":"/install/a/scripts"}"#;
        let fractional_pid = r#"{"pid":1234.5,"port":5938,"root":"/install/a/scripts"}"#;
        assert_eq!(decide(string_port, alive), Startup::Start);
        assert_eq!(decide(fractional_pid, alive), Startup::Start);
    }

    #[test]
    fn port_flag_parses_like_parse_int_within_range() {
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        for (argv, expected) in [
            (args(&["--port", "6001"]), 6001),
            (args(&["--port", "6001x", "--no-open"]), 6001),
            (args(&["--port", "65535"]), 65535),
            (args(&["--port", "0"]), DEFAULT_PORT),
            (args(&["--port", "65536"]), DEFAULT_PORT),
            (args(&["--port", "-1"]), DEFAULT_PORT),
            (args(&["--port", "garbage"]), DEFAULT_PORT),
            (args(&["--port", ""]), DEFAULT_PORT),
            (args(&["--port"]), DEFAULT_PORT),
            (args(&["--port", "--no-open"]), DEFAULT_PORT),
            (args(&["--no-open"]), DEFAULT_PORT),
            (args(&[]), DEFAULT_PORT),
            (args(&["--port", "7001", "--port", "7002"]), 7001),
        ] {
            assert_eq!(parse_port(&argv), expected, "{argv:?}");
        }
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
    }

    #[test]
    fn concurrent_requests_for_one_fingerprint_share_one_build() {
        let slot: StatsSlot = Mutex::new(HashMap::new());
        let builds = AtomicUsize::new(0);
        let build = || async {
            builds.fetch_add(1, Ordering::SeqCst);
            tokio::time::sleep(Duration::from_millis(20)).await;
            Ok(json!({"n": 1}))
        };
        runtime().block_on(async {
            let (a, b) = tokio::join!(
                cached_stats(&slot, ALL_HOSTS, "1:1", build),
                cached_stats(&slot, ALL_HOSTS, "1:1", build)
            );
            assert!(Arc::ptr_eq(&a.unwrap(), &b.unwrap()));
            assert_eq!(builds.load(Ordering::SeqCst), 1);
            cached_stats(&slot, ALL_HOSTS, "1:1", build).await.unwrap();
            assert_eq!(builds.load(Ordering::SeqCst), 1, "same fingerprint reuses");
            cached_stats(&slot, ALL_HOSTS, "2:2", build).await.unwrap();
            assert_eq!(builds.load(Ordering::SeqCst), 2, "new fingerprint rebuilds");
        });
    }

    #[test]
    fn failed_build_is_not_cached() {
        let slot: StatsSlot = Mutex::new(HashMap::new());
        let builds = AtomicUsize::new(0);
        runtime().block_on(async {
            let failed = cached_stats(&slot, ALL_HOSTS, "1:1", || async {
                builds.fetch_add(1, Ordering::SeqCst);
                Err(anyhow::anyhow!("boom"))
            })
            .await;
            assert_eq!(failed.err().map(|e| e.to_string()).as_deref(), Some("boom"));
            let retried = cached_stats(&slot, ALL_HOSTS, "1:1", || async {
                builds.fetch_add(1, Ordering::SeqCst);
                Ok(json!({"n": 2}))
            })
            .await
            .unwrap();
            assert_eq!(retried.json, serde_json::to_vec(&json!({"n": 2})).unwrap());
            assert_eq!(
                static_files::gzip6(&retried.json).unwrap(),
                retried.gzip.to_vec()
            );
            assert_eq!(builds.load(Ordering::SeqCst), 2);
        });
    }

    #[test]
    fn missing_opener_binary_neither_panics_nor_errors() {
        launch_opener("cockpit-no-such-opener-binary", "http://localhost:1");
    }

    fn app(plugin_root: PathBuf) -> App {
        App {
            dist: plugin_root.join("dist"),
            plugin_root,
            boot_id: "boot".into(),
            stats: Mutex::new(HashMap::new()),
            refresh_remotes: |_| {},
            remote_live: RemoteLive::default(),
        }
    }

    #[test]
    fn ctx_rereads_the_clock_on_every_call() {
        let _env = crate::paths::tests::TestEnv::new();
        let app = app(PathBuf::from("/x"));
        _env.set("TOKEN_ATLAS_NOW_MS", "1000");
        assert_eq!(app.ctx().now_ms, 1000);
        _env.set("TOKEN_ATLAS_NOW_MS", "2000");
        assert_eq!(app.ctx().now_ms, 2000);
    }

    #[test]
    fn not_modified_carries_the_cache_headers() {
        let env = crate::paths::tests::TestEnv::new();
        let app = app(env.dir.path().to_path_buf());
        runtime().block_on(async {
            let fingerprint = current_fingerprint(&Arc::new(app.ctx())).await.unwrap();
            let etag = format!("W/\"boot-{fingerprint}\"");
            let mut request = HeaderMap::new();
            request.insert(header::IF_NONE_MATCH, HeaderValue::from_str(&etag).unwrap());
            let response = handle_stats(&app, &Uri::from_static("/api/stats"), &request)
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::NOT_MODIFIED);
            let headers = response.headers();
            assert_eq!(headers[header::CACHE_CONTROL], "no-cache");
            assert_eq!(headers[header::ETAG], etag.as_str());
            assert_eq!(headers[header::VARY], "Accept-Encoding");
        });
    }

    #[test]
    fn every_stats_request_starts_a_refresh_and_etags_name_an_explicit_host() {
        static REFRESHES: AtomicUsize = AtomicUsize::new(0);
        let env = crate::paths::tests::TestEnv::new();
        let mut app = app(env.dir.path().to_path_buf());
        app.refresh_remotes = |_| {
            REFRESHES.fetch_add(1, Ordering::SeqCst);
        };
        runtime().block_on(async {
            let fingerprint = current_fingerprint(&Arc::new(app.ctx())).await.unwrap();
            cached_stats(&app.stats, ALL_HOSTS, &fingerprint, || async {
                Ok(json!({"hosts": [{"id": "h1"}, {"id": "h2"}, {"id": "unattributed:h1,h2"}]}))
            })
            .await
            .unwrap();
            let get = |path: &str, if_none_match: &str| {
                let uri: Uri = path.parse().unwrap();
                let mut request = HeaderMap::new();
                request.insert(
                    header::IF_NONE_MATCH,
                    HeaderValue::from_str(if_none_match).unwrap(),
                );
                let app = &app;
                async move { handle_stats(app, &uri, &request).await.unwrap() }
            };
            let today = format!("W/\"boot-{fingerprint}\"");
            for (path, etag) in [
                ("/api/stats", today.clone()),
                ("/api/stats?host=all", today.clone()),
                ("/api/stats?host=h1", format!("W/\"boot-{fingerprint}-h1\"")),
                ("/api/stats?host=h2", format!("W/\"boot-{fingerprint}-h2\"")),
                (
                    "/api/stats?host=unattributed%3Ah1%2Ch2",
                    format!("W/\"boot-{fingerprint}-unattributed:h1,h2\""),
                ),
            ] {
                let response = get(path, &etag).await;
                assert_eq!(response.status(), StatusCode::NOT_MODIFIED, "{path}");
                assert_eq!(response.headers()[header::ETAG], etag.as_str(), "{path}");
            }
            assert_eq!(
                REFRESHES.load(Ordering::SeqCst),
                5,
                "a 304 still starts a refresh"
            );

            let bogus = get("/api/stats?host=bogus", &today).await;
            assert_eq!(bogus.status(), StatusCode::BAD_REQUEST);
            let body = axum::body::to_bytes(bogus.into_body(), usize::MAX)
                .await
                .unwrap();
            assert_eq!(
                serde_json::from_slice::<Value>(&body).unwrap(),
                json!({"error": "unknown host"})
            );
            assert_eq!(REFRESHES.load(Ordering::SeqCst), 6);
            let cached: Vec<String> = app.stats.lock().unwrap().keys().cloned().collect();
            assert_eq!(cached, [ALL_HOSTS], "a rejected host is never cached");
        });
    }

    #[test]
    fn empty_refresh_models_come_from_the_cached_stats() {
        let env = crate::paths::tests::TestEnv::new();
        let app = app(env.dir.path().to_path_buf());
        runtime().block_on(async {
            let ctx = Arc::new(app.ctx());
            let fingerprint = current_fingerprint(&ctx).await.unwrap();
            cached_stats(&app.stats, ALL_HOSTS, &fingerprint, || async {
                Ok(json!({"byModel": [{"model": "claude:cached"}]}))
            })
            .await
            .unwrap();
            let models = models_or_cached(&app, &ctx, vec![]).await.unwrap();
            assert_eq!(models, ["claude:cached"]);
            let given = models_or_cached(&app, &ctx, vec!["x".into()])
                .await
                .unwrap();
            assert_eq!(given, ["x"]);
        });
    }

    #[test]
    fn no_valid_listen_config_binds_no_second_socket() {
        let mut logs = Vec::new();
        let mut sink = |line| logs.push(line);
        assert_eq!(listen_addr(&host::Config::default(), &mut sink), None);
        let listen = |addr: &str, token: &str| host::Config {
            listen: Some(host::Listen {
                addr: addr.into(),
                token: token.into(),
            }),
            ..host::Config::default()
        };
        let token = "a".repeat(64);
        assert_eq!(
            listen_addr(&listen("127.0.0.1:5939", "short"), &mut sink),
            None
        );
        assert_eq!(listen_addr(&listen("not an addr", &token), &mut sink), None);
        assert_eq!(
            listen_addr(&listen("127.0.0.1:5939", &token), &mut sink),
            Some("127.0.0.1:5939".parse().unwrap())
        );
        assert_eq!(logs, ["atlas: cannot parse listen address not an addr"]);
    }

    #[test]
    fn a_taken_listen_address_logs_once_and_binds_once_freed() {
        let blocker = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = blocker.local_addr().unwrap();
        let logs = Arc::new(Mutex::new(Vec::<String>::new()));
        let sink = logs.clone();
        runtime().block_on(async {
            let bound = tokio::spawn(bind_with_retry(
                addr,
                Duration::from_millis(50),
                move |line| sink.lock().unwrap().push(line),
            ));
            tokio::time::sleep(Duration::from_millis(200)).await;
            assert!(!bound.is_finished());
            drop(blocker);
            let listener = tokio::time::timeout(Duration::from_secs(5), bound)
                .await
                .unwrap()
                .unwrap();
            assert_eq!(listener.local_addr().unwrap(), addr);
        });
        let logs = logs.lock().unwrap();
        assert_eq!(logs.len(), 1, "{logs:?}");
        assert!(logs[0].starts_with(&format!("atlas: cannot listen on {addr}: ")));
    }

    #[test]
    fn install_root_is_the_path_the_ts_server_wrote() {
        assert_eq!(
            install_root(Path::new("/p")),
            "/p/skills/usage-dashboard/scripts"
        );
    }

    #[test]
    fn atlas_json_matches_the_ts_writer() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("cockpit");
        write_atlas_info(&home, 6001, "/x/skills/usage-dashboard/scripts").unwrap();
        let text = std::fs::read_to_string(home.join("atlas.json")).unwrap();
        let expected = format!(
            "{{\n  \"pid\": {},\n  \"port\": 6001,\n  \"root\": \"/x/skills/usage-dashboard/scripts\",\n  \"rollupSchema\": {}\n}}\n",
            std::process::id(),
            rollup_db::SCHEMA_VERSION
        );
        assert_eq!(text, expected);
        assert!(parse_atlas_info(&text).is_some());
    }
}

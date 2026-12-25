use super::claude::{Prompt, StatsCacheDailyActivity, aggregate_hourly_rows, ledger_model};
use super::codex::{self, CodexSource, CodexThreadRow, Thread};
use super::host;
use super::model::{
    Ctx, InternalLedgerRow, LedgerCostBasis, ModelUsage, Provider, ProviderUsage, add_hourly_usage,
    add_model_usage, add_nested_model_usage, empty_model_usage, fmt_date, model_key,
    model_usage_total,
};
use super::opencode::{self, OpenCodeProjectActivity, OpenCodeSource};
use super::paths;
use super::remote;
use super::rollup_db::{self, HourlyRow};
use indexmap::IndexMap;
use rusqlite::{Connection, OpenFlags};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

pub(crate) const UNATTRIBUTED: &str = "unattributed:";

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Tokens {
    pub input: i64,
    pub output: i64,
    pub cache_read: i64,
    pub cache_creation: i64,
    pub reasoning: i64,
}

impl Tokens {
    fn max(self, other: Tokens) -> Tokens {
        Tokens {
            input: self.input.max(other.input),
            output: self.output.max(other.output),
            cache_read: self.cache_read.max(other.cache_read),
            cache_creation: self.cache_creation.max(other.cache_creation),
            reasoning: self.reasoning.max(other.reasoning),
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct HostRequest {
    pub key: String,
    pub session_key: String,
    pub ts_ms: i64,
    pub hour_ms: i64,
    pub project: String,
    pub model: String,
    pub tokens: Tokens,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct Mark {
    pub session: String,
    pub host: String,
    pub ts_ms: i64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct HostRows {
    pub id: String,
    pub home: String,
    pub requests: Vec<HostRequest>,
    pub marks: Vec<Mark>,
    pub legacy: Vec<HourlyRow>,
}

#[derive(Default)]
pub(crate) struct HostActivity {
    pub ledger: Vec<InternalLedgerRow>,
    pub prompts: Vec<Prompt>,
    pub daily: Vec<StatsCacheDailyActivity>,
}

type SessionUsage = HashMap<String, IndexMap<String, ModelUsage>>;

pub(crate) struct HostUsage {
    pub id: String,
    pub name: String,
    pub local: bool,
    pub sync_group: usize,
    pub activity: Option<HostActivity>,
    pub claude: ProviderUsage,
    pub codex: CodexSource,
    pub codex_threads: CodexThreads,
    pub opencode: ProviderUsage,
}

pub(crate) struct Merged {
    pub hosts: Vec<HostUsage>,
    pub local_codex_as_loaded: CodexSource,
    pub local_opencode_without_usage: OpenCodeSource,
    pub shared_sessions: SessionUsage,
}

pub(crate) fn local_home() -> String {
    paths::home().to_string_lossy().into_owned()
}

pub(crate) fn project_key(project: &str, home: &str) -> String {
    let relative = host::home_relative(project, home);
    foreign_home_relative(&relative).unwrap_or(relative)
}

fn foreign_home_relative(project: &str) -> Option<String> {
    let (rest, separator) = ["/Users/", "/home/"]
        .iter()
        .find_map(|prefix| project.strip_prefix(prefix))
        .map(|rest| (rest, '/'))
        .or_else(|| project.strip_prefix("C:\\Users\\").map(|rest| (rest, '\\')))?;
    let (name, tail) = rest.split_once(separator)?;
    (!name.is_empty()).then(|| format!("~/{}", tail.replace('\\', "/")))
}

struct Marks<'a> {
    by_session: BTreeMap<&'a str, Vec<(i64, &'a str)>>,
    first_by_host: BTreeMap<&'a str, i64>,
}

impl<'a> Marks<'a> {
    fn new(hosts: &'a [HostRows]) -> Self {
        let known: BTreeSet<&str> = hosts.iter().map(|h| h.id.as_str()).collect();
        let mut unique: BTreeSet<(&str, i64, &str)> = BTreeSet::new();
        for mark in hosts.iter().flat_map(|h| &h.marks) {
            if let Some(&host) = known.get(mark.host.as_str()) {
                unique.insert((mark.session.as_str(), mark.ts_ms, host));
            }
        }
        let mut marks = Marks {
            by_session: BTreeMap::new(),
            first_by_host: BTreeMap::new(),
        };
        for (session, ts_ms, host) in unique {
            marks
                .by_session
                .entry(session)
                .or_default()
                .push((ts_ms, host));
            let first = marks.first_by_host.entry(host).or_insert(ts_ms);
            *first = (*first).min(ts_ms);
        }
        marks
    }

    fn owner(&self, session: &str, ts_ms: i64) -> Option<&'a str> {
        if session.is_empty() {
            return None;
        }
        let marks = self.by_session.get(session)?;
        let after = marks.partition_point(|(mark, _)| *mark <= ts_ms);
        if let Some(&(_, host)) = after.checked_sub(1).map(|i| &marks[i]) {
            return Some(host);
        }
        let &(_, host) = marks.first()?;
        (ts_ms >= self.first_by_host[host]).then_some(host)
    }
}

fn pseudo_host<'a>(ids: impl IntoIterator<Item = &'a str>) -> String {
    format!(
        "{UNATTRIBUTED}{}",
        ids.into_iter().collect::<Vec<_>>().join(",")
    )
}

fn request_row(request: &HostRequest, tokens: Tokens) -> HourlyRow {
    HourlyRow {
        hour_ms: request.hour_ms,
        project: request.project.clone(),
        model: request.model.clone(),
        input_tokens: tokens.input,
        output_tokens: tokens.output,
        cache_read: tokens.cache_read,
        cache_creation: tokens.cache_creation,
        reasoning: tokens.reasoning,
        message_count: 1,
    }
}

fn attribute_requests(hosts: &[HostRows], owned: &mut BTreeMap<String, Vec<HourlyRow>>) {
    let marks = Marks::new(hosts);
    let mut copies: BTreeMap<&str, BTreeMap<&str, &HostRequest>> = BTreeMap::new();
    for host in hosts {
        for request in &host.requests {
            copies
                .entry(request.key.as_str())
                .or_default()
                .insert(host.id.as_str(), request);
        }
    }
    for by_host in copies.values() {
        let Some((_, &base)) = by_host.first_key_value() else {
            continue;
        };
        let owner = marks
            .owner(&base.session_key, base.ts_ms)
            .map(str::to_owned)
            .unwrap_or_else(|| match by_host.len() {
                1 => by_host
                    .keys()
                    .next()
                    .map(|id| id.to_string())
                    .unwrap_or_default(),
                _ => pseudo_host(by_host.keys().copied()),
            });
        let source = by_host.get(owner.as_str()).copied().unwrap_or(base);
        let tokens = by_host
            .values()
            .fold(Tokens::default(), |max, request| max.max(request.tokens));
        owned
            .entry(owner)
            .or_default()
            .push(request_row(source, tokens));
    }
}

fn sync_groups(hosts: &[HostRows]) -> Vec<Vec<usize>> {
    fn root(parent: &mut [usize], mut i: usize) -> usize {
        while parent[i] != i {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        i
    }
    let mut parent: Vec<usize> = (0..hosts.len()).collect();
    let mut first_holder: BTreeMap<&str, usize> = BTreeMap::new();
    for (i, host) in hosts.iter().enumerate() {
        for request in host.requests.iter().filter(|r| !r.session_key.is_empty()) {
            let j = *first_holder
                .entry(request.session_key.as_str())
                .or_insert(i);
            let (a, b) = (root(&mut parent, i), root(&mut parent, j));
            parent[a.max(b)] = a.min(b);
        }
    }
    let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for i in 0..hosts.len() {
        groups.entry(root(&mut parent, i)).or_default().push(i);
    }
    groups.into_values().collect()
}

fn shared_session_usage(hosts: &[HostRows]) -> SessionUsage {
    let mut holders: HashMap<&str, BTreeSet<usize>> = HashMap::new();
    for (i, host) in hosts.iter().enumerate() {
        for request in host.requests.iter().filter(|r| !r.session_key.is_empty()) {
            holders.entry(&request.session_key).or_default().insert(i);
        }
    }
    let mut requests: BTreeMap<String, (&HostRequest, Tokens)> = BTreeMap::new();
    for host in hosts {
        for request in &host.requests {
            if holders
                .get(request.session_key.as_str())
                .is_none_or(|holders| holders.len() < 2)
            {
                continue;
            }
            requests
                .entry(host::home_relative(&request.key, &host.home))
                .and_modify(|(_, tokens)| *tokens = tokens.max(request.tokens))
                .or_insert((request, request.tokens));
        }
    }
    let mut sessions = SessionUsage::new();
    for (request, tokens) in requests.into_values() {
        let usage = sessions
            .entry(request.session_key.clone())
            .or_default()
            .entry(model_key(Provider::Claude, &request.model))
            .or_insert_with(empty_model_usage);
        usage.input_tokens += tokens.input;
        usage.output_tokens += tokens.output;
        usage.cache_read_input_tokens += tokens.cache_read;
        usage.cache_creation_input_tokens += tokens.cache_creation;
    }
    sessions
}

fn combine_session(target: &mut InternalLedgerRow, other: InternalLedgerRow) {
    if other.timestamp_ms > target.timestamp_ms {
        target.timestamp_ms = other.timestamp_ms;
        target.date = other.date;
    }
    target.interactions = target.interactions.max(other.interactions);
    target.tool_calls = target.tool_calls.max(other.tool_calls);
    if other.tokens > target.tokens {
        target.tokens = other.tokens;
        target.model = other.model;
        target.cost_basis = other.cost_basis;
        target.usage_by_model = other.usage_by_model;
    }
}

fn local_first<'a>(selected: &[&'a HostUsage]) -> Vec<&'a HostUsage> {
    let mut hosts = selected.to_vec();
    hosts.sort_by_key(|host| !host.local);
    hosts
}

pub(crate) fn merge_ledgers(
    selected: &[&HostUsage],
    shared_sessions: &SessionUsage,
) -> (Vec<InternalLedgerRow>, HashMap<String, Vec<String>>) {
    let mut rows: IndexMap<String, InternalLedgerRow> = IndexMap::new();
    let mut holders: HashMap<String, Vec<String>> = HashMap::new();
    for host in local_first(selected) {
        for row in host.activity.iter().flat_map(|a| &a.ledger) {
            holders
                .entry(row.id.clone())
                .or_default()
                .push(host.id.clone());
            match rows.get_mut(&row.id) {
                Some(current) => combine_session(current, row.clone()),
                None => {
                    rows.insert(row.id.clone(), row.clone());
                }
            }
        }
    }
    for (id, row) in &mut rows {
        if holders[id].len() < 2 || row.provider != Provider::Claude {
            continue;
        }
        let session = id.strip_prefix("claude:").unwrap_or(id);
        if let Some(usage) = shared_sessions.get(session) {
            row.tokens = usage.values().map(model_usage_total).sum();
            row.model = ledger_model(usage).unwrap_or_default();
            row.cost_basis = LedgerCostBasis::Usage;
            row.usage_by_model = usage.clone();
        }
    }
    (rows.into_values().collect(), holders)
}

pub(crate) fn merge_prompts(selected: &[&HostUsage]) -> Vec<Prompt> {
    let home = local_home();
    let mut seen: HashSet<(String, i64)> = HashSet::new();
    let mut merged = Vec::new();
    for host in local_first(selected) {
        let own: Vec<Prompt> = host
            .activity
            .iter()
            .flat_map(|a| &a.prompts)
            .filter(|p| !seen.contains(&(p.session.clone(), p.ts_ms)))
            .map(|p| Prompt {
                project: project_key(&p.project, if host.local { &home } else { "" }),
                ..p.clone()
            })
            .collect();
        seen.extend(own.iter().map(|p| (p.session.clone(), p.ts_ms)));
        merged.extend(own);
    }
    merged
}

type BucketKey = (i64, String, String);

fn add_legacy(target: &mut HourlyRow, row: &HourlyRow, combine: fn(i64, i64) -> i64) {
    target.input_tokens = combine(target.input_tokens, row.input_tokens);
    target.output_tokens = combine(target.output_tokens, row.output_tokens);
    target.cache_read = combine(target.cache_read, row.cache_read);
    target.cache_creation = combine(target.cache_creation, row.cache_creation);
    target.reasoning = combine(target.reasoning, row.reasoning);
    target.message_count = combine(target.message_count, row.message_count);
}

fn attribute_legacy(hosts: &[HostRows], owned: &mut BTreeMap<String, Vec<HourlyRow>>) {
    for group in sync_groups(hosts) {
        let mut ids: Vec<&str> = group.iter().map(|&i| hosts[i].id.as_str()).collect();
        ids.sort_unstable();
        let mut buckets: BTreeMap<BucketKey, (HourlyRow, BTreeSet<&str>)> = BTreeMap::new();
        for &i in &group {
            let mut own: BTreeMap<BucketKey, HourlyRow> = BTreeMap::new();
            for row in &hosts[i].legacy {
                let key = (row.hour_ms, row.project.clone(), row.model.clone());
                let bucket = own.entry(key).or_insert_with(|| HourlyRow {
                    hour_ms: row.hour_ms,
                    project: row.project.clone(),
                    model: row.model.clone(),
                    ..HourlyRow::default()
                });
                add_legacy(bucket, row, |a, b| a + b);
            }
            for (key, row) in own {
                let (merged, holders) = buckets
                    .entry(key)
                    .or_insert_with(|| (row.clone(), BTreeSet::new()));
                add_legacy(merged, &row, i64::max);
                holders.insert(hosts[i].id.as_str());
            }
        }
        for (row, holders) in buckets.into_values() {
            let owner = match holders.len() {
                1 => holders.into_iter().next().unwrap_or_default().to_owned(),
                _ => pseudo_host(ids.iter().copied()),
            };
            owned.entry(owner).or_default().push(row);
        }
    }
}

pub(crate) fn attribute(mut hosts: Vec<HostRows>) -> BTreeMap<String, Vec<HourlyRow>> {
    for host in &mut hosts {
        for request in &mut host.requests {
            request.key = host::home_relative(&request.key, &host.home);
            request.project = project_key(&request.project, &host.home);
        }
        for row in &mut host.legacy {
            row.project = project_key(&row.project, &host.home);
        }
    }
    let mut owned = BTreeMap::new();
    attribute_requests(&hosts, &mut owned);
    attribute_legacy(&hosts, &mut owned);
    for rows in owned.values_mut() {
        rows.sort_by(|a, b| {
            (a.hour_ms, &a.project, &a.model).cmp(&(b.hour_ms, &b.project, &b.model))
        });
    }
    owned
}

#[derive(Default)]
pub(crate) struct CodexThreads {
    rows: Vec<CodexThreadRow>,
    threads: IndexMap<String, Thread>,
}

impl CodexThreads {
    fn ids(&self) -> BTreeSet<String> {
        self.threads
            .keys()
            .cloned()
            .chain(self.rows.iter().filter_map(|row| row.id.clone()))
            .collect()
    }

    fn drop_ids(&mut self, lost: &BTreeSet<String>) {
        self.threads.retain(|id, _| !lost.contains(id));
        self.rows
            .retain(|row| row.id.as_ref().is_none_or(|id| !lost.contains(id)));
    }

    fn rekey(&mut self, home: &str) {
        let indexes = self
            .rows
            .iter_mut()
            .map(|row| &mut row.index)
            .chain(self.threads.values_mut().filter_map(|t| t.index.as_mut()));
        for index in indexes {
            index.cwd = index.cwd.as_deref().map(|cwd| project_key(cwd, home));
        }
        for session in self.threads.values_mut().filter_map(|t| t.session.as_mut()) {
            session.cwd = project_key(&session.cwd, home);
        }
    }
}

struct Remote {
    rows: HostRows,
    name: Option<String>,
    codex: CodexThreads,
    opencode: ProviderUsage,
    activity: Option<HostActivity>,
}

fn load_activity(db: &Connection) -> anyhow::Result<Option<HostActivity>> {
    if rollup_db::get_meta(db, "shares_ledger")?.is_none() {
        return Ok(None);
    }
    let ledger = db
        .prepare("SELECT record FROM ledger ORDER BY id")?
        .query_map([], |row| row.get::<_, String>(0))?
        .map(|record| {
            let mut row: InternalLedgerRow = serde_json::from_str(&record?)?;
            row.project_path = project_key(&row.project_path, "");
            row.date = fmt_date(row.timestamp_ms);
            Ok(row)
        })
        .collect::<anyhow::Result<_>>()?;
    let prompts = db
        .prepare("SELECT session_id, project, ts_ms FROM prompts ORDER BY rowid")?
        .query_map([], |row| {
            Ok(Prompt {
                session: row.get(0)?,
                project: row.get(1)?,
                ts_ms: row.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let daily = db
        .prepare(
            "SELECT date, message_count, session_count, tool_call_count FROM daily_activity
              ORDER BY date",
        )?
        .query_map([], |row| {
            Ok(StatsCacheDailyActivity {
                date: row.get(0)?,
                message_count: row.get(1)?,
                session_count: row.get(2)?,
                tool_call_count: row.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Some(HostActivity {
        ledger,
        prompts,
        daily,
    }))
}

fn remote_tokens(row: &rusqlite::Row, first: usize) -> rusqlite::Result<ModelUsage> {
    Ok(ModelUsage {
        input_tokens: row.get(first)?,
        output_tokens: row.get(first + 1)?,
        cache_read_input_tokens: row.get(first + 2)?,
        cache_creation_input_tokens: row.get(first + 3)?,
        reasoning_output_tokens: Some(row.get(first + 4)?),
        ..ModelUsage::default()
    })
}

fn load_remote(id: &str) -> anyhow::Result<Remote> {
    let mut conn =
        Connection::open_with_flags(paths::host_db_path(id), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let db = conn.transaction()?;
    let requests = db
        .prepare(
            "SELECT request_key, session_key, ts_ms, hour_ms, project, model, input_tokens,
                    output_tokens, cache_read, cache_creation, reasoning FROM usage_requests",
        )?
        .query_map([], |row| {
            let usage = remote_tokens(row, 6)?;
            Ok(HostRequest {
                key: row.get(0)?,
                session_key: row.get(1)?,
                ts_ms: row.get(2)?,
                hour_ms: row.get(3)?,
                project: row.get(4)?,
                model: row.get(5)?,
                tokens: Tokens {
                    input: usage.input_tokens,
                    output: usage.output_tokens,
                    cache_read: usage.cache_read_input_tokens,
                    cache_creation: usage.cache_creation_input_tokens,
                    reasoning: usage.reasoning_output_tokens.unwrap_or(0),
                },
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let marks = db
        .prepare("SELECT session_id, host_id, ts_ms FROM session_origin")?
        .query_map([], |row| {
            Ok(Mark {
                session: row.get(0)?,
                host: row.get(1)?,
                ts_ms: row.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let legacy = db
        .prepare(
            "SELECT hour_ms, project, model, input_tokens, output_tokens, cache_read,
                    cache_creation, reasoning, message_count FROM legacy",
        )?
        .query_map([], |row| {
            Ok(HourlyRow {
                hour_ms: row.get(0)?,
                project: row.get(1)?,
                model: row.get(2)?,
                input_tokens: row.get(3)?,
                output_tokens: row.get(4)?,
                cache_read: row.get(5)?,
                cache_creation: row.get(6)?,
                reasoning: row.get(7)?,
                message_count: row.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut codex = CodexThreads {
        rows: Vec::new(),
        threads: IndexMap::new(),
    };
    let records = db
        .prepare("SELECT thread_id, record FROM codex_threads ORDER BY thread_id")?
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (thread_id, record) in records {
        let record = serde_json::from_str(&record)?;
        let (row, thread) = codex::thread_from_record(&thread_id, &record);
        codex.rows.push(row);
        codex.threads.insert(thread_id, thread);
    }
    let mut opencode = ProviderUsage::default();
    let mut hourly = db.prepare(
        "SELECT hour_ms, model, input_tokens, output_tokens, cache_read, cache_creation, reasoning
           FROM opencode_hourly ORDER BY hour_ms, model",
    )?;
    let mut rows = hourly.query([])?;
    while let Some(row) = rows.next()? {
        let (hour_ms, model): (i64, String) = (row.get(0)?, row.get(1)?);
        let usage = remote_tokens(row, 2)?;
        add_model_usage(
            opencode
                .model_usage
                .entry(model.clone())
                .or_insert_with(empty_model_usage),
            &usage,
        );
        add_hourly_usage(&mut opencode.hourly_usage, hour_ms, &model, &usage);
        add_nested_model_usage(
            &mut opencode.daily_model_usage,
            &fmt_date(hour_ms),
            &model,
            &usage,
        );
    }
    let mut projects = db.prepare(
        "SELECT project, model, input_tokens, output_tokens, cache_read, cache_creation, reasoning
           FROM opencode_projects ORDER BY project, model",
    )?;
    let mut rows = projects.query([])?;
    while let Some(row) = rows.next()? {
        let project = project_key(&row.get::<_, String>(0)?, "");
        let model: String = row.get(1)?;
        let usage = remote_tokens(row, 2)?;
        *opencode.project_tokens.entry(project.clone()).or_insert(0) += model_usage_total(&usage);
        add_nested_model_usage(&mut opencode.project_model_usage, &project, &model, &usage);
    }
    let name = rollup_db::get_meta(&db, "name")?;
    let mut activity = load_activity(&db)?;
    if let Some(activity) = &mut activity {
        let codex = codex::source_from_threads(&[(&codex.rows, &codex.threads)], 0);
        activity
            .ledger
            .extend(codex.ledger.into_iter().map(|mut row| {
                row.project_path = project_key(&row.project_path, "");
                row
            }));
    }
    Ok(Remote {
        rows: HostRows {
            id: id.to_owned(),
            home: String::new(),
            requests,
            marks,
            legacy,
        },
        name,
        codex,
        opencode,
        activity,
    })
}

fn local_rows(local_id: &str, home: &str) -> HostRows {
    let mut rows = HostRows {
        id: local_id.to_owned(),
        home: home.to_owned(),
        ..HostRows::default()
    };
    let Ok(db) = rollup_db::open_rollup_db(&paths::rollup_db_path()) else {
        return rows;
    };
    if let Ok((requests, _)) = rollup_db::requests_since(&db, 0) {
        rows.requests = requests
            .into_iter()
            .map(|r| HostRequest {
                key: r.request_key,
                session_key: r.session_key,
                ts_ms: r.ts_ms,
                hour_ms: r.hour_ms,
                project: r.project,
                model: r.model,
                tokens: Tokens {
                    input: r.tokens.input_tokens,
                    output: r.tokens.output_tokens,
                    cache_read: r.tokens.cache_read,
                    cache_creation: r.tokens.cache_creation,
                    reasoning: 0,
                },
            })
            .collect();
    }
    rows.marks = rollup_db::origin_marks(&db)
        .unwrap_or_default()
        .into_iter()
        .map(|(session, host, ts_ms)| Mark {
            session,
            host,
            ts_ms,
        })
        .collect();
    rows.legacy = rollup_db::legacy_residual(&db).unwrap_or_default();
    rows
}

fn local_codex(now: i64) -> (CodexThreads, usize) {
    let mut db = rollup_db::open_rollup_db(&paths::rollup_db_path()).ok();
    let (rows, threads, walked) = codex::load_threads(db.as_mut(), now);
    (CodexThreads { rows, threads }, walked)
}

fn rekey_usage(usage: &mut ProviderUsage, home: &str) {
    for (project, tokens) in std::mem::take(&mut usage.project_tokens) {
        *usage
            .project_tokens
            .entry(project_key(&project, home))
            .or_insert(0) += tokens;
    }
    for (project, by_model) in std::mem::take(&mut usage.project_model_usage) {
        let key = project_key(&project, home);
        for (model, model_usage) in by_model {
            add_nested_model_usage(&mut usage.project_model_usage, &key, &model, &model_usage);
        }
    }
}

fn rekey_opencode_activity(source: &mut OpenCodeSource, home: &str) {
    for (project, activity) in std::mem::take(&mut source.project_activity) {
        let key = project_key(&project, home);
        source
            .project_activity
            .entry(key.clone())
            .and_modify(|current| {
                current.session_count += activity.session_count;
                current.interaction_count += activity.interaction_count;
                current.tool_call_count += activity.tool_call_count;
                current.first_seen = current.first_seen.min(activity.first_seen);
                current.last_seen = current.last_seen.max(activity.last_seen);
            })
            .or_insert(OpenCodeProjectActivity {
                path: key,
                ..activity
            });
    }
}

pub(crate) fn merge_hosts(ctx: &Ctx, local_id: &str) -> anyhow::Result<Merged> {
    let home = local_home();
    let state = remote::read_state();
    let mut rows = vec![local_rows(local_id, &home)];
    let mut names = vec![(
        local_id.to_owned(),
        host::display_name(&host::load_config()),
    )];
    let (local_threads, walked) = local_codex(ctx.now_ms);
    let local_codex_source =
        codex::source_from_threads(&[(&local_threads.rows, &local_threads.threads)], walked);
    let mut codex_by_host = vec![(local_id.to_owned(), local_threads, home.clone())];
    let mut opencode_by_host = Vec::new();
    let mut activity_by_id = HashMap::new();
    for id in host::known_host_ids()
        .into_iter()
        .filter(|id| id != local_id)
    {
        let fallback = state
            .get(&id)
            .and_then(|s| s.name.clone())
            .unwrap_or_else(|| id.clone());
        match load_remote(&id) {
            Ok(remote) => {
                names.push((id.clone(), remote.name.unwrap_or(fallback)));
                rows.push(remote.rows);
                codex_by_host.push((id.clone(), remote.codex, String::new()));
                activity_by_id.insert(id.clone(), remote.activity);
                opencode_by_host.push((id, remote.opencode));
            }
            Err(error) => {
                eprintln!("token atlas: skipping host {id}: {error}");
                names.push((id, fallback));
            }
        }
    }

    let mut order: Vec<usize> = (0..codex_by_host.len()).collect();
    order.sort_by(|&a, &b| codex_by_host[a].0.cmp(&codex_by_host[b].0));
    let mut claimed: BTreeSet<String> = BTreeSet::new();
    for i in order {
        let threads = &mut codex_by_host[i].1;
        let ids = threads.ids();
        let lost: BTreeSet<String> = ids.intersection(&claimed).cloned().collect();
        threads.drop_ids(&lost);
        claimed.extend(ids);
    }
    let mut codex_by_id: BTreeMap<String, (CodexSource, CodexThreads)> = codex_by_host
        .into_iter()
        .map(|(id, mut threads, home)| {
            threads.rekey(&home);
            let count = threads.rows.len();
            let source = codex::source_from_threads(&[(&threads.rows, &threads.threads)], count);
            (id, (source, threads))
        })
        .collect();

    let mut local_opencode = opencode::load(ctx)?;
    rekey_opencode_activity(&mut local_opencode, &home);
    let mut local_opencode_usage = std::mem::take(&mut local_opencode.usage);
    rekey_usage(&mut local_opencode_usage, &home);
    let mut opencode_usage: BTreeMap<String, ProviderUsage> =
        opencode_by_host.into_iter().collect();
    opencode_usage.insert(local_id.to_owned(), local_opencode_usage);

    let sync_group_of: HashMap<String, usize> = sync_groups(&rows)
        .into_iter()
        .enumerate()
        .flat_map(|(group, members)| members.into_iter().map(move |i| (i, group)))
        .map(|(i, group)| (rows[i].id.clone(), group))
        .collect();
    let shared_sessions = shared_session_usage(&rows);
    let mut claude = attribute(rows);
    let name_of: BTreeMap<&str, &str> = names
        .iter()
        .map(|(id, name)| (id.as_str(), name.as_str()))
        .collect();
    let pseudo: Vec<String> = claude
        .keys()
        .filter(|id| id.starts_with(UNATTRIBUTED))
        .cloned()
        .collect();
    let mut hosts: Vec<HostUsage> = names
        .iter()
        .map(|(id, name)| {
            let (codex, codex_threads) = codex_by_id
                .remove(id)
                .unwrap_or_else(|| (empty_codex(), CodexThreads::default()));
            HostUsage {
                id: id.clone(),
                name: name.clone(),
                local: id == local_id,
                sync_group: sync_group_of.get(id).copied().unwrap_or_default(),
                activity: activity_by_id.remove(id).flatten(),
                claude: claude
                    .remove(id)
                    .map(|rows| aggregate_hourly_rows(&rows))
                    .unwrap_or_default(),
                codex,
                codex_threads,
                opencode: opencode_usage.remove(id).unwrap_or_default(),
            }
        })
        .collect();
    for id in pseudo {
        let members: Vec<&str> = id[UNATTRIBUTED.len()..]
            .split(',')
            .map(|member| name_of.get(member).copied().unwrap_or(member))
            .collect();
        hosts.push(HostUsage {
            name: format!("Unattributed ({})", members.join(", ")),
            local: false,
            sync_group: 0,
            activity: None,
            claude: claude
                .remove(&id)
                .map(|rows| aggregate_hourly_rows(&rows))
                .unwrap_or_default(),
            codex: empty_codex(),
            codex_threads: CodexThreads::default(),
            opencode: ProviderUsage::default(),
            id,
        });
    }
    Ok(Merged {
        hosts,
        local_codex_as_loaded: local_codex_source,
        local_opencode_without_usage: local_opencode,
        shared_sessions,
    })
}

pub(crate) fn empty_codex() -> CodexSource {
    codex::source_from_threads(&[], 0)
}

pub(crate) fn add_usage(target: &mut ProviderUsage, source: &ProviderUsage) {
    for (model, usage) in &source.model_usage {
        add_model_usage(
            target
                .model_usage
                .entry(model.clone())
                .or_insert_with(empty_model_usage),
            usage,
        );
    }
    for (date, by_model) in &source.daily_model_usage {
        for (model, usage) in by_model {
            add_nested_model_usage(&mut target.daily_model_usage, date, model, usage);
        }
    }
    for bucket in source.hourly_usage.values() {
        for (model, usage) in &bucket.usage_by_model {
            add_hourly_usage(&mut target.hourly_usage, bucket.timestamp_ms, model, usage);
        }
    }
    for (project, tokens) in &source.project_tokens {
        *target.project_tokens.entry(project.clone()).or_insert(0) += tokens;
    }
    for (project, by_model) in &source.project_model_usage {
        for (model, usage) in by_model {
            add_nested_model_usage(&mut target.project_model_usage, project, model, usage);
        }
    }
}

pub(crate) fn selected_codex(selected: &[&HostUsage], local: CodexSource) -> CodexSource {
    let hosts: Vec<_> = selected
        .iter()
        .map(|host| {
            (
                host.codex_threads.rows.as_slice(),
                &host.codex_threads.threads,
            )
        })
        .collect();
    CodexSource {
        ledger: local.ledger,
        codex_session_file_count: local.codex_session_file_count,
        codex_thread_row_count: local.codex_thread_row_count,
        ..codex::source_from_threads(&hosts, 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::tests::TestEnv;
    use std::path::Path;

    const A: &str = "aaaaaaaa-0000-4000-8000-000000000001";
    const B: &str = "bbbbbbbb-0000-4000-8000-000000000002";
    const C: &str = "cccccccc-0000-4000-8000-000000000003";
    const HOUR: i64 = 3_600_000;

    fn req(key: &str, session: &str, ts_ms: i64, input: i64) -> HostRequest {
        HostRequest {
            key: key.into(),
            session_key: session.into(),
            ts_ms,
            hour_ms: HOUR,
            project: "/p".into(),
            model: "m".into(),
            tokens: Tokens {
                input,
                ..Tokens::default()
            },
        }
    }

    fn mark(session: &str, host: &str, ts_ms: i64) -> Mark {
        Mark {
            session: session.into(),
            host: host.into(),
            ts_ms,
        }
    }

    fn legacy(project: &str, input: i64) -> HourlyRow {
        HourlyRow {
            hour_ms: HOUR,
            project: project.into(),
            model: "m".into(),
            input_tokens: input,
            message_count: 1,
            ..HourlyRow::default()
        }
    }

    fn host(id: &str, requests: Vec<HostRequest>) -> HostRows {
        HostRows {
            id: id.into(),
            requests,
            ..HostRows::default()
        }
    }

    fn inputs(owned: &BTreeMap<String, Vec<HourlyRow>>) -> BTreeMap<&str, i64> {
        owned
            .iter()
            .map(|(id, rows)| (id.as_str(), rows.iter().map(|r| r.input_tokens).sum()))
            .collect()
    }

    fn pseudo(ids: &[&str]) -> String {
        format!("unattributed:{}", ids.join(","))
    }

    fn usage_host(id: &str, local: bool, group: usize, activity: HostActivity) -> HostUsage {
        HostUsage {
            id: id.into(),
            name: id.into(),
            local,
            sync_group: group,
            activity: Some(activity),
            claude: ProviderUsage::default(),
            codex: empty_codex(),
            codex_threads: CodexThreads::default(),
            opencode: ProviderUsage::default(),
        }
    }

    fn session(id: &str, timestamp_ms: i64, counts: (i64, i64), tokens: i64) -> InternalLedgerRow {
        InternalLedgerRow {
            id: format!("claude:{id}"),
            provider: Provider::Claude,
            timestamp_ms,
            date: fmt_date(timestamp_ms),
            project_path: "/p".into(),
            project_name: "p".into(),
            model: "claude:m".into(),
            interactions: counts.0,
            tool_calls: counts.1,
            tokens,
            cost_basis: LedgerCostBasis::Usage,
            usage_by_model: IndexMap::new(),
        }
    }

    #[test]
    fn a_session_resumed_on_two_hosts_is_one_row_with_every_request_once() {
        let shared = shared_session_usage(&[
            host(A, vec![req("k1", "s", 1, 10), req("k2", "s", 2, 5)]),
            host(B, vec![req("k1", "s", 1, 12), req("k3", "s", 3, 7)]),
            host(C, vec![req("k4", "alone", 3, 7)]),
        ]);
        assert_eq!(shared.keys().collect::<Vec<_>>(), ["s"]);
        let remote = HostActivity {
            ledger: vec![session("s", 30, (2, 9), 19)],
            ..HostActivity::default()
        };
        let local = HostActivity {
            ledger: vec![session("s", 20, (4, 1), 15)],
            ..HostActivity::default()
        };
        let (a, b) = (
            usage_host(A, false, 0, remote),
            usage_host(B, true, 0, local),
        );
        let (rows, holders) = merge_ledgers(&[&a, &b], &shared);
        assert_eq!(rows.len(), 1);
        let row = &rows[0];
        assert_eq!(
            (
                row.timestamp_ms,
                row.interactions,
                row.tool_calls,
                row.tokens
            ),
            (30, 4, 9, 24)
        );
        assert_eq!(holders["claude:s"], [B, A], "the local holder comes first");
    }

    #[test]
    fn sessions_only_one_host_holds_all_stay() {
        let with = |id| HostActivity {
            ledger: vec![session(id, 1, (1, 1), 1)],
            ..HostActivity::default()
        };
        let a = usage_host(A, false, 0, with("remote"));
        let b = usage_host(B, true, 1, with("local"));
        let (rows, holders) = merge_ledgers(&[&a, &b], &SessionUsage::default());
        assert_eq!(
            rows.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["claude:local", "claude:remote"]
        );
        assert_eq!(holders["claude:local"], [B]);
        assert_eq!(holders["claude:remote"], [A]);
    }

    #[test]
    fn a_prompt_on_two_hosts_counts_once_but_repeats_on_one_host_stay() {
        let prompt = |session: &str, ts_ms| Prompt {
            session: session.into(),
            ts_ms,
            project: "~/p".into(),
        };
        let with = |prompts| HostActivity {
            prompts,
            ..HostActivity::default()
        };
        let a = usage_host(A, true, 0, with(vec![prompt("s", 1), prompt("s", 1)]));
        let b = usage_host(
            B,
            false,
            0,
            with(vec![prompt("s", 1), prompt("s", 2), prompt("", 1)]),
        );
        let merged = merge_prompts(&[&b, &a]);
        assert_eq!(
            merged
                .iter()
                .map(|p| (p.session.as_str(), p.ts_ms))
                .collect::<Vec<_>>(),
            [("s", 1), ("s", 1), ("s", 2), ("", 1)]
        );
    }

    #[test]
    fn one_host_owns_its_requests_and_legacy() {
        let mut only = host(A, vec![req("k1", "s1", 10, 5), req("k2", "s1", 20, 7)]);
        only.legacy = vec![legacy("/p", 3)];
        let owned = attribute(vec![only]);
        assert_eq!(inputs(&owned), BTreeMap::from([(A, 15)]));
    }

    #[test]
    fn a_local_fallback_key_matches_its_home_relative_import() {
        let mut local = host(
            A,
            vec![req("/home/q/.claude/projects/p/s.jsonl:42", "s1", 10, 5)],
        );
        local.home = "/home/q".into();
        let remote = host(B, vec![req("~/.claude/projects/p/s.jsonl:42", "s1", 10, 5)]);
        let owned = attribute(vec![local, remote]);
        assert_eq!(inputs(&owned).values().sum::<i64>(), 5);
    }

    #[test]
    fn synced_hosts_count_each_key_once() {
        let rows = vec![req("k1", "s1", 10, 5), req("k2", "s1", 20, 7)];
        let owned = attribute(vec![host(A, rows.clone()), host(B, rows)]);
        assert_eq!(
            inputs(&owned).values().sum::<i64>(),
            12,
            "each request key counts once"
        );
        assert_eq!(owned.values().map(Vec::len).sum::<usize>(), 2);
    }

    #[test]
    fn unsynced_hosts_add() {
        let mut a = host(A, vec![req("k1", "s1", 10, 5)]);
        a.legacy = vec![legacy("/p", 3)];
        let mut b = host(B, vec![req("k2", "s2", 10, 7)]);
        b.legacy = vec![legacy("/p", 4)];
        let owned = attribute(vec![a, b]);
        assert_eq!(inputs(&owned), BTreeMap::from([(A, 8), (B, 11)]));
    }

    #[test]
    fn a_cross_host_resume_gives_each_host_its_own_turns() {
        let requests = vec![req("early", "s", 150, 1), req("late", "s", 350, 10)];
        let mut a = host(A, requests.clone());
        a.marks = vec![mark("s", A, 100)];
        let mut b = host(B, requests);
        b.marks = vec![mark("s", B, 300)];
        let owned = attribute(vec![a, b]);
        assert_eq!(inputs(&owned), BTreeMap::from([(A, 1), (B, 10)]));
    }

    #[test]
    fn a_later_mark_claims_a_request_unless_it_predates_that_hosts_first_mark() {
        let shared = vec![req("k", "s", 400, 9)];
        let mut a = host(A, shared.clone());
        let mut b = host(B, shared.clone());
        b.marks = vec![mark("s", B, 500), mark("other", B, 200)];
        assert_eq!(
            inputs(&attribute(vec![a.clone(), b.clone()])),
            BTreeMap::from([(B, 9)])
        );

        b.marks = vec![mark("s", B, 500)];
        assert_eq!(
            inputs(&attribute(vec![a.clone(), b.clone()])),
            BTreeMap::from([(pseudo(&[A, B]).as_str(), 9)]),
            "history from before B had any mark is never claimed by its later resume"
        );

        a.requests = vec![];
        b.requests = shared;
        assert_eq!(inputs(&attribute(vec![a, b])), BTreeMap::from([(B, 9)]));
    }

    #[test]
    fn a_single_holder_owns_an_unmarked_key() {
        let owned = attribute(vec![host(A, vec![]), host(B, vec![req("k", "s", 1, 4)])]);
        assert_eq!(inputs(&owned), BTreeMap::from([(B, 4)]));
    }

    #[test]
    fn an_unmarked_shared_key_goes_to_the_sorted_holder_pseudo_host() {
        let mut from_b = req("k", "s", 1, 4);
        from_b.project = "/from-b".into();
        from_b.tokens.output = 9;
        let mut from_c = req("k", "s", 1, 6);
        from_c.project = "/from-c".into();
        let owned = attribute(vec![host(C, vec![from_c]), host(B, vec![from_b])]);
        let rows = &owned[&pseudo(&[B, C])];
        assert_eq!(rows.len(), 1);
        assert_eq!(
            (rows[0].input_tokens, rows[0].output_tokens),
            (6, 9),
            "token fields take the max across copies"
        );
        assert_eq!(
            rows[0].project, "/from-b",
            "fields come from the smallest host id"
        );
    }

    #[test]
    fn a_marked_owner_without_a_copy_takes_fields_from_the_smallest_holder() {
        let mut from_a = req("k", "s", 10, 1);
        from_a.project = "/from-a".into();
        let mut from_b = req("k", "s", 10, 1);
        from_b.project = "/from-b".into();
        let mut c = host(C, vec![]);
        c.marks = vec![mark("s", C, 5)];
        let owned = attribute(vec![host(B, vec![from_b]), c, host(A, vec![from_a])]);
        assert_eq!(owned[C][0].project, "/from-a");
    }

    #[test]
    fn an_empty_session_key_skips_marks_and_sync_groups() {
        let mut a = host(A, vec![req("k", "", 10, 2)]);
        a.marks = vec![mark("", A, 1)];
        a.legacy = vec![legacy("/p", 3)];
        let mut b = host(B, vec![req("k", "", 10, 2)]);
        b.legacy = vec![legacy("/p", 4)];
        let owned = attribute(vec![a, b]);
        assert_eq!(
            inputs(&owned),
            BTreeMap::from([(A, 3), (B, 4), (pseudo(&[A, B]).as_str(), 2)])
        );
    }

    #[test]
    fn attribution_is_identical_across_builds_and_input_orders() {
        let build = |reverse: bool| {
            let mut hosts = vec![
                host(A, vec![req("k1", "s", 10, 1), req("k2", "t", 5, 2)]),
                host(B, vec![req("k1", "s", 10, 3), req("k3", "u", 7, 4)]),
                host(C, vec![req("k2", "t", 5, 5), req("k3", "u", 7, 1)]),
            ];
            hosts[1].marks = vec![mark("u", B, 7), mark("s", C, 1)];
            hosts[2].legacy = vec![legacy("/q", 6), legacy("/p", 1)];
            if reverse {
                hosts.reverse();
            }
            attribute(hosts)
        };
        let first = build(false);
        for _ in 0..5 {
            assert_eq!(build(false), first);
        }
        assert_eq!(build(true), first);
    }

    #[test]
    fn a_sync_group_takes_the_legacy_max_and_names_the_group() {
        let mut a = host(A, vec![req("k1", "shared", 1, 0)]);
        a.legacy = vec![legacy("/p", 5)];
        let mut b = host(B, vec![req("k2", "shared", 1, 0)]);
        b.legacy = vec![legacy("/p", 8), legacy("/only-b", 2)];
        let owned = attribute(vec![a, b]);
        assert_eq!(
            inputs(&owned),
            BTreeMap::from([(A, 0), (B, 2), (pseudo(&[A, B]).as_str(), 8)])
        );
    }

    #[test]
    fn sync_groups_are_transitive_and_name_every_member() {
        let mut a = host(A, vec![req("k1", "ab", 1, 0)]);
        a.legacy = vec![legacy("/l", 5)];
        let b = host(B, vec![req("k2", "ab", 1, 0), req("k3", "bc", 1, 0)]);
        let mut c = host(C, vec![req("k4", "bc", 1, 0)]);
        c.legacy = vec![legacy("/l", 7)];
        let owned = attribute(vec![a, b, c]);
        assert_eq!(owned[&pseudo(&[A, B, C])][0].input_tokens, 7);
        assert_eq!(
            owned
                .values()
                .flatten()
                .filter(|r| r.project == "/l")
                .count(),
            1
        );
    }

    #[test]
    fn home_prefixes_from_every_machine_merge_into_one_project_key() {
        let mut a = host(A, vec![]);
        a.legacy = vec![legacy("/Users/alice/x", 1)];
        let mut b = host(B, vec![]);
        b.legacy = vec![legacy("~/x", 2)];
        let mut c = host(C, vec![]);
        c.home = "/home/q".into();
        c.legacy = vec![legacy("/home/q/x", 4)];
        let owned = attribute(vec![a, b, c]);
        let projects: BTreeSet<&str> = owned
            .values()
            .flatten()
            .map(|r| r.project.as_str())
            .collect();
        assert_eq!(projects, BTreeSet::from(["~/x"]));

        assert_eq!(project_key("C:\\Users\\bob\\proj\\sub", ""), "~/proj/sub");
        assert_eq!(project_key("/home/bob/proj", ""), "~/proj");
        assert_eq!(project_key("/work/proj", "/home/q"), "/work/proj");
        assert_eq!(project_key("/home/q", "/home/q"), "~");
    }

    const HOST_DB: &str = "
        CREATE TABLE usage_requests (
          request_key TEXT PRIMARY KEY, session_key TEXT NOT NULL, ts_ms INTEGER NOT NULL,
          hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
          input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
          cache_read INTEGER NOT NULL DEFAULT 0, cache_creation INTEGER NOT NULL DEFAULT 0,
          reasoning INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL);
        CREATE TABLE session_origin (session_id TEXT NOT NULL, host_id TEXT NOT NULL,
          ts_ms INTEGER NOT NULL, PRIMARY KEY (session_id, host_id, ts_ms));
        CREATE TABLE codex_threads (thread_id TEXT PRIMARY KEY, record TEXT NOT NULL,
          input_tokens INTEGER NOT NULL, cached_input_tokens INTEGER NOT NULL,
          output_tokens INTEGER NOT NULL, reasoning_output_tokens INTEGER NOT NULL);
        CREATE TABLE opencode_hourly (hour_ms INTEGER NOT NULL, model TEXT NOT NULL,
          input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
          cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (hour_ms, model));
        CREATE TABLE opencode_projects (project TEXT NOT NULL, model TEXT NOT NULL,
          input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
          cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, PRIMARY KEY (project, model));
        CREATE TABLE legacy (hour_ms INTEGER NOT NULL, project TEXT NOT NULL, model TEXT NOT NULL,
          input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cache_read INTEGER NOT NULL,
          cache_creation INTEGER NOT NULL, reasoning INTEGER NOT NULL, message_count INTEGER NOT NULL,
          PRIMARY KEY (hour_ms, project, model));
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);";

    fn insert_requests(db: &Connection, keys: &[(&str, i64)]) {
        for (seq, (key, input)) in keys.iter().enumerate() {
            db.execute(
                "INSERT INTO usage_requests (request_key, session_key, ts_ms, hour_ms, project,
                   model, input_tokens, seq) VALUES (?1, ?1, 1, ?2, '/p', 'm', ?3, ?4)",
                rusqlite::params![key, HOUR, input, seq as i64 + 1],
            )
            .unwrap();
        }
    }

    fn seed_side(root: &Path, local: &[(&str, i64)], remote_id: &str, remote: &[(&str, i64)]) {
        let data = root.join("data/q-lab/token-atlas");
        let db = rollup_db::open_rollup_db(&data.join("rollup.db")).unwrap();
        insert_requests(&db, local);
        std::fs::create_dir_all(data.join("hosts")).unwrap();
        let host_db =
            rollup_db::open_sqlite_file(&data.join(format!("hosts/{remote_id}.db"))).unwrap();
        host_db.execute_batch(HOST_DB).unwrap();
        insert_requests(&host_db, remote);
    }

    fn per_host_input(env: &TestEnv, root: &Path, local_id: &str) -> BTreeMap<String, i64> {
        env.set("HOME", root);
        env.set("XDG_DATA_HOME", root.join("data"));
        env.set("XDG_CONFIG_HOME", root.join("config"));
        let ctx = Ctx::without_plugin_root();
        merge_hosts(&ctx, local_id)
            .unwrap()
            .hosts
            .into_iter()
            .map(|h| {
                (
                    h.id,
                    h.claude.model_usage.values().map(|u| u.input_tokens).sum(),
                )
            })
            .collect()
    }

    #[test]
    fn mutual_sync_gives_both_sides_the_same_totals() {
        let env = TestEnv::new();
        let (side_a, side_b) = (env.dir.path().join("a"), env.dir.path().join("b"));
        seed_side(
            &side_a,
            &[("k1", 1), ("k2", 10)],
            B,
            &[("k2", 10), ("k3", 100)],
        );
        seed_side(
            &side_b,
            &[("k2", 10), ("k3", 100)],
            A,
            &[("k1", 1), ("k2", 10)],
        );

        let from_a = per_host_input(&env, &side_a, A);
        let from_b = per_host_input(&env, &side_b, B);
        assert_eq!(from_a.values().sum::<i64>(), 111);
        assert_eq!(from_a, from_b);
        assert_eq!(from_a[&pseudo(&[A, B])], 10);
    }

    #[test]
    fn a_broken_host_db_is_skipped_but_still_listed() {
        let env = TestEnv::new();
        let hosts = env.dir.path().join(".local/share/q-lab/token-atlas/hosts");
        std::fs::create_dir_all(&hosts).unwrap();
        rollup_db::open_sqlite_file(&hosts.join(format!("{B}.db")))
            .unwrap()
            .execute_batch("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            .unwrap();
        for ignored in [
            format!("{C}.db.removed-1"),
            "not-a-uuid.db".into(),
            "state.json".into(),
        ] {
            std::fs::write(hosts.join(ignored), "").unwrap();
        }
        assert_eq!(host::known_host_ids(), [B]);
        let merged = merge_hosts(&Ctx::without_plugin_root(), A).unwrap();
        let ids: Vec<&str> = merged.hosts.iter().map(|h| h.id.as_str()).collect();
        assert_eq!(ids, [A, B]);
        assert!(merged.hosts[1].claude.model_usage.is_empty());
    }

    fn local_ms(day: i8, hour: i8) -> i64 {
        jiff::civil::date(2026, if day == 30 { 9 } else { 10 }, day)
            .at(hour, 0, 0, 0)
            .to_zoned(jiff::tz::TimeZone::system())
            .unwrap()
            .timestamp()
            .as_millisecond()
    }

    fn render(src: &CodexSource, home: &str, stamps: &[(i64, &str)]) -> String {
        let mut text = serde_json::json!({
            "modelUsage": src.usage.model_usage,
            "dailyModelUsage": src.usage.daily_model_usage,
            "hourlyUsage": src.usage.hourly_usage,
            "projectTokens": src.usage.project_tokens,
            "projectModelUsage": src.usage.project_model_usage,
            "projectActivity": src.project_activity,
            "dailyActivity": src.daily_activity,
            "dailyHourCounts": src.daily_hour_counts,
            "totals": [src.total_threads, src.total_interactions as usize, src.total_tool_calls as usize],
            "ledger": src.ledger,
            "counts": [src.codex_session_file_count, src.codex_thread_row_count],
        })
        .to_string()
        .replace(home, "~H");
        for (ms, label) in stamps {
            text = text.replace(&ms.to_string(), label);
        }
        text
    }

    fn matrix_cells(src: &CodexSource) -> Vec<(usize, usize, i64)> {
        let mut cells = Vec::new();
        for (day, row) in src.week_hour_matrix.iter().enumerate() {
            for (hour, &count) in row.iter().enumerate() {
                if count != 0 {
                    cells.push((day, hour, count));
                }
            }
        }
        cells
    }

    #[test]
    fn selected_codex_sums_deduped_hosts_in_host_order() {
        use crate::atlas::codex::tests::{
            create_threads, insert_thread, rollout, totals, write_lines,
        };
        let env = TestEnv::new();
        let home = env.dir.path();
        let home_str = home.to_string_lossy().into_owned();
        let stamps = [
            (local_ms(30, 8), "D0H8"),
            (local_ms(30, 15), "D0H15"),
            (local_ms(1, 9), "D1H9"),
            (local_ms(1, 10), "D1H10"),
            (local_ms(1, 11), "D1H11"),
        ];
        let iso = |ms: i64| jiff::Timestamp::from_millisecond(ms).unwrap().to_string();

        write_lines(
            &home.join(".codex/sessions/2026/10/rollout-lt.jsonl"),
            &rollout(
                "lt",
                &home.join("proj").to_string_lossy(),
                "gpt-a",
                &iso(local_ms(1, 9)),
                &[(
                    &iso(local_ms(1, 9)),
                    serde_json::json!(totals(1000, 200, 300, 50)),
                )],
            ),
        );
        let db = create_threads(&home.join(".codex/state_5.sqlite"));
        insert_thread(
            &db,
            (
                "lr",
                "",
                local_ms(30, 8) / 1000,
                0,
                &home.join("solo").to_string_lossy(),
                Some("gpt-b"),
                700,
            ),
        );
        drop(db);

        let hosts = home.join(".local/share/q-lab/token-atlas/hosts");
        std::fs::create_dir_all(&hosts).unwrap();
        let shared = serde_json::json!({
            "createdMs": local_ms(1, 10), "updatedMs": local_ms(1, 11),
            "cwd": "/Users/x/proj", "model": "gpt-a", "tokensUsed": 0,
            "summary": {
                "timestampMs": local_ms(1, 10), "cwd": "/Users/x/proj", "model": "gpt-a",
                "userMessages": 3, "toolCalls": 2,
                "tokenUsage": {"input_tokens": 900, "cached_input_tokens": 100, "output_tokens": 80, "reasoning_output_tokens": 8},
                "tokenEvents": [
                    {"timestampMs": local_ms(1, 10), "usage": {"input_tokens": 400, "cached_input_tokens": 50, "output_tokens": 30, "reasoning_output_tokens": 3}},
                    {"timestampMs": local_ms(1, 11), "usage": {"input_tokens": 900, "cached_input_tokens": 100, "output_tokens": 80, "reasoning_output_tokens": 8}}
                ]
            }
        });
        let records = [
            (B, "shared", shared.clone()),
            (
                B,
                "b-null",
                serde_json::json!({
                    "createdMs": local_ms(30, 15), "updatedMs": local_ms(30, 15),
                    "cwd": "/Users/y/other", "model": "gpt-c", "tokensUsed": 50, "summary": null
                }),
            ),
            (
                C,
                "shared",
                serde_json::json!({"createdMs": local_ms(1, 9), "cwd": "/Users/z/dup", "model": "gpt-z", "tokensUsed": 9999}),
            ),
            (
                C,
                "lr",
                serde_json::json!({"createdMs": local_ms(1, 9), "cwd": "/Users/z/dup", "model": "gpt-z", "tokensUsed": 8888}),
            ),
            (
                C,
                "c1",
                serde_json::json!({
                    "createdMs": local_ms(1, 10), "updatedMs": local_ms(1, 11),
                    "cwd": "/home/z/proj", "model": "gpt-a", "tokensUsed": 0,
                    "summary": {
                        "timestampMs": local_ms(1, 10), "cwd": "/home/z/proj", "model": "gpt-a",
                        "userMessages": 1, "toolCalls": 4,
                        "tokenUsage": {"input_tokens": 60, "output_tokens": 6}
                    }
                }),
            ),
        ];
        for id in [B, C] {
            let db = rollup_db::open_sqlite_file(&hosts.join(format!("{id}.db"))).unwrap();
            db.execute_batch(HOST_DB).unwrap();
            for (host, thread, record) in &records {
                if *host == id {
                    db.execute(
                        "INSERT INTO codex_threads VALUES (?, ?, 0, 0, 0, 0)",
                        rusqlite::params![thread, record.to_string()],
                    )
                    .unwrap();
                }
            }
        }

        let Merged {
            hosts,
            local_codex_as_loaded,
            ..
        } = merge_hosts(&Ctx::without_plugin_root(), A).unwrap();
        let pick = |ids: &[&str]| -> Vec<&HostUsage> {
            hosts
                .iter()
                .filter(|h| ids.contains(&h.id.as_str()))
                .collect()
        };
        let all = selected_codex(&pick(&[A, B, C]), local_codex_as_loaded);
        let remote = selected_codex(&pick(&[B, C]), empty_codex());
        assert_eq!(
            render(&all, &home_str, &stamps),
            r#"{"modelUsage":{"codex:gpt-a":{"inputTokens":1660,"outputTokens":386,"cacheReadInputTokens":300,"cacheCreationInputTokens":0,"reasoningOutputTokens":58},"codex:gpt-b":{"inputTokens":700,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0},"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}},"dailyModelUsage":{"2026-10-01":{"codex:gpt-a":{"inputTokens":1660,"outputTokens":386,"cacheReadInputTokens":300,"cacheCreationInputTokens":0,"reasoningOutputTokens":58}},"2026-09-30":{"codex:gpt-b":{"inputTokens":700,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0},"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}}},"hourlyUsage":{"D1H9":{"timestampMs":D1H9,"usageByModel":{"codex:gpt-a":{"inputTokens":800,"outputTokens":300,"cacheReadInputTokens":200,"cacheCreationInputTokens":0,"reasoningOutputTokens":50}}},"D0H8":{"timestampMs":D0H8,"usageByModel":{"codex:gpt-b":{"inputTokens":700,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}}},"D0H15":{"timestampMs":D0H15,"usageByModel":{"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}}},"D1H10":{"timestampMs":D1H10,"usageByModel":{"codex:gpt-a":{"inputTokens":350,"outputTokens":30,"cacheReadInputTokens":50,"cacheCreationInputTokens":0,"reasoningOutputTokens":3}}},"D1H11":{"timestampMs":D1H11,"usageByModel":{"codex:gpt-a":{"inputTokens":510,"outputTokens":56,"cacheReadInputTokens":50,"cacheCreationInputTokens":0,"reasoningOutputTokens":5}}}},"projectTokens":{"~/proj":2404,"~/solo":700,"~/other":50},"projectModelUsage":{"~/proj":{"codex:gpt-a":{"inputTokens":1660,"outputTokens":386,"cacheReadInputTokens":300,"cacheCreationInputTokens":0,"reasoningOutputTokens":58}},"~/solo":{"codex:gpt-b":{"inputTokens":700,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}},"~/other":{"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}}},"projectActivity":{"~/proj":{"threadCount":3,"interactionCount":5,"toolCallCount":7,"firstSeen":D1H9,"lastSeen":D1H11,"path":"~/proj"},"~/other":{"threadCount":1,"interactionCount":1,"toolCallCount":0,"firstSeen":D0H15,"lastSeen":D0H15,"path":"~/other"}},"dailyActivity":{"2026-10-01":{"threadCount":3,"interactionCount":5,"toolCallCount":7},"2026-09-30":{"threadCount":1,"interactionCount":1,"toolCallCount":0}},"dailyHourCounts":{"2026-10-01":[0,0,0,0,0,0,0,0,0,1,4,0,0,0,0,0,0,0,0,0,0,0,0,0],"2026-09-30":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0]},"totals":[4,6,7],"ledger":[{"id":"codex:lt","provider":"codex","timestampMs":D1H9,"date":"2026-10-01","projectPath":"~H/proj","projectName":"proj","model":"codex:gpt-a","interactions":1,"toolCalls":1,"tokens":1350,"costBasis":"usage","usageByModel":{"codex:gpt-a":{"inputTokens":800,"outputTokens":300,"cacheReadInputTokens":200,"cacheCreationInputTokens":0,"reasoningOutputTokens":50}}},{"id":"codex:lr","provider":"codex","timestampMs":D0H8,"date":"2026-09-30","projectPath":"~H/solo","projectName":"solo","model":"codex:gpt-b","interactions":1,"toolCalls":0,"tokens":700,"costBasis":"thread_tokens","usageByModel":{"codex:gpt-b":{"inputTokens":700,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}}}],"counts":[1,1]}"#
        );
        assert_eq!(matrix_cells(&all), vec![(3, 15, 1), (4, 9, 1), (4, 10, 4)]);
        assert_eq!(
            render(&remote, &home_str, &stamps),
            r#"{"modelUsage":{"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0},"codex:gpt-a":{"inputTokens":860,"outputTokens":86,"cacheReadInputTokens":100,"cacheCreationInputTokens":0,"reasoningOutputTokens":8}},"dailyModelUsage":{"2026-09-30":{"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}},"2026-10-01":{"codex:gpt-a":{"inputTokens":860,"outputTokens":86,"cacheReadInputTokens":100,"cacheCreationInputTokens":0,"reasoningOutputTokens":8}}},"hourlyUsage":{"D0H15":{"timestampMs":D0H15,"usageByModel":{"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}}},"D1H10":{"timestampMs":D1H10,"usageByModel":{"codex:gpt-a":{"inputTokens":350,"outputTokens":30,"cacheReadInputTokens":50,"cacheCreationInputTokens":0,"reasoningOutputTokens":3}}},"D1H11":{"timestampMs":D1H11,"usageByModel":{"codex:gpt-a":{"inputTokens":510,"outputTokens":56,"cacheReadInputTokens":50,"cacheCreationInputTokens":0,"reasoningOutputTokens":5}}}},"projectTokens":{"~/other":50,"~/proj":1054},"projectModelUsage":{"~/other":{"codex:gpt-c":{"inputTokens":50,"outputTokens":0,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"reasoningOutputTokens":0}},"~/proj":{"codex:gpt-a":{"inputTokens":860,"outputTokens":86,"cacheReadInputTokens":100,"cacheCreationInputTokens":0,"reasoningOutputTokens":8}}},"projectActivity":{"~/other":{"threadCount":1,"interactionCount":1,"toolCallCount":0,"firstSeen":D0H15,"lastSeen":D0H15,"path":"~/other"},"~/proj":{"threadCount":2,"interactionCount":4,"toolCallCount":6,"firstSeen":D1H10,"lastSeen":D1H11,"path":"~/proj"}},"dailyActivity":{"2026-09-30":{"threadCount":1,"interactionCount":1,"toolCallCount":0},"2026-10-01":{"threadCount":2,"interactionCount":4,"toolCallCount":6}},"dailyHourCounts":{"2026-09-30":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0],"2026-10-01":[0,0,0,0,0,0,0,0,0,0,4,0,0,0,0,0,0,0,0,0,0,0,0,0]},"totals":[3,5,6],"ledger":[],"counts":[0,0]}"#
        );
        assert_eq!(matrix_cells(&remote), vec![(3, 15, 1), (4, 10, 4)]);
    }

    #[test]
    fn a_codex_thread_two_hosts_export_counts_once_for_the_smaller_id() {
        let env = TestEnv::new();
        let hosts = env.dir.path().join(".local/share/q-lab/token-atlas/hosts");
        std::fs::create_dir_all(&hosts).unwrap();
        let record = r#"{"createdMs":1790000000000,"updatedMs":1790000000000,"cwd":"/Users/x/proj","model":"gpt-5","tokensUsed":42,"summary":null}"#;
        for id in [C, B] {
            let db = rollup_db::open_sqlite_file(&hosts.join(format!("{id}.db"))).unwrap();
            db.execute_batch(HOST_DB).unwrap();
            db.execute(
                "INSERT INTO codex_threads VALUES ('t1', ?, 0, 0, 0, 0)",
                [record],
            )
            .unwrap();
        }
        let merged = merge_hosts(&Ctx::without_plugin_root(), A).unwrap();
        let threads: Vec<(&str, usize)> = merged
            .hosts
            .iter()
            .map(|h| (h.id.as_str(), h.codex.total_threads))
            .collect();
        assert_eq!(threads, [(A, 0), (B, 1), (C, 0)]);
        assert!(
            merged.hosts[1]
                .codex
                .usage
                .project_tokens
                .contains_key("~/proj")
        );
    }
}

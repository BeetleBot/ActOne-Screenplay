use crate::actone::extract;
mod helper;
pub mod interface;
mod package;
mod runtime;
pub use helper::plugin_helper;
#[cfg(test)]
mod tests;

use package::{EXTRACT, Manifest, Package};
use runtime::{Call, LogEntry, PluginStore, PluginUiState, Stop};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs::{self, File},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, atomic::Ordering, mpsc},
    thread,
    time::{Duration, Instant},
};
use tauri::{Emitter, State, ipc::Channel};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const CANCEL: &str = "Cancelled";
const STALE: &str = "The project changed. Run the command again.";
type HostResult<T> = Result<T, String>;
type Grants = BTreeMap<String, String>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    id: String,
    manifest: Option<Manifest>,
    enabled: bool,
    status: &'static str,
    error: Option<String>,
    source: &'static str,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum SourceKind {
    Official,
    Local,
}

impl SourceKind {
    fn label(self) -> &'static str {
        match self {
            Self::Official => "Official · Bundled",
            Self::Local => "Local · Author",
        }
    }

    fn prefix(self) -> &'static str {
        match self {
            Self::Official => "official",
            Self::Local => "local",
        }
    }
}

struct Entry {
    package: Package,
    kind: SourceKind,
    local_dir: Option<PathBuf>,
    store: Arc<Mutex<PluginStore>>,
    enabled: bool,
    error: Option<String>,
    faults: u8,
}
fn grant(kind: SourceKind, package: &Package) -> String {
    format!(
        "{}:{}:{}:{}",
        kind.prefix(),
        package.manifest.id,
        package.manifest.version,
        package.digest
    )
}

impl Entry {
    fn check(&self, version: &Version) -> HostResult<()> {
        self.package.manifest.compatible(version)?;
        if !self.enabled {
            return Err("Plugin access denied".into());
        }
        if let Some(error) = &self.error {
            return Err(error.clone());
        }
        Ok(())
    }
}

#[derive(Clone, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Target {
    project_id: String,
    script_id: Option<String>,
    generation: u32,
    revision: Option<u32>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Invocation {
    #[serde(default)]
    input: Option<serde_json::Value>,
    request_id: String,
    command: String,
    target: Target,
}
#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Event {
    Extracted {
        files: usize,
        folder: String,
        token: String,
    },
    Prepare {
        sequence: u32,
        operation: &'static str,
    },
    Copying {
        bytes: u64,
        total: u64,
    },
}
#[derive(PartialEq, Debug)]
enum Phase {
    Starting,
    Preparing,
    Picking,
    Copying,
}
struct Job {
    instance: u64,
    plugin: String,
    target: Target,
    stop: Stop,
    phase: Phase,
    sequence: u32,
    answer: Option<mpsc::SyncSender<PathBuf>>,
}
impl Job {
    fn check(&self, instance: u64, target: &Target) -> HostResult<()> {
        if self.stop.load(Ordering::Acquire) {
            return Err(CANCEL.into());
        }
        if self.instance != instance || &self.target != target {
            return Err(STALE.into());
        }
        Ok(())
    }
    fn authorize(
        &self,
        instance: u64,
        target: &Target,
        operation: &str,
        entry: &Entry,
        version: &Version,
    ) -> HostResult<()> {
        self.check(instance, target)?;
        entry.check(version)?;
        if self.phase != Phase::Starting
            || entry.package.manifest.id != self.plugin
            || operation != EXTRACT
            || !entry
                .package
                .manifest
                .permissions
                .iter()
                .any(|p| p == operation)
        {
            return Err("Permission denied for this plugin operation.".into());
        }
        Ok(())
    }
}

pub struct Host {
    app: Version,
    path: PathBuf,
    safe: bool,
    grants: Grants,
    entries: BTreeMap<String, Entry>,
    official_ids: HashSet<String>,
    errors: Vec<String>,
    local_errors: Vec<(String, String)>,
    replies: interface::Replies,
    jobs: HashMap<String, Job>,
    outputs: BTreeMap<(u64, u32), (String, PathBuf)>,
    activation: u64,
    sequence: u64,
    revision: u32,
    body_sequence: u64,
    active_script_id: Option<String>,
    active_snapshot: Arc<Mutex<Option<String>>>,
    ui_state: Arc<Mutex<PluginUiState>>,
    residents: HashMap<String, Resident>,
    next: u64,
}
pub type Plugins = Arc<Mutex<Host>>;

impl Host {
    fn base_dir(&self) -> PathBuf {
        self.path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("plugins")
    }

    fn local_dir(&self) -> PathBuf {
        self.base_dir().join("local")
    }

    fn data_dir(&self, id: &str) -> PathBuf {
        self.base_dir().join("data").join(id)
    }

    pub fn new(app: Version, path: PathBuf, safe: bool) -> Self {
        let grants: Grants = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let mut entries = BTreeMap::new();
        let mut official_ids = HashSet::new();
        let mut errors = vec![];
        let base_data = path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("plugins")
            .join("data");
        for item in package::discover(package::OFFICIAL.iter().map(|files| package::parse(files))) {
            match item {
                Err(e) => errors.push(e),
                Ok(package) => {
                    let m = &package.manifest;
                    official_ids.insert(m.id.clone());
                    let enabled = grants.get(&m.id) == Some(&grant(SourceKind::Official, &package));
                    let store = Arc::new(Mutex::new(PluginStore::new(Some(base_data.join(&m.id)))));
                    entries.insert(
                        m.id.clone(),
                        Entry {
                            package,
                            kind: SourceKind::Official,
                            local_dir: None,
                            store,
                            enabled,
                            error: None,
                            faults: 0,
                        },
                    );
                }
            }
        }
        let mut host = Self {
            app,
            path,
            safe,
            grants,
            entries,
            official_ids,
            errors,
            local_errors: vec![],
            replies: HashMap::new(),
            jobs: HashMap::new(),
            outputs: BTreeMap::new(),
            activation: 0,
            sequence: 0,
            revision: 0,
            body_sequence: 0,
            active_script_id: None,
            active_snapshot: Arc::new(Mutex::new(None)),
            ui_state: Arc::new(Mutex::new(PluginUiState::default())),
            residents: HashMap::new(),
            next: 0,
        };
        host.scan_local(None);
        host
    }

    fn scan_local(&mut self, only_id: Option<&str>) {
        let local_root = self.local_dir();
        let Ok(read_dir) = fs::read_dir(&local_root) else {
            return;
        };
        let mut dirs: Vec<PathBuf> = read_dir
            .filter_map(|e| e.ok().map(|d| d.path()))
            .filter(|p| {
                p.is_dir()
                    || p.extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.eq_ignore_ascii_case("actplugin"))
                        .unwrap_or(false)
            })
            .collect();
        dirs.sort();

        if only_id.is_none() {
            self.local_errors.clear();
            let removed: Vec<String> = self
                .entries
                .iter()
                .filter(|(_, e)| e.kind == SourceKind::Local)
                .filter(|(_, e)| e.local_dir.as_ref().map(|d| !d.exists()).unwrap_or(true))
                .map(|(id, _)| id.clone())
                .collect();
            for id in removed {
                self.stop_jobs_for(&id);
                self.entries.remove(&id);
            }
        }

        for dir in dirs {
            let folder_name = dir
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("unknown")
                .to_string();
            if let Some(target_id) = only_id {
                let matches_existing = self
                    .entries
                    .get(target_id)
                    .and_then(|e| e.local_dir.as_ref())
                    .map(|d| d == &dir)
                    .unwrap_or(false);
                if folder_name != target_id && !matches_existing {
                    continue;
                }
            }

            let parsed = package::inventory(&dir).map(|i| i.package);
            let parsed = parsed.and_then(|pkg| {
                if self
                    .entries
                    .iter()
                    .any(|(id, e)| e.local_dir.as_ref() == Some(&dir) && id != &pkg.manifest.id)
                {
                    return Err(
                        "Changing an installed plugin ID requires a new installation.".into(),
                    );
                }
                if self
                    .entries
                    .get(&pkg.manifest.id)
                    .and_then(|e| e.local_dir.as_ref())
                    .is_some_and(|old| old != &dir)
                {
                    return Err(format!("Duplicate plugin ID {}", pkg.manifest.id));
                }
                Ok(pkg)
            });
            match parsed {
                Err(err) => {
                    if let Some((existing_id, _)) = self
                        .entries
                        .iter()
                        .find(|(_, e)| e.local_dir.as_ref() == Some(&dir))
                        .map(|(id, _)| (id.clone(), ()))
                    {
                        self.stop_jobs_for(&existing_id);
                        if let Some(entry) = self.entries.get_mut(&existing_id) {
                            entry.enabled = false;
                            entry.error = Some(err);
                        }
                    } else {
                        self.local_errors.retain(|(name, _)| name != &folder_name);
                        self.local_errors.push((folder_name, err));
                    }
                }
                Ok(package) => {
                    let id = package.manifest.id.clone();
                    if self.official_ids.contains(&id) {
                        self.local_errors.retain(|(name, _)| name != &folder_name);
                        self.local_errors.push((
                            folder_name,
                            format!("Local plugin cannot shadow official id {id}"),
                        ));
                        continue;
                    }
                    self.local_errors.retain(|(name, _)| name != &folder_name);
                    let expected_grant = grant(SourceKind::Local, &package);
                    let enabled = self.grants.get(&id) == Some(&expected_grant);
                    let changed = self
                        .entries
                        .get(&id)
                        .map(|e| e.package.digest != package.digest)
                        .unwrap_or(true);
                    if changed {
                        self.stop_jobs_for(&id);
                    }
                    let store = self
                        .entries
                        .get(&id)
                        .map(|e| e.store.clone())
                        .unwrap_or_else(|| {
                            Arc::new(Mutex::new(PluginStore::new(Some(self.data_dir(&id)))))
                        });
                    self.entries.insert(
                        id,
                        Entry {
                            package,
                            kind: SourceKind::Local,
                            local_dir: Some(dir),
                            store,
                            enabled,
                            error: None,
                            faults: 0,
                        },
                    );
                }
            }
        }
    }

    fn stop_jobs_for(&mut self, id: &str) {
        self.residents.remove(id);
        for job in self.jobs.values().filter(|j| j.plugin == id) {
            job.stop.store(true, Ordering::Release);
        }
        self.ui_state.lock().unwrap().remove_plugin(id);
        self.outputs.retain(|_, (owner, _)| owner != id);
    }

    fn list(&self) -> Vec<Listing> {
        let mut list = vec![];
        for (id, entry) in &self.entries {
            let m = &entry.package.manifest;
            let incompatible = m.compatible(&self.app).err();
            let status = if self.safe || incompatible.is_some() {
                "Suspended"
            } else if entry.error.is_some() {
                "Faulted"
            } else if !entry.enabled {
                "Disabled"
            } else if self.jobs.values().any(|j| &j.plugin == id) {
                "Running"
            } else {
                "Enabled"
            };
            let error = if self.safe {
                Some("Restart without --disable-plugins to use plugins.".into())
            } else {
                incompatible.or_else(|| entry.error.clone())
            };
            list.push(Listing {
                id: id.clone(),
                manifest: Some(m.clone()),
                enabled: entry.enabled,
                status,
                error,
                source: entry.kind.label(),
            });
        }
        for error in &self.errors {
            list.push(Listing {
                id: error.clone(),
                manifest: None,
                enabled: false,
                status: "Faulted",
                error: Some(error.clone()),
                source: "Official · Bundled",
            });
        }
        for (name, error) in &self.local_errors {
            list.push(Listing {
                id: name.clone(),
                manifest: None,
                enabled: false,
                status: "Faulted",
                error: Some(error.clone()),
                source: "Local · Author",
            });
        }
        list
    }

    fn persist_grants(path: &Path, grants: &Grants) -> HostResult<()> {
        let dir = path
            .parent()
            .ok_or("Missing plugin settings directory")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let mut tmp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
        serde_json::to_writer(&mut tmp, &grants).map_err(|e| e.to_string())?;
        tmp.persist(path).map_err(|e| e.to_string())?;
        Ok(())
    }

    fn reset_grants(&mut self) -> HostResult<()> {
        Self::persist_grants(&self.path, &Grants::new())?;
        self.grants.clear();
        self.shutdown();
        self.replies.clear();
        let mut ui = self.ui_state.lock().unwrap();
        for (id, entry) in &mut self.entries {
            entry.enabled = false;
            ui.remove_plugin(id);
        }
        Ok(())
    }

    fn toggle(&mut self, id: &str, enabled: bool) -> HostResult<()> {
        let entry = self.entries.get_mut(id).ok_or("Unknown plugin")?;
        let mut grants = self.grants.clone();
        if enabled {
            if self.safe {
                return Err("Restart without --disable-plugins".into());
            }
            entry.package.manifest.compatible(&self.app)?;
            if entry.error.is_some() {
                return Err(entry.error.clone().unwrap_or_default());
            }
            grants.insert(id.into(), grant(entry.kind, &entry.package));
        } else {
            grants.remove(id);
        }
        Self::persist_grants(&self.path, &grants)?;
        self.grants = grants;
        entry.enabled = enabled;
        entry.error = None;
        entry.faults = 0;
        if !enabled {
            self.residents.remove(id);
            for job in self.jobs.values().filter(|j| j.plugin == id) {
                job.stop.store(true, Ordering::Release)
            }
            self.outputs.retain(|_, (owner, _)| owner != id);
            if let Ok(mut ui) = self.ui_state.lock() {
                ui.remove_plugin(id);
            }
        }
        Ok(())
    }

    fn start(
        &mut self,
        request: &Invocation,
    ) -> HostResult<(
        u64,
        Stop,
        String,
        Manifest,
        String,
        Arc<Mutex<PluginStore>>,
        Arc<Mutex<Option<String>>>,
    )> {
        if self.safe {
            return Err("Plugins suspended".into());
        }
        let (id, command) = request.command.split_once(':').ok_or("Invalid command")?;
        let entry = self.entries.get(id).ok_or("Unknown plugin")?;
        entry.check(&self.app)?;
        if entry.package.manifest.scope == "script" && self.active_script_id.is_none() {
            return Err("Open a screenplay before running this command.".into());
        }
        if !entry
            .package
            .manifest
            .commands
            .iter()
            .any(|c| c.id == command)
        {
            return Err("Undeclared command".into());
        }
        let target = &request.target;
        if target.project_id.is_empty()
            || target.project_id.len() > 256
            || (if entry.package.manifest.scope == "script" {
                let key = self.active_script_id.as_ref().unwrap();
                let expected = serde_json::json!([self.activation, key]).to_string();
                target.script_id.as_ref() != Some(&expected)
                    || serde_json::from_str::<serde_json::Value>(key)
                        .ok()
                        .and_then(|v| v.get(0).cloned())
                        != Some(serde_json::json!(target.project_id))
            } else {
                target.script_id.is_some()
            })
            || target.revision.is_some()
            || request.request_id.is_empty()
            || request.request_id.len() > 96
            || target.generation == 0
        {
            return Err("Unsupported document or invalid request".into());
        }
        if self.jobs.len() >= 4
            || self.jobs.contains_key(&request.request_id)
            || self
                .jobs
                .values()
                .any(|j| j.target.project_id == target.project_id)
        {
            return Err(
                "A command is already running for this project or the job limit was reached."
                    .into(),
            );
        }
        self.next += 1;
        let stop = Stop::default();
        self.jobs.insert(
            request.request_id.clone(),
            Job {
                instance: self.next,
                plugin: id.into(),
                target: target.clone(),
                stop: stop.clone(),
                phase: Phase::Starting,
                sequence: 0,
                answer: None,
            },
        );
        Ok((
            self.next,
            stop,
            entry.package.source.clone(),
            entry.package.manifest.clone(),
            command.into(),
            entry.store.clone(),
            Arc::new(Mutex::new(self.active_snapshot.lock().unwrap().clone())),
        ))
    }
    pub fn shutdown(&mut self) {
        self.residents.clear();
        for job in self.jobs.values() {
            job.stop.store(true, Ordering::Release)
        }
        self.outputs.clear();
    }
}

#[tauri::command]
pub fn plugin_reset_grants(window: tauri::WebviewWindow, state: State<'_, Plugins>) -> HostResult<()> {
    if window.label() != "plugins" {
        return Err(STALE.into());
    }
    state.lock().unwrap().reset_grants()?;
    window.emit("plugins-changed", ()).map_err(|e| e.to_string())?;
    let _ = window.emit("plugin-ui-changed", ());
    Ok(())
}

#[tauri::command]
pub fn plugin_list(state: State<'_, Plugins>) -> Vec<Listing> {
    state.lock().unwrap().list()
}

#[tauri::command]
pub fn plugin_enable(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    id: String,
    enabled: bool,
) -> HostResult<()> {
    let mut host = state.lock().unwrap();
    host.toggle(&id, enabled)?;
    drop(host);
    app.emit("plugins-changed", ()).map_err(|e| e.to_string())?;
    let _ = app.emit("plugin-ui-changed", ());
    if enabled {
        dispatch_event_async(app, state.inner().clone(), "scriptChange".into());
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_cancel(state: State<'_, Plugins>, request_id: String, switched: bool) {
    if let Some(job) = state.lock().unwrap().jobs.get(&request_id)
        && (!switched || job.phase != Phase::Copying)
    {
        job.stop.store(true, Ordering::Release);
    }
}

#[tauri::command]
pub fn plugin_saved(
    state: State<'_, Plugins>,
    request_id: String,
    target: Target,
    sequence: u32,
    path: PathBuf,
) -> HostResult<()> {
    let mut host = state.lock().unwrap();
    let job = host.jobs.get_mut(&request_id).ok_or(STALE)?;
    job.check(job.instance, &target)?;
    if sequence != job.sequence || job.phase != Phase::Preparing {
        return Err(STALE.into());
    }
    if !path.is_absolute()
        || path.as_os_str().len() > 32768
        || !path.extension().is_some_and(|ext| {
            ext.eq_ignore_ascii_case("actone") || ext.eq_ignore_ascii_case("zip")
        })
    {
        return Err("Choose a saved ActOne project.".into());
    }
    job.answer
        .take()
        .ok_or(STALE)?
        .try_send(path)
        .map_err(|_| STALE.to_string())
}

#[tauri::command]
pub async fn plugin_open(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    request_id: String,
) -> HostResult<()> {
    let (instance, sequence) = request_id.split_once('-').ok_or(STALE)?;
    let token = (
        instance.parse().map_err(|_| STALE)?,
        sequence.parse().map_err(|_| STALE)?,
    );
    let (_, path) = state.lock().unwrap().outputs.remove(&token).ok_or(STALE)?;
    app.opener()
        .open_path(path.to_string_lossy().into_owned(), None::<String>)
        .map_err(|e| e.to_string())
}

fn pick_folder(stem: &str, stop: &Stop) -> HostResult<PathBuf> {
    let dialog =
        rfd::AsyncFileDialog::new().set_title(format!("Choose a parent folder for {stem}"));
    tauri::async_runtime::block_on(async {
        let picker = dialog.pick_folder();
        tokio::pin!(picker);
        loop {
            if stop.load(Ordering::Acquire) {
                return Err(CANCEL.to_owned());
            }
            tokio::select! {
                picked=&mut picker=>return picked.map(|f|f.path().to_owned()).ok_or(CANCEL.into()),
                _=tokio::time::sleep(Duration::from_millis(50))=>{}
            }
        }
    })
}

fn dispatch(
    host: &Plugins,
    request: &Invocation,
    instance: u64,
    stop: &Stop,
    call: &Call,
    events: &Channel<Event>,
    pick: impl FnOnce(&str, &Stop) -> HostResult<PathBuf>,
) -> HostResult<(PathBuf, usize)> {
    let key = &request.request_id;
    let (tx, rx) = mpsc::sync_channel(1);
    let sequence = {
        let mut h = host.lock().unwrap();
        let job = h.jobs.get(key).ok_or(STALE)?;
        job.authorize(
            instance,
            &request.target,
            call.operation,
            &h.entries[&job.plugin],
            &h.app,
        )?;
        let job = h.jobs.get_mut(key).unwrap();
        job.sequence += 1;
        let sequence = job.sequence;
        job.phase = Phase::Preparing;
        job.answer = Some(tx);
        sequence
    };
    events
        .send(Event::Prepare {
            sequence,
            operation: call.operation,
        })
        .map_err(|_| STALE.to_owned())?;
    let check = || {
        if stop.load(Ordering::Acquire) {
            Err(std::io::Error::other(CANCEL))
        } else {
            Ok(())
        }
    };
    let path = loop {
        check().map_err(|e| e.to_string())?;
        match rx.recv_timeout(Duration::from_millis(50)) {
            Ok(path) => break path,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            _ => return Err(STALE.into()),
        }
    };
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or("Invalid project name")?;
    let stem = if path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"))
        && stem.to_ascii_lowercase().ends_with(".actone")
    {
        &stem[..stem.len() - 7]
    } else {
        stem
    };
    if !fs::metadata(&path).is_ok_and(|m| m.is_file()) {
        return Err(format!(
            "The saved file {stem} is unavailable. Save the project and try again."
        ));
    }
    let file = File::open(&path).map_err(|e| format!("Could not open {stem}: {e}"))?;
    if !file.metadata().is_ok_and(|m| m.is_file()) {
        return Err("Expected a regular project file.".into());
    }
    let advance = |phase| {
        let mut h = host.lock().unwrap();
        let job = h.jobs.get_mut(key).ok_or(STALE)?;
        job.check(instance, &request.target)?;
        job.phase = phase;
        Ok::<_, String>(())
    };
    advance(Phase::Picking)?;
    let folder = pick(stem, stop)?;
    advance(Phase::Copying)?;
    let mut last = Instant::now();
    events
        .send(Event::Copying { bytes: 0, total: 0 })
        .map_err(|_| STALE.to_owned())?;
    extract::extract(file, &folder, stem, check, |bytes, total| {
        if last.elapsed() >= Duration::from_millis(100) {
            last = Instant::now();
            if events.send(Event::Copying { bytes, total }).is_err() {
                stop.store(true, Ordering::Release)
            }
        }
    })
    .map_err(|e| e.to_string())
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum CommandError {
    Cancelled,
    Stale(String),
    Denied(String),
    Runtime(String),
    Native(String),
}

impl From<String> for CommandError {
    fn from(message: String) -> Self {
        match message.as_str() {
            CANCEL => Self::Cancelled,
            STALE => Self::Stale(message),
            _ => Self::Native(message),
        }
    }
}

fn serve_calls(
    host: &Plugins,
    request: &Invocation,
    instance: u64,
    stop: &Stop,
    calls: mpsc::Receiver<Call>,
    events: &Channel<Event>,
    pick: impl Fn(&str, &Stop) -> HostResult<PathBuf>,
) -> HostResult<()> {
    for call in calls {
        let result = match call.operation {
            EXTRACT => dispatch(host, request, instance, stop, &call, events, &pick),
            _ => Err("Unsupported operation".into()),
        };
        let _ = call.reply.try_send(result.is_ok());
        let (path, files) = result?;
        let folder = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let token = {
            let mut h = host.lock().unwrap();
            let job = h.jobs.get_mut(&request.request_id).ok_or(STALE)?;
            job.check(instance, &request.target)?;
            job.phase = Phase::Starting;
            let sequence = job.sequence;
            let owner = job.plugin.clone();
            if h.outputs.len() >= 64 {
                h.outputs.pop_first();
            }
            h.outputs.insert((instance, sequence), (owner, path));
            format!("{instance}-{sequence}")
        };
        events
            .send(Event::Extracted {
                files,
                folder,
                token,
            })
            .map_err(|_| STALE.to_owned())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn plugin_run(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    request: Invocation,
    events: Channel<Event>,
) -> Result<(), CommandError> {
    let host = state.inner().clone();
    let (instance, stop, source, manifest, command, store, snapshot) = host
        .lock()
        .unwrap()
        .start(&request)
        .map_err(CommandError::Denied)?;
    let ui_state = host.lock().unwrap().ui_state.clone();
    let key = request.request_id.clone();
    let _ = app.emit("plugins-changed", ());
    let cancel = stop.clone();
    let worker_host = host.clone();
    let input = request.input.clone().unwrap_or_default().to_string();
    if input.len() > 32768 {
        host.lock().unwrap().jobs.remove(&key);
        return Err(CommandError::Denied("Message too large".into()));
    }
    let handler = interface::handler(app.clone(), host.clone(), manifest.id.clone(), false);
    let execute = move || {
        let (tx, rx) = mpsc::sync_channel(1);
        let worker_stop = stop.clone();
        let worker = thread::Builder::new()
            .name("plugin-js".into())
            .stack_size(4 * 1024 * 1024)
            .spawn(move || {
                let snapshot = snapshot.lock().unwrap().clone();
                helper::Worker::launch(&source, &manifest, false)?
                    .with_ui(handler)
                    .with_input(input)
                    .invoke(
                        &command,
                        &manifest,
                        worker_stop,
                        Some(tx),
                        store,
                        snapshot,
                        ui_state,
                    )
            })
            .map_err(|e| e.to_string())?;
        let native = serve_calls(
            &worker_host,
            &request,
            instance,
            &stop,
            rx,
            &events,
            pick_folder,
        );
        let js = worker
            .join()
            .map_err(|_| "Plugin worker failed".to_string())?;
        native?;
        js.map_err(CommandError::Runtime)
    };
    let result = tauri::async_runtime::spawn_blocking(execute)
        .await
        .map_err(|e| CommandError::Native(e.to_string()))
        .and_then(|r| r);
    let mut h = host.lock().unwrap();
    let job = h.jobs.remove(&key).ok_or_else(|| STALE.to_owned())?;
    let result = if cancel.load(Ordering::Acquire) && result.is_err() {
        Err(CommandError::Cancelled)
    } else {
        result
    };
    if let Err(CommandError::Runtime(e)) = &result
        && !cancel.load(Ordering::Acquire)
    {
        let entry = h.entries.get_mut(&job.plugin).unwrap();
        entry.faults += 1;
        if entry.faults >= 3 {
            entry.error = Some(e.clone());
            h.stop_jobs_for(&job.plugin);
        }
    }
    drop(h);
    let _ = app.emit("plugins-changed", ());
    let _ = app.emit("plugin-ui-changed", ());
    result
}

impl Host {
    #[cfg(test)]
    fn install_from_path(&mut self, source_path: &Path) -> HostResult<String> {
        self.install_inventory(source_path, package::inventory(source_path)?)
    }

    fn install_inventory(
        &mut self,
        source_path: &Path,
        inventory: package::Inventory,
    ) -> HostResult<String> {
        let package::Inventory {
            package: pkg,
            files,
        } = inventory;
        let id = pkg.manifest.id.clone();
        if self.official_ids.contains(&id) {
            return Err(format!("Local plugin cannot shadow official id {id}"));
        }
        let local_root = self.local_dir();
        fs::create_dir_all(&local_root).map_err(|e| e.to_string())?;
        let dest = local_root.join(&id);
        pkg.manifest.compatible(&self.app)?;
        if self
            .entries
            .get(&id)
            .and_then(|e| e.local_dir.as_ref())
            .is_some_and(|existing| existing != &dest)
        {
            return Err("This ID already belongs to a manually installed package.".into());
        }
        let source = source_path.canonicalize().map_err(|e| e.to_string())?;
        let root = local_root.canonicalize().map_err(|e| e.to_string())?;
        if root.starts_with(&source) || source.starts_with(&root) {
            return Err("Select a plugin outside the installed plugins folder. Use Reload for installed plugins.".into());
        }
        let staging = tempfile::tempdir_in(&local_root).map_err(|e| e.to_string())?;
        for (name, data) in files {
            let file = staging.path().join(name);
            fs::create_dir_all(file.parent().ok_or("Invalid plugin path")?)
                .map_err(|e| e.to_string())?;
            fs::write(file, data).map_err(|e| e.to_string())?;
        }
        if package::parse_dir(staging.path())?.digest != pkg.digest {
            return Err("Package changed during import".into());
        }
        let backup = tempfile::tempdir_in(&local_root).map_err(|e| e.to_string())?;
        let previous = backup.path().join("previous");
        if dest.exists() {
            if !self
                .entries
                .get(&id)
                .is_some_and(|e| e.local_dir.as_ref() == Some(&dest))
            {
                return Err("The destination already exists. Check the plugins folder.".into());
            }
            fs::rename(&dest, &previous).map_err(|e| e.to_string())?;
        }
        if let Err(error) = fs::rename(staging.path(), &dest) {
            if previous.exists() && fs::rename(&previous, &dest).is_err() {
                return Err(format!(
                    "Restore the previous plugin from {}",
                    backup.keep().display()
                ));
            }
            return Err(error.to_string());
        }
        self.scan_local(Some(&id));
        Ok(id)
    }

    fn remove_local(&mut self, id: &str) -> HostResult<()> {
        if self.official_ids.contains(id) {
            return Err("Official bundled plugins cannot be removed".into());
        }
        let entry = self.entries.get(id).ok_or("Unknown local plugin")?;
        let dir = entry
            .local_dir
            .clone()
            .ok_or("Expected an installed local plugin")?;
        if entry.kind != SourceKind::Local
            || dir.parent() != Some(self.local_dir().as_path())
            || !package::identifier(id)
        {
            return Err("Invalid plugin location".into());
        }
        self.stop_jobs_for(id);
        if dir.is_dir() {
            fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
        } else if dir.exists() {
            fs::remove_file(&dir).map_err(|e| e.to_string())?;
        }
        self.entries.remove(id);
        self.local_errors.retain(|(name, _)| name != id);
        let data = self.data_dir(id);
        if data.exists() {
            fs::remove_dir_all(data).map_err(|e| e.to_string())?;
        }
        if self.grants.remove(id).is_some() {
            if let Some(dir) = self.path.parent() {
                let _ = fs::create_dir_all(dir);
                if let Ok(mut tmp) = tempfile::NamedTempFile::new_in(dir) {
                    if serde_json::to_writer(&mut tmp, &self.grants).is_ok() {
                        let _ = tmp.persist(&self.path);
                    }
                }
            }
        }
        Ok(())
    }
}

#[tauri::command]
pub fn plugin_open_folder(app: tauri::AppHandle, state: State<'_, Plugins>) -> HostResult<()> {
    let dir = state.lock().unwrap().local_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportKind {
    #[default]
    File,
    Folder,
}

#[tauri::command]
pub async fn plugin_install_local(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    kind: Option<ImportKind>,
) -> HostResult<Option<String>> {
    let host = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let picker = app.dialog().file();
        let picked = match kind.unwrap_or_default() {
            ImportKind::File => picker
                .set_title("Import Plugin File")
                .add_filter("ActOne Plugin", &["actPlugin", "actplugin"])
                .blocking_pick_file(),
            #[cfg(desktop)]
            ImportKind::Folder => picker
                .set_title("Import Plugin Folder")
                .blocking_pick_folder(),
            #[cfg(not(desktop))]
            ImportKind::Folder => {
                return Err("Plugin folder import requires the desktop app.".to_owned());
            }
        };
        let Some(path) = picked else { return Ok(None) };
        let path = path.into_path().map_err(|e| e.to_string())?;
        // Keep potentially slow source reads outside the host lock.
        let inventory = package::inventory(&path)?;
        let id = host.lock().unwrap().install_inventory(&path, inventory)?;
        let _ = app.emit("plugins-changed", ());
        let _ = app.emit("plugin-ui-changed", ());
        Ok(Some(id))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn plugin_reload(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    id: Option<String>,
) -> HostResult<()> {
    {
        let mut h = state.lock().unwrap();
        let ids: Vec<_> = h
            .entries
            .iter()
            .filter(|(key, e)| e.kind == SourceKind::Local && id.as_ref().is_none_or(|i| i == *key))
            .map(|(k, _)| k.clone())
            .collect();
        for key in ids {
            h.stop_jobs_for(&key);
        }
        h.scan_local(id.as_deref());
    }
    let _ = app.emit("plugin-ui-changed", ());
    dispatch_event_async(app.clone(), state.inner().clone(), "scriptChange".into());
    let _ = app.emit("plugins-changed", ());
    Ok(())
}

#[tauri::command]
pub fn plugin_remove(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    id: String,
) -> HostResult<()> {
    state.lock().unwrap().remove_local(&id)?;
    let _ = app.emit("plugins-changed", ());
    Ok(())
}

#[tauri::command]
pub fn plugin_logs(state: State<'_, Plugins>, id: String) -> Vec<LogEntry> {
    let host = state.lock().unwrap();
    host.entries
        .get(&id)
        .and_then(|e| e.store.lock().ok().map(|s| s.logs()))
        .unwrap_or_default()
}

#[tauri::command]
pub fn plugin_clear_logs(state: State<'_, Plugins>, id: String) {
    let host = state.lock().unwrap();
    if let Some(entry) = host.entries.get(&id) {
        if let Ok(mut store) = entry.store.lock() {
            store.clear_logs();
        }
    }
}

#[derive(Default)]
struct Resident {
    stop: Stop,
    pending: Arc<Mutex<Vec<String>>>,
    notify: Option<mpsc::SyncSender<()>>,
}
impl Drop for Resident {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
    }
}

fn dispatch_event_async(app: tauri::AppHandle, host: Plugins, event: String) {
    let mut h = host.lock().unwrap();
    queue_event(&mut h, app, host.clone(), event);
}
fn queue_event<R: tauri::Runtime>(
    h: &mut Host,
    app: tauri::AppHandle<R>,
    host: Plugins,
    event: String,
) {
    if h.safe || h.active_script_id.is_none() {
        return;
    }
    let ids: Vec<_> = h
        .entries
        .iter()
        .filter(|(_, e)| e.check(&h.app).is_ok() && e.package.manifest.scope == "script")
        .map(|(id, _)| id.clone())
        .collect();
    for id in ids {
        if let Some(worker) = h.residents.get(&id) {
            let mut pending = worker.pending.lock().unwrap();
            if !pending.contains(&event) {
                pending.push(event.clone());
                if let Some(tx) = &worker.notify {
                    let _ = tx.try_send(());
                }
            }
            continue;
        }
        if h.residents.len() >= 16 {
            continue;
        }
        let entry = &h.entries[&id];
        let manifest = entry.package.manifest.clone();
        let source = entry.package.source.clone();
        let store = entry.store.clone();
        let (notify, wake) = mpsc::sync_channel(1);
        notify.try_send(()).unwrap();
        let mut worker = Resident::default();
        worker.notify = Some(notify);
        let stop = worker.stop.clone();
        let pending = worker.pending.clone();
        pending.lock().unwrap().push("activate".into());
        pending.lock().unwrap().push(event.clone());
        h.residents.insert(id.clone(), worker);
        let shared = host.clone();
        let app = app.clone();
        thread::spawn(move || {
            let run = || -> HostResult<()> {
                let mut child = helper::Worker::launch(&source, &manifest, true)?.with_ui(
                    interface::handler(app.clone(), shared.clone(), id.clone(), true),
                );
                while wake.recv().is_ok() && !stop.load(Ordering::Acquire) {
                    thread::sleep(Duration::from_millis(60));
                    let events = std::mem::take(&mut *pending.lock().unwrap());
                    if !events.is_empty() {
                        let name = events.join(",");
                        if stop.load(Ordering::Acquire) {
                            break;
                        }
                        let (snapshot, ui) = {
                            let h = shared.lock().unwrap();
                            if stop.load(Ordering::Acquire) {
                                break;
                            }
                            (
                                h.active_snapshot.lock().unwrap().clone(),
                                h.ui_state.clone(),
                            )
                        };
                        let started = Instant::now();
                        child.invoke(
                            &name,
                            &manifest,
                            stop.clone(),
                            None,
                            store.clone(),
                            snapshot,
                            ui,
                        )?;
                        if started.elapsed() > Duration::from_millis(100) {
                            store.lock().unwrap().push_log(
                                "warn".into(),
                                "host".into(),
                                0,
                                format!(
                                    "Slow {name} handler: {} ms",
                                    started.elapsed().as_millis()
                                ),
                            );
                        }
                        let _ = app.emit("plugin-ui-changed", ());
                    }
                }
                // Closing code runs against disposable state after revocation.
                let _ = child.invoke(
                    "close",
                    &manifest,
                    Stop::default(),
                    None,
                    Arc::new(Mutex::new(PluginStore::new(None))),
                    None,
                    Arc::new(Mutex::new(PluginUiState::default())),
                );
                Ok(())
            };
            if let Err(error) = run() {
                let mut h = shared.lock().unwrap();
                if !stop.load(Ordering::Acquire) {
                    h.stop_jobs_for(&id);
                    if let Some(e) = h.entries.get_mut(&id) {
                        e.error = Some(error);
                    }
                    drop(h);
                    let _ = app.emit("plugins-changed", ());
                    let _ = app.emit("plugin-ui-changed", ());
                }
            }
        });
    }
}

#[tauri::command]
pub fn plugin_dispatch_event(app: tauri::AppHandle, state: State<'_, Plugins>, event: String) {
    if matches!(
        event.as_str(),
        "themeChange"
            | "save"
            | "settingsChange"
            | "windowOpen"
            | "windowClose"
            | "windowFocus"
            | "windowBlur"
            | "windowResize"
            | "panelShow"
            | "panelHide"
            | "notificationClick"
            | "contextMenuOpen"
            | "projectOpen"
            | "projectClose"
    ) {
        dispatch_event_async(app, state.inner().clone(), event);
    }
}

#[tauri::command]
pub fn plugin_ui_state(state: State<'_, Plugins>) -> PluginUiState {
    state
        .lock()
        .unwrap()
        .ui_state
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Identity {
    script_id: String,
    revision: u32,
}

impl Host {
    // Accept a full body on activation and after missed updates. Cursor-only
    // updates must extend the exact body already acknowledged by this host.
    fn publish(
        &mut self,
        activation: u64,
        sequence: u64,
        script_id: Option<String>,
        body: Option<String>,
        cursor: Option<serde_json::Value>,
    ) -> HostResult<Option<bool>> {
        if (activation, sequence) <= (self.activation, self.sequence) {
            return Ok(None);
        }
        let switched = activation != self.activation || script_id != self.active_script_id;
        if activation == self.activation && self.active_script_id.is_some() && switched {
            return Ok(None);
        }
        let mut revision = 0;
        let snapshot = if let Some(id) = &script_id {
            let cursor = cursor.ok_or("Missing cursor")?;
            revision = cursor["revision"]
                .as_u64()
                .and_then(|r| u32::try_from(r).ok())
                .ok_or("Invalid revision")?;
            let missed = sequence != self.sequence + 1;
            if !switched && revision < self.revision {
                return Ok(None);
            }
            let body = if let Some(body) = body {
                let identity: Identity = serde_json::from_str(&body).map_err(|e| e.to_string())?;
                if &identity.script_id != id || identity.revision != revision {
                    return Ok(None);
                }
                self.body_sequence = sequence;
                body
            } else {
                if switched || missed || revision != self.revision {
                    return Ok(None);
                }
                let old = self.active_snapshot.lock().unwrap();
                let Some((_, body)) = old.as_ref().and_then(|s| s.split_once('\n')) else {
                    return Ok(None);
                };
                body.to_owned()
            };
            let header = serde_json::json!({"bodySequence":self.body_sequence,"activation":activation,"sequence":sequence,"origin":"editor","resync":switched||missed||revision>self.revision.saturating_add(1),"cursor":cursor});
            Some(format!("{header}\n{body}"))
        } else {
            None
        };
        if switched {
            for job in self.jobs.values().filter(|j| {
                self.entries
                    .get(&j.plugin)
                    .is_some_and(|e| e.package.manifest.scope == "script")
            }) {
                job.stop.store(true, Ordering::Release);
            }
            self.residents.clear();
            self.active_script_id = script_id;
            self.ui_state = Arc::new(Mutex::new(PluginUiState {
                activation,
                ..Default::default()
            }));
        }
        self.activation = activation;
        self.sequence = sequence;
        self.ui_state.lock().unwrap().sequence = sequence;
        self.revision = revision;
        *self.active_snapshot.lock().unwrap() = snapshot;
        Ok(Some(switched))
    }
}

#[tauri::command]
pub fn plugin_set_script_snapshot(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    activation: u64,
    sequence: u64,
    script_id: Option<String>,
    snapshot_json: Option<String>,
    cursor: Option<serde_json::Value>,
    event: Option<String>,
) -> HostResult<bool> {
    let active = script_id.is_some();
    let mut h = state.lock().unwrap();
    let Some(switched) = h.publish(activation, sequence, script_id, snapshot_json, cursor)? else {
        return Ok(false);
    };
    if active {
        let mut events = Vec::new();
        if switched {
            events.push("scriptChange");
        }
        if let Some(names) = &event {
            events.extend(names.split(',').filter(|e| {
                matches!(
                    *e,
                    "textChange"
                        | "selectionChange"
                        | "sceneChange"
                        | "outlineChange"
                        | "save"
                        | "themeChange"
                )
            }));
        }
        for name in events {
            queue_event(&mut h, app.clone(), state.inner().clone(), name.into());
        }
    }
    drop(h);
    if switched {
        let _ = app.emit("plugin-ui-changed", ());
    }
    Ok(true)
}

use crate::actone::extract;
mod package;
mod runtime;
#[cfg(test)]
mod tests;

use package::{EXTRACT, Manifest, Package};
use runtime::{Call, Stop};
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap},
    fs::{self, File},
    path::PathBuf,
    sync::{Arc, Mutex, atomic::Ordering, mpsc},
    thread,
    time::{Duration, Instant},
};
use tauri::{Emitter, State, ipc::Channel};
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

struct Entry {
    package: Package<'static>,
    enabled: bool,
    error: Option<String>,
    faults: u8,
}
fn grant(package: &Package<'_>) -> String {
    format!(
        "official:{}:{:x}",
        package.manifest.version,
        Sha256::digest(package.source.as_bytes())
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
    errors: Vec<String>,
    jobs: HashMap<String, Job>,
    outputs: BTreeMap<(u64, u32), (String, PathBuf)>,
    next: u64,
}
pub type Plugins = Arc<Mutex<Host>>;

impl Host {
    pub fn new(app: Version, path: PathBuf, safe: bool) -> Self {
        let grants: Grants = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let mut entries = BTreeMap::new();
        let mut errors = vec![];
        for item in package::discover(
            package::OFFICIAL
                .iter()
                .map(std::slice::from_ref)
                .map(package::parse),
        ) {
            match item {
                Err(e) => errors.push(e),
                Ok(package) => {
                    let m = &package.manifest;
                    let enabled = grants.get(&m.id) == Some(&grant(&package));
                    entries.insert(
                        m.id.clone(),
                        Entry {
                            package,
                            enabled,
                            error: None,
                            faults: 0,
                        },
                    );
                }
            }
        }
        Self {
            app,
            path,
            safe,
            grants,
            entries,
            errors,
            jobs: HashMap::new(),
            outputs: BTreeMap::new(),
            next: 0,
        }
    }

    fn list(&self) -> Vec<Listing> {
        let mut list = vec![];
        for (id, entry) in &self.entries {
            let m = &entry.package.manifest;
            let incompatible = m.compatible(&self.app).err();
            let status = if self.safe || incompatible.is_some() {
                "Suspended"
            } else if !entry.enabled {
                "Disabled"
            } else if entry.error.is_some() {
                "Faulted"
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
                source: "Official · Bundled",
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
        list
    }

    fn toggle(&mut self, id: &str, enabled: bool) -> HostResult<()> {
        let entry = self.entries.get_mut(id).ok_or("Unknown plugin")?;
        let mut grants = self.grants.clone();
        if enabled {
            if self.safe {
                return Err("Restart without --disable-plugins".into());
            }
            entry.package.manifest.compatible(&self.app)?;
            grants.insert(id.into(), grant(&entry.package));
        } else {
            grants.remove(id);
        }
        let dir = self
            .path
            .parent()
            .ok_or("Missing plugin settings directory")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let mut tmp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
        serde_json::to_writer(&mut tmp, &grants).map_err(|e| e.to_string())?;
        tmp.persist(&self.path).map_err(|e| e.to_string())?;
        self.grants = grants;
        entry.enabled = enabled;
        entry.error = None;
        entry.faults = 0;
        if !enabled {
            for job in self.jobs.values().filter(|j| j.plugin == id) {
                job.stop.store(true, Ordering::Release)
            }
            self.outputs.retain(|_, (owner, _)| owner != id);
        }
        Ok(())
    }

    fn start(
        &mut self,
        request: &Invocation,
    ) -> HostResult<(u64, Stop, &'static str, Manifest, String)> {
        if self.safe {
            return Err("Plugins suspended".into());
        }
        let (id, command) = request.command.split_once(':').ok_or("Invalid command")?;
        let entry = self.entries.get(id).ok_or("Unknown plugin")?;
        entry.check(&self.app)?;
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
            || target.script_id.is_some()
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
            entry.package.source,
            entry.package.manifest.clone(),
            command.into(),
        ))
    }
    pub fn shutdown(&mut self) {
        for job in self.jobs.values() {
            job.stop.store(true, Ordering::Release)
        }
        self.outputs.clear();
    }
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
    app.emit("plugins-changed", ()).map_err(|e| e.to_string())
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
    let (instance, stop, source, manifest, command) = host
        .lock()
        .unwrap()
        .start(&request)
        .map_err(CommandError::Denied)?;
    let key = request.request_id.clone();
    let _ = app.emit("plugins-changed", ());
    let cancel = stop.clone();
    let worker_host = host.clone();
    let execute = move || {
        let (tx, rx) = mpsc::sync_channel(1);
        let worker_stop = stop.clone();
        let worker = thread::Builder::new()
            .name("plugin-js".into())
            .stack_size(4 * 1024 * 1024)
            .spawn(move || runtime::run(source, &manifest, &command, worker_stop, tx))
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
            entry.error = Some(e.clone())
        }
    }
    drop(h);
    let _ = app.emit("plugins-changed", ());
    result
}

use super::package::{DECORATIONS, EXTRACT, Manifest, SCRIPT_READ, STATUS_BAR};
use rquickjs::{Array, Context, Function, Promise, Runtime, Value};
use serde::{Deserialize, Serialize};
use std::cell::Cell;
use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
    mpsc,
};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const COMMAND_SLICE: Duration = Duration::from_secs(2);
const EVENT_SLICE: Duration = Duration::from_millis(250);
pub(super) const WORKER_TIMEOUT: Duration = Duration::from_secs(3);
const MEMORY_ERROR: &str = "Plugin ran out of memory (16 MiB). Try a shorter screenplay.";
const SCRIPT_ERROR: &str =
    "Plugin JavaScript failed. Check for a plugin update or contact the author.";
const MAX_LOGS: usize = 200;
const MAX_LOG_LEN: usize = 2048;
const MAX_PREFS_BYTES: usize = 64 * 1024;
const MAX_STORAGE_BYTES: usize = 1024 * 1024;

pub type Stop = Arc<AtomicBool>;

pub struct Call {
    pub operation: &'static str,
    pub reply: mpsc::SyncSender<bool>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub level: String,
    pub file: String,
    pub line: u32,
    pub message: String,
    pub timestamp_ms: u64,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatusBarItem {
    pub plugin_id: String,
    pub id: String,
    pub text: String,
    pub tooltip: String,
    pub command: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DecorationPayload {
    pub plugin_id: String,
    pub revision: u32,
    pub ranges_json: String,
}

#[derive(Default, Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PluginUiState {
    pub activation: u64,
    pub sequence: u64,
    pub status_bar: Vec<StatusBarItem>,
    pub decorations: Vec<DecorationPayload>,
}

impl PluginUiState {
    pub fn set_status_bar(
        &mut self,
        plugin_id: &str,
        id: String,
        mut text: String,
        mut tooltip: String,
        command: String,
    ) {
        if text.len() > 80 {
            text.truncate(text.floor_char_boundary(80));
        }
        if tooltip.len() > 200 {
            tooltip.truncate(tooltip.floor_char_boundary(200));
        }
        if let Some(existing) = self
            .status_bar
            .iter_mut()
            .find(|i| i.plugin_id == plugin_id && i.id == id)
        {
            existing.text = text;
            existing.tooltip = tooltip;
            existing.command = command;
        } else {
            let count = self
                .status_bar
                .iter()
                .filter(|i| i.plugin_id == plugin_id)
                .count();
            if count < 4 {
                self.status_bar.push(StatusBarItem {
                    plugin_id: plugin_id.to_string(),
                    id,
                    text,
                    tooltip,
                    command,
                });
            }
        }
    }

    pub fn remove_status_bar(&mut self, plugin_id: &str, id: &str) {
        self.status_bar
            .retain(|i| !(i.plugin_id == plugin_id && i.id == id));
    }

    pub fn set_decorations(&mut self, plugin_id: &str, revision: u32, ranges_json: String) {
        if ranges_json.len() > 32 * 1024 {
            return;
        }
        if let Some(existing) = self
            .decorations
            .iter_mut()
            .find(|d| d.plugin_id == plugin_id)
        {
            existing.revision = revision;
            existing.ranges_json = ranges_json;
        } else {
            self.decorations.push(DecorationPayload {
                plugin_id: plugin_id.to_string(),
                revision,
                ranges_json,
            });
        }
    }

    pub fn clear_decorations(&mut self, plugin_id: &str) {
        self.decorations.retain(|d| d.plugin_id != plugin_id);
    }

    pub fn remove_plugin(&mut self, plugin_id: &str) {
        self.status_bar.retain(|i| i.plugin_id != plugin_id);
        self.decorations.retain(|d| d.plugin_id != plugin_id);
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct PluginStore {
    #[serde(skip)]
    dir: Option<PathBuf>,
    prefs: BTreeMap<String, String>,
    storage: BTreeMap<String, String>,
    logs: VecDeque<LogEntry>,
}

impl PluginStore {
    pub fn new(dir: Option<PathBuf>) -> Self {
        let mut prefs = BTreeMap::new();
        let mut storage = BTreeMap::new();
        if let Some(d) = &dir {
            if let Ok(bytes) = fs::read(d.join("preferences.json")) {
                if let Ok(map) = serde_json::from_slice(&bytes) {
                    prefs = map;
                }
            }
            if let Ok(bytes) = fs::read(d.join("storage.json")) {
                if let Ok(map) = serde_json::from_slice(&bytes) {
                    storage = map;
                }
            }
        }
        Self {
            dir,
            prefs,
            storage,
            logs: VecDeque::new(),
        }
    }

    pub fn logs(&self) -> Vec<LogEntry> {
        self.logs.iter().cloned().collect()
    }

    pub fn clear_logs(&mut self) {
        self.logs.clear();
    }

    pub fn push_log(&mut self, level: String, file: String, line: u32, mut message: String) {
        if message.len() > MAX_LOG_LEN {
            message.truncate(message.floor_char_boundary(MAX_LOG_LEN));
            message.push_str("…");
        }
        let timestamp_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        if self.logs.len() >= MAX_LOGS {
            self.logs.pop_front();
        }
        self.logs.push_back(LogEntry {
            level,
            file,
            line,
            message,
            timestamp_ms,
        });
    }

    fn save_map(dir: &Option<PathBuf>, name: &str, map: &BTreeMap<String, String>) {
        if let Some(d) = dir {
            let _ = fs::create_dir_all(d);
            if let Ok(bytes) = serde_json::to_vec(map) {
                let _ = fs::write(d.join(name), bytes);
            }
        }
    }

    pub fn pref_get(&self, key: &str) -> Option<String> {
        self.prefs.get(key).cloned()
    }

    pub fn pref_set(&mut self, key: String, val: String) -> Result<(), String> {
        let mut next = self.prefs.clone();
        next.insert(key, val);
        let total: usize = next.iter().map(|(k, v)| k.len() + v.len()).sum();
        if total > MAX_PREFS_BYTES {
            return Err("Preferences quota exceeded (64 KB)".into());
        }
        self.prefs = next;
        Self::save_map(&self.dir, "preferences.json", &self.prefs);
        Ok(())
    }

    pub fn pref_delete(&mut self, key: &str) {
        if self.prefs.remove(key).is_some() {
            Self::save_map(&self.dir, "preferences.json", &self.prefs);
        }
    }

    pub fn storage_get(&self, key: &str) -> Option<String> {
        self.storage.get(key).cloned()
    }

    pub fn storage_set(&mut self, key: String, val: String) -> Result<(), String> {
        let mut next = self.storage.clone();
        next.insert(key, val);
        let total: usize = next.iter().map(|(k, v)| k.len() + v.len()).sum();
        if total > MAX_STORAGE_BYTES {
            return Err("Plugin storage quota exceeded (1 MB)".into());
        }
        self.storage = next;
        Self::save_map(&self.dir, "storage.json", &self.storage);
        Ok(())
    }

    pub fn storage_remove(&mut self, key: &str) {
        if self.storage.remove(key).is_some() {
            Self::save_map(&self.dir, "storage.json", &self.storage);
        }
    }

    pub fn storage_clear(&mut self) {
        if !self.storage.is_empty() {
            self.storage.clear();
            Self::save_map(&self.dir, "storage.json", &self.storage);
        }
    }
}

// Only Rust constructs a Call. The one-slot channel belongs to this invocation alone.
#[cfg(test)]
pub fn run(
    source: &str,
    manifest: &Manifest,
    command: &str,
    stop: Stop,
    tx: mpsc::SyncSender<Call>,
    store: Arc<Mutex<PluginStore>>,
    snapshot: Option<Arc<Mutex<Option<String>>>>,
    ui: Option<Arc<Mutex<PluginUiState>>>,
) -> Result<(), String> {
    execute(
        source, manifest, command, stop, tx, store, snapshot, ui, None,
    )
}

pub fn execute(
    source: &str,
    manifest: &Manifest,
    command: &str,
    stop: Stop,
    tx: mpsc::SyncSender<Call>,
    store: Arc<Mutex<PluginStore>>,
    snapshot: Option<Arc<Mutex<Option<String>>>>,
    ui: Option<Arc<Mutex<PluginUiState>>>,
    resident: Option<&mut dyn FnMut() -> Option<String>>,
) -> Result<(), String> {
    let rt = Runtime::new().map_err(|e| e.to_string())?;
    rt.set_memory_limit(16 * 1024 * 1024);
    rt.set_max_stack_size(512 * 1024);
    // Only resident workers process automatic events. A host wait starts a new slice.
    let slice = if resident.is_some() {
        EVENT_SLICE
    } else {
        COMMAND_SLICE
    };
    let timed_out = Rc::new(Cell::new(false));
    let expired = timed_out.clone();
    let deadline = Rc::new(Cell::new(Instant::now() + slice));
    let clock = deadline.clone();
    let interrupted = stop.clone();
    rt.set_interrupt_handler(Some(Box::new(move || {
        if Instant::now() >= clock.get() {
            expired.set(true);
        }
        interrupted.load(Ordering::Acquire) || expired.get()
    })));
    let context = Context::full(&rt).map_err(|e| e.to_string())?;
    let result = context.with(|ctx| {
        let globals = ctx.globals();
        let s = store.clone();
        globals.set(
            "__host_log",
            Function::new(
                ctx.clone(),
                move |level: String, file: String, line: u32, msg: String| {
                    if let Ok(mut guard) = s.lock() {
                        guard.push_log(level, file, line, msg);
                    }
                },
            )?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_pref_get",
            Function::new(ctx.clone(), move |key: String| -> Option<String> {
                s.lock().ok().and_then(|g| g.pref_get(&key))
            })?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_pref_set",
            Function::new(
                ctx.clone(),
                move |key: String, val: String| -> rquickjs::Result<()> {
                    s.lock()
                        .map_err(|_| rquickjs::Error::Unknown)?
                        .pref_set(key, val)
                        .map_err(|_| rquickjs::Error::Exception)
                },
            )?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_pref_delete",
            Function::new(ctx.clone(), move |key: String| {
                if let Ok(mut guard) = s.lock() {
                    guard.pref_delete(&key);
                }
            })?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_storage_get",
            Function::new(ctx.clone(), move |key: String| -> Option<String> {
                s.lock().ok().and_then(|g| g.storage_get(&key))
            })?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_storage_set",
            Function::new(
                ctx.clone(),
                move |key: String, val: String| -> rquickjs::Result<()> {
                    s.lock()
                        .map_err(|_| rquickjs::Error::Unknown)?
                        .storage_set(key, val)
                        .map_err(|_| rquickjs::Error::Exception)
                },
            )?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_storage_remove",
            Function::new(ctx.clone(), move |key: String| {
                if let Ok(mut guard) = s.lock() {
                    guard.storage_remove(&key);
                }
            })?,
        )?;
        let s = store.clone();
        globals.set(
            "__host_storage_clear",
            Function::new(ctx.clone(), move || {
                if let Ok(mut guard) = s.lock() {
                    guard.storage_clear();
                }
            })?,
        )?;

        let can_read_script = manifest.permissions.iter().any(|p| p == SCRIPT_READ);
        let metadata = snapshot.clone();
        globals.set(
            "__host_snapshot_header",
            Function::new(ctx.clone(), move || -> Option<String> {
                if !can_read_script {
                    return None;
                }
                let data = metadata.as_ref()?.lock().ok()?;
                Some(data.as_ref()?.split_once('\n')?.0.to_owned())
            })?,
        )?;
        globals.set(
            "__host_script_snapshot",
            Function::new(ctx.clone(), move || -> rquickjs::Result<Option<String>> {
                if !can_read_script {
                    return Err(rquickjs::Error::Exception);
                }
                Ok(snapshot
                    .as_ref()
                    .and_then(|s| s.lock().ok())
                    .and_then(|g| g.clone()))
            })?,
        )?;

        let can_status_bar = manifest.permissions.iter().any(|p| p == STATUS_BAR);
        let ui_sb = ui.clone();
        let pid_sb = manifest.id.clone();
        globals.set(
            "__host_status_bar_set",
            Function::new(
                ctx.clone(),
                move |id: String,
                      text: String,
                      tooltip: String,
                      command: String|
                      -> rquickjs::Result<()> {
                    if !can_status_bar {
                        return Err(rquickjs::Error::Exception);
                    }
                    if let Some(u) = &ui_sb {
                        if let Ok(mut guard) = u.lock() {
                            guard.set_status_bar(&pid_sb, id, text, tooltip, command);
                        }
                    }
                    Ok(())
                },
            )?,
        )?;
        let ui_sb_rm = ui.clone();
        let pid_sb_rm = manifest.id.clone();
        globals.set(
            "__host_status_bar_remove",
            Function::new(ctx.clone(), move |id: String| -> rquickjs::Result<()> {
                if !can_status_bar {
                    return Err(rquickjs::Error::Exception);
                }
                if let Some(u) = &ui_sb_rm {
                    if let Ok(mut guard) = u.lock() {
                        guard.remove_status_bar(&pid_sb_rm, &id);
                    }
                }
                Ok(())
            })?,
        )?;
        let can_decorations = manifest.permissions.iter().any(|p| p == DECORATIONS);
        let ui_dec = ui.clone();
        let pid_dec = manifest.id.clone();
        globals.set(
            "__host_decorations_set",
            Function::new(
                ctx.clone(),
                move |revision: u32, ranges_json: String| -> rquickjs::Result<()> {
                    if !can_decorations {
                        return Err(rquickjs::Error::Exception);
                    }
                    if let Some(u) = &ui_dec {
                        if let Ok(mut guard) = u.lock() {
                            guard.set_decorations(&pid_dec, revision, ranges_json);
                        }
                    }
                    Ok(())
                },
            )?,
        )?;
        let ui_dec_clr = ui;
        let pid_dec_clr = manifest.id.clone();
        globals.set(
            "__host_decorations_clear",
            Function::new(ctx.clone(), move || -> rquickjs::Result<()> {
                if !can_decorations {
                    return Err(rquickjs::Error::Exception);
                }
                if let Some(u) = &ui_dec_clr {
                    if let Ok(mut guard) = u.lock() {
                        guard.clear_decorations(&pid_dec_clr);
                    }
                }
                Ok(())
            })?,
        )?;

        if let Some(input) = super::helper::COMMAND_INPUT.with(|i| i.take()) {
            globals.set("__actoneInput", ctx.json_parse(input)?)?;
        }
        let ui_clock = deadline.clone();
        globals.set(
            "__host_ui",
            Function::new(
                ctx.clone(),
                move |op: String, data: String| -> rquickjs::Result<String> {
                    let response = super::helper::ui_request(op, data);
                    ui_clock.set(Instant::now() + slice);
                    response.map_err(|_| rquickjs::Error::Exception)
                },
            )?,
        )?;
        let bootstrap: Function = ctx.eval(include_str!("bridge.js"))?;
        let register: Function =
            bootstrap.call((serde_json::to_string(&manifest.commands).unwrap(),))?;
        ctx.eval::<(), _>(source)?;
        if let Some(next) = resident {
            let dispatch: Function = globals.get("__host_dispatch_event")?;
            let mut event = command.to_owned();
            loop {
                deadline.set(Instant::now() + slice);
                let done: Promise = dispatch.call((event,))?;
                if let Err(job) = ctx.drain_jobs() {
                    return Err(ctx.throw(job.into_value(&ctx)?));
                }
                done.finish::<()>()?;
                match next() {
                    Some(name) => event = name,
                    None => return Ok(()),
                }
            }
        }
        let dispatch: Function = register.call((command,))?;
        let invocation: Array = dispatch.call(())?;
        let done: Promise = invocation.get(0)?;
        let next: Function = invocation.get(1)?;
        loop {
            if let Err(job) = ctx.drain_jobs() {
                return Err(ctx.throw(job.into_value(&ctx)?));
            }
            if done.result::<Value>().is_some() {
                return done.finish::<()>();
            }
            // A pending command must be waiting on an acknowledged native operation.
            let resolve: Function = next.call(())?;
            let (reply, rx) = mpsc::sync_channel(1);
            if super::helper::in_worker() {
                super::helper::operation().map_err(|_| rquickjs::Error::WouldBlock)?;
            } else {
                tx.try_send(Call {
                    operation: EXTRACT,
                    reply,
                })
                .map_err(|_| rquickjs::Error::WouldBlock)?;
                loop {
                    if stop.load(Ordering::Acquire) {
                        return Err(rquickjs::Error::WouldBlock);
                    }
                    match rx.recv_timeout(Duration::from_millis(40)) {
                        Ok(true) => break,
                        Err(mpsc::RecvTimeoutError::Timeout) => continue,
                        _ => return Err(rquickjs::Error::WouldBlock),
                    }
                }
            }
            deadline.set(Instant::now() + slice);
            resolve.call::<_, ()>(())?;
        }
    });
    result.map_err(|error| {
        if stop.load(Ordering::Acquire) {
            return "Cancelled".into();
        }
        if timed_out.get() {
            return if slice == EVENT_SLICE {
                "Plugin background event timed out after 250 ms.".into()
            } else {
                "Plugin command timed out after 2 seconds. Try a shorter screenplay.".into()
            };
        }
        // Never surface arbitrary exception text, which can contain screenplay data.
        if matches!(error, rquickjs::Error::Allocation) {
            return MEMORY_ERROR.into();
        }
        if error.is_exception() {
            let message = context.with(|ctx| ctx.catch().as_exception().and_then(|e| e.message()));
            match message.as_deref() {
                Some(text) if text.starts_with("out of memory") => return MEMORY_ERROR.into(),
                Some("stack overflow") => {
                    return "Plugin JavaScript exceeded the 512 KiB stack limit.".into();
                }
                _ => {}
            }
        }
        SCRIPT_ERROR.into()
    })
}

impl PluginStore {
    // Preserve unrelated writes made while this command waited for a dialog.
    pub fn commit_delta(&mut self, base: &Self, mut incoming: Self) -> Result<(), String> {
        fn merge(
            current: &BTreeMap<String, String>,
            base: &BTreeMap<String, String>,
            next: &mut BTreeMap<String, String>,
        ) {
            next.retain(|k, v| base.get(k) != Some(v) || current.contains_key(k));
            for (key, value) in current {
                if next.get(key) == base.get(key) {
                    next.insert(key.clone(), value.clone());
                }
            }
        }
        merge(&self.prefs, &base.prefs, &mut incoming.prefs);
        merge(&self.storage, &base.storage, &mut incoming.storage);
        self.commit(incoming)
    }
    pub fn commit(&mut self, mut incoming: Self) -> Result<(), String> {
        if incoming.logs.len() > MAX_LOGS
            || incoming
                .prefs
                .iter()
                .map(|(k, v)| k.len() + v.len())
                .sum::<usize>()
                > MAX_PREFS_BYTES
            || incoming
                .storage
                .iter()
                .map(|(k, v)| k.len() + v.len())
                .sum::<usize>()
                > MAX_STORAGE_BYTES
        {
            return Err("Plugin exceeded storage limits".into());
        }
        // The manager may save a settings dialog while this worker is waiting.
        incoming.prefs.remove("__actone_settings");
        if let Some(existing) = self.prefs.get("__actone_settings") {
            incoming
                .prefs
                .insert("__actone_settings".into(), existing.clone());
        }
        incoming.dir = self.dir.clone();
        if self.prefs != incoming.prefs {
            Self::save_map(&self.dir, "preferences.json", &incoming.prefs);
        }
        if self.storage != incoming.storage {
            Self::save_map(&self.dir, "storage.json", &incoming.storage);
        }
        *self = incoming;
        Ok(())
    }
}

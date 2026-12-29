use super::package::{DECORATIONS, EXTRACT, Manifest, SCRIPT_READ, STATUS_BAR};
use rquickjs::{Array, Context, Function, Promise, Runtime, Value};
use serde::Serialize;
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

const SLICE: Duration = Duration::from_millis(250);
const MAX_LOGS: usize = 200;
const MAX_LOG_LEN: usize = 2048;
const MAX_PREFS_BYTES: usize = 64 * 1024;
const MAX_STORAGE_BYTES: usize = 1024 * 1024;

pub type Stop = Arc<AtomicBool>;

pub struct Call {
    pub operation: &'static str,
    pub reply: mpsc::SyncSender<bool>,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub level: String,
    pub file: String,
    pub line: u32,
    pub message: String,
    pub timestamp_ms: u64,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatusBarItem {
    pub plugin_id: String,
    pub id: String,
    pub text: String,
    pub tooltip: String,
    pub command: String,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DecorationPayload {
    pub plugin_id: String,
    pub revision: u32,
    pub ranges_json: String,
}

#[derive(Default, Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PluginUiState {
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
            text.truncate(80);
        }
        if tooltip.len() > 200 {
            tooltip.truncate(200);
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

pub struct PluginStore {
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
            message.truncate(MAX_LOG_LEN);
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
    let rt = Runtime::new().map_err(|e| e.to_string())?;
    rt.set_memory_limit(16 * 1024 * 1024);
    rt.set_max_stack_size(512 * 1024);
    let deadline = Rc::new(Cell::new(Instant::now() + SLICE));
    let clock = deadline.clone();
    let interrupted = stop.clone();
    rt.set_interrupt_handler(Some(Box::new(move || {
        interrupted.load(Ordering::Acquire) || Instant::now() >= clock.get()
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
                move |id: String, text: String, tooltip: String, command: String| -> rquickjs::Result<()> {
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

        let bootstrap: Function = ctx.eval(include_str!("bridge.js"))?;
        let register: Function =
            bootstrap.call((serde_json::to_string(&manifest.commands).unwrap(),))?;
        ctx.eval::<(), _>(source)?;
        let dispatch: Function = register.call((command,))?;
        let invocation: Array = dispatch.call(())?;
        let done: Promise = invocation.get(0)?;
        let next: Function = invocation.get(1)?;
        loop {
            ctx.drain_jobs().map_err(|_| rquickjs::Error::Exception)?;
            if done.result::<Value>().is_some() {
                return done.finish::<()>();
            }
            // A pending command must be waiting on an acknowledged native operation.
            let resolve: Function = next.call(())?;
            let (reply, rx) = mpsc::sync_channel(1);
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
            deadline.set(Instant::now() + SLICE);
            resolve.call::<_, ()>(())?;
        }
    });
    result.map_err(|_| {
        if stop.load(Ordering::Acquire) {
            "Cancelled".into()
        } else {
            "Plugin command failed or exceeded its execution limits. Disable and re-enable it to retry.".into()
        }
    })
}

pub fn dispatch_event(
    source: &str,
    manifest: &Manifest,
    event: &str,
    stop: Stop,
    store: Arc<Mutex<PluginStore>>,
    snapshot: Option<Arc<Mutex<Option<String>>>>,
    ui: Option<Arc<Mutex<PluginUiState>>>,
) -> Result<(), String> {
    let rt = Runtime::new().map_err(|e| e.to_string())?;
    rt.set_memory_limit(16 * 1024 * 1024);
    rt.set_max_stack_size(512 * 1024);
    let deadline = Rc::new(Cell::new(Instant::now() + SLICE));
    let clock = deadline.clone();
    let interrupted = stop.clone();
    rt.set_interrupt_handler(Some(Box::new(move || {
        interrupted.load(Ordering::Acquire) || Instant::now() >= clock.get()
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
                move |id: String, text: String, tooltip: String, command: String| -> rquickjs::Result<()> {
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

        let bootstrap: Function = ctx.eval(include_str!("bridge.js"))?;
        let _: Function =
            bootstrap.call((serde_json::to_string(&manifest.commands).unwrap(),))?;
        ctx.eval::<(), _>(source)?;
        let dispatch: Function = ctx.globals().get("__host_dispatch_event")?;
        let done: Promise = dispatch.call((event,))?;
        ctx.drain_jobs().map_err(|_| rquickjs::Error::Exception)?;
        done.finish::<()>()
    });
    result.map_err(|_| "Plugin event handler failed".into())
}

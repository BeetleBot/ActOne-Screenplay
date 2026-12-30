use super::*;
use std::io::{BufRead, Write};
#[cfg(windows)]
mod windows;
#[cfg(not(windows))]
use std::process::{Child, Command, Stdio};
use std::sync::atomic::AtomicBool;
use std::thread;
#[cfg(windows)]
use windows::Child;

const LIMIT: u64 = 32 * 1024 * 1024;
static WORKER: AtomicBool = AtomicBool::new(false);
pub fn in_worker() -> bool {
    WORKER.load(Ordering::Relaxed)
}

#[derive(Serialize, Deserialize)]
struct Input {
    #[serde(default)]
    input: Option<String>,
    header: Option<String>,
    name: String,
    snapshot: Option<String>,
    store: PluginStore,
    ui: PluginUiState,
}
#[derive(Serialize, Deserialize)]
enum Reply {
    Ui(String, serde_json::Value),
    Extract,
    Done(PluginStore, PluginUiState),
    Failed(String),
}

fn send(out: &mut impl Write, value: &impl Serialize) -> HostResult<()> {
    let bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    if bytes.len() as u64 >= LIMIT {
        return Err("Plugin message too large".into());
    }
    out.write_all(&bytes)
        .and_then(|_| out.write_all(b"\n"))
        .and_then(|_| out.flush())
        .map_err(|e| e.to_string())
}
fn receive<T: serde::de::DeserializeOwned>(input: &mut impl BufRead) -> HostResult<T> {
    use std::io::Read;
    let mut bytes = Vec::new();
    input
        .take(LIMIT)
        .read_until(b'\n', &mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.last() != Some(&b'\n') {
        return Err("Plugin worker exited or exceeded message limit".into());
    }
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

pub fn ui_request(op: String, data: String) -> HostResult<String> {
    let limit = if op == "replaceScript" || op == "createScript" {
        1024 * 1024
    } else {
        65536
    };
    if !in_worker() || data.len() > limit {
        return Err("Invalid UI request".into());
    }
    send(
        &mut std::io::stdout(),
        &Reply::Ui(op, serde_json::from_str(&data).map_err(|e| e.to_string())?),
    )?;
    Ok(receive::<serde_json::Value>(&mut std::io::stdin().lock())?.to_string())
}
pub fn operation() -> HostResult<()> {
    send(&mut std::io::stdout(), &Reply::Extract)?;
    if receive::<bool>(&mut std::io::stdin().lock())? {
        Ok(())
    } else {
        Err(CANCEL.into())
    }
}

// Install the filter before reading any package bytes. The child only exchanges
// frames on stdin/stdout. No path lookup, network, process creation or exec.
#[cfg(all(
    target_os = "linux",
    any(target_arch = "x86_64", target_arch = "aarch64")
))]
fn restrict() -> HostResult<()> {
    use libc::*;
    let mut code = Vec::new();
    let mut push = |op, jt, jf, k| code_push(&mut code, op, jt, jf, k);
    fn code_push(v: &mut Vec<sock_filter>, code: u16, jt: u8, jf: u8, k: u32) {
        v.push(sock_filter { code, jt, jf, k })
    }
    let arch = if cfg!(target_arch = "x86_64") {
        0xc000003e
    } else {
        0xc00000b7
    };
    push(0x20, 0, 0, 4);
    push(0x15, 1, 0, arch);
    push(0x06, 0, 0, SECCOMP_RET_KILL_PROCESS);
    push(0x20, 0, 0, 0);
    for syscall in [
        SYS_read,
        SYS_write,
        SYS_exit,
        SYS_exit_group,
        SYS_brk,
        SYS_mmap,
        SYS_munmap,
        SYS_mremap,
        SYS_madvise,
        SYS_mprotect,
        SYS_futex,
        SYS_clock_gettime,
        SYS_gettimeofday,
        SYS_rt_sigreturn,
        SYS_rt_sigprocmask,
        SYS_sigaltstack,
        SYS_getrandom,
        SYS_getpid,
        SYS_gettid,
    ] {
        push(0x15, 0, 1, syscall as u32);
        push(0x06, 0, 0, SECCOMP_RET_ALLOW);
    }
    push(0x06, 0, 0, SECCOMP_RET_ERRNO | EPERM as u32);
    let filter = sock_fprog {
        len: code.len() as u16,
        filter: code.as_mut_ptr(),
    };
    let limit = rlimit {
        rlim_cur: 768 * 1024 * 1024,
        rlim_max: 768 * 1024 * 1024,
    };
    // SAFETY: the filter and limit live through these synchronous kernel calls.
    unsafe {
        if setrlimit(RLIMIT_AS, &limit) != 0
            || prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0
            || prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &filter) != 0
        {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }
    Ok(())
}
#[cfg(not(windows))]
#[cfg(not(all(
    target_os = "linux",
    any(target_arch = "x86_64", target_arch = "aarch64")
)))]
fn restrict() -> HostResult<()> {
    Err("Plugin isolation unavailable on this build".into())
}

pub fn plugin_helper() {
    WORKER.store(true, Ordering::Relaxed);
    if restrict().is_err() {
        return;
    }
    let mut reader = std::io::stdin().lock();
    let Ok((source, manifest, resident)) = receive::<(String, Manifest, bool)>(&mut reader) else {
        return;
    };
    let Ok(first) = receive::<Input>(&mut reader) else {
        return;
    };
    // Native acknowledgements need stdin while command code is executing.
    drop(reader);
    if let Some(input) = first.input {
        COMMAND_INPUT.with(|i| *i.borrow_mut() = Some(input))
    }
    let store = Arc::new(Mutex::new(first.store));
    let ui = Arc::new(Mutex::new(first.ui));
    let snapshot = Arc::new(Mutex::new(first.snapshot));
    let publish = || {
        send(
            &mut std::io::stdout(),
            &Reply::Done(store.lock().unwrap().clone(), ui.lock().unwrap().clone()),
        )
    };
    let mut next = || {
        publish().ok()?;
        let update = receive::<Input>(&mut std::io::stdin().lock()).ok()?;
        let mut current = snapshot.lock().unwrap();
        *current = if let Some(header) = update.header {
            let (_, body) = current.as_ref()?.split_once('\n')?;
            Some(format!("{header}\n{body}"))
        } else {
            update.snapshot
        };
        drop(current);
        *store.lock().unwrap() = update.store;
        *ui.lock().unwrap() = update.ui;
        Some(update.name)
    };
    let (tx, _rx) = mpsc::sync_channel(1);
    let result = runtime::execute(
        &source,
        &manifest,
        &first.name,
        Stop::default(),
        tx,
        store.clone(),
        Some(snapshot.clone()),
        Some(ui.clone()),
        resident.then_some(&mut next),
    );
    match result {
        Ok(()) if !resident => {
            let _ = publish();
        }
        Err(e) => {
            let _ = send(&mut std::io::stdout(), &Reply::Failed(e));
        }
        _ => {}
    }
}

thread_local! {pub static COMMAND_INPUT:std::cell::RefCell<Option<String>>=const{std::cell::RefCell::new(None)};}
pub struct Worker {
    input: Option<String>,
    handler: Option<interface::Handler>,
    cached_body: Option<String>,
    child: Arc<Mutex<Child>>,
    reader: std::io::BufReader<Box<dyn std::io::Read + Send>>,
    writer: Box<dyn Write + Send>,
}
impl Drop for Worker {
    fn drop(&mut self) {
        let mut child = self.child.lock().unwrap();
        let _ = child.kill();
        let _ = child.wait();
    }
}
impl Worker {
    pub fn with_input(mut self, input: String) -> Self {
        self.input = Some(input);
        self
    }
    pub fn with_ui(mut self, handler: interface::Handler) -> Self {
        self.handler = Some(handler);
        self
    }
    pub fn launch(source: &str, manifest: &Manifest, resident: bool) -> HostResult<Self> {
        #[cfg(test)]
        let args = &[
            "--exact",
            "plugins::helper::child_test",
            "--ignored",
            "--nocapture",
            "--quiet",
        ];
        #[cfg(not(test))]
        let args = &["--actone-plugin-worker"];
        #[cfg(windows)]
        let (child, reader, writer) = windows::launch(args).map_err(|e| e.to_string())?;
        #[cfg(not(windows))]
        let (child, reader, writer) = {
            let mut child = Command::new(std::env::current_exe().map_err(|e| e.to_string())?)
                .args(args)
                .env_clear()
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| e.to_string())?;
            let reader = child.stdout.take().unwrap();
            let writer = child.stdin.take().unwrap();
            (child, reader, writer)
        };
        let mut worker = Self {
            input: None,
            handler: None,
            cached_body: None,
            child: Arc::new(Mutex::new(child)),
            reader: std::io::BufReader::new(Box::new(reader)),
            writer: Box::new(writer),
        };
        #[cfg(test)]
        {
            let mut header = String::new();
            while !header.contains("running 1 test")
                && worker.reader.read_line(&mut header).unwrap() > 0
            {}
        }
        send(&mut worker.writer, &(source, manifest, resident))?;
        Ok(worker)
    }
    pub fn invoke(
        &mut self,
        name: &str,
        manifest: &Manifest,
        stop: Stop,
        tx: Option<mpsc::SyncSender<Call>>,
        store: Arc<Mutex<PluginStore>>,
        snapshot: Option<String>,
        ui: Arc<Mutex<PluginUiState>>,
    ) -> HostResult<()> {
        let id = &manifest.id;
        if stop.load(Ordering::Acquire) {
            return Err(CANCEL.into());
        }
        let mut own = ui.lock().unwrap().clone();
        own.status_bar.retain(|v| &v.plugin_id == id);
        own.decorations.retain(|v| &v.plugin_id == id);
        let mut input = Input {
            input: self.input.take(),
            header: None,
            name: name.into(),
            store: store.lock().unwrap().clone(),
            ui: own,
            snapshot: if manifest.scope == "script"
                && manifest
                    .permissions
                    .iter()
                    .any(|p| p == package::SCRIPT_READ)
            {
                snapshot
            } else {
                None
            },
        };
        // Body reuse is private to this worker. A new process always gets a full frame.
        if let Some((header, body)) = input.snapshot.as_deref().and_then(|s| s.split_once('\n')) {
            if self.cached_body.as_deref() == Some(body) {
                input.header = Some(header.to_owned());
                input.snapshot = None;
            } else {
                self.cached_body = Some(body.to_owned());
            }
        } else {
            self.cached_body = None;
        }
        let child = self.child.clone();
        let cancelled = stop.clone();
        let (end, watch) = mpsc::channel::<()>();
        let (pause, paused) = mpsc::channel();
        let timer = thread::spawn(move || {
            let mut start = Instant::now();
            let mut waiting = false;
            while let Err(mpsc::RecvTimeoutError::Timeout) =
                watch.recv_timeout(Duration::from_millis(30))
            {
                for value in paused.try_iter() {
                    waiting = value;
                    start = Instant::now();
                }
                // Leave time for IPC and QuickJS to report its own deadline first.
                let overdue = !waiting && start.elapsed() > runtime::WORKER_TIMEOUT;
                if cancelled.load(Ordering::Acquire) || overdue {
                    let _ = child.lock().unwrap().kill();
                    return overdue;
                }
            }
            false
        });
        let result = (|| {
            send(&mut self.writer, &input)?;
            let mut exports = 0;
            for _ in 0..=64 {
                match receive(&mut self.reader)? {
                    Reply::Failed(e) => return Err(e),
                    Reply::Ui(op, data) => {
                        let handler = self.handler.as_ref().ok_or("Interface unavailable")?;
                        pause.send(true).map_err(|_| CANCEL)?;
                        let response = match handler(&op, data, &stop) {
                            Ok(v) => serde_json::json!({"value":v}),
                            Err(e) => serde_json::json!({"error":e}),
                        };
                        if stop.load(Ordering::Acquire) {
                            return Err(CANCEL.into());
                        }
                        pause.send(false).map_err(|_| CANCEL)?;
                        send(&mut self.writer, &response)?;
                    }
                    Reply::Extract => {
                        exports += 1;
                        if exports > 16 {
                            return Err("Too many exports".into());
                        }
                        let sender = tx.as_ref().ok_or("Events cannot start exports")?;
                        let (reply, ack) = mpsc::sync_channel(1);
                        pause.send(true).map_err(|_| CANCEL)?;
                        sender
                            .try_send(Call {
                                operation: EXTRACT,
                                reply,
                            })
                            .map_err(|_| STALE)?;
                        loop {
                            if stop.load(Ordering::Acquire) {
                                return Err(CANCEL.into());
                            }
                            match ack.recv_timeout(Duration::from_millis(40)) {
                                Ok(true) => break,
                                Err(mpsc::RecvTimeoutError::Timeout) => continue,
                                _ => return Err(CANCEL.into()),
                            }
                        }
                        pause.send(false).map_err(|_| CANCEL)?;
                        send(&mut self.writer, &true)?;
                    }
                    Reply::Done(data, output) => {
                        if stop.load(Ordering::Acquire) {
                            return Err(CANCEL.into());
                        }
                        let mut storage = store.lock().unwrap();
                        if stop.load(Ordering::Acquire) {
                            return Err(CANCEL.into());
                        }
                        storage.commit_delta(&input.store, data)?;
                        let mut state = ui.lock().unwrap();
                        if stop.load(Ordering::Acquire) {
                            return Err(CANCEL.into());
                        }
                        if state.sequence != input.ui.sequence && manifest.scope == "script" {
                            return Ok(());
                        }
                        state.remove_plugin(id);
                        if manifest
                            .permissions
                            .iter()
                            .any(|p| p == package::STATUS_BAR)
                        {
                            for item in output.status_bar.into_iter().take(4) {
                                if item.id.len() <= 96 && item.command.len() <= 200 {
                                    let command = if manifest
                                        .commands
                                        .iter()
                                        .any(|c| item.command == format!("{id}:{}", c.id))
                                    {
                                        item.command
                                    } else {
                                        String::new()
                                    };
                                    state.set_status_bar(
                                        id,
                                        item.id,
                                        item.text,
                                        item.tooltip,
                                        command,
                                    );
                                }
                            }
                        }
                        if manifest
                            .permissions
                            .iter()
                            .any(|p| p == package::DECORATIONS)
                        {
                            for item in output.decorations.into_iter().take(1) {
                                state.set_decorations(id, item.revision, item.ranges_json);
                            }
                        }
                        return Ok(());
                    }
                }
            }
            Err("Too many plugin operations".into())
        })();
        drop(end);
        if timer.join().unwrap_or(false) && !stop.load(Ordering::Acquire) {
            return Err("Plugin worker timed out and was stopped.".into());
        }
        result
    }
}

#[cfg(test)]
#[test]
#[ignore]
fn child_test() {
    plugin_helper();
    std::process::exit(0);
}

#[cfg(windows)]
fn restrict() -> HostResult<()> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::System::{JobObjects::*, Threading::GetCurrentProcess};
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_ACTIVE_PROCESS
        | JOB_OBJECT_LIMIT_PROCESS_MEMORY
        | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    limits.BasicLimitInformation.ActiveProcessLimit = 1;
    limits.ProcessMemoryLimit = 768 * 1024 * 1024;
    // Keep the non-inherited job handle open for the worker lifetime.
    // SAFETY: Both structures live until the synchronous calls return.
    unsafe {
        let job = CreateJobObjectW(null(), null());
        let mut ui = JOBOBJECT_BASIC_UI_RESTRICTIONS {
            UIRestrictionsClass: JOB_OBJECT_UILIMIT_DESKTOP
                | JOB_OBJECT_UILIMIT_DISPLAYSETTINGS
                | JOB_OBJECT_UILIMIT_EXITWINDOWS
                | JOB_OBJECT_UILIMIT_GLOBALATOMS
                | JOB_OBJECT_UILIMIT_HANDLES
                | JOB_OBJECT_UILIMIT_READCLIPBOARD
                | JOB_OBJECT_UILIMIT_SYSTEMPARAMETERS
                | JOB_OBJECT_UILIMIT_WRITECLIPBOARD,
        };
        if job == null_mut()
            || SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                (&mut limits as *mut JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                std::mem::size_of_val(&limits) as u32,
            ) == 0
            || SetInformationJobObject(
                job,
                JobObjectBasicUIRestrictions,
                (&mut ui as *mut JOBOBJECT_BASIC_UI_RESTRICTIONS).cast(),
                std::mem::size_of_val(&ui) as u32,
            ) == 0
            || AssignProcessToJobObject(job, GetCurrentProcess()) == 0
        {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }
    Ok(())
}

#[cfg(all(test, target_os = "linux"))]
#[test]
#[ignore = "manual Linux resident resource benchmark"]
fn resident_resources() {
    let source = r#"/* actone
{
  "id": "example.scene-count",
  "name": "Scene Count",
  "description": "Shows the number of scenes in the active screenplay.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "script",
  "permissions": ["script.read", "ui.statusBar"],
  "commands": [{"id":"count","title":"Refresh Scene Count"}]
}
*/
function count() {
  ActOne.ui.statusBar.set({ id: "count", text: "Scenes: " + ActOne.scenes().length })
}
ActOne.command("count", count)
ActOne.on("scriptChange", count)
ActOne.on("textChange", count)
"#;
    let m = package::parse(&[("SceneCount.actPlugin", source.as_bytes())])
        .unwrap()
        .manifest;
    let mut workers: Vec<_> = (0..4)
        .map(|_| Worker::launch(source, &m, true).unwrap())
        .collect();
    let ui = Arc::new(Mutex::new(PluginUiState::default()));
    let body=serde_json::json!({"revision":1,"scenes":vec!["scene";200],"lines":vec!["x".repeat(250);5000]}).to_string();
    let mut times = Vec::new();
    for i in 0..51 {
        let start = Instant::now();
        for worker in &mut workers {
            worker
                .invoke(
                    "textChange",
                    &m,
                    Stop::default(),
                    None,
                    Arc::new(Mutex::new(PluginStore::new(None))),
                    Some(format!("{{\"sequence\":{i},\"cursor\":{{}}}}\n{body}")),
                    ui.clone(),
                )
                .unwrap();
        }
        if i > 0 {
            times.push(start.elapsed())
        }
    }
    times.sort();
    let mut rss = 0u64;
    let mut ticks = 0u64;
    for w in &workers {
        let pid = w.child.lock().unwrap().id();
        let status = fs::read_to_string(format!("/proc/{pid}/status")).unwrap();
        rss += status
            .lines()
            .find(|s| s.starts_with("VmRSS:"))
            .unwrap()
            .split_whitespace()
            .nth(1)
            .unwrap()
            .parse::<u64>()
            .unwrap();
        let stat = fs::read_to_string(format!("/proc/{pid}/stat")).unwrap();
        ticks += stat
            .rsplit_once(')')
            .unwrap()
            .1
            .split_whitespace()
            .skip(11)
            .take(2)
            .map(|s| s.parse::<u64>().unwrap())
            .sum::<u64>();
    }
    // SAFETY: sysconf takes a constant selector with no pointers.
    let hz = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
    eprintln!(
        "4 workers, 50 warm rounds p50/p95/p99 {:?}/{:?}/{:?}, summed RSS {rss} KiB, aggregate child CPU including startup {:.3}s",
        times[24],
        times[47],
        times[49],
        ticks as f64 / hz as f64
    );
}

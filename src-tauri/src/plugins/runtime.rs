use super::package::{EXTRACT, Manifest};
use rquickjs::{Array, Context, Function, Promise, Runtime, Value};
use std::cell::Cell;
use std::rc::Rc;
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
    mpsc,
};
use std::time::{Duration, Instant};

const SLICE: Duration = Duration::from_millis(250);
pub type Stop = Arc<AtomicBool>;

pub struct Call {
    pub operation: &'static str,
    pub reply: mpsc::SyncSender<bool>,
}

// Only Rust constructs a Call. The one-slot channel belongs to this invocation alone.
pub fn run(
    source: &str,
    manifest: &Manifest,
    command: &str,
    stop: Stop,
    tx: mpsc::SyncSender<Call>,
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

//! Requests originate in a child process. Only the main editor may answer.
use super::*;
use serde_json::{Value, json};
use std::sync::atomic::AtomicU64;
static NEXT: AtomicU64 = AtomicU64::new(1);
pub type Replies = HashMap<u64, mpsc::SyncSender<Value>>;

pub fn permission(op: &str) -> HostResult<&'static str> {
    Ok(match op {
        "alert" | "confirm" | "prompt" | "dialog" | "form" | "select" | "multiSelect" => {
            "ui.dialog"
        }
        "notify" => "ui.notifications",
        "progress" => "ui.statusBar",
        "openWindow" => "ui.window",
        "openPanel" => "ui.panel",
        "popover" => "ui.popover",
        "openFile" | "chooseFolder" | "saveFile" => "ui.picker",
        "toolbar" | "suggestions" => "ui.decorations",
        "commandState" => "ui.commands",
        "scrollLine" => "script.navigate",
        "selectLine" => "script.select",
        "editRanges" | "replaceScript" => "script.write",
        "createScript" => "script.create",
        "theme" | "settings" | "openSettings" | "send" | "surface" | "reset" => "",
        _ => return Err("Unknown UI operation".into()),
    })
}
pub fn authorize(m: &Manifest, op: &str, automatic: bool) -> HostResult<()> {
    let grant = permission(op)?;
    let has = |key: &str| m.permissions.iter().any(|p| p == key);
    if matches!(
        op,
        "editRanges" | "selectLine" | "scrollLine" | "replaceScript" | "createScript"
    ) && automatic
    {
        return Err("Editor operations require a command".into());
    }
    if matches!(op, "editRanges" | "selectLine" | "scrollLine")
        && (m.scope != "script" || !has("script.read"))
    {
        return Err("Active screenplay access required".into());
    }
    if !grant.is_empty() && !has(grant) {
        return Err(format!("Missing {grant} permission"));
    }
    if automatic
        && matches!(
            grant,
            "ui.dialog" | "ui.picker" | "ui.window" | "ui.panel" | "ui.popover"
        )
        && !has("ui.automatic")
    {
        return Err("Automatic prompts require ui.automatic".into());
    }
    if automatic && op == "openSettings" && !has("ui.automatic") {
        return Err("Automatic settings denied".into());
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_ui_reply(
    window: tauri::WebviewWindow,
    state: State<'_, Plugins>,
    token: u64,
    value: Value,
) -> HostResult<()> {
    if window.label() != "main" || value.to_string().len() > 65536 {
        return Err("Invalid UI reply".into());
    }
    let tx = state.lock().unwrap().replies.remove(&token).ok_or(STALE)?;
    tx.try_send(value).map_err(|_| STALE.into())
}

pub type Handler = Box<dyn Fn(&str, Value, &Stop) -> HostResult<Value> + Send>;
pub fn handler<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    host: Plugins,
    id: String,
    automatic: bool,
) -> Handler {
    Box::new(move |op, options, stop| {
        let limit = if op == "replaceScript" || op == "createScript" {
            1024 * 1024
        } else {
            65536
        };
        if stop.load(Ordering::Acquire) || options.to_string().len() > limit {
            return Err(STALE.into());
        }
        let token = NEXT.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = mpsc::sync_channel(1);
        let payload = {
            let mut h = host.lock().unwrap();
            let entry = h.entries.get(&id).ok_or(STALE)?;
            entry.check(&h.app)?;
            let m = &entry.package.manifest;
            authorize(m, op, automatic)?;
            if h.safe || h.replies.len() >= 24 || stop.load(Ordering::Acquire) {
                return Err(STALE.into());
            }
            let data = json!({"token":token,"owner":id,"name":m.name,"op":op,"options":options,"automatic":automatic,"activation":if m.scope=="script"{Some(h.activation)}else{None}});
            h.replies.insert(token, tx);
            data
        };
        let result = (|| {
            app.emit_to("main", "plugin-ui-request", payload)
                .map_err(|e| e.to_string())?;
            let start = Instant::now();
            loop {
                if stop.load(Ordering::Acquire) {
                    return Err(CANCEL.into());
                }
                if start.elapsed() > Duration::from_secs(300) {
                    return Err("UI timeout".into());
                }
                match rx.recv_timeout(Duration::from_millis(50)) {
                    Ok(value) if !stop.load(Ordering::Acquire) => return Ok(value),
                    Err(mpsc::RecvTimeoutError::Timeout) => continue,
                    _ => return Err(STALE.into()),
                }
            }
        })();
        host.lock().unwrap().replies.remove(&token);
        if result.is_err() {
            let _ = app.emit_to("main", "plugin-ui-dismiss", token);
        }
        result
    })
}

#[tauri::command]
pub async fn plugin_ui_assets(
    window: tauri::WebviewWindow,
    state: State<'_, Plugins>,
    id: String,
) -> HostResult<BTreeMap<String, String>> {
    if window.label() != "main" {
        return Err(STALE.into());
    }
    let (dir, files, assets, digest) = {
        let h = state.lock().unwrap();
        let entry = h.entries.get(&id).ok_or(STALE)?;
        entry.check(&h.app)?;
        if h.safe
            || !entry
                .package
                .manifest
                .permissions
                .iter()
                .any(|p| matches!(p.as_str(), "ui.window" | "ui.panel" | "ui.popover"))
        {
            return Err(STALE.into());
        }
        (
            entry.local_dir.clone(),
            entry.package.files.clone(),
            entry.package.manifest.assets.clone(),
            entry.package.digest.clone(),
        )
    };
    let files = if let Some(dir) = dir {
        let digest = digest.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let inv = package::inventory(&dir)?;
            if inv.package.digest != digest {
                return Err("Plugin changed. Reload it first.".to_string());
            }
            Ok(inv.files)
        })
        .await
        .map_err(|e| e.to_string())??
    } else {
        files
    };
    let mut result = BTreeMap::new();
    for (path, bytes) in files {
        if !assets.contains(&path) {
            continue;
        }
        let mime = match path.rsplit('.').next().unwrap_or_default() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            "woff2" => "font/woff2",
            "html" | "css" => {
                result.insert(
                    path,
                    String::from_utf8(bytes).map_err(|_| "Expected UTF-8")?,
                );
                continue;
            }
            _ => continue,
        };
        use base64::Engine;
        result.insert(
            path,
            format!(
                "data:{mime};base64,{}",
                base64::engine::general_purpose::STANDARD.encode(bytes)
            ),
        );
    }
    Ok(result)
}

pub fn validate_fields(fields: &[Value]) -> HostResult<()> {
    let mut ids = HashSet::new();
    let mut queue = fields.iter().collect::<Vec<_>>();
    while let Some(f) = queue.pop() {
        if ["label", "placeholder"]
            .iter()
            .any(|k| f.get(*k).is_some_and(|x| !x.is_string()))
            || f.get("options")
                .is_some_and(|o| !o.as_array().is_some_and(|a| a.iter().all(Value::is_string)))
        {
            return Err("Invalid field label or choices".into());
        }
        let kind = f["type"].as_str().ok_or("Expected setting type")?;
        match kind {
            "group" => {
                queue.extend(f["fields"].as_array().ok_or("Expected group fields")?);
                continue;
            }
            "divider" | "label" => continue,
            "text" | "number" | "checkbox" | "boolean" | "switch" | "select" | "multiselect"
            | "radio" | "slider" | "date" | "time" | "color" | "textarea" | "search" => {}
            _ => return Err(format!("Unsupported setting type {kind}")),
        }
        let id = f["id"].as_str().ok_or("Missing setting id")?;
        if id.is_empty()
            || !id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            || matches!(id, "__proto__" | "constructor" | "prototype")
            || !ids.insert(id)
            || ids.len() > 64
        {
            return Err("Invalid or duplicate setting id".into());
        }
        if let Some(v) = f.get("default") {
            check_value(f, v)?
        }
    }
    Ok(())
}
fn check_value(f: &Value, v: &Value) -> HostResult<()> {
    let option = |v: &Value| f["options"].as_array().is_some_and(|a| a.contains(v));
    let ok = match f["type"].as_str().unwrap_or("") {
        "switch" | "checkbox" | "boolean" => v.is_boolean(),
        "number" | "slider" => v.as_f64().is_some_and(|n| {
            n >= f["min"].as_f64().unwrap_or(f64::MIN) && n <= f["max"].as_f64().unwrap_or(f64::MAX)
        }),
        "select" | "radio" => option(v),
        "multiselect" => v.as_array().is_some_and(|a| a.iter().all(option)),
        _ => v
            .as_str()
            .is_some_and(|s| s.len() <= 8192 && (!s.trim().is_empty() || f["required"] != true)),
    };
    if ok {
        Ok(())
    } else {
        Err(format!("Invalid setting {}", f["id"]))
    }
}

#[tauri::command]
pub fn plugin_options(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    id: String,
    values: Option<Value>,
) -> HostResult<Value> {
    if !matches!(window.label(), "main" | "plugins") {
        return Err(STALE.into());
    }
    let h = state.lock().unwrap();
    let e = h.entries.get(&id).ok_or(STALE)?;
    let mut store = e.store.lock().unwrap();
    let saved: Value = store
        .pref_get("__actone_settings")
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let mut result = json!({});
    let mut fields = e.package.manifest.settings.iter().collect::<Vec<_>>();
    while let Some(f) = fields.pop() {
        if let Some(group) = f["fields"].as_array() {
            fields.extend(group);
            continue;
        }
        let Some(key) = f["id"].as_str() else {
            continue;
        };
        let v = values
            .as_ref()
            .and_then(|v| v.get(key))
            .or_else(|| saved.get(key).filter(|v| check_value(f, v).is_ok()))
            .or_else(|| f.get("default"));
        if let Some(v) = v {
            check_value(f, v)?;
            result[key] = v.clone();
        }
    }
    if values.is_some() {
        store.pref_set("__actone_settings".into(), result.to_string())?;
        drop(store);
        drop(h);
        let _ = app.emit("plugin-settings-changed", &id);
        dispatch_event_async(app, state.inner().clone(), "settingsChange".into());
    }
    Ok(result)
}

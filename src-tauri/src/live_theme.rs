use crate::{ThemeConfig, ThemeState, theme_file_path, write_file_atomically};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde_json::{Value, json};
use std::sync::atomic::{AtomicBool, Ordering};
use std::{fs, io::Write, path::PathBuf, sync::mpsc, time::Duration};
use tauri::{AppHandle, Emitter, Manager};

static RELOAD: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn reload_live_theme() {
    RELOAD.store(true, Ordering::Release);
}

#[tauri::command]
pub fn live_theme_folder() -> Result<String, String> {
    let path = config_file().ok_or("Configuration path unavailable")?;
    let folder = path.parent().ok_or("Configuration folder unavailable")?;
    fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    Ok(folder.to_string_lossy().into_owned())
}

fn config_file() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    let base = PathBuf::from(std::env::var_os("APPDATA")?);
    #[cfg(not(target_os = "windows"))]
    let base = PathBuf::from(std::env::var_os("HOME")?).join(".config");
    Some(base.join("actone").join("live.actheme"))
}

fn valid_hex(value: &Value) -> bool {
    value.as_str().is_some_and(|s| {
        s.starts_with('#')
            && matches!(s.len(), 4 | 7)
            && s.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
    })
}

fn pywal_file() -> Option<PathBuf> {
    let cache = std::env::var_os("XDG_CACHE_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|v| PathBuf::from(v).join(".cache")))?;
    Some(cache.join("wal/colors.json"))
}

fn ensure_config_file() -> Option<PathBuf> {
    let path = config_file()?;
    fs::create_dir_all(path.parent()?).ok()?;
    if let Ok(mut file) = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
    {
        let _ = file.write_all(br##"{"version":1,"name":"Live Theme","colors":{"interface":"#1c1b1f","paper":"#242328","accent":"#d0bcff"}}"##);
    }
    Some(path)
}

fn parse_external(raw: &str) -> Option<Value> {
    let raw: Value = serde_json::from_str(raw).ok()?;
    if raw["version"] != 1 {
        return None;
    }
    let palette = raw["colors"].clone();
    if ["text", "editorText"]
        .iter()
        .any(|key| palette.get(key).is_some_and(|v| !valid_hex(v)))
    {
        return None;
    }
    valid_palette(&palette).then_some(palette)
}

fn valid_palette(palette: &Value) -> bool {
    ["interface", "paper", "accent"]
        .iter()
        .all(|key| valid_hex(&palette[*key]))
}

fn parse_pywal(raw: &str) -> Option<Value> {
    let raw: Value = serde_json::from_str(raw).ok()?;
    let palette = json!({
        "interface": raw["special"]["background"],
        "paper": raw["special"]["background"],
        "accent": raw["colors"]["color4"],
    });
    valid_palette(&palette).then_some(palette)
}

fn read_palette(source: &str, path: Option<&std::path::Path>) -> Option<Value> {
    let palette = match source {
        "pywal" => parse_pywal(&fs::read_to_string(path?).ok()?)?,
        "windows" => windows_palette()?,
        _ => {
            let path = path?;
            if !path.exists() {
                return None;
            }
            parse_external(&fs::read_to_string(path).ok()?)?
        }
    };
    valid_palette(&palette).then_some(palette)
}

#[cfg(target_os = "windows")]
fn windows_palette() -> Option<Value> {
    use windows::UI::ViewManagement::{UIColorType, UISettings};
    let settings = UISettings::new().ok()?;
    let read = |kind| {
        let color = settings.GetColorValue(kind).ok()?;
        Some(format!("#{:02x}{:02x}{:02x}", color.R, color.G, color.B))
    };
    let background = read(UIColorType::Background)?;
    let accent = read(UIColorType::Accent)?;
    Some(json!({"interface": background, "paper": background, "accent": accent}))
}

#[cfg(not(target_os = "windows"))]
fn windows_palette() -> Option<Value> {
    None
}

fn apply_palette(
    current: &mut ThemeState,
    source: &str,
    pywal_path: &str,
    status: &str,
    palette: Option<Value>,
) -> bool {
    if current.theme_id != "live"
        || current.live_source != source
        || current.live_pywal_path != pywal_path
    {
        return false;
    }
    if current.live_status == status && (palette.is_none() || current.live_palette == palette) {
        return false;
    }
    current.live_status = status.into();
    if let Some(palette) = palette {
        current.live_palette = Some(palette);
    }
    true
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        #[cfg(target_os = "windows")]
        let _apartment = unsafe {
            use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize};
            RoInitialize(RO_INIT_MULTITHREADED)
        };
        let (tx, rx) = mpsc::channel();
        // Keep the timeout channel alive if the platform watcher fails to initialize.
        let _keepalive = tx.clone();
        #[cfg(target_os = "windows")]
        let _windows_subscription = {
            use windows::{Foundation::TypedEventHandler, UI::ViewManagement::UISettings};
            let signal = tx.clone();
            UISettings::new().ok().and_then(|settings| {
                let handler = TypedEventHandler::new(move |_, _| {
                    let _ = signal.send(());
                    Ok(())
                });
                settings
                    .ColorValuesChanged(&handler)
                    .ok()
                    .map(|token| (settings, token, handler))
            })
        };
        let mut watcher = RecommendedWatcher::new(
            move |event: notify::Result<notify::Event>| {
                if event.as_ref().is_ok_and(|event| !event.kind.is_access()) {
                    let _ = tx.send(());
                }
            },
            notify::Config::default(),
        )
        .ok();
        let mut active_source = String::new();
        let mut active_pywal_path = String::new();
        let mut watched: Option<PathBuf> = None;
        let mut last_path: Option<PathBuf> = None;
        loop {
            let state = app.state::<ThemeConfig>();
            let (source, pywal_path) = {
                let Ok(current) = state.0.lock() else { break };
                if current.theme_id == "live" {
                    let normalized_source = if cfg!(target_os = "windows") {
                        "windows".to_string()
                    } else if current.live_source == "pywal" {
                        "pywal".to_string()
                    } else {
                        "file".to_string()
                    };
                    (normalized_source, current.live_pywal_path.clone())
                } else {
                    (String::new(), String::new())
                }
            };
            let changed = source != active_source || pywal_path != active_pywal_path;
            if changed {
                active_source = source.clone();
                active_pywal_path = pywal_path.clone();
                if source == "file" {
                    ensure_config_file();
                }
                last_path = match source.as_str() {
                    "file" => config_file(),
                    "pywal" if !pywal_path.is_empty() => Some(PathBuf::from(&pywal_path)),
                    "pywal" => pywal_file(),
                    _ => None,
                };
            }
            // Watch the closest existing directory, then narrow the watch when
            // the generator creates its output directory.
            let directory = last_path.as_ref().and_then(|path| {
                path.parent()?
                    .ancestors()
                    .find(|parent| parent.is_dir())
                    .map(PathBuf::from)
            });
            let watch_changed = directory != watched;
            if watch_changed {
                if let Some(watcher) = watcher.as_mut() {
                    if let Some(old) = watched.take() {
                        let _ = watcher.unwatch(&old);
                    }
                    if let Some(ref dir) = directory {
                        if watcher.watch(dir, RecursiveMode::NonRecursive).is_ok() {
                            watched = Some(dir.clone());
                        }
                    }
                }
            }
            let event = rx.recv_timeout(Duration::from_millis(200)).is_ok();
            if event {
                let deadline = std::time::Instant::now() + Duration::from_millis(500);
                while std::time::Instant::now() < deadline
                    && rx.recv_timeout(Duration::from_millis(150)).is_ok()
                {}
            }
            if source.is_empty() {
                continue;
            }
            let forced = RELOAD.swap(false, Ordering::AcqRel);
            if !forced
                && !changed
                && !watch_changed
                && !event
                && watched.is_some()
                && source != "windows"
            {
                continue;
            }
            let palette = read_palette(&source, last_path.as_deref());
            let status = if palette.is_some() {
                "connected"
            } else if last_path.as_ref().is_some_and(|path| path.exists()) {
                "invalid"
            } else {
                "waiting"
            };
            let Ok(mut current) = state.0.lock() else {
                continue;
            };
            if !apply_palette(&mut current, &source, &pywal_path, status, palette) {
                continue;
            }
            if let Ok(raw) = serde_json::to_string(&*current) {
                let _ = write_file_atomically(theme_file_path(&app), raw);
            }
            let _ = app.emit("theme:state-changed", current.clone());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn external_recipe_rejects_corrupt_and_unsupported_files() {
        assert!(parse_external("{").is_none());
        assert!(parse_external(r#"{"version":2,"colors":{}}"#).is_none());
        assert!(parse_external(r#"{"version":1,"colors":{"text":"red"}}"#).is_none());
        let raw = r##"{"version":1,"colors":{"interface":"#122334","paper":"#ffffff","accent":"#abcdef"}}"##;
        assert_eq!(parse_external(raw).unwrap()["accent"], "#abcdef");
    }

    #[test]
    fn pywal_adapter_maps_background_and_color4_and_rejects_bad_values() {
        let raw = r##"{"special":{"background":"#121212","foreground":"#eeeeee"},"colors":{"color4":"#aabbcc"}}"##;
        assert_eq!(
            parse_pywal(raw),
            Some(json!({"interface":"#121212","paper":"#121212","accent":"#aabbcc"}))
        );
        assert!(parse_pywal(r#"{"special":{"background":"invalid"},"colors":{}}"#).is_none());
        assert!(parse_pywal("{}").is_none());
        assert!(parse_external(r#"{"version":1,"colors":{}}"#).is_none());
    }

    #[test]
    fn platform_default_applies_to_new_and_legacy_settings_and_respects_saved_sources() {
        let expected = if cfg!(windows) { "windows" } else { "file" };
        assert_eq!(ThemeState::default().live_source, expected);
        let mut legacy = json!({"theme_id":"live","app_scale":100,"custom_themes":"[]"});
        let restored: ThemeState = serde_json::from_value(legacy.clone()).unwrap();
        assert_eq!(restored.live_source, expected);
        for source in ["file", "pywal", "windows"] {
            legacy["live_source"] = json!(source);
            let saved: ThemeState = serde_json::from_value(legacy.clone()).unwrap();
            assert_eq!(saved.live_source, source);
        }
    }

    #[test]
    fn valid_palette_survives_invalid_and_missing_files_and_recovers() {
        let mut state = ThemeState {
            theme_id: "live".into(),
            live_source: "file".into(),
            ..ThemeState::default()
        };
        let first = json!({"interface":"#101010","paper":"#202020","accent":"#abcdef"});
        let second = json!({"interface":"#303030","paper":"#404040","accent":"#123456"});
        assert!(apply_palette(
            &mut state,
            "file",
            "",
            "connected",
            Some(first.clone())
        ));
        assert!(!apply_palette(
            &mut state,
            "file",
            "",
            "connected",
            Some(first.clone())
        ));
        assert!(apply_palette(&mut state, "file", "", "invalid", None));
        assert_eq!(state.live_palette.as_ref(), Some(&first));
        assert!(apply_palette(&mut state, "file", "", "waiting", None));
        assert_eq!(state.live_palette.as_ref(), Some(&first));
        assert!(apply_palette(
            &mut state,
            "file",
            "",
            "connected",
            Some(second.clone())
        ));
        assert_eq!(state.live_palette.as_ref(), Some(&second));
        state.theme_id = "dark".into();
        assert!(!apply_palette(
            &mut state,
            "file",
            "",
            "connected",
            Some(first.clone())
        ));
        state.theme_id = "live".into();
        state.live_source = "pywal".into();
        assert!(!apply_palette(
            &mut state,
            "file",
            "",
            "connected",
            Some(first.clone())
        ));
        state.live_pywal_path = "/new/path".into();
        assert!(!apply_palette(
            &mut state,
            "pywal",
            "/old/path",
            "connected",
            Some(first)
        ));
        assert_eq!(state.live_palette.as_ref(), Some(&second));
    }

    #[test]
    fn native_directory_watcher_detects_atomic_replacement() {
        let dir = std::env::temp_dir().join(format!(
            "actone-live-watch-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("live.actheme");
        fs::write(&path, "old").unwrap();
        let (tx, rx) = mpsc::channel();
        let mut watcher = RecommendedWatcher::new(tx, notify::Config::default()).unwrap();
        watcher.watch(&dir, RecursiveMode::NonRecursive).unwrap();
        let replacement = dir.join("replacement");
        fs::write(&replacement, "new").unwrap();
        fs::rename(&replacement, &path).unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        let mut saw_target = false;
        while std::time::Instant::now() < deadline {
            if let Ok(Ok(event)) = rx.recv_timeout(Duration::from_millis(100)) {
                if event.paths.contains(&path) {
                    saw_target = true;
                    break;
                }
            }
        }
        drop(watcher);
        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
        fs::remove_dir_all(dir).unwrap();
        assert!(saw_target);
    }

    #[test]
    fn palette_colors_require_hex() {
        assert!(valid_hex(&json!("#abc")));
        assert!(valid_hex(&json!("#123456")));
        assert!(!valid_hex(&json!("#12345z")));
        assert!(!valid_hex(&json!("red")));
    }
}

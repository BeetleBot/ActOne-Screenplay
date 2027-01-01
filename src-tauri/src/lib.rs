use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Emitter;
use tauri::Manager;
#[cfg(target_os = "windows")]
use tauri_plugin_prevent_default::PlatformOptions;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

#[derive(Clone, Serialize, Deserialize)]
pub struct ThemeState {
    theme_id: String,
    app_scale: u32,
    custom_themes: String,
    #[serde(default = "default_live_source")]
    live_source: String,
    #[serde(default)]
    live_palette: Option<serde_json::Value>,
    #[serde(default)]
    live_mode: String,
    #[serde(default = "default_live_intensity")]
    live_intensity: String,
    #[serde(default)]
    live_base_theme: String,
    #[serde(default)]
    live_status: String,
    #[serde(default)]
    live_pywal_path: String,
}

fn default_live_source() -> String {
    if cfg!(target_os = "windows") {
        "windows".into()
    } else {
        "file".into()
    }
}

fn default_live_intensity() -> String {
    "balanced".into()
}

impl Default for ThemeState {
    fn default() -> Self {
        Self {
            theme_id: "light".to_string(),
            app_scale: 100,
            custom_themes: "[]".to_string(),
            live_source: default_live_source(),
            live_palette: None,
            live_mode: "workspace".into(),
            live_intensity: default_live_intensity(),
            live_base_theme: "light".into(),
            live_status: "waiting".into(),
            live_pywal_path: String::new(),
        }
    }
}

struct ThemeConfig(Mutex<ThemeState>);

fn theme_file_path(app: &tauri::AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("actone-theme.json")
}

#[tauri::command]
fn get_theme_state(state: tauri::State<'_, ThemeConfig>) -> ThemeState {
    state.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[tauri::command]
fn set_theme_state(
    app: tauri::AppHandle,
    state: tauri::State<'_, ThemeConfig>,
    theme_id: Option<String>,
    app_scale: Option<u32>,
    custom_themes: Option<String>,
    live_source: Option<String>,
    live_mode: Option<String>,
    live_intensity: Option<String>,
    live_pywal_path: Option<String>,
) -> Result<(), String> {
    let valid_source = |source: &str| {
        if cfg!(target_os = "windows") {
            source == "windows"
        } else {
            matches!(source, "file" | "pywal")
        }
    };
    if live_source.as_deref().is_some_and(|source| !valid_source(source)) {
        return Err("Unknown live theme source".into());
    }
    if live_mode.as_deref().is_some_and(|mode| !matches!(mode, "workspace" | "interface" | "accent")) {
        return Err("Unknown synchronization mode".into());
    }
    if live_intensity.as_deref().is_some_and(|intensity| !matches!(intensity, "subtle" | "balanced" | "vivid")) {
        return Err("Unknown live theme intensity".into());
    }
    let mut current = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(id) = theme_id {
        if id == "live" && current.theme_id != "live" {
            current.live_base_theme = current.theme_id.clone();
        }
        current.theme_id = id;
    }
    if let Some(scale) = app_scale {
        current.app_scale = scale.clamp(80, 150);
    }
    if let Some(themes) = custom_themes {
        current.custom_themes = themes;
    }
    if let Some(source) = live_source {
        if current.live_source != source {
            current.live_status = "waiting".into();
        }
        current.live_source = source;
    }
    if let Some(mode) = live_mode {
        current.live_mode = mode;
    }
    if let Some(intensity) = live_intensity {
        current.live_intensity = intensity;
    }
    if let Some(path) = live_pywal_path {
        if current.live_pywal_path != path {
            current.live_status = "waiting".into();
        }
        current.live_pywal_path = path;
    }
    let saved = current.clone();

    let file_path = theme_file_path(&app);
    if let Some(parent) = file_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string(&saved).map_err(|e| e.to_string())?;
    write_file_atomically(&file_path, json)?;

    app.emit("theme:state-changed", saved)
        .map_err(|e| e.to_string())?;
    Ok(())
}

static CLI_ARGS_READ: AtomicBool = AtomicBool::new(false);
static PANIC_LOG_PATH: OnceLock<PathBuf> = OnceLock::new();

fn install_panic_hook(path: PathBuf) {
    let _ = PANIC_LOG_PATH.set(path);
    std::panic::set_hook(Box::new(|panic| {
        let panic_str = format!("{panic}");
        if panic_str.contains("cannot move state from Destroyed") {
            return;
        }
        let path = PANIC_LOG_PATH
            .get()
            .cloned()
            .unwrap_or_else(|| PathBuf::from("actone-panics.log"));
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{panic_str}\n");
        }
    }));
}

mod live_theme;
mod character_rename;
pub mod actone;
mod plugins;
pub use plugins::plugin_helper;
mod revisions;
pub mod file_formats;
// Reference implementations for parity tests; React owns live UI state.
#[cfg(test)]
pub mod project_state;
#[doc(hidden)]
pub mod app_prefs;
mod font_cache;
mod ollama;
pub mod pdf;
mod snapshots;
mod spellcheck;
mod structures;
mod urai;
mod xray_pdf;

#[tauri::command]
fn open_file_dialog() -> Option<serde_json::Value> {
    let file = rfd::FileDialog::new()
        .add_filter("ActOne Projects", &["actone", "zip"])
        .pick_file()?;

    let path_str = file.to_string_lossy().to_string();
    Some(serde_json::json!({
        "path": path_str,
        "content": ""
    }))
}

#[tauri::command]
async fn import_fountain_dialog() -> Option<serde_json::Value> {
    import_script_dialog(None).await
}

#[tauri::command]
fn parse_pdf_to_fountain(path: String) -> Result<String, String> {
    pdf2fountain::parse_pdf_file_to_fountain(&path).map_err(|e| e.to_string())
}

const COMBINED_IMPORT_EXTENSIONS: &[&str] = &["pdf", "fdx", "fadein", "scrite", "docx", "fountain", "txt", "md", "markdown"];

fn import_format_filter(format: &str) -> Option<(&'static str, &'static [&'static str])> {
    match format {
        "pdf" => Some(("PDF Screenplay (.pdf)", &["pdf"])),
        "fdx" => Some(("Final Draft (.fdx)", &["fdx"])),
        "fadein" => Some(("Fade In (.fadein)", &["fadein"])),
        "scrite" => Some(("Scrite (.scrite)", &["scrite"])),
        "docx" => Some(("Microsoft Word (.docx)", &["docx"])),
        "fountain" => Some(("Fountain (.fountain, .txt)", &["fountain", "txt"])),
        "canvas" => Some(("Canvas (.excalidraw)", &["excalidraw"])),
        "markdown" => Some(("Markdown (.md, .markdown, .txt)", &["md", "markdown", "txt"])),
        _ => None,
    }
}

#[tauri::command]
async fn import_script_dialog(format: Option<String>) -> Option<serde_json::Value> {
    let chosen = format.as_deref().and_then(import_format_filter);
    let dialog = rfd::AsyncFileDialog::new();
    let dialog = if let Some((label, extensions)) = chosen {
        dialog.add_filter(label, extensions)
    } else {
        ["pdf", "fdx", "fadein", "scrite", "docx", "fountain", "markdown"].into_iter()
            .filter_map(import_format_filter)
            .fold(
                dialog.add_filter(
                    "All Supported Scripts",
                    COMBINED_IMPORT_EXTENSIONS,
                ),
                |dialog, (label, extensions)| dialog.add_filter(label, extensions),
            )
    };
    let selection = dialog.pick_file().await?;
    let file = selection.path();
    let path_str = file.to_string_lossy().to_string();
    let name = file
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string();
    let ext = file
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if let Some((label, extensions)) = chosen {
        if !extensions.contains(&ext.as_str()) {
            rfd::AsyncMessageDialog::new()
                .set_title("Choose a matching file")
                .set_description(format!("Select a file that matches {label}."))
                .set_level(rfd::MessageLevel::Warning)
                .show()
                .await;
            return None;
        }
    }
    Some(serde_json::json!({
        "path": path_str,
        "name": name,
        "extension": ext
    }))
}

pub(crate) fn write_file_atomically<P: AsRef<std::path::Path>, C: AsRef<[u8]>>(
    path: P,
    data: C,
) -> Result<(), String> {
    let path = path.as_ref();
    let parent = path.parent().unwrap_or_else(|| std::path::Path::new(""));

    static SAVE_COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let seq = SAVE_COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let pid = std::process::id();

    let temp_name = format!(
        ".{}.{}-{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("temp_save"),
        pid,
        seq
    );
    let temp_path = parent.join(temp_name);

    // Never truncate the destination as a fallback. Failed replacement preserves
    // the original and leaves the complete temporary file available for recovery.
    {
        use std::io::Write;
        let mut temporary = fs::OpenOptions::new()
            .write(true).create_new(true).open(&temp_path)
            .map_err(|e| e.to_string())?;
        temporary.write_all(data.as_ref()).map_err(|e| e.to_string())?;
        temporary.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&temp_path, path).map_err(|e| format!(
        "Could not replace destination: {e}. Original preserved; temporary file: {}",
        temp_path.display()
    ))?;

    Ok(())
}

// A portal grant for one file does not grant access to sibling temp files or snapshots.
#[tauri::command]
fn prepare_project_path(path: String) -> Result<String, String> {
    #[cfg(target_os = "linux")]
    if std::env::var_os("FLATPAK_ID").is_some() {
        use std::os::unix::fs::MetadataExt;
        let original = std::path::Path::new(&path);
        let parent = original.parent().ok_or("Project has no parent folder")?;
        let filename = original.file_name().ok_or("Project has no filename")?;
        // Verify sibling creation rather than relying on read-only permission flags.
        let probe = parent.join(format!(
            ".actone-access-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        if let Ok(file) = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&probe)
        {
            drop(file);
            fs::remove_file(&probe).map_err(|e| e.to_string())?;
            return Ok(path);
        }
        let folder = rfd::FileDialog::new()
            .set_title("Select the project folder to allow saving and snapshots")
            .set_directory(parent)
            .pick_folder()
            .ok_or("Folder access cancelled. Project was not saved or changed.")?;
        let candidate = folder.join(filename);
        if original.exists() {
            let source = fs::metadata(original).map_err(|e| e.to_string())?;
            let target = fs::metadata(&candidate)
                .map_err(|_| "Select the folder containing this project")?;
            if source.dev() != target.dev() || source.ino() != target.ino() {
                return Err(
                    "The selected folder contains a different project. No files were changed."
                        .into(),
                );
            }
        } else if candidate.exists() {
            return Err("A file with this name already exists in the selected folder. Use Save As to choose it explicitly.".into());
        }
        return Ok(candidate.to_string_lossy().into_owned());
    }
    Ok(path)
}

#[tauri::command]
fn save_file_content(path: String, content: String) -> Result<(), String> {
    write_file_atomically(path, content)
}

#[cfg(target_os = "linux")]
fn is_document_portal_path(path: &std::path::Path, runtime_dir: &std::path::Path) -> bool {
    path.strip_prefix(runtime_dir.join("doc"))
        .is_ok_and(|relative| relative.components().count() >= 2)
}

#[cfg(target_os = "linux")]
fn uses_document_portal(path: &std::path::Path) -> bool {
    std::env::var_os("XDG_RUNTIME_DIR")
        .is_some_and(|runtime_dir| is_document_portal_path(path, std::path::Path::new(&runtime_dir)))
}

fn write_export_file(path: &std::path::Path, data: impl AsRef<[u8]>) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    if uses_document_portal(path) {
        // The chooser grants the selected file. Its directory may reject sibling temp files.
        use std::io::Write;
        let mut file = fs::OpenOptions::new()
            .write(true)
            .truncate(true)
            .create(true)
            .open(path)
            .map_err(|error| error.to_string())?;
        file.write_all(data.as_ref()).map_err(|error| error.to_string())?;
        return file.sync_all().map_err(|error| error.to_string());
    }
    write_file_atomically(path, data)
}

#[tauri::command]
fn export_breakdown_csv(content: String, default_name: String) -> Result<Option<String>, String> {
    let Some(path) = rfd::FileDialog::new()
        .add_filter("CSV Spreadsheet", &["csv"])
        .set_file_name(default_name)
        .save_file()
    else {
        return Ok(None);
    };
    let Some(path) = resolve_save_destination(path, "csv", breakdown_csv_destination)? else {
        return Ok(None);
    };
    write_export_file(&path, content)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

fn breakdown_csv_destination(path: &std::path::Path, extension: &str) -> PathBuf {
    match path.extension() {
        Some(suffix) if suffix.eq_ignore_ascii_case(extension) => path.to_path_buf(),
        Some(suffix) if !suffix.is_empty() => {
            let mut filename = path.as_os_str().to_os_string();
            filename.push(".");
            filename.push(extension);
            filename.into()
        }
        _ => path.with_extension(extension),
    }
}

fn add_default_save_extension(path: &std::path::Path, extension: &str) -> PathBuf {
    if path.extension().is_none_or(|suffix| suffix.is_empty()) {
        path.with_extension(extension)
    } else {
        path.to_path_buf()
    }
}

fn save_path_with_extension(path: PathBuf, extension: &str) -> Result<Option<PathBuf>, String> {
    resolve_save_destination(path, extension, add_default_save_extension)
}

fn resolve_save_destination(
    path: PathBuf,
    extension: &str,
    normalize: fn(&std::path::Path, &str) -> PathBuf,
) -> Result<Option<PathBuf>, String> {
    let destination = normalize(&path, extension);
    #[cfg(target_os = "linux")]
    if destination != path && uses_document_portal(&path) {
        // Changing the filename requires a new grant for the resulting file.
        let name = destination.file_name().ok_or("Invalid export filename")?;
        let Some(selected) = rfd::FileDialog::new()
            .set_title(format!("Save with the .{extension} extension"))
            .set_file_name(name.to_string_lossy())
            .add_filter("File format", &[extension])
            .save_file()
        else {
            return Ok(None);
        };
        if normalize(&selected, extension) != selected {
            return Err(format!("The selected filename needs the .{extension} extension."));
        }
        return Ok(Some(selected));
    }
    if destination != path && destination.try_exists().map_err(|error| error.to_string())? {
        // The native dialog checked the name as entered, which may be a different file.
        let answer = rfd::MessageDialog::new()
            .set_title("Replace existing file?")
            .set_description(format!("A file already exists at {}. Replace it?", destination.display()))
            .set_level(rfd::MessageLevel::Warning)
            .set_buttons(rfd::MessageButtons::YesNo)
            .show();
        if answer != rfd::MessageDialogResult::Yes {
            return Ok(None);
        }
    }
    Ok(Some(destination))
}

#[tauri::command]
fn save_file_dialog(content: String, default_name: Option<String>, project_only: Option<bool>) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new().add_filter("ActOne Project", &["actone"]);
    if !project_only.unwrap_or(false) {
        dialog = dialog.add_filter("Fountain Screenplays", &["fountain"]);
    }

    if let Some(ref name) = default_name {
        let clean = name.trim();
        if !clean.is_empty() {
            let suggested = if clean.to_ascii_lowercase().ends_with(".actone")
                || clean.to_ascii_lowercase().ends_with(".fountain")
            {
                clean.to_string()
            } else {
                format!("{}.actone", clean)
            };
            dialog = dialog.set_file_name(&suggested);
        }
    }

    let Some(file) = dialog.save_file() else { return Ok(None); };

    let Some(file_path) = save_path_with_extension(file, "actone")? else {
        return Ok(None);
    };

    let path = file_path.to_string_lossy().to_string();
    if path.to_ascii_lowercase().ends_with(".actone") {
        return Ok(Some(path));
    }

    if project_only.unwrap_or(false) {
        return Err("Choose an .actone filename to save the project.".into());
    }
    write_export_file(&file_path, content)?;
    Ok(Some(path))
}

#[tauri::command]
fn save_theme_dialog(content: String, default_name: String) -> Option<String> {
    let file = rfd::FileDialog::new()
        .add_filter("ActOne Theme", &["actheme"])
        .set_file_name(&default_name)
        .save_file()?;
    let mut file_path = file;
    file_path.set_extension("actheme");
    let path = file_path.to_string_lossy().to_string();
    if write_file_atomically(&file_path, content).is_ok() {
        return Some(path);
    }
    None
}

#[tauri::command]
fn import_theme_dialog() -> Option<serde_json::Value> {
    let file = rfd::FileDialog::new()
        .add_filter("ActOne Theme", &["actheme"])
        .pick_file()?;
    let path_str = file.to_string_lossy().to_string();
    let content = fs::read_to_string(&file).ok()?;
    Some(serde_json::json!({
        "path": path_str,
        "content": content
    }))
}

#[tauri::command]
fn read_file_binary(path: String) -> Result<Vec<u8>, String> {
    fs::read(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    std::path::Path::new(&path).exists()
}

#[tauri::command]
async fn missing_recent_files(paths: Vec<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        paths.into_iter()
            .filter(|path| matches!(std::path::Path::new(path).try_exists(), Ok(false)))
            .collect::<Vec<_>>()
    }).await.map_err(|error| error.to_string())
}

#[tauri::command]
fn save_file_binary(path: String, bytes: Vec<u8>) -> Result<(), String> {
    write_file_atomically(path, bytes)
}

#[tauri::command]
fn get_sample_bundle() -> Vec<u8> {
    include_bytes!("../samples/BeeDetectiveTour.actone").to_vec()
}

#[tauri::command]
fn save_pdf_dialog(bytes: Vec<u8>) -> Option<String> {
    let file = rfd::FileDialog::new()
        .add_filter("PDF Document", &["pdf"])
        .save_file()?;

    let file = save_path_with_extension(file, "pdf").ok()??;
    if write_export_file(&file, bytes).is_ok() {
        return Some(file.to_string_lossy().to_string());
    }
    None
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn export_pdf(
    fountain_text: String,
    paper_size: String,
    font_family: String,
    element_formats: String,
    mirror_scene_numbers: String,
    export_sections: bool,
    export_synopses: bool,
    export_title_page: bool,
    export_scene_colors: Option<bool>,
    scene_page_breaks: Option<bool>,
    auto_contd: Option<bool>,
    revised_lines: Vec<bool>,
    pdf_revisions: Option<pdf::PrintOptions>,
    watermark_header_enabled: Option<bool>,
    watermark_header_text: Option<String>,
    watermark_header_opacity: Option<f32>,
    watermark_footer_enabled: Option<bool>,
    watermark_footer_text: Option<String>,
    watermark_footer_opacity: Option<f32>,
    watermark_center_enabled: Option<bool>,
    watermark_center_type: Option<String>,
    watermark_center_text: Option<String>,
    watermark_center_image_path: Option<String>,
    watermark_center_opacity: Option<f32>,
    watermark_center_grayscale: Option<bool>,
    script_fonts: Option<String>,
    default_directory: Option<String>,
) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.add_filter("PDF Document", &["pdf"]).save_file() else { return Ok(None); };
    let Some(file) = save_path_with_extension(file, "pdf")? else {
        return Ok(None);
    };

    let paper = if paper_size == "letter" {
        pdf::LETTER
    } else {
        pdf::A4
    };
    let export_font = if font_family == "courier-prime-sans" {
        "courier_prime_sans".to_string()
    } else if font_family == "courier-prime" {
        "courier_prime".to_string()
    } else {
        font_family
    };
    let mirror = match mirror_scene_numbers.as_str() {
        "left_side" => pdf::MirrorOption::LeftSide,
        "mirror" => pdf::MirrorOption::Mirror,
        _ => pdf::MirrorOption::Off,
    };
    let formats: pdf::ElementFormats = serde_json::from_str(&element_formats).unwrap_or_default();
    let config = pdf::PdfExportConfig {
        paper_size: paper,
        element_formats: formats,
        mirror_scene_numbers: mirror,
        export_sections,
        export_synopses,
        export_font,
        pdf_revisions,
        revised_lines,
        export_title_page,
        export_scene_colors: export_scene_colors.unwrap_or(false),
        scene_page_breaks: scene_page_breaks.unwrap_or(false),
        auto_contd: auto_contd.unwrap_or(true),
        watermark_header_enabled: watermark_header_enabled.unwrap_or(false),
        watermark_header_text: watermark_header_text.unwrap_or_default(),
        watermark_header_opacity: watermark_header_opacity.unwrap_or(1.0),
        watermark_footer_enabled: watermark_footer_enabled.unwrap_or(false),
        watermark_footer_text: watermark_footer_text.unwrap_or_default(),
        watermark_footer_opacity: watermark_footer_opacity.unwrap_or(1.0),
        watermark_center_enabled: watermark_center_enabled.unwrap_or(false),
        watermark_center_type: watermark_center_type.unwrap_or_else(|| "text".to_string()),
        watermark_center_text: watermark_center_text.unwrap_or_default(),
        watermark_center_image_path: watermark_center_image_path.unwrap_or_default(),
        watermark_center_opacity: watermark_center_opacity.unwrap_or(0.4),
        watermark_center_grayscale: watermark_center_grayscale.unwrap_or(false),
        script_fonts: serde_json::from_str(&script_fonts.unwrap_or_default()).unwrap_or_default(),
    };
    let bytes = pdf::generate_pdf_bytes(&fountain_text, config).map_err(|e| e.to_string())?;
    write_export_file(&file, bytes)?;
    Ok(Some(file.to_string_lossy().to_string()))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn get_page_breaks(
    fountain_text: String,
    paper_size: String,
    font_family: String,
    element_formats: String,
    mirror_scene_numbers: String,
    export_sections: bool,
    export_synopses: bool,
    export_title_page: bool,
    export_scene_colors: Option<bool>,
    scene_page_breaks: Option<bool>,
    auto_contd: Option<bool>,
    revised_lines: Vec<bool>,
    watermark_header_enabled: Option<bool>,
    watermark_header_text: Option<String>,
    watermark_header_opacity: Option<f32>,
    watermark_footer_enabled: Option<bool>,
    watermark_footer_text: Option<String>,
    watermark_footer_opacity: Option<f32>,
    watermark_center_enabled: Option<bool>,
    watermark_center_type: Option<String>,
    watermark_center_text: Option<String>,
    watermark_center_image_path: Option<String>,
    watermark_center_opacity: Option<f32>,
    watermark_center_grayscale: Option<bool>,
    script_fonts: Option<String>,
) -> Option<Vec<usize>> {
    let paper = if paper_size == "letter" {
        pdf::LETTER
    } else {
        pdf::A4
    };
    let export_font = if font_family == "courier-prime-sans" {
        "courier_prime_sans".to_string()
    } else if font_family == "courier-prime" {
        "courier_prime".to_string()
    } else {
        font_family
    };
    let mirror = match mirror_scene_numbers.as_str() {
        "left_side" => pdf::MirrorOption::LeftSide,
        "mirror" => pdf::MirrorOption::Mirror,
        _ => pdf::MirrorOption::Off,
    };
    let formats: pdf::ElementFormats = serde_json::from_str(&element_formats).unwrap_or_default();
    let config = pdf::PdfExportConfig {
        paper_size: paper,
        element_formats: formats,
        mirror_scene_numbers: mirror,
        export_sections,
        export_synopses,
        export_font,
        pdf_revisions: None,
        revised_lines,
        export_title_page,
        export_scene_colors: export_scene_colors.unwrap_or(false),
        scene_page_breaks: scene_page_breaks.unwrap_or(false),
        auto_contd: auto_contd.unwrap_or(true),
        watermark_header_enabled: watermark_header_enabled.unwrap_or(false),
        watermark_header_text: watermark_header_text.unwrap_or_default(),
        watermark_header_opacity: watermark_header_opacity.unwrap_or(1.0),
        watermark_footer_enabled: watermark_footer_enabled.unwrap_or(false),
        watermark_footer_text: watermark_footer_text.unwrap_or_default(),
        watermark_footer_opacity: watermark_footer_opacity.unwrap_or(1.0),
        watermark_center_enabled: watermark_center_enabled.unwrap_or(false),
        watermark_center_type: watermark_center_type.unwrap_or_else(|| "text".to_string()),
        watermark_center_text: watermark_center_text.unwrap_or_default(),
        watermark_center_image_path: watermark_center_image_path.unwrap_or_default(),
        watermark_center_opacity: watermark_center_opacity.unwrap_or(0.4),
        watermark_center_grayscale: watermark_center_grayscale.unwrap_or(false),
        script_fonts: serde_json::from_str(&script_fonts.unwrap_or_default()).unwrap_or_default(),
    };
    // Font loading and PDF layout must not block the desktop event loop.
    tauri::async_runtime::spawn_blocking(move || {
        pdf::get_page_breaks(&fountain_text, config).ok()
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
fn select_watermark_image() -> Option<String> {
    let file = rfd::FileDialog::new()
        .add_filter("Image File", &["png", "jpg", "jpeg", "bmp"])
        .pick_file()?;
    Some(file.to_string_lossy().to_string())
}

#[cfg(test)]
mod document_layout_tests {
    #[test]
    fn page_break_command_completes_on_background_runtime() {
        let result = tauri::async_runtime::block_on(super::get_page_breaks(
            "INT. ROOM - DAY\n\nA writer opens a script.".into(),
            "letter".into(), "courier-prime".into(), "{}".into(), "off".into(),
            false, false, true, None, None, None, vec![],
            None, None, None, None, None, None, None, None, None, None, None, None,
            None,
        ));
        assert!(result.is_some(), "background layout should return page breaks");
    }

    #[test]
    fn pdf_preview_commands_complete_on_background_runtime() {
        let screenplay = tauri::async_runtime::block_on(super::generate_pdf_bytes(
            "INT. ROOM - DAY\n\nA writer opens a script.".into(),
            "letter".into(), "courier-prime".into(), "{}".into(), "off".into(),
            false, false, true, None, None, None, vec![], None,
            None, None, None, None, None, None, None, None, None, None, None, None,
            None, Some(true),
        ));
        let prose = tauri::async_runtime::block_on(super::generate_prose_pdf_bytes(
            "# Chapter One\n\nA writer opens a script.".into(),
            None, None, None,
            None, None, None, None, None, None, None, None, None, None, None, None,
            None, Some(true),
        ));
        for response in [screenplay, prose] {
            match response {
                Some(super::PdfPreviewResponse::WithPageBreaks { bytes, .. }) => {
                    assert!(bytes.starts_with(b"%PDF"));
                }
                _ => panic!("expected PDF bytes with navigation data"),
            }
        }
    }
}

#[tauri::command]
fn pick_directory() -> Option<String> {
    let dir = rfd::FileDialog::new().pick_folder()?;
    Some(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn get_fonts_for_script(
    state: tauri::State<'_, Mutex<font_cache::FontCache>>,
    script: String,
) -> Vec<String> {
    state
        .lock()
        .map(|mut cache| cache.fonts_for_script(&script))
        .unwrap_or_default()
}

#[tauri::command]
fn get_detected_scripts(text: String) -> Vec<String> {
    font_cache::detect_scripts(&text)
}

#[derive(Serialize)]
#[serde(untagged)]
enum PdfPreviewResponse {
    Bytes(Vec<u8>),
    WithPageBreaks {
        bytes: Vec<u8>,
        #[serde(rename = "pageBreaks")]
        page_breaks: Vec<usize>,
        #[serde(rename = "sourceRegions")]
        source_regions: Vec<pdf::PdfSourceRegion>,
    },
}

impl PdfPreviewResponse {
    fn new(
        bytes: Vec<u8>,
        page_breaks: Vec<usize>,
        source_regions: Vec<pdf::PdfSourceRegion>,
        include_page_breaks: Option<bool>,
    ) -> Self {
        if include_page_breaks.unwrap_or(false) {
            Self::WithPageBreaks {
                bytes,
                page_breaks,
                source_regions,
            }
        } else {
            Self::Bytes(bytes)
        }
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn generate_pdf_bytes(
    fountain_text: String,
    paper_size: String,
    font_family: String,
    element_formats: String,
    mirror_scene_numbers: String,
    export_sections: bool,
    export_synopses: bool,
    export_title_page: bool,
    export_scene_colors: Option<bool>,
    scene_page_breaks: Option<bool>,
    auto_contd: Option<bool>,
    revised_lines: Vec<bool>,
    pdf_revisions: Option<pdf::PrintOptions>,
    watermark_header_enabled: Option<bool>,
    watermark_header_text: Option<String>,
    watermark_header_opacity: Option<f32>,
    watermark_footer_enabled: Option<bool>,
    watermark_footer_text: Option<String>,
    watermark_footer_opacity: Option<f32>,
    watermark_center_enabled: Option<bool>,
    watermark_center_type: Option<String>,
    watermark_center_text: Option<String>,
    watermark_center_image_path: Option<String>,
    watermark_center_opacity: Option<f32>,
    watermark_center_grayscale: Option<bool>,
    script_fonts: Option<String>,
    include_page_breaks: Option<bool>,
) -> Option<PdfPreviewResponse> {
    let paper = if paper_size == "letter" {
        pdf::LETTER
    } else {
        pdf::A4
    };
    let export_font = if font_family == "courier-prime-sans" {
        "courier_prime_sans".to_string()
    } else if font_family == "courier-prime" {
        "courier_prime".to_string()
    } else {
        font_family
    };
    let mirror = match mirror_scene_numbers.as_str() {
        "left_side" => pdf::MirrorOption::LeftSide,
        "mirror" => pdf::MirrorOption::Mirror,
        _ => pdf::MirrorOption::Off,
    };
    let formats: pdf::ElementFormats = serde_json::from_str(&element_formats).unwrap_or_default();
    let config = pdf::PdfExportConfig {
        paper_size: paper,
        element_formats: formats,
        mirror_scene_numbers: mirror,
        export_sections,
        export_synopses,
        export_font,
        pdf_revisions,
        revised_lines,
        export_title_page,
        export_scene_colors: export_scene_colors.unwrap_or(false),
        scene_page_breaks: scene_page_breaks.unwrap_or(false),
        auto_contd: auto_contd.unwrap_or(true),
        watermark_header_enabled: watermark_header_enabled.unwrap_or(false),
        watermark_header_text: watermark_header_text.unwrap_or_default(),
        watermark_header_opacity: watermark_header_opacity.unwrap_or(1.0),
        watermark_footer_enabled: watermark_footer_enabled.unwrap_or(false),
        watermark_footer_text: watermark_footer_text.unwrap_or_default(),
        watermark_footer_opacity: watermark_footer_opacity.unwrap_or(1.0),
        watermark_center_enabled: watermark_center_enabled.unwrap_or(false),
        watermark_center_type: watermark_center_type.unwrap_or_else(|| "text".to_string()),
        watermark_center_text: watermark_center_text.unwrap_or_default(),
        watermark_center_image_path: watermark_center_image_path.unwrap_or_default(),
        watermark_center_opacity: watermark_center_opacity.unwrap_or(0.4),
        watermark_center_grayscale: watermark_center_grayscale.unwrap_or(false),
        script_fonts: serde_json::from_str(&script_fonts.unwrap_or_default()).unwrap_or_default(),
    };
    // PDF generation can be expensive and must not occupy the native UI thread.
    tauri::async_runtime::spawn_blocking(move || {
        if include_page_breaks.unwrap_or(false) {
            pdf::generate_pdf_with_source_regions(&fountain_text, config).ok().map(
                |(bytes, page_breaks, source_regions)| {
                    PdfPreviewResponse::new(bytes, page_breaks, source_regions, include_page_breaks)
                },
            )
        } else {
            pdf::generate_pdf_bytes(&fountain_text, config).ok().map(PdfPreviewResponse::Bytes)
        }
    }).await.ok().flatten()
}

#[tauri::command]
fn export_fountain(fountain_text: String, default_directory: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.add_filter("Fountain Screenplay", &["fountain"]).save_file() else { return Ok(None); };
    let Some(file) = save_path_with_extension(file, "fountain")? else {
        return Ok(None);
    };

    write_export_file(&file, &fountain_text)?;
    Ok(Some(file.to_string_lossy().to_string()))
}

#[tauri::command]
fn export_fdx(fountain_text: String, default_directory: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.add_filter("Final Draft File", &["fdx"]).save_file() else { return Ok(None); };
    let Some(file) = save_path_with_extension(file, "fdx")? else {
        return Ok(None);
    };

    let screenplay = pdf::parse(&fountain_text);
    let fdx_content = pdf::export_to_fdx(&screenplay);
    write_export_file(&file, &fdx_content)?;
    Ok(Some(file.to_string_lossy().to_string()))
}

#[tauri::command]
fn export_fadein(fountain_text: String, default_directory: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.add_filter("Fade In File", &["fadein"]).save_file() else { return Ok(None); };
    let Some(file) = save_path_with_extension(file, "fadein")? else {
        return Ok(None);
    };

    let screenplay = pdf::parse(&fountain_text);
    let fadein_xml = pdf::export_to_fadein(&screenplay);
    let packed = pdf::fadein_pack::pack(&fadein_xml)?;
    write_export_file(&file, &packed)?;
    Ok(Some(file.to_string_lossy().to_string()))
}

#[tauri::command]
fn generate_fadein_bytes(fountain_text: String) -> Result<Vec<u8>, String> {
    let screenplay = pdf::parse(&fountain_text);
    let fadein_xml = pdf::export_to_fadein(&screenplay);
    pdf::fadein_pack::pack(&fadein_xml)
}

#[tauri::command]
fn export_scrite(fountain_text: String, default_directory: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.add_filter("Scrite File", &["scrite"]).save_file() else { return Ok(None); };
    let Some(file) = save_path_with_extension(file, "scrite")? else {
        return Ok(None);
    };

    let screenplay = pdf::parse(&fountain_text);
    let packed = file_formats::export_scrite(&screenplay)?;
    write_export_file(&file, &packed)?;
    Ok(Some(file.to_string_lossy().to_string()))
}

#[tauri::command]
fn generate_scrite_bytes(fountain_text: String) -> Result<Vec<u8>, String> {
    let screenplay = pdf::parse(&fountain_text);
    file_formats::export_scrite(&screenplay)
}

#[tauri::command]
fn generate_fdx_string(fountain_text: String) -> String {
    let screenplay = pdf::parse(&fountain_text);
    pdf::export_to_fdx(&screenplay)
}

#[tauri::command]
fn export_markdown(content: String, default_directory: Option<String>, default_name: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    if let Some(name) = default_name { dialog = dialog.set_file_name(name); }
    let Some(file) = dialog.add_filter("Markdown Document", &["md", "markdown"]).save_file() else { return Ok(None); };

    let Some(file_path) = save_path_with_extension(file, "md")? else {
        return Ok(None);
    };

    let mut images = std::collections::BTreeMap::new();
    let packed = actone::pack_prose(&content, "images", &mut images)?;
    let content = if images.is_empty() { content } else {
        let folder = format!("prose-images-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?.as_nanos());
        let parent = file_path.parent().ok_or("Invalid export location")?;
        let mut exported = packed;
        for (index, (path, bytes)) in images.into_iter().enumerate() {
            let extension = std::path::Path::new(&path).extension().and_then(|ext| ext.to_str()).ok_or("Invalid image type")?;
            let filename = format!("image{}.{}", index + 1, extension);
            let target = parent.join(&folder).join(&filename);
            std::fs::create_dir_all(target.parent().ok_or("Invalid image location")?).map_err(|e| e.to_string())?;
            std::fs::write(&target, bytes).map_err(|e| e.to_string())?;
            exported = exported.replace(&format!("actone-image:{path}"), &format!("{folder}/{filename}"));
        }
        exported
    };
    write_export_file(&file_path, &content)?;
    Ok(Some(file_path.to_string_lossy().to_string()))
}

/// Editor prose pagination always uses the Classic export layout.
#[tauri::command]
async fn get_prose_page_breaks(markdown_text: String, paper_size: Option<String>) -> Result<Vec<usize>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let exporter = pdf::prose::export::ProsePdfExporter {
            prose_style: Some("classic".into()),
            paper_size: if paper_size.as_deref() == Some("letter") { pdf::LETTER } else { pdf::A4 },
            ..Default::default()
        };
        exporter.export_with_page_breaks(&markdown_text.replace("\r\n", "\n"), &mut std::io::sink()).map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn export_prose_pdf(
    markdown_text: String,
    prose_style: Option<String>,
    paper_size: Option<String>,
    font_family: Option<String>,
    watermark_header_enabled: Option<bool>,
    watermark_header_text: Option<String>,
    watermark_header_opacity: Option<f32>,
    watermark_footer_enabled: Option<bool>,
    watermark_footer_text: Option<String>,
    watermark_footer_opacity: Option<f32>,
    watermark_center_enabled: Option<bool>,
    watermark_center_type: Option<String>,
    watermark_center_text: Option<String>,
    watermark_center_image_path: Option<String>,
    watermark_center_opacity: Option<f32>,
    watermark_center_grayscale: Option<bool>,
    script_fonts: Option<String>,
    default_directory: Option<String>,
) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = &default_directory {
        dialog = dialog.set_directory(dir);
    }
    let Some(file) = dialog.add_filter("PDF Document", &["pdf"]).save_file() else { return Ok(None); };
    let Some(file) = save_path_with_extension(file, "pdf")? else {
        return Ok(None);
    };

    let paper = if paper_size.as_deref() == Some("letter") {
        pdf::LETTER
    } else {
        pdf::A4
    };
    let font_str = font_family.unwrap_or_default();
    let export_font = if font_str == "courier-prime-sans" {
        "courier_prime_sans".to_string()
    } else if font_str == "courier-prime" {
        "courier_prime".to_string()
    } else {
        font_str
    };

    let exporter = pdf::prose::export::ProsePdfExporter {
        prose_style,
        paper_size: paper,
        export_font,
        watermark_header_enabled: watermark_header_enabled.unwrap_or(false),
        watermark_header_text: watermark_header_text.unwrap_or_default(),
        watermark_header_opacity: watermark_header_opacity.unwrap_or(1.0),
        watermark_footer_enabled: watermark_footer_enabled.unwrap_or(false),
        watermark_footer_text: watermark_footer_text.unwrap_or_default(),
        watermark_footer_opacity: watermark_footer_opacity.unwrap_or(1.0),
        watermark_center_enabled: watermark_center_enabled.unwrap_or(false),
        watermark_center_type: watermark_center_type.unwrap_or_else(|| "text".to_string()),
        watermark_center_text: watermark_center_text.unwrap_or_default(),
        watermark_center_image_path: watermark_center_image_path.unwrap_or_default(),
        watermark_center_opacity: watermark_center_opacity.unwrap_or(0.4),
        watermark_center_grayscale: watermark_center_grayscale.unwrap_or(false),
        script_fonts: serde_json::from_str(&script_fonts.unwrap_or_default()).unwrap_or_default(),
    };

    let mut file_path = file;
    if file_path.extension().is_none() {
        file_path.set_extension("pdf");
    }

    let mut out_file = Vec::new();
    exporter.export(&markdown_text, &mut out_file).map_err(|e|e.to_string())?;
    write_export_file(&file_path, out_file)?;
    Ok(Some(file_path.to_string_lossy().to_string()))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn generate_prose_pdf_bytes(
    markdown_text: String,
    prose_style: Option<String>,
    paper_size: Option<String>,
    font_family: Option<String>,
    watermark_header_enabled: Option<bool>,
    watermark_header_text: Option<String>,
    watermark_header_opacity: Option<f32>,
    watermark_footer_enabled: Option<bool>,
    watermark_footer_text: Option<String>,
    watermark_footer_opacity: Option<f32>,
    watermark_center_enabled: Option<bool>,
    watermark_center_type: Option<String>,
    watermark_center_text: Option<String>,
    watermark_center_image_path: Option<String>,
    watermark_center_opacity: Option<f32>,
    watermark_center_grayscale: Option<bool>,
    script_fonts: Option<String>,
    include_page_breaks: Option<bool>,
) -> Option<PdfPreviewResponse> {
    let paper = if paper_size.as_deref() == Some("letter") {
        pdf::LETTER
    } else {
        pdf::A4
    };
    let font_str = font_family.unwrap_or_default();
    let export_font = if font_str == "courier-prime-sans" {
        "courier_prime_sans".to_string()
    } else if font_str == "courier-prime" {
        "courier_prime".to_string()
    } else {
        font_str
    };

    let exporter = pdf::prose::export::ProsePdfExporter {
        prose_style,
        paper_size: paper,
        export_font,
        watermark_header_enabled: watermark_header_enabled.unwrap_or(false),
        watermark_header_text: watermark_header_text.unwrap_or_default(),
        watermark_header_opacity: watermark_header_opacity.unwrap_or(1.0),
        watermark_footer_enabled: watermark_footer_enabled.unwrap_or(false),
        watermark_footer_text: watermark_footer_text.unwrap_or_default(),
        watermark_footer_opacity: watermark_footer_opacity.unwrap_or(1.0),
        watermark_center_enabled: watermark_center_enabled.unwrap_or(false),
        watermark_center_type: watermark_center_type.unwrap_or_else(|| "text".to_string()),
        watermark_center_text: watermark_center_text.unwrap_or_default(),
        watermark_center_image_path: watermark_center_image_path.unwrap_or_default(),
        watermark_center_opacity: watermark_center_opacity.unwrap_or(0.4),
        watermark_center_grayscale: watermark_center_grayscale.unwrap_or(false),
        script_fonts: serde_json::from_str(&script_fonts.unwrap_or_default()).unwrap_or_default(),
    };

    tauri::async_runtime::spawn_blocking(move || {
        let mut buf = std::io::Cursor::new(Vec::new());
        let mut source_regions = Vec::new();
        let regions = if include_page_breaks.unwrap_or(false) {
            Some(&mut source_regions)
        } else {
            None
        };
        exporter.export_with_navigation(&markdown_text, &mut buf, regions)
            .ok()
            .map(|page_breaks| PdfPreviewResponse::new(buf.into_inner(), page_breaks, source_regions, include_page_breaks))
    }).await.ok().flatten()
}

#[tauri::command]
fn read_file_content(path: String) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_system_fonts() -> Result<Vec<String>, String> {
    use font_kit::source::SystemSource;
    let source = SystemSource::new();
    match source.all_families() {
        Ok(mut families) => {
            families.sort_by_key(|a| a.to_lowercase());
            Ok(families)
        }
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn get_cli_args() -> Vec<String> {
    if CLI_ARGS_READ.swap(true, Ordering::SeqCst) {
        return vec![];
    }
    let args: Vec<String> = std::env::args().skip(1).collect();
    args.into_iter()
        .filter(|p| {
            let lp = p.to_ascii_lowercase();
            lp.ends_with(".actone")
                || lp.ends_with(".fountain")
                || lp.ends_with(".txt")
                || lp.ends_with(".pdf")
                || lp.ends_with(".fdx")
                || lp.ends_with(".fadein")
                || lp.ends_with(".docx")
                || lp.ends_with(".md")
                || lp.ends_with(".markdown")
        })
        .collect()
}

#[tauri::command]
async fn check_microsoft_store_license() -> Result<bool, String> {
    #[cfg(all(target_os = "windows", not(debug_assertions)))]
    {
        use windows::Services::Store::StoreContext;
        let context = StoreContext::GetDefault().map_err(|e| e.to_string())?;
        let app_license = context
            .GetAppLicenseAsync()
            .map_err(|e| e.to_string())?
            .await
            .map_err(|e| e.to_string())?;

        let is_active = app_license.IsActive().map_err(|e| e.to_string())?;
        Ok(is_active)
    }

    #[cfg(any(not(target_os = "windows"), debug_assertions))]
    {
        Ok(true)
    }
}

#[tauri::command]
fn get_target_os() -> String {
    std::env::consts::OS.to_string()
}

#[derive(Serialize)]
pub struct StoreUpdateInfo {
    update_available: bool,
}

#[tauri::command]
async fn check_for_store_update() -> Result<StoreUpdateInfo, String> {
    #[cfg(all(target_os = "windows", not(debug_assertions)))]
    {
        use windows::Services::Store::StoreContext;
        let context = StoreContext::GetDefault().map_err(|e| e.to_string())?;
        let updates = context
            .GetAppAndOptionalStorePackageUpdatesAsync()
            .map_err(|e| e.to_string())?
            .await
            .map_err(|e| e.to_string())?;
        let count = updates.Size().map_err(|e| e.to_string())?;
        Ok(StoreUpdateInfo {
            update_available: count > 0,
        })
    }

    #[cfg(any(not(target_os = "windows"), debug_assertions))]
    {
        Ok(StoreUpdateInfo {
            update_available: false,
        })
    }
}

#[tauri::command]
async fn install_store_update() -> Result<(), String> {
    let url = "https://apps.microsoft.com/detail/9PJMKR0937KK";
    #[cfg(target_os = "windows")]
    {
        let target_url = if cfg!(debug_assertions) {
            url
        } else {
            "ms-windows-store://pdp/?productid=9PJMKR0937KK"
        };
        std::process::Command::new("cmd")
            .args(&["/C", "start", "", target_url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_http::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&[
                    "welcome",
                    "settings",
                    "plugins",
                    "theme-manager",
                    "xray",
                    "breakdowns",
                    "tutorials",
                    "crash-report",
                    "about",
                    "revision-options",
                    "document-translation",
                    "export-script",
                ])
                .build(),
        )
        .plugin({
            let prevent = tauri_plugin_prevent_default::Builder::new();
            #[cfg(target_os = "windows")]
            let prevent = prevent.platform(
                PlatformOptions::new()
                    .browser_accelerator_keys(false)
                    .general_autofill(false)
                    .password_autosave(false)
                    .default_script_dialogs(false)
                    .built_in_error_page(false)
                    .swipe_navigation(false)
            );
            prevent.build()
        })
        .setup(move |app| {
            app.manage(std::sync::Arc::new(Mutex::new(plugins::Host::new(
                app.package_info().version.clone(),
                app.path().app_config_dir()?.join("plugin-grants.json"),
                std::env::args_os().any(|arg| arg == "--disable-plugins"),
            ))));
            let panic_path = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("."))
                .join("actone-panics.log");
            install_panic_hook(panic_path);
            #[cfg(all(target_os = "windows", not(debug_assertions)))]
            {
                use windows::Services::Store::StoreContext;
                let check_license = || -> Result<bool, String> {
                    pollster::block_on(async {
                        let context = StoreContext::GetDefault().map_err(|e| e.to_string())?;
                        let app_license = context.GetAppLicenseAsync()
                            .map_err(|e| e.to_string())?
                            .await
                            .map_err(|e| e.to_string())?;
                        let is_active = app_license.IsActive().map_err(|e| e.to_string())?;
                        Ok::<_, String>(is_active)
                    })
                };

                match check_license() {
                    Ok(false) | Err(_) => {
                        rfd::MessageDialog::new()
                            .set_title("License Verification Failed")
                            .set_description("This copy of ActOne did not pass Microsoft Store license validation. Please uninstall this application and download it again from the official Microsoft Store.")
                            .set_level(rfd::MessageLevel::Error)
                            .show();
                        std::process::exit(1);
                    }
                    _ => {}
                }
            }

            let args: Vec<String> = std::env::args().skip(1).collect();
            let filtered: Vec<String> = args.into_iter()
                .filter(|p| {
                    let lp = p.to_ascii_lowercase();
                    lp.ends_with(".actone")
                        || lp.ends_with(".fountain")
                        || lp.ends_with(".txt")
                        || lp.ends_with(".pdf")
                        || lp.ends_with(".fdx")
                        || lp.ends_with(".fadein")
                        || lp.ends_with(".docx")
                        || lp.ends_with(".md")
                        || lp.ends_with(".markdown")
                })
                .collect();
            if !filtered.is_empty() {
                let _ = app.emit("file-opened", filtered);
            }
            app.manage(Mutex::new(font_cache::FontCache::new()));

            let handle = app.handle();
            let theme_path = theme_file_path(handle);
            let theme_state = if theme_path.exists() {
                std::fs::read_to_string(&theme_path)
                    .ok()
                    .and_then(|s| serde_json::from_str(&s).ok())
                    .unwrap_or_default()
            } else {
                ThemeState::default()
            };
            app.manage(ThemeConfig(Mutex::new(theme_state)));
            live_theme::start(handle.clone());

            app.manage(app_prefs::PrefsStorage(app_prefs::prefs_file_path(handle)));
            let prefs = app_prefs::load_prefs(handle);
            if let Some(icon_pref) = prefs.get("actone-app-icon") {
                let use_dark = icon_pref == "dark";
                let _ = app_prefs::apply_app_icon(handle, use_dark);
            }
            app.manage(app_prefs::AppPrefsState(Mutex::new(prefs)));
            app.manage(Mutex::new(spellcheck::SpellcheckState::new()));

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            plugins::plugin_list,
            plugins::catalog::plugin_catalog,
            plugins::catalog::plugin_install_catalog,
            plugins::plugin_enable,
            plugins::plugin_reset_grants,
            plugins::plugin_run,
            plugins::plugin_saved,
            plugins::plugin_cancel,
            plugins::plugin_open,
            plugins::plugin_open_folder,
            plugins::plugin_install_local,
            plugins::plugin_reload,
            plugins::plugin_remove,
            plugins::plugin_logs,
            plugins::plugin_clear_logs,
            plugins::plugin_set_script_snapshot,
            plugins::plugin_ui_state,
            plugins::interface::plugin_ui_reply,
            plugins::interface::plugin_ui_assets,
            plugins::interface::plugin_options,
            plugins::plugin_dispatch_event,
            character_rename::find_character_rename_matches,
            revisions::revision_generations,
            revisions::plan_revisions,
            revisions::compare_screenplays,
            actone::read_actone_bundle,
            actone::unpack_actone_bundle,
            actone::pack_actone_bundle,
            actone::save_actone_bundle,
            file_formats::prepare_fountain_export,
            file_formats::import_script_content,
            open_file_dialog,
            prepare_project_path,
            save_file_content,
            export_breakdown_csv,
            save_file_dialog,
            save_pdf_dialog,
            xray_pdf::export_xray_pdf,
            export_pdf,
            export_prose_pdf,
            get_prose_page_breaks,
            generate_prose_pdf_bytes,
            export_markdown,
            export_fountain,
            export_fdx,
            export_fadein,
            export_scrite,
            generate_scrite_bytes,
            pick_directory,
            generate_pdf_bytes,
            read_file_content,
            read_file_binary,
            file_exists,
            missing_recent_files,
            save_file_binary,
            structures::get_structures,
            structures::get_structure_template,
            live_theme::reload_live_theme,
            live_theme::live_theme_folder,
            get_theme_state,
            set_theme_state,
            get_system_fonts,
            get_page_breaks,
            get_cli_args,
            generate_fdx_string,
            generate_fadein_bytes,
            parse_pdf_to_fountain,
            import_fountain_dialog,
            import_script_dialog,
            check_microsoft_store_license,
             get_system_info,
             flush_pending_panics,
             reload_window,
             restart_app,
             get_target_os,
            check_for_store_update,
            install_store_update,
            select_watermark_image,
            get_fonts_for_script,
            get_detected_scripts,
            app_prefs::get_app_prefs,
            app_prefs::set_app_prefs,
            snapshots::create_snapshot,
            snapshots::get_snapshots,
            snapshots::delete_snapshot,
            snapshots::get_snapshot_folder_path,
            snapshots::open_folder,
            save_theme_dialog,
            import_theme_dialog,
            get_sample_bundle,
            ollama::ollama_check,
            ollama::ollama_list_models,
            urai::jobs::urai_run_job,
            urai::jobs::urai_pause_job,
            urai::jobs::urai_load_job,
            urai::credentials::urai_store_secret,
            urai::credentials::urai_read_secret,
            urai::storage::urai_load_sessions,
            urai::storage::urai_save_sessions,
            urai::provider::urai_chat_capacity,
            urai::urai_chat,
            urai::focus::urai_resolve_scene_focus,
            urai::urai_transform,
            urai::urai_cancel,
            spellcheck::spellcheck_init,
            spellcheck::spellcheck_set_language,
            spellcheck::spellcheck_check_text,
            spellcheck::spellcheck_suggest,
            spellcheck::spellcheck_add_word,
            spellcheck::spellcheck_remove_word,
            spellcheck::spellcheck_ignore_word,
            spellcheck::spellcheck_get_custom_words,
            spellcheck::spellcheck_clear_custom_words,
            spellcheck::spellcheck_download_dict,
            spellcheck::spellcheck_delete_dict,
            spellcheck::spellcheck_get_installed,
            spellcheck::spellcheck_get_available,
        ]);

    builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            match event {
                tauri::RunEvent::WindowEvent {
                    event: tauri::WindowEvent::CloseRequested { .. },
                    ..
                } => {
                    // Save window state *before* it is destroyed to prevent 'cannot move state from Destroyed' panic
                    let _ = app_handle.save_window_state(StateFlags::all());
                }
                tauri::RunEvent::ExitRequested { .. } => {
                    app_handle.state::<plugins::Plugins>().lock().unwrap().shutdown();
                    // Cancel all active background AI/streaming processes
                    urai::cancel_all();

                    // Flush any pending crash/panic logs
                    let _ = flush_pending_panics();

                    #[cfg(target_os = "windows")]
                    {
                        // Cleanly terminate process to prevent tao event-loop runner panic after Destroyed state
                        std::process::exit(0);
                    }
                }
                #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
                tauri::RunEvent::Opened { urls } => {
                    let paths: Vec<String> = urls
                        .iter()
                        .map(|u| {
                            let s = u.as_str();
                            s.strip_prefix("file://").unwrap_or(s).to_string()
                        })
                        .collect();
                    let filtered: Vec<String> = paths
                        .into_iter()
                        .filter(|p| {
                            let lp = p.to_ascii_lowercase();
                            lp.ends_with(".actone")
                                || lp.ends_with(".fountain")
                                || lp.ends_with(".txt")
                                || lp.ends_with(".pdf")
                                || lp.ends_with(".fdx")
                                || lp.ends_with(".fadein")
                                || lp.ends_with(".docx")
                                || lp.ends_with(".md")
                                || lp.ends_with(".markdown")
                        })
                        .collect();
                    if !filtered.is_empty() {
                        let _ = _app_handle.emit("file-opened", filtered);
                    }
                }
                _ => {}
            }
        });
}

#[derive(Serialize)]
pub struct SystemInfo {
    os: String,
    os_version: String,
    architecture: String,
    cpu_model: String,
    cpu_count: usize,
    total_memory_mb: u64,
    available_memory_mb: u64,
}

#[tauri::command]
fn get_system_info() -> SystemInfo {
    // The report only needs memory and CPU identity, so skip process enumeration.
    let mut system = sysinfo::System::new();
    system.refresh_memory();
    system.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());
    SystemInfo {
        os: std::env::consts::OS.to_string(),
        os_version: sysinfo::System::long_os_version().unwrap_or_else(|| "unknown".to_string()),
        architecture: std::env::consts::ARCH.to_string(),
        cpu_model: system
            .cpus()
            .first()
            .map(|cpu| cpu.brand().to_string())
            .unwrap_or_else(|| "unknown".to_string()),
        cpu_count: system.cpus().len(),
        total_memory_mb: system.total_memory() / 1024 / 1024,
        available_memory_mb: system.available_memory() / 1024 / 1024,
    }
}

#[tauri::command]
fn flush_pending_panics() -> Result<String, String> {
    let path = PANIC_LOG_PATH
        .get()
        .cloned()
        .unwrap_or_else(|| PathBuf::from("actone-panics.log"));
    if !path.exists() {
        return Ok(String::new());
    }
    let content = fs::read_to_string(&path).map_err(|error| error.to_string())?;
    let _ = fs::remove_file(path);
    Ok(content)
}

#[tauri::command]
fn reload_window(app: tauri::AppHandle, label: String) -> Result<(), String> {
    let target = if label.is_empty() {
        "main".to_string()
    } else {
        label
    };
    let webview = app
        .get_webview_window(&target)
        .ok_or_else(|| format!("window '{target}' not found"))?;
    webview
        .eval("window.location.reload()")
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "linux")]
    #[test]
    fn recognizes_file_grants_under_the_document_portal_mount() {
        use std::path::Path;

        let runtime = Path::new("/run/user/1000");
        assert!(is_document_portal_path(Path::new("/run/user/1000/doc/a12/report"), runtime));
        assert!(!is_document_portal_path(Path::new("/run/user/1000/doc-old/a12/report"), runtime));
        assert!(!is_document_portal_path(Path::new("/run/user/1000/doc/a12"), runtime));
    }

    #[test]
    fn breakdown_csv_appends_extension_and_writes_utf8_bytes() {
        let folder = std::env::temp_dir().join(format!("actone-test-breakdown-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let selected = folder.join("cast");
        let output = breakdown_csv_destination(&selected, "csv");
        let content = "Character\r\nஅருண்\r\n";
        write_export_file(&output, content).unwrap();
        assert_eq!(output, folder.join("cast.csv"));
        assert_eq!(fs::read(&output).unwrap(), content.as_bytes());
        assert!(!selected.exists());
        assert_eq!(breakdown_csv_destination(&folder.join("cast.CSV"), "csv"), folder.join("cast.CSV"));
        assert_eq!(breakdown_csv_destination(&folder.join("cast.v2"), "csv"), folder.join("cast.v2.csv"));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn combined_import_filter_includes_word_and_markdown() {
        assert!(COMBINED_IMPORT_EXTENSIONS.contains(&"docx"));
        assert!(COMBINED_IMPORT_EXTENSIONS.contains(&"md"));
        assert!(COMBINED_IMPORT_EXTENSIONS.contains(&"markdown"));
    }

    #[test]
    fn import_filters_allow_only_extensions_for_the_selected_format() {
        let formats: [(&str, &[&str]); 7] = [
            ("pdf", &["pdf"]),
            ("fdx", &["fdx"]),
            ("fadein", &["fadein"]),
            ("docx", &["docx"]),
            ("fountain", &["fountain", "txt"]),
            ("canvas", &["excalidraw"]),
            ("markdown", &["md", "markdown", "txt"]),
        ];
        for (format, expected_extensions) in formats {
            let (_, extensions) = import_format_filter(format).unwrap();
            assert_eq!(extensions, expected_extensions, "{format}");
        }
        assert!(import_format_filter("all").is_none());
    }

    #[test]
    fn save_path_adds_missing_extensions_for_supported_formats() {
        use std::path::Path;
        for extension in ["actone", "pdf", "fountain", "fdx", "fadein", "md"] {
            let expected = Path::new("drafts.v2").join(format!("test.{extension}"));
            for name in ["test", "test."] {
                let selected = Path::new("drafts.v2").join(name);
                assert_eq!(add_default_save_extension(&selected, extension), expected);
            }
        }
    }

    #[test]
    fn save_path_preserves_explicit_extensions_and_case() {
        use std::path::Path;
        for name in ["test.ACTONE", "test.fountain", "test.markdown", "test.v2.pdf"] {
            let selected = Path::new(name);
            assert_eq!(add_default_save_extension(selected, "actone"), selected);
        }
    }

    #[test]
    fn test_write_file_atomically() {
        let temp_dir = std::env::temp_dir();
        let target = temp_dir.join("actone_test_write_atomic.txt");
        let content = "atomic write content";

        let result = write_file_atomically(&target, content);
        assert!(result.is_ok());

        let read_back = fs::read_to_string(&target).unwrap();
        let _ = fs::remove_file(&target);

        assert_eq!(read_back, content);
    }

    #[test]
    fn test_write_file_atomically_concurrent() {
        use std::sync::Arc;
        let temp_dir = std::env::temp_dir();
        let target = Arc::new(temp_dir.join("actone_test_write_atomic_concurrent.txt"));

        let mut handles = vec![];
        for i in 0..10 {
            let target = target.clone();
            handles.push(std::thread::spawn(move || {
                let content = format!("content {}", i).repeat(8192);
                let _ = write_file_atomically(&*target, content);
            }));
        }

        for h in handles {
            h.join().unwrap();
        }

        let read_back = fs::read_to_string(&*target).unwrap();
        assert!((0..10).any(|i| read_back == format!("content {}", i).repeat(8192)));

        let _ = fs::remove_file(&*target);
    }

    #[test]
    fn test_write_file_atomically_preserves_destination_on_replacement_failure() {
        let directory = std::env::temp_dir().join(format!("actone_save_failure_{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        let destination = directory.join("existing_directory");
        fs::create_dir_all(&destination).unwrap();
        let original = destination.join("original.txt");
        fs::write(&original, "must survive").unwrap();
        let error = write_file_atomically(&destination, "replacement").unwrap_err();
        assert!(error.contains("Original preserved"));
        assert_eq!(fs::read_to_string(&original).unwrap(), "must survive");
        let temporary = fs::read_dir(&directory).unwrap().filter_map(Result::ok)
            .find(|entry| entry.path().extension().and_then(|e| e.to_str()) == Some("tmp")).unwrap();
        assert_eq!(fs::read_to_string(temporary.path()).unwrap(), "replacement");
        fs::remove_dir_all(&directory).unwrap();
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn test_write_file_atomically_preserves_locked_file() {
        use std::os::windows::fs::OpenOptionsExt;
        let directory = std::env::temp_dir().join(format!("actone_locked_save_{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        let target = directory.join("project.actone");
        fs::write(&target, "original complete project").unwrap();
        let locked = fs::OpenOptions::new().read(true).share_mode(0).open(&target).unwrap();
        assert!(write_file_atomically(&target, "new complete project").is_err());
        drop(locked);
        assert_eq!(fs::read_to_string(&target).unwrap(), "original complete project");
        write_file_atomically(&target, "new complete project").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "new complete project");
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn test_parse_pdf_to_fountain_missing_file() {
        let result = parse_pdf_to_fountain("non_existent_file_path.pdf".to_string());
        assert!(result.is_err());
    }
}

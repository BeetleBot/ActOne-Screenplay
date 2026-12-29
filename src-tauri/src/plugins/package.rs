use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs,
    io::Read,
    path::{Component, Path},
};

pub const EXTRACT: &str = "project.extractSavedBundle";
pub const SCRIPT_READ: &str = "script.read";
pub const SCRIPT_WRITE: &str = "script.write";
pub const SCRIPT_CREATE: &str = "script.create";
pub const STATUS_BAR: &str = "ui.statusBar";
pub const DECORATIONS: &str = "ui.decorations";
pub const OFFICIAL: &[&[(&str, &[u8])]] = &[
    &[(
        "BundleExtractor.actPlugin",
        include_bytes!("../../../plugins/official/BundleExtractor.actPlugin"),
    )],
    &[(
        "FountainFix.actPlugin",
        include_bytes!("../../../plugins/official/FountainFix.actPlugin"),
    )],
    &[
        (
            "EveryLineByCharacter.actPlugin",
            include_bytes!("../../../plugins/official/every-line-by-character/EveryLineByCharacter.actPlugin"),
        ),
        (
            "ui/index.html",
            include_bytes!("../../../plugins/official/every-line-by-character/ui/index.html"),
        ),
    ],
];

#[derive(Clone, Deserialize, Serialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Command {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub when: Option<String>,
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shortcut: Option<String>,
}

#[derive(Clone, Deserialize, Serialize, Debug)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Manifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub min_act_one_version: String,
    pub api: u32,
    pub scope: String,
    #[serde(default)]
    pub description: String,
    pub permissions: Vec<String>,
    #[serde(default)]
    pub commands: Vec<Command>,
    #[serde(default)]
    pub settings: Vec<serde_json::Value>,
    #[serde(default)]
    pub assets: Vec<String>,
}

pub struct Package {
    pub entry: String,
    pub source: String,
    pub manifest: Manifest,
    pub digest: String,
    pub files: Vec<(String, Vec<u8>)>,
}

pub(super) fn identifier(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 96
        && id.split('.').all(|part| {
            part.starts_with(|c: char| c.is_ascii_lowercase())
                && part
                    .bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        })
}

fn relative(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 512
        && !name.contains(['\\', ':', '\0'])
        && name.split('/').all(|p| !matches!(p, "" | "." | ".."))
        && Path::new(name)
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
}

// The caller supplies a bounded inventory of regular files relative to a package root.
pub fn parse(files: &[(&str, &[u8])]) -> Result<Package, String> {
    let mut names = HashSet::new();
    let mut entries = Vec::new();
    let mut total = 0;
    for &(name, bytes) in files {
        if !relative(name) || !names.insert(name.to_lowercase()) {
            return Err(format!("{name}: invalid or ambiguous asset path"));
        }
        total += bytes.len();
        if names.len() > 128 || total > 8 * 1024 * 1024 {
            return Err(format!("{name}: package size limit exceeded"));
        }
        if is_entry(name) {
            entries.push((name, bytes));
        }
    }
    let &[(entry, bytes)] = entries.as_slice() else {
        return Err(
            "Select one plugin folder containing exactly one .actPlugin file at its top level."
                .into(),
        );
    };
    if entry.contains('/') || entry.eq_ignore_ascii_case(".actPlugin") || bytes.len() > 256 * 1024 {
        return Err(format!("{entry}: invalid entry path or size"));
    }
    let source = std::str::from_utf8(bytes).map_err(|_| format!("{entry}: expected UTF-8"))?;
    let header = bytes[..bytes.len().min(8192)]
        .strip_prefix(b"/* actone")
        .and_then(|b| b.windows(2).position(|w| w == b"*/").map(|i| &b[..i]))
        .ok_or_else(|| format!("{entry}: missing or oversized actone header"))?;
    let manifest: Manifest = serde_json::from_slice(header).map_err(|e| format!("{entry}: {e}"))?;
    let m = &manifest;
    if !identifier(&m.id) {
        return Err(format!("{entry}: invalid id"));
    }
    if m.name.trim().is_empty() || m.name.len() > 120 || m.description.len() > 512 {
        return Err(format!("{entry}: invalid name or description"));
    }
    for (field, value) in [
        ("version", &m.version),
        ("minActOneVersion", &m.min_act_one_version),
    ] {
        Version::parse(value).map_err(|e| format!("{entry}: invalid {field}: {e}"))?;
    }
    super::interface::validate_fields(&m.settings)?;
    let mut ids = HashSet::new();
    if (m.commands.is_empty() && m.scope != "script")
        || m.commands.len() > 32
        || m.commands.iter().any(|c| {
            !identifier(&c.id)
                || !ids.insert(&c.id)
                || c.title.trim().is_empty()
                || c.title.len() > 120
                || c.shortcut.as_ref().is_some_and(|s| {
                    m.scope != "script"
                        || !s.strip_prefix("Ctrl+Alt+Shift+").is_some_and(|key| {
                            key.len() == 1 && key.as_bytes()[0].is_ascii_uppercase()
                        })
                })
        })
    {
        return Err(format!("{entry}: invalid or duplicate commands"));
    }
    let mut declared = HashSet::new();
    for asset in &m.assets {
        if !relative(asset) || !declared.insert(asset) || asset == entry {
            return Err(format!("{entry}: invalid asset: {asset}"));
        }
        if !files.iter().any(|(p, _)| p == asset) {
            return Err(format!(
                "{entry}: missing {asset}. Choose Import Plugin Folder and select the folder containing the entry and its assets."
            ));
        }
    }
    if declared.len() + 1 != files.len() {
        return Err(format!("{entry}: undeclared assets"));
    }
    let mut sorted: Vec<_> = files.iter().copied().collect();
    sorted.sort_by_key(|(name, _)| *name);
    let mut hasher = Sha256::new();
    for (name, bytes) in sorted {
        hasher.update(name.as_bytes());
        hasher.update([0]);
        hasher.update((bytes.len() as u64).to_le_bytes());
        hasher.update(bytes);
    }
    let digest = format!("{:x}", hasher.finalize());
    let stored_files = files
        .iter()
        .map(|(name, bytes)| (name.to_string(), bytes.to_vec()))
        .collect();

    Ok(Package {
        entry: entry.to_string(),
        source: source.to_string(),
        manifest,
        digest,
        files: stored_files,
    })
}

fn is_entry(name: &str) -> bool {
    name.rsplit_once('.')
        .is_some_and(|(_, ext)| ext.eq_ignore_ascii_case("actplugin"))
}

fn checked_metadata(path: &Path) -> Result<fs::Metadata, String> {
    let meta = fs::symlink_metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
    #[cfg(windows)]
    let linked = {
        use std::os::windows::fs::MetadataExt;
        // FILE_ATTRIBUTE_REPARSE_POINT includes directory junctions.
        meta.file_attributes() & 0x400 != 0
    };
    #[cfg(not(windows))]
    let linked = meta.is_symlink();
    if linked || !(meta.is_file() || meta.is_dir()) {
        return Err(format!(
            "{}: plugin packages cannot contain links or special files",
            path.display()
        ));
    }
    Ok(meta)
}

pub(super) struct Inventory {
    pub package: Package,
    pub files: Vec<(String, Vec<u8>)>,
}

// Read once so installation writes exactly the bytes and names we validated.
pub(super) fn inventory(root: &Path) -> Result<Inventory, String> {
    let mut files = Vec::new();
    // Reject a parent folder before opening any files in its subdirectories.
    if checked_metadata(root)?.is_dir() {
        let mut found = false;
        for item in fs::read_dir(root).map_err(|e| e.to_string())? {
            let entry = item.map_err(|e| e.to_string())?;
            if entry.file_name().to_str().is_some_and(is_entry) {
                if found {
                    return Err("Select a folder with only one .actPlugin entry.".into());
                }
                found = true;
            }
        }
        if !found {
            return Err("Select the folder containing the .actPlugin file directly.".into());
        }
    }
    // Keep only one iterator per directory level, even for large, invalid folders.
    let mut dirs: Vec<fs::ReadDir> = Vec::new();
    let mut next = Some(root.to_path_buf());
    let mut remaining = 8 * 1024 * 1024u64;
    loop {
        let path = if let Some(root) = next.take() {
            root
        } else if let Some(dir) = dirs.last_mut() {
            match dir.next() {
                Some(item) => item.map_err(|e| e.to_string())?.path(),
                None => {
                    dirs.pop();
                    continue;
                }
            }
        } else {
            break;
        };
        let meta = checked_metadata(&path)?;
        let rel = if path == root {
            if meta.is_dir() {
                String::new()
            } else {
                path.file_name()
                    .and_then(|s| s.to_str())
                    .ok_or("Invalid plugin file name")?
                    .to_owned()
            }
        } else {
            path.strip_prefix(root)
                .map_err(|e| e.to_string())?
                .to_str()
                .ok_or("Invalid plugin path")?
                .replace(std::path::MAIN_SEPARATOR, "/")
        };
        if !rel.is_empty() && !relative(&rel) {
            return Err(format!("Invalid plugin path: {rel}"));
        }
        if meta.is_dir() {
            dirs.push(fs::read_dir(&path).map_err(|e| format!("{}: {e}", path.display()))?);
            continue;
        }
        let limit = if is_entry(&rel) {
            remaining.min(256 * 1024)
        } else {
            remaining
        };
        if files.len() >= 128 || meta.len() > limit {
            return Err(format!("{rel}: package size limit exceeded"));
        }
        let mut data = Vec::new();
        fs::File::open(&path)
            .and_then(|file| file.take(limit + 1).read_to_end(&mut data))
            .map_err(|e| format!("{rel}: {e}"))?;
        if data.len() as u64 > limit {
            return Err(format!("{rel}: package size limit exceeded"));
        }
        remaining -= data.len() as u64;
        files.push((rel, data));
    }
    let refs: Vec<_> = files
        .iter()
        .map(|(name, data)| (name.as_str(), data.as_slice()))
        .collect();
    Ok(Inventory {
        package: parse(&refs)?,
        files,
    })
}

pub fn parse_dir(root: &Path) -> Result<Package, String> {
    inventory(root).map(|i| i.package)
}

impl Manifest {
    pub fn compatible(&self, app: &Version) -> Result<(), String> {
        let required = Version::parse(&self.min_act_one_version).map_err(|e| e.to_string())?;
        if app.cmp_precedence(&required).is_lt() {
            return Err(format!(
                "Requires ActOne {required} or later. You have {app}."
            ));
        }
        if self.api != 1 {
            return Err(format!(
                "Requires plugin API {}. ActOne supports API 1.",
                self.api
            ));
        }
        if self.scope != "project" && self.scope != "script" {
            return Err(format!("Unsupported scope: {}", self.scope));
        }
        let mut seen = HashSet::new();
        for p in &self.permissions {
            if (p != EXTRACT
                && p != SCRIPT_READ
                && p != SCRIPT_WRITE
                && p != SCRIPT_CREATE
                && p != STATUS_BAR
                && p != DECORATIONS
                && !matches!(
                    p.as_str(),
                    "ui.dialog"
                        | "ui.automatic"
                        | "ui.notifications"
                        | "ui.window"
                        | "ui.panel"
                        | "ui.popover"
                        | "ui.picker"
                        | "ui.commands"
                ))
                || !seen.insert(p)
            {
                return Err(format!(
                    "Unsupported or repeated permissions: {:?}",
                    self.permissions
                ));
            }
        }
        Ok(())
    }
}

pub fn discover(
    packages: impl IntoIterator<Item = Result<Package, String>>,
) -> Vec<Result<Package, String>> {
    let mut all: Vec<_> = packages.into_iter().collect();
    let mut seen = HashSet::new();
    let mut duplicates = HashSet::new();
    for p in all.iter().flatten() {
        if !seen.insert(p.manifest.id.clone()) {
            duplicates.insert(p.manifest.id.clone());
        }
    }
    for item in &mut all {
        if let Ok(p) = item
            && duplicates.contains(&p.manifest.id)
        {
            *item = Err(format!("{}: duplicate id {}", p.entry, p.manifest.id));
        }
    }
    all
}

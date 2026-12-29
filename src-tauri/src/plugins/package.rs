use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs,
    path::{Component, Path},
};

pub const EXTRACT: &str = "project.extractSavedBundle";
pub const SCRIPT_READ: &str = "script.read";
pub const STATUS_BAR: &str = "ui.statusBar";
pub const DECORATIONS: &str = "ui.decorations";
pub const OFFICIAL: &[(&str, &[u8])] = &[(
    "BundleExtractor.actPlugin",
    include_bytes!("../../../plugins/official/BundleExtractor.actPlugin"),
)];

#[derive(Clone, Deserialize, Serialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Command {
    pub id: String,
    pub title: String,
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
    pub commands: Vec<Command>,
    #[serde(default)]
    pub assets: Vec<String>,
}

pub struct Package {
    pub entry: String,
    pub source: String,
    pub manifest: Manifest,
    pub digest: String,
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
        if name.ends_with(".actPlugin") {
            entries.push((name, bytes));
        }
    }
    let &[(entry, bytes)] = entries.as_slice() else {
        return Err(format!("{:?}: expected one .actPlugin entry", names));
    };
    if entry.contains('/') || entry == ".actPlugin" || bytes.len() > 256 * 1024 {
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
    let mut ids = HashSet::new();
    if m.commands.is_empty()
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
        if !relative(asset)
            || !declared.insert(asset)
            || asset == entry
            || !files.iter().any(|(p, _)| p == asset)
        {
            return Err(format!("{entry}: invalid or missing assets: {asset}"));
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

    Ok(Package {
        entry: entry.to_string(),
        source: source.to_string(),
        manifest,
        digest,
    })
}

pub fn parse_dir(root: &Path) -> Result<Package, String> {
    let mut collected: Vec<(String, Vec<u8>)> = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    let mut total = 0usize;
    while let Some(dir) = stack.pop() {
        let entries = fs::read_dir(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        for entry in entries {
            let entry = entry.map_err(|e| format!("{}: {e}", dir.display()))?;
            let path = entry.path();
            let meta =
                fs::symlink_metadata(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            if meta.file_type().is_symlink() {
                return Err(format!(
                    "{}: symlinks are not allowed in plugins",
                    path.display()
                ));
            }
            if meta.is_dir() {
                stack.push(path);
            } else if meta.is_file() {
                total = total.saturating_add(meta.len() as usize);
                if collected.len() >= 128 || total > 8 * 1024 * 1024 {
                    return Err(format!("{}: package size limit exceeded", root.display()));
                }
                let rel = path
                    .strip_prefix(root)
                    .map_err(|e| e.to_string())?
                    .to_string_lossy()
                    .replace('\\', "/");
                let bytes = fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
                collected.push((rel, bytes));
            }
        }
    }
    let refs: Vec<(&str, &[u8])> = collected
        .iter()
        .map(|(name, bytes)| (name.as_str(), bytes.as_slice()))
        .collect();
    parse(&refs)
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
            if (p != EXTRACT && p != SCRIPT_READ && p != STATUS_BAR && p != DECORATIONS)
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

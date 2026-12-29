use semver::Version;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    path::{Component, Path},
};

pub const EXTRACT: &str = "project.extractSavedBundle";
pub const OFFICIAL: &[(&str, &[u8])] = &[(
    "BundleExtractor.actPlugin",
    include_bytes!("../../../plugins/official/BundleExtractor.actPlugin"),
)];

#[derive(Clone, Deserialize, Serialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Command {
    pub id: String,
    pub title: String,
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

pub struct Package<'a> {
    pub entry: &'a str,
    pub source: &'a str,
    pub manifest: Manifest,
}

fn identifier(id: &str) -> bool {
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
pub fn parse<'a>(files: &[(&'a str, &'a [u8])]) -> Result<Package<'a>, String> {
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
    Ok(Package {
        entry,
        source,
        manifest,
    })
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
        if self.scope != "project" {
            return Err(format!("Unsupported scope: {}", self.scope));
        }
        if self.permissions.len() > 1 || self.permissions.iter().any(|p| p != EXTRACT) {
            return Err(format!(
                "Unsupported or repeated permissions: {:?}",
                self.permissions
            ));
        }
        Ok(())
    }
}

pub fn discover<'a>(
    packages: impl IntoIterator<Item = Result<Package<'a>, String>>,
) -> Vec<Result<Package<'a>, String>> {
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

//! Only the fixed distribution origin and signed, content-addressed packages are trusted.
use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use ring::signature::{ED25519, UnparsedPublicKey};
use sha2::{Digest, Sha256};
use std::io::{Cursor, Read, Write};

const ROOT: &str = "https://raw.githubusercontent.com/BeetleBot/ActOnePlugins/dist/Dist";
const KEY: &str = "bwH2DyYF5zpwePlp9WDOIDdEKPICRuBGz/ipdK2+7zI=";
const CATALOG_LIMIT: usize = 2 * 1024 * 1024;
const ZIP_LIMIT: usize = 9 * 1024 * 1024;

#[derive(Deserialize)]
struct Envelope {
    payload: String,
    signature: String,
}

#[derive(Deserialize)]
struct Registry {
    schema: u32,
    serial: u64,
    plugins: Vec<Item>,
}

#[derive(Serialize, Deserialize)]
pub struct Item {
    manifest: Manifest,
    source: String,
    author: String,
    digest: String,
    sha256: String,
    #[serde(skip_deserializing)]
    error: Option<String>,
    #[serde(skip_deserializing)]
    update: bool,
    #[serde(skip_deserializing)]
    migrate: bool,
}

#[derive(Serialize)]
pub struct Catalog {
    plugins: Vec<Item>,
    warning: Option<String>,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn verify(bytes: &[u8], key: &[u8]) -> HostResult<Registry> {
    let envelope: Envelope = serde_json::from_slice(bytes).map_err(err)?;
    UnparsedPublicKey::new(&ED25519, key)
        .verify(
            envelope.payload.as_bytes(),
            &STANDARD.decode(envelope.signature).map_err(err)?,
        )
        .map_err(|_| "Invalid plugin catalog signature")?;
    let registry: Registry = serde_json::from_str(&envelope.payload).map_err(err)?;
    let mut ids = HashSet::new();
    if registry.schema != 1
        || registry.plugins.iter().any(|item| {
            let id = &item.manifest.id;
            !package::identifier(id)
                || !ids.insert(id)
                || !matches!(item.source.as_str(), "Official" | "Community")
                || id.starts_with("actone.") != (item.source == "Official")
                || [&item.digest, &item.sha256]
                    .iter()
                    .any(|h| h.len() != 64 || !h.bytes().all(|b| b.is_ascii_hexdigit()))
        })
    {
        return Err("Invalid plugin catalog".into());
    }
    Ok(registry)
}

fn registry(bytes: &[u8]) -> HostResult<Registry> {
    verify(bytes, &STANDARD.decode(KEY).map_err(err)?)
}

async fn download(file: &str, limit: usize) -> HostResult<Vec<u8>> {
    let mut response = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(err)?
        .get(format!("{ROOT}/{file}"))
        .send()
        .await
        .map_err(err)?
        .error_for_status()
        .map_err(err)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(err)? {
        if bytes.len() + chunk.len() > limit {
            return Err("Plugin download exceeds size limit".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

fn unpack(bytes: &[u8], item: &Item) -> HostResult<Package> {
    if format!("{:x}", Sha256::digest(bytes)) != item.sha256 {
        return Err("Plugin checksum mismatch".into());
    }
    // Never extract archive paths onto the filesystem.
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(err)?;
    if archive.len() > 128 {
        return Err("Too many plugin files".into());
    }
    let mut remaining = 8 * 1024 * 1024;
    let mut files = Vec::new();
    for i in 0..archive.len() {
        let file = archive.by_index(i).map_err(err)?;
        if !file.is_file() || file.is_symlink() || file.enclosed_name().is_none() {
            return Err("Invalid plugin archive entry".into());
        }
        let name = file.name().to_owned();
        let mut data = Vec::new();
        file.take(remaining + 1)
            .read_to_end(&mut data)
            .map_err(err)?;
        remaining = remaining
            .checked_sub(data.len() as u64)
            .ok_or("Plugin too large")?;
        files.push((name, data));
    }
    let pkg = package::parse(
        &files
            .iter()
            .map(|(n, d)| (n.as_str(), d.as_slice()))
            .collect::<Vec<_>>(),
    )?;
    if pkg.digest != item.digest
        || serde_json::to_value(&pkg.manifest).map_err(err)?
            != serde_json::to_value(&item.manifest).map_err(err)?
    {
        return Err("Catalog and plugin do not match".into());
    }
    Ok(pkg)
}

fn persist(path: &Path, parts: &[&[u8]]) -> HostResult<()> {
    let parent = path.parent().ok_or("Invalid catalog path")?;
    fs::create_dir_all(parent).map_err(err)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent).map_err(err)?;
    for part in parts {
        tmp.write_all(part).map_err(err)?;
    }
    tmp.as_file().sync_all().map_err(err)?;
    tmp.persist(path).map_err(err)?;
    Ok(())
}

fn kind(id: &str) -> SourceKind {
    if id.starts_with("actone.") {
        SourceKind::Official
    } else {
        SourceKind::Community
    }
}

impl Host {
    fn catalog_path(&self) -> PathBuf {
        self.base_dir().join("registry.json")
    }
    fn installed_path(&self, id: &str) -> PathBuf {
        self.base_dir().join("catalog").join(format!("{id}.plugin"))
    }

    pub(super) fn reserved_id(&self, id: &str) -> bool {
        id.starts_with("actone.")
            || self
                .entries
                .get(id)
                .is_some_and(|e| e.kind != SourceKind::Local)
    }

    pub(super) fn register_catalog(&mut self, package: Package, kind: SourceKind) {
        let id = package.manifest.id.clone();
        let enabled = self.grants.get(&id) == Some(&grant(kind, &package));
        let store = Arc::new(Mutex::new(PluginStore::new(Some(self.data_dir(&id)))));
        self.stop_jobs_for(&id);
        self.entries.insert(
            id,
            Entry {
                package,
                kind,
                enabled,
                store,
                local_dir: None,
                error: None,
                faults: 0,
            },
        );
    }

    pub(super) fn load_catalog_installs(&mut self) {
        self.load_verified(registry);
    }

    fn load_verified(&mut self, read_registry: impl Fn(&[u8]) -> HostResult<Registry>) {
        let Ok(dir) = fs::read_dir(self.base_dir().join("catalog")) else {
            return;
        };
        for file in dir.flatten() {
            let path = file.path();
            if path.extension().and_then(|s| s.to_str()) != Some("plugin") {
                continue;
            }
            let Some(id) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let load = || -> HostResult<Package> {
                if file.metadata().map_err(err)?.len() > (CATALOG_LIMIT + ZIP_LIMIT + 1) as u64 {
                    return Err("Invalid package size".into());
                }
                let bytes = fs::read(&path).map_err(err)?;
                let split = bytes
                    .iter()
                    .position(|&c| c == b'\n')
                    .ok_or("Missing catalog")?;
                let item = read_registry(&bytes[..split])?
                    .plugins
                    .into_iter()
                    .find(|i| i.manifest.id == id)
                    .ok_or("Unknown plugin")?;
                unpack(&bytes[split + 1..], &item)
            };
            match load() {
                Ok(pkg) => self.register_catalog(pkg, kind(id)),
                Err(e) => self.errors.push(format!("{id}: {e}")),
            }
        }
    }

    pub(super) fn remove_catalog(&mut self, id: &str) -> HostResult<()> {
        let mut grants = self.grants.clone();
        grants.remove(id);
        Self::persist_grants(&self.path, &grants)?;
        self.grants = grants;
        self.stop_jobs_for(id);
        if let Some(entry) = self.entries.get_mut(id) {
            entry.enabled = false;
        }
        fs::remove_file(self.installed_path(id)).map_err(err)?;
        self.entries.remove(id);
        Ok(())
    }

    fn describe(&self, item: &mut Item) {
        let m = &item.manifest;
        item.error = m.compatible(&self.app).err();
        if self.safe {
            item.error = Some("Restart without --disable-plugins to install plugins.".into());
            return;
        }
        if let Some(e) = self.entries.get(&m.id) {
            if e.kind == SourceKind::Local {
                item.error = Some("Remove the local copy before installing this plugin.".into());
                return;
            }
            let old = &e.package.manifest.version;
            if let (Ok(new), Ok(old)) = (Version::parse(&m.version), Version::parse(old)) {
                if new.cmp_precedence(&old).is_lt() {
                    item.error = Some("A newer version is already installed.".into());
                }
                item.update = item.error.is_none() && e.package.digest != item.digest;
            }
        } else {
            item.migrate = !self.safe
                && item.error.is_none()
                && item.source == "Official"
                && self.grants.get(&m.id)
                    == Some(&format!("official:{}:{}:{}", m.id, m.version, item.digest));
        }
    }
}

#[tauri::command]
pub async fn plugin_catalog(state: State<'_, Plugins>) -> HostResult<Catalog> {
    let fetched = download("registry.json", CATALOG_LIMIT).await;
    let h = state.lock().unwrap();
    let path = h.catalog_path();
    let cached = fs::read(&path).ok().and_then(|bytes| registry(&bytes).ok());
    let result = fetched.and_then(|bytes| {
        let reg = registry(&bytes)?;
        if cached.as_ref().is_some_and(|c| c.serial > reg.serial) {
            return Err("Outdated plugin catalog".into());
        }
        persist(&path, &[&bytes])?;
        Ok(reg)
    });
    let (mut reg, warning) = match result {
        Ok(reg) => (reg, None),
        Err(e) => (
            cached.ok_or_else(|| format!("Could not refresh plugins. {e}"))?,
            Some(format!("Showing saved catalog. {e}")),
        ),
    };
    for item in &mut reg.plugins {
        h.describe(item);
    }
    Ok(Catalog {
        plugins: reg.plugins,
        warning,
    })
}

#[tauri::command]
pub async fn plugin_install_catalog(
    app: tauri::AppHandle,
    state: State<'_, Plugins>,
    id: String,
    digest: String,
) -> HostResult<()> {
    let path = state.lock().unwrap().catalog_path();
    let proof = fs::read(&path).map_err(err)?;
    let mut item = registry(&proof)?
        .plugins
        .into_iter()
        .find(|i| i.manifest.id == id && i.digest == digest)
        .ok_or("Catalog changed. Check for updates again.")?;
    let bytes = download(&format!("Packages/{}.zip", item.sha256), ZIP_LIMIT).await?;
    let pkg = unpack(&bytes, &item)?;
    {
        let mut h = state.lock().unwrap();
        h.describe(&mut item);
        if let Some(e) = item.error {
            return Err(e);
        }
        if fs::read(path).map_err(err)? != proof {
            return Err("Catalog changed. Try again.".into());
        }
        persist(&h.installed_path(&id), &[&proof, b"\n", &bytes])?;
        h.register_catalog(pkg, kind(&id));
        h.errors.retain(|e| !e.starts_with(&format!("{id}: ")));
    }
    let _ = app.emit("plugins-changed", ());
    let _ = app.emit("plugin-ui-changed", ());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::signature::{Ed25519KeyPair, KeyPair};
    use serde_json::json;
    use zip::{ZipWriter, write::SimpleFileOptions};

    fn sample() -> (Item, Vec<u8>) {
        let source = br#"/* actone
{"id":"demo.sample","name":"Sample","version":"1.0.0","api":1,"scope":"script","minActOneVersion":"0.9.0","permissions":[]}
*/"#;
        let name = "Demo.actPlugin";
        let pkg = package::parse(&[(name, source)]).unwrap();
        let mut zip = ZipWriter::new(Cursor::new(vec![]));
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(source).unwrap();
        let bytes = zip.finish().unwrap().into_inner();
        (
            Item {
                manifest: pkg.manifest,
                source: "Community".into(),
                author: "Author".into(),
                digest: pkg.digest,
                sha256: format!("{:x}", Sha256::digest(&bytes)),
                error: None,
                update: false,
                migrate: false,
            },
            bytes,
        )
    }

    #[test]
    fn rejects_tampering_wrong_authority_and_duplicate_ids() {
        let key = Ed25519KeyPair::from_seed_unchecked(&[42; 32]).unwrap();
        let (item, _) = sample();
        let signed = |payload: serde_json::Value| {
            let payload = payload.to_string();
            let sig = STANDARD.encode(key.sign(payload.as_bytes()).as_ref());
            json!({"payload":payload,"signature":sig}).to_string()
        };
        let check = |s: &str| verify(s.as_bytes(), key.public_key().as_ref());
        let valid = signed(json!({"schema":1,"serial":5,"plugins":[item]}));
        assert!(check(&valid).is_ok());
        assert!(check(&valid.replace("Sample", "Changed")).is_err());
        assert!(registry(valid.as_bytes()).is_err());
        assert!(
            check(&signed(
                json!({"schema":1,"serial":5,"plugins":[item,item]})
            ))
            .is_err()
        );
        let mut fake = item;
        fake.source = "Official".into();
        assert!(check(&signed(json!({"schema":1,"serial":5,"plugins":[fake]}))).is_err());
    }

    #[test]
    fn rejects_changed_archives_and_manifest_substitution() {
        let (mut item, mut bytes) = sample();
        assert!(unpack(&bytes, &item).is_ok());
        item.manifest.permissions.push("script.write".into());
        assert!(unpack(&bytes, &item).is_err());
        bytes[10] ^= 1;
        assert_eq!(
            unpack(&bytes, &item).err().unwrap(),
            "Plugin checksum mismatch"
        );
    }

    #[test]
    fn same_version_updates_require_new_grants_and_downgrades_are_blocked() {
        let dir = tempfile::tempdir().unwrap();
        let mut h = Host::new(Version::new(1, 0, 0), dir.path().join("grants"), false);
        let (mut item, bytes) = sample();
        let id = item.manifest.id.clone();
        h.register_catalog(unpack(&bytes, &item).unwrap(), SourceKind::Community);
        h.toggle(&id, true).unwrap();
        h.register_catalog(unpack(&bytes, &item).unwrap(), SourceKind::Community);
        assert!(h.entries[&id].enabled);
        h.describe(&mut item);
        assert!(!item.update);
        let mut pkg = unpack(&bytes, &item).unwrap();
        item.digest = "a".repeat(64);
        h.describe(&mut item);
        assert!(item.update);
        pkg.digest = item.digest.clone();
        h.register_catalog(pkg, SourceKind::Community);
        assert!(!h.entries[&id].enabled);
        item.manifest.version = "0.8.0".into();
        h.describe(&mut item);
        assert!(item.error.is_some());
    }

    #[test]
    fn offline_restart_rechecks_signature_package_and_saved_approval() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("prefs");
        let key = Ed25519KeyPair::from_seed_unchecked(&[41; 32]).unwrap();
        let (item, bytes) = sample();
        let id = &item.manifest.id;
        let payload = json!({"schema":1,"serial":1,"plugins":[item]}).to_string();
        let signature = STANDARD.encode(key.sign(payload.as_bytes()).as_ref());
        let proof = json!({"signature":signature,"payload":payload}).to_string();
        let read = |s: &[u8]| verify(s, key.public_key().as_ref());
        let mut host = Host::new(Version::new(1, 0, 0), path.clone(), false);
        assert!(host.entries.is_empty());
        let file = host.installed_path(id);
        persist(&file, &[proof.as_bytes(), b"\n", &bytes]).unwrap();
        host.load_verified(read);
        host.toggle(id, true).unwrap();
        drop(host);
        let mut restarted = Host::new(Version::new(1, 0, 0), path, false);
        // A testing key must never be accepted by the production host.
        assert!(restarted.entries.is_empty());
        restarted.load_verified(read);
        assert!(restarted.entries[id].enabled);
        restarted.remove_catalog(id).unwrap();
        assert!(!file.exists() && !restarted.grants.contains_key(id));
        persist(&file, &[proof.as_bytes(), b"\n", &bytes, b"changed"]).unwrap();
        restarted.load_verified(read);
        assert!(restarted.entries.is_empty());
    }

    #[test]
    fn migration_only_restores_matching_official_grants() {
        let dir = tempfile::tempdir().unwrap();
        let mut h = Host::new(Version::new(1, 0, 0), dir.path().join("prefs"), false);
        let (mut item, _) = sample();
        item.manifest.id = "actone.probe".into();
        item.source = "Official".into();
        h.grants.insert(
            item.manifest.id.clone(),
            format!("official:actone.probe:1.0.0:{}", item.digest),
        );
        h.describe(&mut item);
        assert!(item.migrate);
        item.digest = "different".into();
        h.describe(&mut item);
        assert!(!item.migrate);
    }

    #[cfg(feature = "catalog-integration")]
    #[test]
    fn publisher_packages_match_the_desktop_parser() {
        let root = PathBuf::from(std::env::var_os("ACTONE_PLUGINS").expect("Set ACTONE_PLUGINS"));
        let tmp = tempfile::tempdir().unwrap();
        let result = std::process::Command::new("python3")
            .current_dir(root)
            .args([
                "-c",
                r#"import json,sys
from pathlib import Path
from scripts.publish import build
out = Path(sys.argv[1])
(out / "items.json").write_text(json.dumps(build(Path("Plugins"),out)))"#,
            ])
            .arg(tmp.path())
            .status()
            .unwrap();
        assert!(result.success());
        let items: Vec<Item> =
            serde_json::from_slice(&fs::read(tmp.path().join("items.json")).unwrap()).unwrap();
        assert!(items.len() >= 3);
        for item in items {
            let bytes = fs::read(
                tmp.path()
                    .join("Packages")
                    .join(format!("{}.zip", item.sha256)),
            )
            .unwrap();
            let pkg = unpack(&bytes, &item).unwrap();
            pkg.manifest
                .compatible(&Version::parse(env!("CARGO_PKG_VERSION")).unwrap())
                .unwrap();
        }
    }
}

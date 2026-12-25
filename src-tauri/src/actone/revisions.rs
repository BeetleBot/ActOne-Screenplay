use super::{Entries, ScriptInfo};
use serde_json::{Value, json};
use std::collections::BTreeSet;

fn source_id(text: &str) -> String {
    format!(
        "{:08x}",
        crc32fast::hash(text.replace("\r\n", "\n").as_bytes())
    )
}

fn path(id: &str) -> String {
    format!("revisions/{id}.json")
}

fn safe(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
}

pub(super) fn write(scripts: &[ScriptInfo], entries: &mut Entries) -> Result<Vec<Value>, String> {
    let mut ids = BTreeSet::new();
    let mut manifest = Vec::new();
    for (index, script) in scripts.iter().enumerate() {
        let id = script
            .id
            .clone()
            .unwrap_or_else(|| format!("legacy-{}", index + 1));
        if !safe(&id) || !ids.insert(id.clone()) || script.file_name.starts_with("revisions/") {
            return Err("Invalid or duplicate document identifier or reserved path".into());
        }
        let kind = if script.kind.is_empty() {
            "fountain"
        } else {
            &script.kind
        };
        if let Some(data) = &script.revisions {
            if kind != "fountain" {
                return Err("Only screenplays support revision records".into());
            }
            crate::revisions::validate_marks(data, &script.content)?;
            let record = json!({"sourceCrc32":source_id(&script.content),"data":data});
            entries.insert(
                path(&id),
                serde_json::to_vec(&record).map_err(|e| e.to_string())?,
            );
        }
        manifest.push(json!({"id":id,"name":script.name,"file":script.file_name,"type":kind}));
    }
    Ok(manifest)
}

pub(super) fn read(scripts: &mut [ScriptInfo], entries: &Entries) -> Result<(), String> {
    let mut ids = BTreeSet::new();
    let mut remaining: BTreeSet<_> = entries
        .keys()
        .filter(|k| k.starts_with("revisions/") && !k.ends_with('/'))
        .collect();
    for (index, script) in scripts.iter_mut().enumerate() {
        let original = script.id.is_some();
        let id = script
            .id
            .get_or_insert_with(|| format!("legacy-{}", index + 1));
        if !safe(id) || !ids.insert(id.clone()) {
            return Err("Ambiguous document identifier".into());
        }
        let key = path(id);
        if !original || script.kind != "fountain" || !remaining.remove(&key) {
            continue;
        }
        let record: Value = serde_json::from_slice(&entries[&key]).map_err(|e| e.to_string())?;
        if record["sourceCrc32"] != source_id(&script.content) {
            return Err("Revision marks belong to different text".into());
        }
        crate::revisions::validate_marks(&record["data"], &script.content)?;
        script.revisions = Some(record["data"].clone());
    }
    if !remaining.is_empty() {
        return Err("Unrecognized revision record".into());
    }
    Ok(())
}

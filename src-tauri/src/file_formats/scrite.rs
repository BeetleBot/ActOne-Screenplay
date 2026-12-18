use crate::pdf::rich_string::RichString;
use crate::pdf::screenplay::{Dialogue, DialogueElement, Element, Screenplay, TitlePage};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::{Cursor, Read, Write},
};

fn str_field(obj: &Value, key: &str) -> String {
    obj.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("")
        .to_string()
}

fn format_title_page_value(key: &str, value: &str) -> Option<String> {
    let normalized = value.replace("\r\n", "\n");
    let lines: Vec<&str> = normalized
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    if lines.is_empty() {
        return None;
    }
    if lines.len() == 1 {
        return Some(format!("{key}: {}", lines[0]));
    }
    let mut out = format!("{key}: {}", lines[0]);
    for line in &lines[1..] {
        out.push_str("\n   ");
        out.push_str(line);
    }
    Some(out)
}

fn build_title_page(screenplay: Option<&Value>) -> Vec<String> {
    let Some(sp) = screenplay else {
        return Vec::new();
    };
    let mut entries = Vec::new();
    for (label, key) in [
        ("Title", "title"),
        ("Subtitle", "subtitle"),
        ("Author", "author"),
        ("Source", "basedOn"),
        ("Draft date", "version"),
    ] {
        let val = str_field(sp, key);
        if let Some(formatted) = format_title_page_value(label, &val) {
            entries.push(formatted);
        }
    }

    let contact_parts: Vec<String> = ["contact", "address", "email", "phoneNumber", "website"]
        .into_iter()
        .map(|k| str_field(sp, k))
        .filter(|v| !v.is_empty())
        .collect();
    if !contact_parts.is_empty() {
        if let Some(formatted) = format_title_page_value("Contact", &contact_parts.join("\n")) {
            entries.push(formatted);
        }
    }
    entries
}

fn build_heading_text(heading: Option<&Value>) -> String {
    let Some(h) = heading else {
        return String::new();
    };
    if h.get("enabled").and_then(Value::as_bool) == Some(false) {
        return String::new();
    }

    let loc_type = str_field(h, "locationType");
    let loc = str_field(h, "location");
    let moment = str_field(h, "moment");

    let mut combined = if !loc_type.is_empty() && !loc.is_empty() {
        format!("{}. {loc}", loc_type.trim_end_matches('.'))
    } else {
        format!("{loc_type}{loc}").trim().to_string()
    };

    if !moment.is_empty() {
        if combined.is_empty() {
            combined = moment;
        } else {
            combined = format!("{combined} - {moment}");
        }
    }

    if !combined.is_empty() {
        return combined;
    }
    let text = str_field(h, "text");
    if !text.is_empty() {
        return text;
    }
    str_field(h, "displayText")
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ElementKind {
    Action,
    Character,
    Dialogue,
    Parenthetical,
    Shot,
    Transition,
    Heading,
}

fn normalize_element_type(val: Option<&Value>) -> ElementKind {
    let Some(v) = val else {
        return ElementKind::Action;
    };
    if let Some(n) = v.as_i64() {
        return match n {
            1 => ElementKind::Character,
            2 => ElementKind::Dialogue,
            3 => ElementKind::Parenthetical,
            4 => ElementKind::Shot,
            5 => ElementKind::Transition,
            6 => ElementKind::Heading,
            _ => ElementKind::Action,
        };
    }
    match v.as_str().unwrap_or("").trim().to_lowercase().as_str() {
        "character" => ElementKind::Character,
        "dialogue" => ElementKind::Dialogue,
        "parenthetical" => ElementKind::Parenthetical,
        "shot" => ElementKind::Shot,
        "transition" => ElementKind::Transition,
        "heading" | "scene heading" => ElementKind::Heading,
        _ => ElementKind::Action,
    }
}

fn append_scene(lines: &mut Vec<String>, scene: &Value, user_scene_number: &str) {
    let heading_text = build_heading_text(scene.get("heading"));
    if !heading_text.is_empty() {
        let mut line = if heading_text.starts_with('.') {
            heading_text
        } else {
            format!(".{heading_text}")
        };
        if !user_scene_number.is_empty() {
            line = format!("{line} #{user_scene_number}#");
        }
        lines.push(String::new());
        lines.push(line);
        lines.push(String::new());
    }

    let raw_synopsis = {
        let s = str_field(scene, "synopsis");
        if s.is_empty() {
            str_field(scene, "title")
        } else {
            s
        }
    };
    if !raw_synopsis.is_empty() {
        for syn_line in raw_synopsis.replace("\r\n", "\n").lines() {
            let trimmed = syn_line.trim();
            if !trimmed.is_empty() {
                lines.push(format!("= {trimmed}"));
            }
        }
        lines.push(String::new());
    }

    let Some(elements) = scene.get("elements").and_then(Value::as_array) else {
        return;
    };
    for (i, el) in elements.iter().enumerate() {
        let text = el
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or("")
            .replace("\r\n", "\n");
        let text = text.trim();
        if text.is_empty() {
            continue;
        }

        let kind = normalize_element_type(el.get("type"));
        let next_kind = elements.get(i + 1).map(|n| normalize_element_type(n.get("type")));
        let is_dialogue_cont = matches!(
            next_kind,
            Some(ElementKind::Dialogue | ElementKind::Parenthetical)
        );

        match kind {
            ElementKind::Heading => {
                lines.push(String::new());
                lines.push(if text.starts_with('.') {
                    text.to_string()
                } else {
                    format!(".{text}")
                });
                lines.push(String::new());
            }
            ElementKind::Character => {
                lines.push(String::new());
                let clean = text.strip_prefix('@').map(str::trim).unwrap_or(text);
                lines.push(format!("@{}", clean.to_uppercase()));
            }
            ElementKind::Parenthetical => {
                let inner = text.trim_start_matches('(').trim_end_matches(')').trim();
                lines.push(format!("({inner})"));
                if !is_dialogue_cont {
                    lines.push(String::new());
                }
            }
            ElementKind::Dialogue => {
                lines.push(text.to_string());
                if !is_dialogue_cont {
                    lines.push(String::new());
                }
            }
            ElementKind::Shot => {
                lines.push(String::new());
                let clean = text.trim_start_matches('!').trim();
                lines.push(format!("!! {clean}"));
                lines.push(String::new());
            }
            ElementKind::Transition => {
                lines.push(String::new());
                let clean = text.trim_start_matches('>').trim();
                lines.push(format!("> {clean}"));
                lines.push(String::new());
            }
            ElementKind::Action => {
                lines.push(if text.starts_with('!') {
                    text.to_string()
                } else {
                    format!("!{text}")
                });
                lines.push(String::new());
            }
        }
    }
}

fn is_break_element(el: &Value) -> bool {
    if let Some(et) = el.get("elementType") {
        if et.as_str() == Some("BreakElementType") || et.as_i64() == Some(1) {
            return true;
        }
        if et.as_str() == Some("SceneElementType") || et.as_i64() == Some(0) {
            return false;
        }
    }
    el.get("breakType").and_then(Value::as_i64).is_some_and(|b| b >= 0)
        && str_field(el, "sceneID").is_empty()
}

fn format_break_line(el: &Value) -> String {
    let is_episode = match el.get("breakType") {
        Some(v) if v.as_i64() == Some(1) => true,
        Some(v) => matches!(
            v.as_str().unwrap_or("").trim().to_lowercase().as_str(),
            "episode" | "chapter"
        ),
        None => false,
    };
    let prefix = if is_episode { "##" } else { "#" };
    let title = str_field(el, "breakTitle");
    let subtitle = str_field(el, "breakSubtitle");
    let scene_id = str_field(el, "sceneID");
    let mut label = if !title.is_empty() {
        title
    } else if !subtitle.is_empty() {
        subtitle.clone()
    } else if !scene_id.is_empty() {
        scene_id
    } else if is_episode {
        "EPISODE".to_string()
    } else {
        "ACT".to_string()
    };
    if !subtitle.is_empty() && subtitle.to_lowercase() != label.to_lowercase() {
        label = format!("{label} - {subtitle}");
    }
    format!("{prefix} {label}")
}

pub fn import_json(json_text: &str) -> Result<String, String> {
    let doc: Value =
        serde_json::from_str(json_text).map_err(|e| format!("Invalid Scrite JSON: {e}"))?;

    let mut lines: Vec<String> = Vec::new();
    let title_entries = build_title_page(doc.get("screenplay"));
    if !title_entries.is_empty() {
        lines.push(title_entries.join("\n"));
        lines.push(String::new());
    }

    let structure_elements = doc
        .get("structure")
        .and_then(|s| s.get("elements"))
        .and_then(Value::as_array);

    let mut scene_by_id: HashMap<String, &Value> = HashMap::new();
    if let Some(items) = structure_elements {
        for item in items {
            if let Some(scene) = item.get("scene") {
                let id = str_field(scene, "id");
                let key = if id.is_empty() { str_field(item, "id") } else { id };
                if !key.is_empty() {
                    scene_by_id.insert(key, scene);
                }
            }
        }
    }

    let screenplay_elements = doc
        .get("screenplay")
        .and_then(|s| s.get("elements"))
        .and_then(Value::as_array);

    if let Some(sp_els) = screenplay_elements.filter(|a| !a.is_empty()) {
        for el in sp_els {
            if el.get("omitted").and_then(Value::as_bool) == Some(true) {
                continue;
            }
            if is_break_element(el) {
                lines.push(String::new());
                lines.push(format_break_line(el));
                lines.push(String::new());
                continue;
            }
            let scene_id = str_field(el, "sceneID");
            let scene = scene_by_id
                .get(&scene_id)
                .copied()
                .or_else(|| el.get("scene"));
            if let Some(scene) = scene {
                let user_num = str_field(el, "userSceneNumber");
                append_scene(&mut lines, scene, &user_num);
            }
        }
    } else if let Some(items) = structure_elements {
        for item in items {
            if let Some(scene) = item.get("scene") {
                append_scene(&mut lines, scene, "");
            }
        }
    }

    let joined = lines.join("\n");
    let mut result = String::with_capacity(joined.len());
    let mut blank_run = 0usize;
    for line in joined.split('\n') {
        if line.is_empty() {
            blank_run += 1;
            if blank_run <= 2 {
                if !result.is_empty() {
                    result.push('\n');
                }
            }
        } else {
            blank_run = 0;
            if !result.is_empty() {
                result.push('\n');
            }
            result.push_str(line);
        }
    }
    Ok(result.trim().to_string())
}

pub fn import(bytes: &[u8]) -> Result<String, String> {
    let text = String::from_utf8_lossy(bytes);
    let trimmed = text.trim_start_matches('\u{feff}').trim_start();
    if trimmed.starts_with('{') {
        return import_json(trimmed);
    }

    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Invalid Scrite archive: {e}"))?;

    let mut has_header = false;
    let mut has_encrypted = false;
    let mut target_index: Option<usize> = None;

    for i in 0..archive.len() {
        let Ok(file) = archive.by_index(i) else {
            continue;
        };
        let name = file.name().to_string();
        let lower = name.to_lowercase();
        if name == "_header.json" || lower.ends_with("/_header.json") {
            has_header = true;
            target_index = Some(i);
            break;
        }
        if name == "_header.json_encrypted" {
            has_encrypted = true;
        }
        if target_index.is_none()
            && (name == "document.json"
                || (lower.ends_with(".json") && !lower.ends_with("_entries.json")))
        {
            target_index = Some(i);
        }
    }

    if has_encrypted && !has_header {
        return Err("Encrypted .scrite files are not supported.".into());
    }

    let index = target_index.ok_or("No document JSON found inside .scrite archive")?;
    let mut json_text = String::new();
    archive
        .by_index(index)
        .map_err(|e| e.to_string())?
        .read_to_string(&mut json_text)
        .map_err(|e| e.to_string())?;

    import_json(json_text.trim_start_matches('\u{feff}'))
}

fn join_rich(items: &[RichString]) -> String {
    items
        .iter()
        .map(|r| r.to_plain_string().trim().to_string())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

fn build_title_page_fields(tp: Option<&TitlePage>) -> (String, String, String, String, String, String) {
    let Some(tp) = tp else {
        return (
            String::new(),
            String::new(),
            String::new(),
            String::new(),
            String::new(),
            String::new(),
        );
    };
    let title = join_rich(&tp.title);
    let subtitle = tp
        .extras
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case("subtitle"))
        .map(|(_, v)| join_rich(v))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| join_rich(&tp.credit));
    let author = join_rich(&tp.authors);
    let based_on = join_rich(&tp.source);
    let version = join_rich(&tp.draft_date);
    let contact = join_rich(&tp.contact);
    (title, subtitle, author, based_on, version, contact)
}

fn split_scene_heading(raw: &str) -> (String, String, String) {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return (String::new(), String::new(), String::new());
    }

    let upper = trimmed.to_uppercase();
    let prefixes = [
        "INT./EXT.",
        "INT/EXT.",
        "INT./EXT",
        "INT/EXT",
        "I/E.",
        "I/E ",
        "INT.",
        "EXT.",
        "INT ",
        "EXT ",
    ];

    let mut loc_type = String::new();
    let mut rest = trimmed;
    for prefix in prefixes {
        if upper.starts_with(prefix) {
            let raw_prefix = trimmed[..prefix.len()].trim();
            loc_type = raw_prefix.trim_end_matches('.').to_string();
            rest = trimmed[prefix.len()..].trim();
            break;
        }
    }

    let (location, moment) = if let Some(idx) = rest.rfind(" - ") {
        (rest[..idx].trim().to_string(), rest[idx + 3..].trim().to_string())
    } else if let Some(idx) = rest.rfind(" — ") {
        (rest[..idx].trim().to_string(), rest[idx + 4..].trim().to_string())
    } else {
        (rest.to_string(), String::new())
    };

    (loc_type, location, moment)
}

struct SceneBuilder {
    id: String,
    user_scene_number: Option<String>,
    heading_enabled: bool,
    location_type: String,
    location: String,
    moment: String,
    synopses: Vec<String>,
    elements: Vec<Value>,
}

impl SceneBuilder {
    fn new(id: String, heading_enabled: bool) -> Self {
        Self {
            id,
            user_scene_number: None,
            heading_enabled,
            location_type: String::new(),
            location: String::new(),
            moment: String::new(),
            synopses: Vec::new(),
            elements: Vec::new(),
        }
    }

    fn to_structure_element(&self) -> Value {
        let synopsis = self.synopses.join("\n");
        json!({
            "id": self.id,
            "scene": {
                "id": self.id,
                "enabled": true,
                "type": "Standard",
                "title": synopsis,
                "synopsis": synopsis,
                "heading": {
                    "enabled": self.heading_enabled,
                    "locationType": self.location_type,
                    "location": self.location,
                    "moment": self.moment,
                },
                "elements": self.elements,
            }
        })
    }

    fn to_screenplay_element(&self) -> Value {
        let mut obj = json!({
            "elementType": "SceneElementType",
            "breakType": -1,
            "omitted": false,
            "sceneID": self.id,
        });
        if let Some(num) = &self.user_scene_number {
            if !num.is_empty() {
                obj["userSceneNumber"] = Value::String(num.clone());
            }
        }
        obj
    }
}

fn push_dialogue(elements: &mut Vec<Value>, d: &Dialogue) {
    let char_name = d.character.to_plain_string().trim().to_string();
    let full_char = match &d.extension {
        Some(ext) if !ext.to_plain_string().trim().is_empty() => {
            format!("{char_name} ({})", ext.to_plain_string().trim())
        }
        _ => char_name,
    };
    if !full_char.is_empty() {
        elements.push(json!({ "type": "Character", "text": full_char }));
    }
    for item in &d.elements {
        match item {
            DialogueElement::Parenthetical(p) => {
                let text = p.to_plain_string().trim().to_string();
                if !text.is_empty() {
                    let formatted = if text.starts_with('(') && text.ends_with(')') {
                        text
                    } else {
                        format!("({text})")
                    };
                    elements.push(json!({ "type": "Parenthetical", "text": formatted }));
                }
            }
            DialogueElement::Line(l) => {
                let text = l.to_plain_string().trim().to_string();
                if !text.is_empty() {
                    elements.push(json!({ "type": "Dialogue", "text": text }));
                }
            }
        }
    }
}

pub fn export_json(screenplay: &Screenplay) -> String {
    let (title, subtitle, author, based_on, version, contact) =
        build_title_page_fields(screenplay.titlepage.as_ref());

    let mut structure_elements: Vec<Value> = Vec::new();
    let mut screenplay_elements: Vec<Value> = Vec::new();
    let mut current_scene: Option<SceneBuilder> = None;
    let mut scene_counter: usize = 0;

    let flush_scene = |scene_opt: &mut Option<SceneBuilder>,
                       struct_els: &mut Vec<Value>,
                       sp_els: &mut Vec<Value>| {
        if let Some(scene) = scene_opt.take() {
            sp_els.push(scene.to_screenplay_element());
            struct_els.push(scene.to_structure_element());
        }
    };

    let ensure_scene = |scene_opt: &mut Option<SceneBuilder>, counter: &mut usize| {
        if scene_opt.is_none() {
            *counter += 1;
            *scene_opt = Some(SceneBuilder::new(format!("scene-{counter}"), false));
        }
    };

    for span in &screenplay.elements {
        match &span.inner {
            Element::Section { text, depth } => {
                flush_scene(
                    &mut current_scene,
                    &mut structure_elements,
                    &mut screenplay_elements,
                );
                let is_episode = *depth >= 2;
                let break_type = if is_episode { 1 } else { 0 };
                let label = text.to_plain_string().trim().to_string();
                screenplay_elements.push(json!({
                    "elementType": "BreakElementType",
                    "breakType": break_type,
                    "breakSubtitle": label,
                    "sceneID": if is_episode { "Episode" } else { "Act" },
                    "omitted": false,
                }));
            }
            Element::Heading { slug, number, .. } => {
                flush_scene(
                    &mut current_scene,
                    &mut structure_elements,
                    &mut screenplay_elements,
                );
                scene_counter += 1;
                let mut builder = SceneBuilder::new(format!("scene-{scene_counter}"), true);
                let (loc_type, loc, moment) = split_scene_heading(&slug.to_plain_string());
                builder.location_type = loc_type;
                builder.location = loc;
                builder.moment = moment;
                builder.user_scene_number = number.clone();
                current_scene = Some(builder);
            }
            Element::Synopsis(rs) => {
                let text = rs.to_plain_string().trim().to_string();
                if !text.is_empty() {
                    ensure_scene(&mut current_scene, &mut scene_counter);
                    if let Some(scene) = current_scene.as_mut() {
                        scene.synopses.push(text);
                    }
                }
            }
            Element::Action(rs) | Element::CenteredText(rs) | Element::Lyrics(rs) => {
                let text = rs.to_plain_string().trim().to_string();
                if !text.is_empty() {
                    ensure_scene(&mut current_scene, &mut scene_counter);
                    if let Some(scene) = current_scene.as_mut() {
                        scene.elements.push(json!({ "type": "Action", "text": text }));
                    }
                }
            }
            Element::Dialogue(d) => {
                ensure_scene(&mut current_scene, &mut scene_counter);
                if let Some(scene) = current_scene.as_mut() {
                    push_dialogue(&mut scene.elements, d);
                }
            }
            Element::DualDialogue(left, right) => {
                ensure_scene(&mut current_scene, &mut scene_counter);
                if let Some(scene) = current_scene.as_mut() {
                    push_dialogue(&mut scene.elements, left);
                    push_dialogue(&mut scene.elements, right);
                }
            }
            Element::Shot(rs) => {
                let text = rs.to_plain_string().trim().to_string();
                if !text.is_empty() {
                    ensure_scene(&mut current_scene, &mut scene_counter);
                    if let Some(scene) = current_scene.as_mut() {
                        scene.elements.push(json!({ "type": "Shot", "text": text }));
                    }
                }
            }
            Element::Transition(rs) => {
                let text = rs.to_plain_string().trim().to_string();
                if !text.is_empty() {
                    ensure_scene(&mut current_scene, &mut scene_counter);
                    if let Some(scene) = current_scene.as_mut() {
                        scene.elements.push(json!({ "type": "Transition", "text": text }));
                    }
                }
            }
            Element::PageBreak => {}
        }
    }

    flush_scene(
        &mut current_scene,
        &mut structure_elements,
        &mut screenplay_elements,
    );

    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(1);
    let doc_id = format!(
        "{{{:08x}-{:04x}-4{:03x}-8{:03x}-{:012x}}}",
        (nanos & 0xffff_ffff) as u32,
        ((nanos >> 32) & 0xffff) as u16,
        ((nanos >> 48) & 0x0fff) as u16,
        ((nanos >> 60) & 0x0fff) as u16,
        (nanos ^ 0x9e37_79b9_7f4a_7c15) & 0xffff_ffff_ffff
    );

    let doc = json!({
        "documentId": doc_id,
        "meta": {
            "appName": "Scrite",
            "appVersion": "0.9.9",
            "createdWith": "3.2.0",
            "orgDomain": "scrite.io",
            "orgName": "IEDN Technologies"
        },
        "screenplay": {
            "title": title,
            "subtitle": subtitle,
            "author": author,
            "basedOn": based_on,
            "version": version,
            "contact": contact,
            "elements": screenplay_elements,
        },
        "structure": {
            "elements": structure_elements,
        }
    });

    serde_json::to_string_pretty(&doc).unwrap_or_else(|_| "{}".to_string())
}

pub fn export(screenplay: &Screenplay) -> Result<Vec<u8>, String> {
    let header_json = export_json(screenplay);
    let mut buf = Cursor::new(Vec::new());
    {
        let mut zip = zip::ZipWriter::new(&mut buf);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        zip.start_file("_header.json", options)
            .map_err(|e| format!("Failed to create Scrite archive entry: {e}"))?;
        zip.write_all(header_json.as_bytes())
            .map_err(|e| format!("Failed to write Scrite archive: {e}"))?;
        zip.finish()
            .map_err(|e| format!("Failed to finalize Scrite archive: {e}"))?;
    }
    Ok(buf.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn imports_scrite_archive_with_breaks_synopsis_and_elements() {
        let payload = serde_json::json!({
            "screenplay": {
                "title": "The Last Frame",
                "author": "Jane Doe",
                "elements": [
                    { "elementType": "BreakElementType", "breakType": 0, "breakTitle": "ACT I" },
                    { "elementType": "BreakElementType", "breakType": 1, "breakTitle": "Episode 1" },
                    { "elementType": "SceneElementType", "sceneID": "s1", "userSceneNumber": "1A" }
                ]
            },
            "structure": {
                "elements": [
                    {
                        "scene": {
                            "id": "s1",
                            "synopsis": "Maya enters.",
                            "heading": { "enabled": true, "locationType": "INT", "location": "STUDIO", "moment": "NIGHT" },
                            "elements": [
                                { "type": 0, "text": "Rain taps on glass." },
                                { "type": 4, "text": "CLOSE UP - LENS" },
                                { "type": 1, "text": "Maya" },
                                { "type": 3, "text": "quietly" },
                                { "type": 2, "text": "Action." },
                                { "type": 5, "text": "CUT TO:" }
                            ]
                        }
                    }
                ]
            }
        });

        let mut buf = Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut buf);
            zip.start_file("_header.json", zip::write::SimpleFileOptions::default())
                .unwrap();
            zip.write_all(payload.to_string().as_bytes()).unwrap();
            zip.finish().unwrap();
        }

        let fountain = import(&buf.into_inner()).unwrap();
        assert!(fountain.contains("Title: The Last Frame"));
        assert!(fountain.contains("Author: Jane Doe"));
        assert!(fountain.contains("# ACT I"));
        assert!(fountain.contains("## Episode 1"));
        assert!(fountain.contains(".INT. STUDIO - NIGHT #1A#"));
        assert!(fountain.contains("= Maya enters."));
        assert!(fountain.contains("!Rain taps on glass."));
        assert!(fountain.contains("!! CLOSE UP - LENS"));
        assert!(fountain.contains("@MAYA\n(quietly)\nAction."));
        assert!(fountain.contains("> CUT TO:"));
    }

    #[test]
    fn rejects_encrypted_scrite_archive() {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut buf);
            zip.start_file("_header.json_encrypted", zip::write::SimpleFileOptions::default())
                .unwrap();
            zip.write_all(b"encrypted").unwrap();
            zip.finish().unwrap();
        }
        assert!(import(&buf.into_inner()).is_err());
    }

    #[test]
    fn exports_valid_scrite_zip_round_trip() {
        let fountain = "\
Title: The Last Frame
Author: Jane Doe

# ACT I

## Episode 1

INT. STUDIO - NIGHT #1A#

= Maya enters the studio.

Rain taps on glass.

!! CLOSE UP - LENS

MAYA
(whispering)
We roll in five.

> CUT TO:";

        let screenplay = crate::pdf::parse(fountain);
        let bytes = export(&screenplay).unwrap();
        let reimported = import(&bytes).unwrap();

        assert!(reimported.contains("Title: The Last Frame"));
        assert!(reimported.contains("Author: Jane Doe"));
        assert!(reimported.contains("# ACT I"));
        assert!(reimported.contains("## Episode 1"));
        assert!(reimported.contains(".INT. STUDIO - NIGHT #1A#"));
        assert!(reimported.contains("= Maya enters the studio."));
        assert!(reimported.contains("!Rain taps on glass."));
        assert!(reimported.contains("!! CLOSE UP - LENS"));
        assert!(reimported.contains("@MAYA\n(whispering)\nWe roll in five."));
        assert!(reimported.contains("> CUT TO:"));
    }
}

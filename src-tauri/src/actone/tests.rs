use super::*;

fn bytes(value: &Value) -> Vec<u8> {
    STANDARD
        .decode(value["$bytes"].as_str().expect("base64 fixture bytes"))
        .unwrap()
}
fn zip_entries(bytes: &[u8]) -> BTreeMap<String, Value> {
    let mut archive =
        ZipArchive::new(Cursor::new(bytes.strip_prefix(b"ACT1").unwrap_or(bytes))).unwrap();
    let mut entries = BTreeMap::new();
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).unwrap();
        let mut data = Vec::new();
        file.read_to_end(&mut data).unwrap();
        let value = if file.name().ends_with(".json") && !data.is_empty() {
            serde_json::from_slice(&data).unwrap()
        } else if file.name().ends_with(".excalidraw") {
            serde_json::from_slice(&data).unwrap()
        } else {
            json!(STANDARD.encode(data))
        };
        entries.insert(file.name().into(), value);
    }
    entries
}

fn run_oracle(file: &str, indices: &[usize]) {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/file-core")
        .join(file);
    let cases: Vec<Value> = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
    for &i in indices {
        let case = &cases[i];
        let args = case["args"].as_array().unwrap();
        let name = case["name"].as_str().unwrap();
        let expected = &case["expected"];
        let label = case["test"].as_str().unwrap();
        let actual = match name {
            "packActoneBundle" | "packActoneBundleAsync" => {
                let scripts: Vec<ScriptInfo> = serde_json::from_value(args[0].clone()).unwrap();
                let packed = pack(&scripts, args[1].as_object().unwrap()).unwrap();
                let mut actual = zip_entries(&packed);
                let old = zip_entries(&bytes(expected));
                if old["format.json"].get("appVersion").is_none() {
                    for key in ["appVersion", "revisionSchema"] {
                        actual.get_mut("format.json").unwrap().as_object_mut().unwrap().remove(key);
                    }
                    for entry in actual.get_mut("project.json").unwrap().as_array_mut().unwrap() {
                        entry.as_object_mut().unwrap().remove("id");
                    }
                }
                assert_eq!(
                    actual,
                    zip_entries(&bytes(expected)),
                    "{label}: archive entries"
                );
                continue;
            }
            "unpackActoneBundle" => serde_json::to_value(
                unpack(&bytes(&args[0]), args.get(1).and_then(Value::as_str)).unwrap(),
            )
            .unwrap(),
            "stripFountainForExport" => json!(crate::file_formats::strip_fountain(
                args[0].as_str().unwrap(),
                &serde_json::from_value(args[1].clone()).unwrap()
            )),
            "parseFadeInXmlToFountain" => json!(crate::file_formats::import_xml(
                args[0].as_str().unwrap(),
                true
            )),
            "parseFdxToFountain" => json!(crate::file_formats::import_xml(
                args[0].as_str().unwrap(),
                false
            )),
            "parseFadeInToFountain" => json!(
                crate::file_formats::import_script("script.fadein", &bytes(&args[0])).unwrap()
            ),
            "parseScriptFileToFountain" => {
                let name = args[0].as_str().unwrap();
                if let Some(text) = args[1].as_str() {
                    if name.to_lowercase().ends_with(".fadein") && text.contains("<fadein") {
                        json!(crate::file_formats::import_xml(text, true))
                    } else {
                        json!(crate::file_formats::import_script(name, text.as_bytes()).unwrap())
                    }
                } else {
                    json!(crate::file_formats::import_script(name, &bytes(&args[1])).unwrap())
                }
            }
            _ => crate::project_state::run_oracle(name, args),
        };
        let mut actual = actual;
        if name == "unpackActoneBundle" {
            for (index, script) in actual["scripts"].as_array_mut().unwrap().iter_mut().enumerate() {
                if expected["scripts"][index].get("id").is_none() {
                    assert!(script.as_object_mut().unwrap().remove("id").is_some());
                }
            }
        }
        assert_eq!(&actual, expected, "{label}: {name}, call {i}");
    }
}

include!("oracle_cases.rs");

#[test]
fn empty_project_round_trips_without_a_screenplay() {
    let settings = json!({"projectGenre": "Drama"});
    let bytes = pack(&[], settings.as_object().unwrap()).unwrap();
    assert_eq!(zip_entries(&bytes)["project.json"], json!([]));

    let project = unpack(&bytes, Some("Draft")).unwrap();
    assert!(project.scripts.is_empty());
    assert_eq!(project.settings["projectGenre"], "Drama");
    assert!(!project.is_legacy);
}

#[test]
fn manifest_less_archive_without_document_files_stays_empty() {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    zip.start_file("settings.json", SimpleFileOptions::default()).unwrap();
    zip.write_all(br#"{"paperSize":"A4"}"#).unwrap();

    let project = unpack(&zip.finish().unwrap().into_inner(), Some("Draft")).unwrap();
    assert!(project.scripts.is_empty());
    assert_eq!(project.settings["paperSize"], "A4");
}

#[test]
fn unicode_mixed_document_round_trip() {
    let scripts: Vec<ScriptInfo> = serde_json::from_value(json!([
        {"name":"தமிழ் 🎭","fileName":"files/தமிழ்.fountain","content":"காட்சி\n\nHello.","type":"fountain"},
        {"name":"Notes","fileName":"files/Notes.md","content":"# नमस्ते\n\n**Notes**","type":"markdown"}
    ])).unwrap();
    let settings = json!({"custom":{"unknown":[1,true,"🎭"]},"notepad":{"files/Notes.md":"notes"}})
        .as_object()
        .unwrap()
        .clone();
    let bytes = pack(&scripts, &settings).unwrap();
    assert!(bytes.starts_with(b"ACT1PK"));
    let bundle = unpack(&bytes, None).unwrap();
    assert_eq!(
        bundle
            .scripts
            .iter()
            .map(|s| &s.content)
            .collect::<Vec<_>>(),
        scripts.iter().map(|s| &s.content).collect::<Vec<_>>()
    );
    assert_eq!(bundle.settings["custom"], settings["custom"]);
    assert!(!bundle.is_legacy);
}

#[test]
fn corrupt_archive_and_manifest_fail_without_panic() {
    for bytes in [b"".as_slice(), b"ACT1", b"ACT1broken"] {
        assert!(unpack(bytes, None).is_err());
    }
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    writer
        .start_file("project.json", SimpleFileOptions::default())
        .unwrap();
    writer.write_all(b"{broken}").unwrap();
    assert!(unpack(&writer.finish().unwrap().into_inner(), None).is_err());
}

#[test]
fn archive_limits_reject_excessive_input_files_entries_and_output() {
    let empty = pack(&[], &Map::new()).unwrap();
    let error = unpack_with_limits(
        &empty,
        None,
        ArchiveLimits {
            archive_bytes: 4,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(error.contains("project file exceeds"));

    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for name in ["one", "two", "three"] {
        writer.start_file(name, SimpleFileOptions::default()).unwrap();
        writer.write_all(b"x").unwrap();
    }
    let archive = writer.finish().unwrap().into_inner();
    let error = unpack_with_limits(
        &archive,
        None,
        ArchiveLimits {
            entries: 2,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(error.contains("entries"), "{error}");

    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    writer.start_file("large.bin", SimpleFileOptions::default()).unwrap();
    writer.write_all(&vec![b'x'; 1024]).unwrap();
    let archive = writer.finish().unwrap().into_inner();
    let error = unpack_with_limits(
        &archive,
        None,
        ArchiveLimits {
            entry_bytes: 512,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(error.contains("per-entry"), "{error}");

    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for name in ["one", "two", "three"] {
        writer.start_file(name, SimpleFileOptions::default()).unwrap();
        writer.write_all(&[b'x'; 400]).unwrap();
    }
    let archive = writer.finish().unwrap().into_inner();
    let error = unpack_with_limits(
        &archive,
        None,
        ArchiveLimits {
            total_bytes: 1000,
            ..Default::default()
        },
    )
    .unwrap_err();
    assert!(error.contains("total unpacked"), "{error}");
}

#[test]
fn save_enforces_reader_limits_before_replacing_the_previous_project() {
    let path = std::env::temp_dir().join(format!("actone-limits-{}.actone", std::process::id()));
    let mut script: ScriptInfo = serde_json::from_value(json!({
        "name": "Draft", "fileName": "files/Draft.fountain", "content": "Original", "id": "draft"
    })).unwrap();
    let settings = Map::new();
    save(&path, std::slice::from_ref(&script), &settings).unwrap();
    let original = std::fs::read(&path).unwrap();
    script.content = "A".repeat(4096);
    let scripts = [script];
    let packed = pack(&scripts, &settings).unwrap();
    let mut zip = ZipArchive::new(Cursor::new(&packed[4..])).unwrap();
    let exact = ArchiveLimits {
        archive_bytes: packed.len() as u64,
        entries: zip.len(),
        entry_bytes: 4096,
        total_bytes: (0..zip.len()).map(|i| zip.by_index(i).unwrap().size()).sum(),
    };
    for (limits, reason) in [
        (ArchiveLimits { entries: exact.entries - 1, ..exact }, "entries"),
        (ArchiveLimits { entry_bytes: exact.entry_bytes - 1, ..exact }, "per-entry"),
        (ArchiveLimits { total_bytes: exact.total_bytes - 1, ..exact }, "total unpacked"),
        (ArchiveLimits { archive_bytes: exact.archive_bytes - 1, ..exact }, "project file exceeds"),
    ] {
        let error = save_with_limits(&path, &scripts, &settings, limits).unwrap_err();
        assert!(error.contains(reason), "{error}");
        assert!(error.contains("Export Script"), "{error}");
        assert!(error.contains("Check each exported copy"), "{error}");
        assert_eq!(std::fs::read(&path).unwrap(), original);
    }
    save_with_limits(&path, &scripts, &settings, exact).unwrap();
    let saved = std::fs::read(&path).unwrap();
    let reopened = unpack_with_limits(&saved, None, exact).unwrap();
    assert_eq!(reopened.scripts[0].content, scripts[0].content);
    std::fs::remove_file(path).unwrap();
}

#[test]
fn duplicate_and_reserved_document_paths_fail_before_writing() {
    let script = ScriptInfo {
        id: None,
        revisions: None,
        kind: fountain(),
        name: "Main".into(),
        file_name: "settings.json".into(),
        content: "original".into(),
        saved_content: String::new(),
    };
    assert!(pack(&[script.clone()], &Map::new()).is_err());
    let script = ScriptInfo {
        file_name: "files/main.fountain".into(),
        ..script
    };
    assert!(pack(&[script.clone(), script], &Map::new()).is_err());
}

#[test]
fn missing_canvas_asset_fails_without_silent_image_loss() {
    let content =
        json!({"type":"excalidraw","files":{"image":{"actoneAsset":"assets/missing"}}}).to_string();
    assert!(
        restore_canvas(&content, &Entries::new())
            .unwrap_err()
            .contains("Missing Canvas image")
    );
}

#[test]
fn canvas_component_encoding_matches_javascript() {
    assert_eq!(
        encode_component("files/தமிழ் !'()*.excalidraw"),
        "files%2F%E0%AE%A4%E0%AE%AE%E0%AE%BF%E0%AE%B4%E0%AF%8D%20!'()*.excalidraw"
    );
}

#[test]
fn null_empty_and_missing_manifest_types_default_to_fountain() {
    for manifest in [
        r#"[{"name":"Main","file":"files/main.fountain","type":null}]"#,
        r#"[{"name":"Main","file":"files/main.fountain","type":""}]"#,
        r#"[{"name":"Main","file":"files/main.fountain"}]"#,
    ] {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        zip.start_file("project.json", SimpleFileOptions::default())
            .unwrap();
        zip.write_all(manifest.as_bytes()).unwrap();
        zip.start_file("files/main.fountain", SimpleFileOptions::default())
            .unwrap();
        zip.write_all(b"Hello").unwrap();
        let bundle = unpack(&zip.finish().unwrap().into_inner(), None).unwrap();
        assert_eq!(bundle.scripts[0].kind, "fountain");
        assert_eq!(bundle.scripts[0].content, "Hello");
    }
}

#[test]
fn canvas_base64_accepts_browser_trailing_bits_but_rejects_broken_data() {
    for encoded in ["Zh==", "Zh", " Z h ==\n"] {
        let script: ScriptInfo = serde_json::from_value(json!({"name":"Canvas","fileName":"files/Canvas.excalidraw","type":"canvas","content":json!({"type":"excalidraw","files":{"a":{"mimeType":"image/png","dataURL":format!("data:image/png;base64,{encoded}")}}}).to_string()})).unwrap();
        let bundle = unpack(&pack(&[script], &Map::new()).unwrap(), None).unwrap();
        let canvas: Value = serde_json::from_str(&bundle.scripts[0].content).unwrap();
        assert_eq!(
            canvas["files"]["a"]["dataURL"],
            "data:image/png;base64,Zg=="
        );
    }
    let script: ScriptInfo = serde_json::from_value(json!({"name":"Canvas","fileName":"files/Canvas.excalidraw","type":"canvas","content":json!({"type":"excalidraw","files":{"a":{"dataURL":"data:image/png;base64,%%%"}}}).to_string()})).unwrap();
    assert!(pack(&[script], &Map::new()).is_err());
}

#[test]
fn prose_images_are_archived_and_restored_without_external_files() {
    let content = "Before\n\n![Reference](data:image/png;base64,YQ==)\n\nAfter";
    let script: ScriptInfo = serde_json::from_value(json!({"name":"Notes","fileName":"files/Notes.md","type":"markdown","content":content})).unwrap();
    let bytes = pack(&[script], &Map::new()).unwrap();
    let mut archive = ZipArchive::new(Cursor::new(&bytes[4..])).unwrap();
    let mut markdown = String::new();
    archive.by_name("files/Notes.md").unwrap().read_to_string(&mut markdown).unwrap();
    assert!(markdown.contains("actone-image:assets/prose/files%2FNotes.md/0.png"));
    assert!(!markdown.contains("base64"));
    let bundle = unpack(&bytes, None).unwrap();
    assert_eq!(bundle.scripts[0].content, content);
}
#[test]
fn missing_prose_image_fails_without_silent_loss() {
    assert!(restore_prose("![x](actone-image:assets/prose/missing.png)", &Entries::new()).unwrap_err().contains("Missing prose image"));
}
#[test]
fn prose_image_types_and_invalid_data() {
    for mime in ["png", "jpeg", "webp"] {
        let content = format!("![x](data:image/{mime};base64,YQ==)");
        let mut entries = Entries::new();
        let packed = pack_prose(&content, "files/Notes.md", &mut entries).unwrap();
        assert_eq!(restore_prose(&packed, &entries).unwrap(), content);
    }
    assert!(pack_prose("![x](data:image/png;base64,=)", "notes", &mut Entries::new()).is_err());
}

#[test]
fn short_prose_references_roundtrip_with_registry_and_recovery_assets() {
    let script: ScriptInfo = serde_json::from_value(json!({"name":"Notes","fileName":"files/Notes.md","type":"markdown","content":"![image1](image1)"})).unwrap();
    let settings = json!({"proseImages":{"image1":"data:image/png;base64,YQ==","image2":"data:image/jpeg;base64,Yg=="}}).as_object().unwrap().clone();
    let bytes = pack(&[script.clone()], &settings).unwrap();
    let restored = unpack(&bytes, None).unwrap();
    assert_eq!(restored.scripts[0].content, script.content);
    assert_eq!(restored.settings["proseImages"], json!({"image1":"data:image/png;base64,YQ=="}));
    assert!(settings["proseImages"].get("image2").is_some());
    assert!(pack(&[script], &Map::new()).unwrap_err().contains("Missing prose image"));
}
#[test]
fn short_prose_registry_missing_asset_is_an_error() {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    writer.start_file("settings.json", SimpleFileOptions::default()).unwrap();
    writer.write_all(br#"{"proseImages":{"image1":"actone-image:assets/prose/image1.png"}}"#).unwrap();
    let bytes = writer.finish().unwrap().into_inner();
    assert!(unpack(&bytes, None).unwrap_err().contains("Missing prose image"));
}

#[test]
fn save_omits_unused_prose_images_but_keeps_other_document_references() {
    let script: ScriptInfo = serde_json::from_value(json!({"name":"Notes","fileName":"files/Notes.md","type":"markdown","content":"No images"})).unwrap();
    let mut second = script.clone(); second.file_name = "files/Other.md".into(); second.content = "![image2](image2)".into();
    let settings = json!({"proseImages":{"image1":"data:image/png;base64,YQ==","image2":"data:image/png;base64,Yg=="}}).as_object().unwrap().clone();
    let bytes = pack(&[script.clone(), second], &settings).unwrap();
    let mut archive = ZipArchive::new(Cursor::new(&bytes[4..])).unwrap();
    assert!(archive.by_name("assets/prose/image1.png").is_err());
    assert!(archive.by_name("assets/prose/image2.png").is_ok());
    assert_eq!(unpack(&bytes, None).unwrap().settings["proseImages"], json!({"image2":"data:image/png;base64,Yg=="}));
    let no_images = unpack(&pack(&[script], &settings).unwrap(), None).unwrap();
    assert_eq!(no_images.settings["proseImages"], json!({}));
    assert_eq!(settings["proseImages"].as_object().unwrap().len(), 2);
}

#[test]
fn version_and_revision_ownership_round_trip() {
    let mut scripts: Vec<ScriptInfo> = serde_json::from_value(json!([
        {"name":"Pilot","id":"abc","fileName":"files/A.fountain","content":"தமிழ் 🎭","revisions":{
            "version":1,"tracking":true,"activeGeneration":2,"ranges":[{"generation":1,"from":0,"to":5}],
            "removals":[],"anchors":[{"from":8,"generation":2}],"dates":{"1":"2026-06-12"},
            "visibleGenerations":[2],"pdfGenerations":[1],"pdfOptions":{"header":true}
        }},
        {"name":"Pilot","id":"xyz","fileName":"files/B.fountain","content":"Other"},
        {"name":"Notes","type":"markdown","fileName":"files/Notes.md","content":"prose"}
    ])).unwrap();
    let packed = pack(&scripts, &Map::new()).unwrap();
    let archive = zip_entries(&packed);
    assert_eq!(archive["format.json"]["appVersion"], env!("CARGO_PKG_VERSION"));
    assert_eq!(archive["format.json"]["version"], 4);
    assert_eq!(archive["project.json"][0]["id"], "abc");
    assert_eq!(archive["revisions/abc.json"]["data"], scripts[0].revisions.clone().unwrap());
    assert!(!archive.contains_key("revisions/xyz.json"));
    let mut project = unpack(&packed, None).unwrap();
    assert!(project.compatibility_issue.is_none());
    assert_eq!(project.app_version.as_deref(), Some(env!("CARGO_PKG_VERSION")));
    project.scripts[0].file_name = "files/new.fountain".into();
    project.scripts.reverse();
    let reopened = unpack(&pack(&project.scripts, &Map::new()).unwrap(), None).unwrap();
    assert_eq!(reopened.scripts[2].revisions, scripts[0].revisions);
    assert!(reopened.scripts[1].revisions.is_none());
    scripts.remove(0);
    assert!(!zip_entries(&pack(&scripts, &Map::new()).unwrap()).contains_key("revisions/abc.json"));
}

#[test]
fn protect_unknown_or_stale_records_and_reject_invalid_writes() {
    let mut script: ScriptInfo = serde_json::from_value(json!({
        "name":"Main","fileName":"files/Main.fountain","id":"main","content":"Hello",
        "revisions":{"version":1,"tracking":true,"activeGeneration":1,"ranges":[],"removals":[],"anchors":[]}
    })).unwrap();
    for record in [json!({"sourceCrc32":"bad","data":script.revisions}),json!({"sourceCrc32":"f7d18982","data":{"version":2}})] {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        for (key, value) in [
            ("format.json",r#"{"version":4,"appVersion":"99.0.0"}"#),
            ("project.json",r#"[{"name":"Main","file":"files/Main.fountain","id":"main"}]"#),
            ("files/Main.fountain","Hello"),
            ("revisions/main.json",&record.to_string())
        ] {
            zip.start_file(key, SimpleFileOptions::default()).unwrap();
            zip.write_all(value.as_bytes()).unwrap();
        }
        let loaded = unpack(&zip.finish().unwrap().into_inner(),None).unwrap();
        assert!(loaded.compatibility_issue.is_some());
        assert_eq!(loaded.scripts[0].content,"Hello");
        assert!(loaded.scripts[0].revisions.is_none());
    }
    let mut duplicate = script.clone();
    duplicate.file_name = "files/new.fountain".into();
    assert!(pack(&[script.clone(),duplicate], &Map::new()).is_err());
    script.revisions.as_mut().unwrap()["anchors"] = json!([{"generation":1,"from":6}]);
    assert!(pack(&[script], &Map::new()).is_err());
}

#[test]
fn failed_metadata_write_preserves_last_saved_archive() {
    let path = std::env::temp_dir().join(format!("actone-record-{}.actone", std::process::id()));
    let mut script: ScriptInfo = serde_json::from_value(json!({
        "name":"Main","fileName":"files/Main.fountain","id":"one","content":"Hello",
        "revisions":{"version":1,"tracking":true,"activeGeneration":1,"ranges":[],"removals":[],"anchors":[]}
    })).unwrap();
    save(&path, &[script.clone()], &Map::new()).unwrap();
    let original = std::fs::read(&path).unwrap();
    script.revisions.as_mut().unwrap()["activeGeneration"] = json!(9);
    assert!(save(&path, &[script], &Map::new()).is_err());
    assert_eq!(std::fs::read(&path).unwrap(), original);
    std::fs::remove_file(path).unwrap();
}

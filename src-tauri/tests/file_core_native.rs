use actone_lib::actone::*;
pub use actone_lib::file_formats;
use serde_json::{Value, json};

#[path = "../src/revisions.rs"]
mod revisions;

#[path = "../src/actone/ipc_tests.rs"]
mod ipc_tests;

use actone_lib::pdf;

#[test]
fn mixed_script_glyphs_survive_pdf_subsetting_with_and_without_marks() {
    let text = "INT. ROOM - DAY\n\nMAYA\nகதை தொடர்கிறது. 東京へ。\n\n**தமிழ் हिन्दी తెలుగు ಕನ್ನಡ മലയാളം বাংলা ગુજરાતી ਪੰਜਾਬੀ ଓଡ଼ିଆ 東京へ。**\n";
    let from = text[..text.find("கதை").unwrap()].encode_utf16().count();
    let to = from + "கதை தொடர்கிறது. 東京へ。".encode_utf16().count();
    for marked in [false, true] {
        let mut config = screenplay_config(true, false);
        if marked {
            config.pdf_revisions = Some(serde_json::from_value(json!({
                "ranges": [{"from": from, "to": to, "generation": 1}],
                "anchors": [], "removals": [], "include": true,
                "selected": [1], "highlight": "none", "removal": "strike"
            })).unwrap());
        }
        let (bytes, _, _) = pdf::generate_pdf_with_source_regions(text, config).unwrap();
        assert!(bytes.starts_with(b"%PDF"));
    }
}

#[test]
#[ignore = "manual timing run with --ignored --nocapture"]
fn revision_workload_timings() {
    use std::time::Instant;
    for dialogue in ["The train is late.", "கதை தொடர்கிறது. 東京へ。"] {
        let original: String = (1..=120)
            .map(|n| format!("INT. ROOM {n} - DAY\n\nMAYA\n{dialogue}\n\n").repeat(8))
            .collect();
        let modified = original.replace("ROOM 10 ", "HALL 10 ");
        let start = Instant::now();
        let chunks = revisions::comparison_chunks(&original, &modified);
        assert!(chunks.iter().any(|c| c.kind == "insert"));
        eprintln!("{dialogue} comparison {:?}", start.elapsed());
        let mut from = 0;
        let mut ranges = Vec::new();
        for line in modified.split_inclusive('\n') {
            if line.starts_with("MAYA") {
                ranges.push(json!({"from":from, "to":from+4, "generation":1}));
            }
            from += line.encode_utf16().count();
        }
        for include in [false, true] {
            let mut config = screenplay_config(true, false);
            if include {
                config.pdf_revisions = Some(serde_json::from_value(json!({
                    "ranges":ranges,"anchors":[],"removals":[], "include":true,
                    "selected":[1],"highlight":"none","removal":"strike"
                })).unwrap());
            }
            let start = Instant::now();
            let (bytes, breaks, _) =
                pdf::generate_pdf_with_source_regions(&modified, config).unwrap();
            eprintln!("{dialogue} marked={include} PDF {:?}, {} breaks", start.elapsed(), breaks.len());
            assert!(bytes.starts_with(b"%PDF"));
        }
    }
}

fn screenplay_config(letter: bool, sans: bool) -> pdf::PdfExportConfig {
    pdf::PdfExportConfig {
        paper_size: if letter { pdf::LETTER } else { pdf::A4 },
        element_formats: pdf::ElementFormats::default(),
        mirror_scene_numbers: pdf::MirrorOption::Mirror,
        export_sections: true,
        export_synopses: true,
        export_font: if sans {
            "courier_prime_sans"
        } else {
            "courier_prime"
        }
        .into(),
        revised_lines: vec![],
        pdf_revisions: None,
        export_title_page: true,
        export_scene_colors: true,
        scene_page_breaks: true,
        auto_contd: true,
        watermark_header_enabled: true,
        watermark_header_text: "Private draft".into(),
        watermark_header_opacity: 0.4,
        watermark_footer_enabled: true,
        watermark_footer_text: "Review copy".into(),
        watermark_footer_opacity: 0.3,
        watermark_center_enabled: true,
        watermark_center_type: "text".into(),
        watermark_center_text: "DRAFT".into(),
        watermark_center_image_path: String::new(),
        watermark_center_opacity: 0.2,
        watermark_center_grayscale: false,
        script_fonts: Default::default(),
    }
}

#[test]
fn screenplay_pdf_bytes_match_existing_file_renderer() {
    let dir = std::env::temp_dir().join(format!("actone_pdf_parity_{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let source = "Title: Compatibility\nAuthor: ActOne\n\n# ACT ONE\n\n= A synopsis\n\nINT. ROOM - DAY #1# [[blue]]\n\n@ALICE\n(quietly)\nHello, **world**.\n\n@BOB ^\nவணக்கம். नमस्ते.\n\n> CUT TO:\n\nEXT. STREET - NIGHT #2#\n\nA final action.\n";
    for letter in [true, false] {
        for sans in [true, false] {
            let config = || screenplay_config(letter, sans);
            let path = dir.join(format!("{letter}-{sans}.pdf"));
            pdf::export_to_pdf(source, &path, config()).unwrap();
            let generated = pdf::generate_pdf_bytes(source, config()).unwrap();
            assert!(
                generated == std::fs::read(path).unwrap(),
                "PDF rendering changed: letter={letter}, sans={sans}"
            );
            assert!(generated.starts_with(b"%PDF-"));
            let (preview, page_breaks) =
                pdf::generate_pdf_with_page_breaks(source, config()).unwrap();
            assert_eq!(preview, generated);
            assert_eq!(page_breaks, pdf::get_page_breaks(source, config()).unwrap());
            assert!(!page_breaks.is_empty());
        }
    }
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn prose_pdf_memory_and_existing_file_output_match() {
    use actone_lib::pdf::ProsePdfExporter;
    let source = "# Notes\n\nதமிழ் नमस्ते **bold** and *italic*.\n\n| Character | Role |\n|---|---|\n| Alice | Lead |\n\n[Reference](https://example.com)\n\n```text\nA code block\n```\n";
    let path = std::env::temp_dir().join(format!("actone_prose_parity_{}.pdf", std::process::id()));
    let exporter = ProsePdfExporter::default();
    // Prose's public renderer accepts a Write sink, exactly as used by native export.
    let mut old = std::fs::File::create(&path).unwrap();
    exporter.export(source, &mut old).unwrap();
    drop(old);
    let mut bytes = Vec::new();
    exporter.export(source, &mut bytes).unwrap();
    assert!(
        bytes == std::fs::read(&path).unwrap(),
        "Prose PDF rendering changed"
    );
    std::fs::remove_file(path).unwrap();
}

#[test]
fn individual_revision_pdfs_match_preview_and_clean_layout() {
    let dir = std::env::var_os("ACTONE_REVISION_SAMPLES").map(std::path::PathBuf::from);
    let scratch = std::env::temp_dir().join(format!("actone_pass_{}", std::process::id()));
    let folder = dir.as_ref().unwrap_or(&scratch);
    std::fs::create_dir_all(folder).unwrap();
    let source = format!(
        "Title: Revision fixture\n\nINT. ROOM - DAY #11# [[red]]\n\n**Maya** [[prop: Maya]] pockets the key.\n\nJO\nWe wait.\n\nSAM ^\nAt dawn.\n\n{}\n\nLast line.",
        "The train leaves. ".repeat(420)
    );
    let offset = |word: &str| source[..source.find(word).unwrap()].encode_utf16().count();
    let span = |word: &str, generation: u8| json!({"from":offset(word),"to":offset(word)+word.encode_utf16().count(),"generation":generation});
    let job = json!({
        "ranges":[span("11",1),span("ROOM",1),span("Maya",1),span("pockets",2),span("wait",1),span("dawn",2),span("The train",1)],
        "removals":[span("the key",1)],"anchors":[{"from":offset("Last line"),"generation":2}],
        "include":true,"selected":[1,2],"removal":"strike","highlight":"none",
        "dates":{"2":"2026-12-25"},"header":2
    });
    for letter in [true, false] {
        let config = || screenplay_config(letter, false);
        let (clean, breaks, regions) =
            pdf::generate_pdf_with_source_regions(&source, config()).unwrap();
        assert!(!breaks.is_empty());
        let geometry = |items: &[pdf::PdfSourceRegion]| {
            items
                .iter()
                .map(|r| {
                    (
                        r.page_number,
                        r.line_number,
                        r.left,
                        r.top,
                        r.right,
                        r.bottom,
                    )
                })
                .collect::<Vec<_>>()
        };
        let variants = [
            ("all", true, json!([1, 2]), "none"),
            ("latest", true, json!([2]), "text"),
            ("clean", false, json!([1, 2]), "none"),
            ("background", true, json!([1, 2]), "background"),
        ];
        for (label, include, selected, highlight) in variants {
            let mut options = job.clone();
            options["include"] = json!(include);
            options["selected"] = selected;
            options["highlight"] = json!(highlight);
            let make = || {
                let mut cfg = config();
                cfg.pdf_revisions = Some(serde_json::from_value(options.clone()).unwrap());
                cfg
            };
            let path = folder.join(format!(
                "{}-{label}.pdf",
                if letter { "letter" } else { "a4" }
            ));
            pdf::export_to_pdf(&source, &path, make()).unwrap();
            let (preview, pages, lines) =
                pdf::generate_pdf_with_source_regions(&source, make()).unwrap();
            assert!(
                preview == std::fs::read(path).unwrap(),
                "preview differs for {label}"
            );
            assert_eq!(breaks, pages);
            assert_eq!(geometry(&regions), geometry(&lines));
            if label == "all" {
                let mut omit = options.clone();
                omit["removal"] = json!("omit");
                let mut cfg = config();
                cfg.pdf_revisions = Some(serde_json::from_value(omit).unwrap());
                let (_, short_pages, short_lines) =
                    pdf::generate_pdf_with_source_regions(&source, cfg).unwrap();
                let (expected, expected_lines) = {
                    let (_, pages, rows) = pdf::generate_pdf_with_source_regions(
                        &source.replace("the key", ""),
                        config(),
                    )
                    .unwrap();
                    (pages, rows)
                };
                assert_eq!(short_pages, expected);
                assert_eq!(geometry(&short_lines), geometry(&expected_lines));
                assert_ne!(geometry(&short_lines), geometry(&regions));
            }
            assert_eq!(preview == clean, !include);
        }
    }
    if dir.is_none() {
        std::fs::remove_dir_all(scratch).unwrap();
    }
}

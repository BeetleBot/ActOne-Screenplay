use super::*;

fn state() -> Value {
    json!({"version":1,"activeGeneration":1,"tracking":false,"ranges":[],"removals":[],"anchors":[]})
}

fn request(text: &str, data: Value, action: Value) -> Request {
    serde_json::from_value(
        json!({"target":{"projectId":"film","documentId":"pilot","editVersion":24},
        "text":text,"revisions":data,"action":action}),
    )
    .unwrap()
}
fn plan(input: Request, today: &str) -> Result<Plan, String> {
    let date = if today.is_empty() {
        "2026-02-28"
    } else {
        today
    };
    plan_at(
        input,
        DateTime::parse_from_rfc3339(&format!("{date}T12:00:00+05:30")).unwrap(),
    )
}

fn apply(text: &str, data: Value, action: Value) -> Plan {
    plan(request(text, data, action), "2026-02-28").unwrap()
}
#[test]
fn ordered_passes_and_direct_selection() {
    let table = revision_generations();
    assert_eq!(
        table.iter().map(|g| g.symbol).collect::<Vec<_>>(),
        ["", "*", "**", "+", "++", "@", "@@", "#", "##"]
    );
    assert_eq!(
        table.iter().map(|g| g.name).collect::<Vec<_>>(),
        [
            "White",
            "Blue",
            "Pink",
            "Yellow",
            "Green",
            "Goldenrod",
            "Buff",
            "Rose",
            "Cherry"
        ]
    );
    for (i, g) in table.iter().enumerate() {
        assert_eq!(g.id as usize, i);
        let result = plan(
            request("", state(), json!({"type":"select","generation":i})),
            "",
        );
        if i == 0 {
            assert!(result.is_err());
            continue;
        }
        let data = result.unwrap().revisions;
        assert_eq!(data.active_generation, g.id);
        assert!(data.dates.is_empty());
        assert_eq!(data.marks, Marks::default());
    }
}
#[test]
fn activation_and_dates_are_independent() {
    let active = apply("abc", state(), json!({"type":"tracking","enabled":true})).revisions;
    assert!(active.options["firstActivatedAt"].is_string());
    assert!(active.dates.is_empty());
    let marked = apply(
        "abc",
        json!(active),
        json!({"type":"mark","generation":2,"selection":{"from":0,"to":2},"removal":false}),
    )
    .revisions;
    assert_eq!(marked.dates["2"], "2026-02-28");
    let dated = apply(
        "abc",
        json!(marked),
        json!({"type":"date","generation":2,"date":"2024-02-29"}),
    )
    .revisions;
    assert_eq!(dated.dates["2"], "2024-02-29");
    let edited = apply(
        "abc",
        json!(dated),
        json!({"type":"mark","generation":2,"selection":{"from":0,"to":3},"removal":false}),
    )
    .revisions;
    assert_eq!(edited.dates, dated.dates);
    assert!(
        plan(
            request(
                "",
                state(),
                json!({"type":"date","generation":1,"date":"2025-02-29"})
            ),
            ""
        )
        .is_err()
    );
    assert!(
        apply(
            "abc",
            json!(dated),
            json!({"type":"date","generation":2,"date":null})
        )
        .revisions
        .dates
        .is_empty()
    );
}
#[test]
fn unicode_projection_is_checked_and_preserves_clusters() {
    for cluster in ["க்", "कि", "👩‍💻", "e\u{301}"] {
        let text = format!("**{cluster}**");
        let index = Offsets::new(&text);
        let end = 2 + cluster.encode_utf16().count();
        assert_eq!(index.byte(end).unwrap(), 2 + cluster.len());
        let part = Span {
            from: 2,
            to: 2 + cluster.chars().next().unwrap().len_utf16(),
            generation: 2,
        };
        assert_eq!(
            index.fragment(part, 2, end, 10).unwrap(),
            Some(Span {
                from: 10,
                to: end + 8,
                generation: 2
            })
        );
        assert_eq!(index.fragment(part, 0, 2, 0).unwrap(), None);
        assert!(index.byte(end + 3).is_err());
    }
    let index = Offsets::new("🎭");
    assert!(index.byte(1).is_err());
    assert!(index.check(2, 0).is_err());
    assert_eq!(
        apply("A\r\nB", state(), json!({"type":"inspect"})).text,
        "A\nB"
    );
}
#[test]
fn anchors_are_typed_and_never_capture_removed_words() {
    let mut data = state();
    data["anchors"] = json!([{"from":0,"generation":1}]);
    let out = apply("", data.clone(), json!({"type":"inspect"}));
    assert_eq!(out.revisions.marks.anchors[0].affinity, Affinity::After);
    for bad in [
        json!({"from":0,"generation":1,"text":"gone"}),
        json!({"from":0,"generation":1,"affinity":"invalid"}),
    ] {
        data["anchors"] = json!([bad]);
        assert!(validate_marks(&data, "").is_err());
    }
    data["anchors"] = json!([]);
    data["ranges"] = json!([{"from":0,"to":2,"generation":1}]);
    assert!(validate_marks(&data, "🎭").is_ok());
    assert!(validate_marks(&data, "a").is_err());
}

#[test]
fn shared_edit_fixtures() {
    let fixtures: Vec<Value> = serde_json::from_str(include_str!(
        "../../../tests/fixtures/revisions/mapping.json"
    ))
    .unwrap();
    for case in fixtures {
        let mut data = state();
        for key in ["ranges", "removals", "anchors"] {
            data[key] = case["marks"][key].clone();
        }
        if case["generation"].is_number() {
            data["tracking"] = json!(true);
            data["activeGeneration"] = case["generation"].clone();
        }
        let out = apply(
            case["text"].as_str().unwrap(),
            data,
            json!({"type":"edit","edits":case["edits"]}),
        );
        assert_eq!(out.text, case["expectedText"], "{}", case["name"]);
        assert_eq!(
            json!(out.revisions.marks),
            case["expected"],
            "{}",
            case["name"]
        );
    }
}

fn passes() -> Value {
    let mut data = state();
    data["ranges"] = json!([{"from":0,"to":3,"generation":1},{"from":3,"to":6,"generation":2}]);
    data["removals"] = json!([{"from":6,"to":8,"generation":3}]);
    data["anchors"] = json!([{"from":2,"generation":1},{"from":8,"generation":3}]);
    data
}

#[test]
fn manual_operations_split_selected_spans_and_preserve_other_passes() {
    let text = "abcdefgh";
    let selection = json!({"from":1,"to":4});
    let convert = apply(
        text,
        passes(),
        json!({"type":"convert","generation":1,"target":2,"selection":selection}),
    );
    assert_eq!(
        convert.revisions.marks.ranges,
        vec![
            Span {
                from: 0,
                to: 1,
                generation: 1
            },
            Span {
                from: 1,
                to: 6,
                generation: 2
            }
        ]
    );
    assert_eq!(convert.revisions.marks.anchors[0].generation, 2);
    let clear = apply(
        text,
        passes(),
        json!({"type":"clear","selection":selection}),
    );
    assert_eq!(
        clear.revisions.marks.ranges,
        vec![
            Span {
                from: 0,
                to: 1,
                generation: 1
            },
            Span {
                from: 4,
                to: 6,
                generation: 2
            }
        ]
    );
    assert_eq!(clear.revisions.marks.anchors.len(), 1);
    let removal = apply(
        text,
        passes(),
        json!({"type":"mark","generation":1,"selection":selection,"removal":true}),
    );
    assert_eq!(
        removal.revisions.marks.removals[0],
        Span {
            from: 1,
            to: 4,
            generation: 1
        }
    );
    let unmarked = apply(
        text,
        json!(removal.revisions),
        json!({"type":"remove","generation":1}),
    );
    assert_eq!(unmarked.text, text);
    assert!(unmarked.edits.is_empty());
    assert_eq!(unmarked.revisions.marks.removals.len(), 1);
    let partial = apply(
        text,
        passes(),
        json!({"type":"remove","generation":2,"selection":selection}),
    );
    assert_eq!(partial.revisions.marks.ranges[1].from, 4);
}

#[test]
fn commit_preserves_additions_and_returns_original_positions() {
    let mut data = passes();
    data["tracking"] = json!(true);
    data["removals"] = json!([{"generation":2,"from":1,"to":3},{"generation":1,"from":6,"to":8}]);
    let result = apply("abcdefgh", data, json!({"type":"commit"}));
    assert_eq!(result.text, "adef");
    assert_eq!(
        json!(result.edits),
        json!([{"from":1,"to":3,"insert":""},{"from":6,"to":8,"insert":""}])
    );
    assert_eq!(result.revisions, serde_json::from_value(state()).unwrap());
}

#[test]
fn removed_pass_renumbering_is_rejected_at_deserialization() {
    let action = json!({"type":"downgrade","generation":2});
    assert!(serde_json::from_value::<Action>(action).is_err());
}

#[test]
fn invalid_actions_cannot_produce_partial_plans() {
    for action in [
        json!({"type":"edit","edits":[{"from":0,"to":2,"insert":"x"},{"from":1,"to":3,"insert":"y"}]}),
        json!({"type":"edit","edits":[{"from":0,"to":2,"insert":"x"},{"from":7,"to":9,"insert":"y"}]}),
        json!({"type":"mark","selection":{"from":2,"to":2},"generation":1,"removal":false}),
        json!({"type":"convert","generation":1,"target":9}),
        json!({"type":"remove","generation":0}),
    ] {
        assert!(plan(request("abcdefgh", passes(), action), "2026-01-01").is_err());
    }
}

#[test]
fn counts_lines_once_per_generation_and_returns_sorted_stops() {
    let text = "ab\ncd\ne\n";
    let result = apply(text, passes(), json!({"type":"inspect"}));
    assert_eq!(result.line_counts, [1, 1, 2, 0, 0, 0, 0, 0]);
    assert_eq!(
        result.navigation.iter().map(|s| s.from).collect::<Vec<_>>(),
        [0, 2, 3, 6, 8]
    );
    let empty = apply("", state(), json!({"type":"inspect"}));
    assert_eq!(empty.line_counts, [0; 8]);
    assert!(empty.navigation.is_empty());
}

#[test]
fn projection_and_boundary_validation() {
    let mut data = state();
    data["ranges"] = json!([{"generation":1,"from":1,"to":2}]);
    let result = apply(
        "*e\u{301}*",
        data,
        json!({"type":"project","from":1,"to":3,"origin":20}),
    );
    assert_eq!(
        result.fragments.ranges,
        vec![Span {
            from: 20,
            to: 22,
            generation: 1
        }]
    );
    let mut bad = request("", state(), json!({"type":"inspect"}));
    bad.target.document_id.clear();
    assert!(plan(bad, "").is_err());
}

#[test]
fn normalization_is_idempotent_with_mixed_passes_and_kinds() {
    let mut data = passes();
    data["ranges"] = json!([{"from":0,"to":8,"generation":1},{"from":1,"to":5,"generation":2}]);
    data["removals"] = json!([{"from":2,"to":4,"generation":1}]);
    let first = apply("abcdefgh", data, json!({"type":"inspect"}));
    let second = apply(
        "abcdefgh",
        json!(first.revisions),
        json!({"type":"inspect"}),
    );
    assert_eq!(first.revisions, second.revisions);
    assert_eq!(first.revisions.marks.ranges.len(), 4);
    assert_eq!(first.line_counts, [1, 1, 1, 0, 0, 0, 0, 0]);
    assert_eq!(first.revisions.marks.removals[0].generation, 1);
}

#[test]
fn date_selection_and_invalid_metadata_are_checked_before_mutation() {
    for (key, value) in [
        ("version", json!(2)),
        ("activeGeneration", json!(0)),
        ("dates", json!({"9":"2026-12-25"})),
        ("pdfOptions", json!([])),
        ("visibleGenerations", json!([0])),
        ("pdfGenerations", json!([9])),
        ("firstActivatedAt", json!(false)),
        ("tracking", json!(0)),
    ] {
        let mut data = state();
        data[key] = value;
        assert!(validate_marks(&data, "").is_err(), "{key}");
    }
    let mut data = state();
    data["tracking"] = json!(true);
    let added = apply(
        "",
        data,
        json!({"type":"edit","edits":[{"from":0,"to":0,"insert":"x"}]}),
    );
    assert_eq!(added.revisions.dates["1"], "2026-02-28");
}

#[test]
fn mixed_line_counts_include_each_line_once_and_merges_do_not_hide_passes() {
    let mut data = state();
    data["ranges"] = json!([{"from":0,"to":4,"generation":1},{"from":5,"to":7,"generation":1}]);
    data["removals"] = json!([]);
    data["anchors"] = json!([{"from":4,"generation":1},{"from":4,"generation":8}]);
    let result = apply("aa\nbb\ncc", data, json!({"type":"inspect"}));
    assert_eq!(result.line_counts, [3, 0, 0, 0, 0, 0, 0, 1]);
    assert_eq!(result.navigation.len(), 4);
}

#[test]
fn commit_resets_pass_filters_but_preserves_unrelated_options() {
    let mut data = passes();
    data["visibleGenerations"] = json!([2]);
    data["pdfGenerations"] = json!([1]);
    data["firstActivatedAt"] = json!("2026-03-10T10:00:00Z");
    data["pdfOptions"] = json!({"headerGeneration":1});
    data["extension"] = json!({"keep":true});
    let history = json!([{"id":"baseline-a","name":"Blue","text":"Earlier wording"}]);
    data["baselines"] = history.clone();
    let committed = apply("abcdefgh", data, json!({"type":"commit"}));
    assert_eq!(committed.text, "abcdef");
    assert_eq!(
        json!(committed.revisions.options),
        json!({"extension":{"keep":true},"baselines":history})
    );
}

#[test]
fn manual_mark_overrides_removal_with_tracking_paused() {
    let result = apply(
        "abcdefgh",
        passes(),
        json!({"type":"mark","removal":false,"generation":1,"selection":{"from":5,"to":8}}),
    );
    assert!(result.revisions.marks.removals.is_empty());
    assert_eq!(result.revisions.marks.ranges.last().unwrap().from, 5);
    assert!(!result.revisions.tracking);
    assert_eq!(result.revisions.marks.anchors.last().unwrap().from, 8);
    let cleared = apply(
        "abcdefgh",
        json!(result.revisions),
        json!({"type":"clear","selection":{"from":0,"to":8}}),
    );
    assert_eq!(cleared.revisions.marks.anchors.len(), 1);
    assert_eq!(cleared.text, "abcdefgh");
}

#[test]
fn project_clips_runs_and_checks_overflow() {
    let mut data = passes();
    data["anchors"] = json!([]);
    let result = apply(
        "abcdefgh",
        data,
        json!({"type":"project","from":2,"to":7,"origin":9}),
    );
    assert_eq!(
        result.fragments.ranges[0],
        Span {
            from: 9,
            to: 10,
            generation: 1
        }
    );
    assert_eq!(
        result.fragments.removals[0],
        Span {
            from: 13,
            to: 14,
            generation: 3
        }
    );
    assert!(
        plan(
            request(
                "abcdefgh",
                passes(),
                json!({"type":"project","from":0,"to":8,"origin":usize::MAX})
            ),
            ""
        )
        .is_err()
    );
}

#[test]
fn atomically_rejects_reversed_missing_and_unsafe_targets() {
    for (project, doc, version) in [
        ("", "doc", 1),
        ("project", " ", 2),
        ("project", "doc", 9007199254740992u64),
    ] {
        let mut bad = request("", state(), json!({"type":"inspect"}));
        bad.target.project_id = project.into();
        bad.target.document_id = doc.into();
        bad.target.edit_version = version;
        assert!(plan(bad, "").is_err());
    }
    for action in [
        json!({"type":"clear","selection":{"from":4,"to":2}}),
        json!({"type":"project","from":1,"to":10,"origin":0}),
        json!({"type":"remove","generation":9}),
        json!({"type":"date","generation":0,"date":null}),
    ] {
        assert!(plan(request("abcdefgh", passes(), action), "").is_err());
    }
}

#[test]
fn production_dates_follow_the_system_offset_at_first_use() {
    for timestamp in ["2026-01-01T00:05:00+05:30", "2025-12-31T23:55:00-08:00"] {
        let now = DateTime::parse_from_rfc3339(timestamp).unwrap();
        assert_ne!(now.date_naive(), now.naive_utc().date());
        let active = plan_at(
            request("abc", state(), json!({"type":"tracking","enabled":true})),
            now,
        )
        .unwrap();
        assert_eq!(active.revisions.options["firstActivatedAt"], timestamp);
        let marked = plan_at(
            request(
                "abc",
                json!(active.revisions),
                json!({"type":"mark","generation":1,
            "selection":{"from":0,"to":1},"removal":false}),
            ),
            now,
        )
        .unwrap();
        assert_eq!(marked.revisions.dates["1"], &timestamp[..10]);
        let reopened = plan_at(
            request(
                "abc",
                json!(marked.revisions),
                json!({"type":"tracking","enabled":true}),
            ),
            now + chrono::Duration::days(2),
        )
        .unwrap();
        assert_eq!(reopened.revisions.options["firstActivatedAt"], timestamp);
        assert_eq!(reopened.revisions.dates["1"], &timestamp[..10]);
    }
}

#[test]
fn two_pass_management_keeps_the_marked_copy_and_finalizes_only_the_working_script() {
    let text = "Wait cut";
    let blue = apply(text, state(), json!({"type":"tracking","enabled":true}));
    let written = apply(text, json!(blue.revisions), json!({
        "type":"edit","edits":[{"from":0,"to":4,"insert":"Stay"}]
    }));
    let pink = apply(&written.text, json!(written.revisions), json!({"type":"select","generation":2}));
    let suggested = apply(&written.text, json!(pink.revisions), json!({
        "type":"mark","selection":{"from":4,"to":8},"generation":2,"removal":true
    }));
    let mut copy = suggested.revisions.clone();
    copy.tracking = false;
    let copy_text = suggested.text.clone();
    assert_eq!(suggested.line_counts[..2], [1, 1]);
    let finalized = apply(&suggested.text, json!(suggested.revisions), json!({"type":"commit"}));
    assert_eq!(finalized.text, "Stay");
    assert!(!finalized.revisions.tracking);
    assert_eq!(finalized.revisions.active_generation, 1);
    assert_eq!(finalized.revisions.marks, Marks::default());
    assert_eq!(copy_text, "Stay cut");
    assert_eq!(copy.marks.ranges[0].generation, 1);
    assert_eq!(copy.marks.removals[0].generation, 2);
    assert_eq!(copy.dates.len(), 2);

    let converted = apply(&copy_text, json!(copy), json!({
        "type":"convert","generation":1,"target":2,"selection":{"from":2,"to":6}
    }));
    assert_eq!(converted.revisions.marks.ranges.len(), 2);
    assert_eq!(converted.revisions.marks.removals.len(), 1);
    let unmarked = apply(&copy_text, json!(converted.revisions), json!({
        "type":"remove","generation":2,"selection":{"from":3,"to":7}
    }));
    assert_eq!(unmarked.text, copy_text);
    assert_eq!(unmarked.revisions.marks.removals[0].from, 7);
}

#[test]
fn comparison_groups_line_edits_and_tracks_utf16_offsets() {
    let chunks = comparison_chunks("INT. ROOM\n🎭 Old.\n", "INT. ROOM\n🎭 New.\n");
    let deletion = chunks.iter().find(|part| part.kind == "delete").unwrap();
    let insertion = chunks.iter().find(|part| part.kind == "insert").unwrap();
    assert_eq!((deletion.original_from, deletion.original_to), (13, 16));
    assert_eq!((insertion.modified_from, insertion.modified_to), (13, 16));
    assert_eq!(chunks.last().unwrap().kind, "equal");
}

#[test]
fn comparison_handles_empty_and_repeated_lines_deterministically() {
    let empty = comparison_chunks("", "New line\n");
    assert_eq!(empty.len(), 1);
    assert_eq!(empty[0].kind, "insert");
    assert_eq!(comparison_chunks("Same\nSame\n", "Same\n"), comparison_chunks("Same\nSame\n", "Same\n"));
}

#[test]
fn generate_preserves_the_text_and_tracking_and_rejects_conflicts() {
    let action = json!({"type":"generate","generation":2,"ranges":[{"from":1,"to":4}],
        "anchors":[5],"replaceConflicts":false});
    let result = apply("hello", state(), action.clone());
    assert_eq!(result.text, "hello");
    assert!(!result.revisions.tracking);
    assert!(result.edits.is_empty());
    assert_eq!(result.revisions.marks.anchors[0].from, 5);
    let previous = json!(result.revisions);
    let mut conflict = action;
    conflict["generation"] = json!(3);
    assert!(plan(request("hello", previous.clone(), conflict.clone()), "").is_err());
    conflict["replaceConflicts"] = json!(true);
    let replaced = apply("hello", previous, conflict);
    assert_eq!(replaced.revisions.marks.ranges[0].generation, 3);
}

#[test]
fn blue_generation_protects_cuts_and_preserves_every_other_mark() {
    let source = "Old line\nKeep\nCut";
    let working = "New line\nKeep\n";
    let chunks = comparison_chunks(source,working);
    let mut ranges = Vec::new();
    let mut anchors = Vec::new();
    for chunk in &chunks {
        if chunk.kind == "insert" { ranges.push(json!({"from":chunk.modified_from,"to":chunk.modified_to})); }
        if chunk.kind == "delete" && !chunks.iter().any(|c|c.change==chunk.change && c.kind=="insert") {
            anchors.push(chunk.modified_from);
        }
    }
    assert_eq!(anchors,vec![14]);
    let mut data = state();
    data["removals"] = json!([{"from":0,"to":5,"generation":2}]);
    data["ranges"] = json!([{"from":9,"to":13,"generation":3}]);
    let mut action = json!({"type":"generate","generation":1,"ranges":ranges,"anchors":anchors,"replaceConflicts":false});
    assert!(plan(request(working,data.clone(),action.clone()),"").is_err());
    action["replaceConflicts"]=json!(true);
    let first = apply(working,data,action.clone());
    assert_eq!(first.text.as_bytes(),working.as_bytes());
    assert!(!first.revisions.tracking);
    assert_eq!(first.revisions.marks.removals[0].from,3);
    assert_eq!(first.revisions.marks.ranges[1].generation,3);
    assert_eq!(first.revisions.marks.anchors.len(),1);
    action["replaceConflicts"]=json!(false);
    let repeated=apply(working,json!(first.revisions),action);
    assert_eq!(repeated.revisions,first.revisions);
    assert_eq!(repeated.text,working);
}

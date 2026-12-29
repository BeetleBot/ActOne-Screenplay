use super::*;
use package::{OFFICIAL, discover, parse};
use std::time::Instant;

fn bundled() -> Package<'static> {
    parse(&OFFICIAL[..1]).unwrap()
}

#[test]
fn bundle_copy_example_has_a_compatible_manifest() {
    let source = include_bytes!("../../../plugins/BundleCopyTest.actPlugin");
    let package = parse(&[("BundleCopyTest.actPlugin", source)]).unwrap();
    package.manifest.compatible(&app()).unwrap();
    assert_eq!(package.manifest.id, "example.bundle-copy-test");
}
fn app() -> Version {
    Version::parse(env!("CARGO_PKG_VERSION")).unwrap()
}

#[test]
fn bundled_packages_load_and_await_the_permissioned_call() {
    for package in discover(OFFICIAL.iter().map(std::slice::from_ref).map(parse)) {
        let p = package.unwrap();
        p.manifest.compatible(&app()).unwrap();
        for command in &p.manifest.commands {
            let (tx, rx) = mpsc::sync_channel(1);
            thread::scope(|s| {
                let worker = s.spawn(|| {
                    runtime::run(p.source, &p.manifest, &command.id, Stop::default(), tx)
                });
                let call = rx.recv_timeout(Duration::from_secs(2)).unwrap();
                assert_eq!(call.operation, EXTRACT);
                thread::sleep(Duration::from_millis(300));
                assert!(!worker.is_finished());
                call.reply.send(true).unwrap();
                worker.join().unwrap().unwrap();
            })
        }
    }
}

#[test]
fn bounded_headers_assets_and_duplicate_ids() {
    let p = bundled();
    let folder = p
        .source
        .replace("\"scope\":", "\"assets\":[\"images/icon.png\"],\"scope\":");
    let entry = ("Test.actPlugin", folder.as_bytes());
    assert!(parse(&[entry]).is_err());
    assert!(parse(&[entry, ("images/icon.png", b"png")]).is_ok());
    assert!(parse(&[entry, ("../icon.png", b"png")]).is_err());
    assert!(parse(&[OFFICIAL[0], entry]).is_err());
    assert!(parse(&[("bad.actPlugin", b"/* actone {")]).is_err());
    assert!(parse(&[("bad.actPlugin", &vec![b' '; 8193])]).is_err());
    for (a, b) in [
        ("1.0.0", "01.0.0"),
        ("0.9.0", "bad"),
        ("\"name\"", "\"extra\""),
        ("\"extract\"", "\"X\""),
    ] {
        let invalid = p.source.replace(a, b);
        assert!(
            parse(&[("broken.actPlugin", invalid.as_bytes())])
                .err()
                .unwrap()
                .contains("broken.actPlugin")
        );
    }
    assert!(
        discover([Ok(bundled()), Ok(bundled())])
            .iter()
            .all(Result::is_err)
    );
}

#[test]
fn version_precedence_and_api_are_independent() {
    let mut m = bundled().manifest;
    for (required, installed, ok) in [
        ("1.9.0", "1.10.0", true),
        ("1.10.0", "1.9.0", false),
        ("1.0.0", "1.0.0", true),
        ("1.0.0", "1.0.0-rc.2", false),
        ("1.0.0-rc.2", "1.0.0-rc.10", true),
        ("1.0.0+abc", "1.0.0+xyz", true),
        ("1.0.0-rc.1", "1.0.0", true),
    ] {
        m.min_act_one_version = required.into();
        assert_eq!(
            m.compatible(&Version::parse(installed).unwrap()).is_ok(),
            ok
        );
    }
    m.min_act_one_version = app().to_string();
    m.api = 2;
    assert!(m.compatible(&app()).unwrap_err().contains("API"));
}

fn request() -> Invocation {
    Invocation {
        request_id: "request".into(),
        command: "actone.bundle-extractor:extract".into(),
        target: Target {
            project_id: "project".into(),
            script_id: None,
            generation: 1,
            revision: None,
        },
    }
}

#[test]
fn enabled_grants_restart_downgrade_and_safe_start() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("plugins.json");
    let id = bundled().manifest.id;
    let mut h = Host::new(app(), path.clone(), false);
    assert!(h.start(&request()).is_err());
    h.toggle(&id, true).unwrap();
    let mut safe = Host::new(app(), path.clone(), true);
    assert!(safe.start(&request()).is_err());
    let mut downgraded = Host::new(Version::new(0, 8, 9), path.clone(), false);
    assert_eq!(downgraded.list()[0].status, "Suspended");
    assert!(downgraded.start(&request()).is_err());
    let mut restored = Host::new(app(), path.clone(), false);
    assert_eq!(restored.list()[0].status, "Enabled");
    restored.toggle(&id, false).unwrap();
    assert_eq!(Host::new(app(), path, false).list()[0].status, "Disabled");
}

#[test]
fn forged_requests_repeated_toggles_and_stop() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = Host::new(app(), dir.path().join("grants"), false);
    let id = bundled().manifest.id;
    let mut req = request();
    h.toggle(&id, true).unwrap();
    req.command.push_str("x");
    assert!(h.start(&req).is_err());
    let req = request();
    let (instance, stop, _, _, _) = h.start(&req).unwrap();
    assert!(h.start(&req).is_err());
    let job = &h.jobs[&req.request_id];
    let entry = &h.entries[&id];
    assert!(
        job.authorize(instance, &req.target, EXTRACT, entry, &h.app)
            .is_ok()
    );
    assert!(
        job.authorize(instance, &req.target, "shell", entry, &h.app)
            .is_err()
    );
    assert!(job.check(instance + 1, &req.target).is_err());
    let mut stale = req.target.clone();
    stale.generation += 2;
    assert!(job.check(instance, &stale).is_err());
    h.entries
        .get_mut(&id)
        .unwrap()
        .package
        .manifest
        .permissions
        .clear();
    assert!(
        h.jobs[&req.request_id]
            .authorize(instance, &req.target, EXTRACT, &h.entries[&id], &h.app)
            .is_err()
    );
    h.toggle(&id, false).unwrap();
    h.toggle(&id, true).unwrap();
    assert!(stop.load(Ordering::Acquire));
    assert!(
        h.jobs[&req.request_id]
            .check(instance, &req.target)
            .is_err()
    );
    h.jobs.clear();
    let (_, stop, _, _, _) = h.start(&req).unwrap();
    h.shutdown();
    assert!(stop.load(Ordering::Acquire));
}

fn execute(body: &str) -> HostResult<()> {
    let source = format!("ActOne.command('extract', async () => {{ {body} }})");
    let (tx, rx) = mpsc::sync_channel(1);
    let result = runtime::run(&source, &bundled().manifest, "extract", Stop::default(), tx);
    assert!(rx.try_recv().is_err());
    result
}

#[test]
fn worker_limits_and_recovery() {
    for body in [
        "while(true){}",
        "const spin=()=>Promise.resolve().then(spin); await spin()",
        "const a=[]; while(true) a.push(new ArrayBuffer(1048576))",
        "await ActOne.project.extractSavedBundle('forged')",
        "await new Promise(()=>{})",
        "throw Error('oops')",
    ] {
        let now = Instant::now();
        assert!(execute(body).is_err());
        assert!(now.elapsed() < Duration::from_secs(3));
    }
    execute("if (typeof require !== 'undefined' || typeof fetch !== 'undefined' || typeof window !== 'undefined' || typeof process !== 'undefined') throw Error(); await Promise.resolve()").unwrap();
}

#[test]
fn stop_during_js_and_native_wait() {
    for source in ["while(true){}", bundled().source] {
        let (tx, rx) = mpsc::sync_channel(1);
        let stop = Stop::default();
        let flag = stop.clone();
        let worker =
            thread::spawn(move || runtime::run(source, &bundled().manifest, "extract", flag, tx));
        let _pending = rx.recv_timeout(Duration::from_millis(30));
        stop.store(true, Ordering::Release);
        assert!(worker.join().unwrap().is_err());
    }
}

#[test]
#[ignore = "manual runtime measurements"]
fn runtime_baseline() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings");
    let mut times = vec![];
    for _ in 0..100 {
        let start = Instant::now();
        let host = Host::new(app(), path.clone(), false);
        assert!(!host.list()[0].enabled);
        times.push(start.elapsed());
    }
    times.sort();
    eprintln!(
        "disabled discovery + list p50/p95/p99: {:?}/{:?}/{:?}",
        times[49], times[94], times[98]
    );
    times.clear();
    for _ in 0..100 {
        let start = Instant::now();
        execute("await Promise.resolve()").unwrap();
        times.push(start.elapsed());
    }
    times.sort();
    eprintln!(
        "cold JS invocation p50/p95/p99: {:?}/{:?}/{:?}",
        times[49], times[94], times[98]
    );
}

#[test]
fn command_extraction_round_trip_with_a_controlled_picker() {
    use std::io::Write;
    use zip::{ZipWriter, write::SimpleFileOptions};
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("Project.actone");
    let mut writer = ZipWriter::new(File::create(&source).unwrap());
    writer
        .start_file("scripts/prose.md", SimpleFileOptions::default())
        .unwrap();
    writer.write_all(b"original").unwrap();
    writer.finish().unwrap();
    let mut host = Host::new(app(), temp.path().join("prefs"), false);
    let req = request();
    host.toggle(&bundled().manifest.id, true).unwrap();
    let (instance, stop, script, manifest, command) = host.start(&req).unwrap();
    let host = Arc::new(Mutex::new(host));
    let trusted = host.clone();
    let events = Channel::new(move |_| {
        let mut h = trusted.lock().unwrap();
        let job = h.jobs.get_mut("request").unwrap();
        if let Some(tx) = job.answer.take() {
            tx.try_send(source.clone()).unwrap();
        }
        Ok(())
    });
    let (tx, rx) = mpsc::sync_channel(1);
    let flag = stop.clone();
    let js = thread::spawn(move || {
        let twice = script.replace(
            "await ActOne.project.extractSavedBundle()",
            "await ActOne.project.extractSavedBundle(); await ActOne.project.extractSavedBundle()",
        );
        runtime::run(&twice, &manifest, &command, flag, tx)
    });
    serve_calls(&host, &req, instance, &stop, rx, &events, |name, _| {
        assert_eq!(name, "Project");
        Ok(temp.path().to_path_buf())
    })
    .unwrap();
    js.join().unwrap().unwrap();
    let locked = host.lock().unwrap();
    assert_eq!(locked.outputs.len(), 2);
    let (_, second) = &locked.outputs[&(instance, 2)];
    assert_eq!(second.file_name().unwrap(), "Project (2)");
    let (owner, dest) = &locked.outputs[&(instance, 1)];
    assert_eq!(owner, &bundled().manifest.id);
    assert_eq!(
        fs::read(dest.join("scripts/prose.md")).unwrap(),
        b"original"
    );
}

#[test]
fn id_and_permission_checks_do_not_depend_on_the_official_name() {
    let mut manifest = bundled().manifest;
    manifest.id = "example.writer".into();
    manifest.name = "Example".into();
    let source = bundled()
        .source
        .replace("actone.bundle-extractor", "example.writer");
    let (tx, rx) = mpsc::sync_channel(1);
    thread::scope(|scope| {
        let worker =
            scope.spawn(|| runtime::run(&source, &manifest, "extract", Stop::default(), tx));
        let call = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert_eq!(call.operation, EXTRACT);
        call.reply.send(true).unwrap();
        worker.join().unwrap().unwrap();
    });
}

#[test]
fn job_switches_and_closure_cancel_only_the_bound_request() {
    let temp = tempfile::tempdir().unwrap();
    let mut host = Host::new(app(), temp.path().join("grants"), false);
    host.toggle(&bundled().manifest.id, true).unwrap();
    let req = request();
    let (_, stop, _, _, _) = host.start(&req).unwrap();
    let job = host.jobs.get_mut(&req.request_id).unwrap();
    job.phase = Phase::Copying;
    let plugins = Arc::new(Mutex::new(host));
    let state = tauri::test::mock_app();
    use tauri::Manager;
    state.manage(plugins.clone());
    plugin_cancel(state.state(), req.request_id.clone(), true);
    assert!(!stop.load(Ordering::Acquire));
    plugin_cancel(state.state(), req.request_id, false);
    assert!(stop.load(Ordering::Acquire));
}

#[test]
fn sequential_calls_are_bounded_and_parallel_requests_fail() {
    for (body, expected, success) in [
        ("await run(); await run()", 2, true),
        ("await Promise.all([run(), run()])", 0, false),
        ("for(let i=0;i<17;i++) await run()", 16, false),
        ("await run(); while(true){}", 1, false),
    ] {
        let source = format!(
            "ActOne.command('extract',async()=>{{const run=ActOne.project.extractSavedBundle; {body} }})"
        );
        let (tx, rx) = mpsc::sync_channel(1);
        let worker = thread::spawn(move || {
            runtime::run(&source, &bundled().manifest, "extract", Stop::default(), tx)
        });
        let mut count = 0;
        while let Ok(call) = rx.recv_timeout(Duration::from_secs(2)) {
            count += 1;
            call.reply.send(true).unwrap();
        }
        assert_eq!(worker.join().unwrap().is_ok(), success);
        assert_eq!(count, expected);
    }
}

#[test]
fn distinct_packages_run_together_and_old_preparations_expire() {
    use tauri::Manager;
    let dir = tempfile::tempdir().unwrap();
    let mut host = Host::new(app(), dir.path().join("prefs"), false);
    let first = request();
    let mut second = request();
    second.command = "sample.tools:extract".into();
    second.request_id = "other".into();
    second.target.project_id = "second".into();
    let mut package = bundled();
    package.manifest.id = "sample.tools".into();
    host.entries.insert(
        package.manifest.id.clone(),
        Entry {
            package,
            enabled: false,
            error: None,
            faults: 0,
        },
    );
    host.toggle(&bundled().manifest.id, true).unwrap();
    host.toggle("sample.tools", true).unwrap();
    let (old, stop, _, _, _) = host.start(&first).unwrap();
    let (_, other, _, _, _) = host.start(&second).unwrap();
    host.toggle(&bundled().manifest.id, false).unwrap();
    assert!(stop.load(Ordering::Acquire));
    assert!(!other.load(Ordering::Acquire));
    host.jobs.remove(&first.request_id);
    host.toggle(&bundled().manifest.id, true).unwrap();
    let (new, _, _, _, _) = host.start(&first).unwrap();
    let job = host.jobs.get_mut(&first.request_id).unwrap();
    assert!(job.check(old, &first.target).is_err());
    job.check(new, &first.target).unwrap();
    let (tx, rx) = mpsc::sync_channel(1);
    job.phase = Phase::Preparing;
    job.sequence = 2;
    job.answer = Some(tx);
    let state = tauri::test::mock_app();
    state.manage(Arc::new(Mutex::new(host)));
    let path = dir.path().join("Test.actone");
    let reply = |seq| {
        plugin_saved(
            state.state(),
            first.request_id.clone(),
            first.target.clone(),
            seq,
            path.clone(),
        )
    };
    assert!(reply(1).is_err());
    reply(2).unwrap();
    assert!(reply(2).is_err());
    assert_eq!(rx.recv().unwrap(), path);
}

#[test]
fn changed_bytes_suspend_a_grant_until_approved() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("prefs");
    let mut host = Host::new(app(), path.clone(), false);
    let mut package = bundled();
    package.source = "updated source";
    host.grants
        .insert(package.manifest.id.clone(), grant(&package));
    fs::write(&path, serde_json::to_vec(&host.grants).unwrap()).unwrap();
    let mut restarted = Host::new(app(), path, false);
    assert!(!restarted.list()[0].enabled);
    assert!(restarted.start(&request()).is_err());
    restarted.toggle(&package.manifest.id, true).unwrap();
    assert!(restarted.start(&request()).is_ok());
}

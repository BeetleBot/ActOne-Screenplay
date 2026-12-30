use super::*;
use package::{discover, parse};

// Synthetic permission probe for isolated worker tests.
const PROBE: &str = r#"/* actone
{"id":"actone.test-probe","name":"Permission probe","version":"1.0.0",
"minActOneVersion":"0.9.0","api":1,"scope":"project",
"permissions":["project.extractSavedBundle"],"commands":[{"id":"extract","title":"Test RPC"}]}
*/
ActOne.command("extract", async () => { await ActOne.project.extractSavedBundle() })
"#;

fn test_host(version: Version, path: PathBuf, safe: bool) -> Host {
    let mut host = Host::new(version,path,safe);
    host.register_catalog(probe(),SourceKind::Official);
    host
}

use std::time::Instant;

const SCENE_COUNT: &str = r#"/* actone
{
  "id": "example.scene-count",
  "name": "Scene Count",
  "description": "Shows the number of scenes in the active screenplay.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "script",
  "permissions": ["script.read", "ui.statusBar"],
  "commands": [{"id":"count","title":"Refresh Scene Count","shortcut":"Ctrl+Alt+Shift+J"}]
}
*/
function count() {
  ActOne.ui.statusBar.set({ id: "count", text: "Scenes: " + ActOne.scenes().length,
    command: "example.scene-count:count", tooltip: "Refresh scene count" })
}
ActOne.command("count", count)
ActOne.on("scriptChange", count)
ActOne.on("textChange", count)
"#;
const HELLO_WORLD: &str = r#"/* actone
{
  "id": "example.hello-world",
  "name": "Hello World",
  "description": "Checks folder installation by writing a greeting to the plugin log.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "project",
  "permissions": [],
  "assets": ["assets/notes.txt"],
  "commands": [{ "id": "hello", "title": "Hello World: Log Greeting" }]
}
*/
ActOne.command("hello", () => console.log("Hello from a folder plugin!"))
"#;
const BUNDLE_COPY: &str = r#"/* actone
{
  "id": "example.bundle-copy-test",
  "name": "Bundle Copy Test",
  "description": "Extracts the currently active saved ActOne project into a folder you choose, preserving its files and folder structure.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "project",
  "permissions": ["project.extractSavedBundle"],
  "commands": [{ "id": "extract", "title": "Run Bundle Copy Test" }]
}
*/
ActOne.command("extract", async () => {
  await ActOne.project.extractSavedBundle()
})
"#;

fn probe() -> Package {
    parse(&[("Probe.actPlugin",PROBE.as_bytes())]).unwrap()
}

fn store() -> Arc<Mutex<PluginStore>> {
    Arc::new(Mutex::new(PluginStore::new(None)))
}

#[test]
fn probe_has_a_compatible_manifest() {
    let package = parse(&[("Probe.actPlugin",PROBE.as_bytes())]).unwrap();
    package.manifest.compatible(&app()).unwrap();
    assert_eq!(package.manifest.id, "actone.test-probe");
}
fn app() -> Version {
    Version::parse(env!("CARGO_PKG_VERSION")).unwrap()
}

#[test]
fn packages_load_and_await_the_permissioned_call() {
    for package in discover([Ok(probe())]) {
        let p = package.unwrap();
        p.manifest.compatible(&app()).unwrap();
        if !p.manifest.permissions.iter().any(|perm| perm == EXTRACT) {
            continue;
        }
        for command in &p.manifest.commands {
            let (tx, rx) = mpsc::sync_channel(1);
            thread::scope(|s| {
                let worker = s.spawn(|| {
                    runtime::run(
                        &p.source,
                        &p.manifest,
                        &command.id,
                        Stop::default(),
                        tx,
                        store(),
                        None,
                        None,
                    )
                });
                if p.manifest.permissions.iter().any(|perm| perm == EXTRACT) {
                    let call = rx.recv_timeout(Duration::from_secs(2)).unwrap();
                    assert_eq!(call.operation, EXTRACT);
                    thread::sleep(Duration::from_millis(300));
                    assert!(!worker.is_finished());
                    call.reply.send(true).unwrap();
                }
                worker.join().unwrap().unwrap();
            })
        }
    }
}

#[test]
fn bounded_headers_assets_and_duplicate_ids() {
    let p = probe();
    let folder = p
        .source
        .replace("\"scope\":", "\"assets\":[\"images/icon.png\"],\"scope\":");
    let entry = ("Test.actPlugin", folder.as_bytes());
    assert!(parse(&[entry]).is_err());
    assert!(parse(&[entry, ("images/icon.png", b"png")]).is_ok());
    assert!(parse(&[entry, ("../icon.png", b"png")]).is_err());
    assert!(parse(&[("Probe.actPlugin",PROBE.as_bytes()), entry]).is_err());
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
        discover([Ok(probe()), Ok(probe())])
            .iter()
            .all(Result::is_err)
    );
}

#[test]
fn version_precedence_and_api_are_independent() {
    let mut m = probe().manifest;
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
        input: None,
        request_id: "request".into(),
        command: "actone.test-probe:extract".into(),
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
    let id = probe().manifest.id;
    let mut h = test_host(app(), path.clone(), false);
    assert!(h.start(&request()).is_err());
    h.toggle(&id, true).unwrap();
    let mut safe = test_host(app(), path.clone(), true);
    assert!(safe.start(&request()).is_err());
    let mut downgraded = test_host(Version::new(0, 8, 9), path.clone(), false);
    assert_eq!(downgraded.list()[0].status, "Suspended");
    assert!(downgraded.start(&request()).is_err());
    let mut restored = test_host(app(), path.clone(), false);
    assert_eq!(restored.list()[0].status, "Enabled");
    restored.toggle(&id, false).unwrap();
    assert_eq!(test_host(app(), path, false).list()[0].status, "Disabled");
}

#[test]
fn forged_requests_repeated_toggles_and_stop() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = test_host(app(), dir.path().join("grants"), false);
    let id = probe().manifest.id;
    let mut req = request();
    h.toggle(&id, true).unwrap();
    req.command.push_str("x");
    assert!(h.start(&req).is_err());
    let req = request();
    let (instance, stop, _, _, _, _, _) = h.start(&req).unwrap();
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
    let (_, stop, _, _, _, _, _) = h.start(&req).unwrap();
    h.shutdown();
    assert!(stop.load(Ordering::Acquire));
}

fn execute(body: &str) -> HostResult<()> {
    let source = format!("ActOne.command('extract', async () => {{ {body} }})");
    let (tx, rx) = mpsc::sync_channel(1);
    let result = runtime::run(
        &source,
        &probe().manifest,
        "extract",
        Stop::default(),
        tx,
        store(),
        None,
        None,
    );
    assert!(rx.try_recv().is_err());
    result
}

#[test]
fn manual_commands_can_exceed_the_event_budget() {
    execute("const start = Date.now(); while (Date.now() - start < 350) {}").unwrap();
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
        let error = execute(body).unwrap_err();
        if body.contains("ArrayBuffer") {
            assert!(error.contains("out of memory"), "{error}");
        } else if body == "while(true){}" {
            assert!(error.contains("timed out after 2 seconds"), "{error}");
        } else if body.contains("oops") {
            assert!(error.contains("JavaScript failed") && !error.contains("oops"), "{error}");
        }
        assert!(now.elapsed() < Duration::from_secs(3));
    }
    execute("if (typeof require !== 'undefined' || typeof fetch !== 'undefined' || typeof window !== 'undefined' || typeof process !== 'undefined') throw Error(); await Promise.resolve()").unwrap();
}

#[test]
fn stop_during_js_and_native_wait() {
    for source in ["while(true){}", &probe().source] {
        let (tx, rx) = mpsc::sync_channel(1);
        let stop = Stop::default();
        let flag = stop.clone();
        let src = source.to_string();
        let worker = thread::spawn(move || {
            runtime::run(
                &src,
                &probe().manifest,
                "extract",
                flag,
                tx,
                store(),
                None,
                None,
            )
        });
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
        let host = test_host(app(), path.clone(), false);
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
    let mut host = test_host(app(), temp.path().join("prefs"), false);
    let req = request();
    host.toggle(&probe().manifest.id, true).unwrap();
    let (instance, stop, script, manifest, command, _, _) = host.start(&req).unwrap();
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
        #[cfg(target_os = "linux")]
        return helper::Worker::launch(&twice, &manifest, false)?.invoke(
            &command,
            &manifest,
            flag,
            Some(tx),
            store(),
            None,
            Arc::new(Mutex::new(PluginUiState::default())),
        );
        #[cfg(not(target_os = "linux"))]
        runtime::run(&twice, &manifest, &command, flag, tx, store(), None, None)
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
    assert_eq!(owner, &probe().manifest.id);
    assert_eq!(
        fs::read(dest.join("scripts/prose.md")).unwrap(),
        b"original"
    );
}

#[test]
fn id_and_permission_checks_do_not_depend_on_the_official_name() {
    let mut manifest = probe().manifest;
    manifest.id = "example.writer".into();
    manifest.name = "Example".into();
    let source = probe()
        .source
        .replace("actone.test-probe", "example.writer");
    let (tx, rx) = mpsc::sync_channel(1);
    thread::scope(|scope| {
        let worker = scope.spawn(|| {
            runtime::run(
                &source,
                &manifest,
                "extract",
                Stop::default(),
                tx,
                store(),
                None,
                None,
            )
        });
        let call = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert_eq!(call.operation, EXTRACT);
        call.reply.send(true).unwrap();
        worker.join().unwrap().unwrap();
    });
}

#[test]
fn job_switches_and_closure_cancel_only_the_bound_request() {
    let temp = tempfile::tempdir().unwrap();
    let mut host = test_host(app(), temp.path().join("grants"), false);
    host.toggle(&probe().manifest.id, true).unwrap();
    let req = request();
    let (_, stop, _, _, _, _, _) = host.start(&req).unwrap();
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
            runtime::run(
                &source,
                &probe().manifest,
                "extract",
                Stop::default(),
                tx,
                store(),
                None,
                None,
            )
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
    let mut host = test_host(app(), dir.path().join("prefs"), false);
    let first = request();
    let mut second = request();
    second.command = "sample.tools:extract".into();
    second.request_id = "other".into();
    second.target.project_id = "second".into();
    let mut package = probe();
    package.manifest.id = "sample.tools".into();
    host.entries.insert(
        package.manifest.id.clone(),
        Entry {
            package,
            kind: SourceKind::Official,
            local_dir: None,
            store: store(),
            enabled: false,
            error: None,
            faults: 0,
        },
    );
    host.toggle(&probe().manifest.id, true).unwrap();
    host.toggle("sample.tools", true).unwrap();
    let (old, stop, _, _, _, _, _) = host.start(&first).unwrap();
    let (_, other, _, _, _, _, _) = host.start(&second).unwrap();
    host.toggle(&probe().manifest.id, false).unwrap();
    assert!(stop.load(Ordering::Acquire));
    assert!(!other.load(Ordering::Acquire));
    host.jobs.remove(&first.request_id);
    host.toggle(&probe().manifest.id, true).unwrap();
    let (new, _, _, _, _, _, _) = host.start(&first).unwrap();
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
    let mut host = test_host(app(), path.clone(), false);
    let mut package = probe();
    package.source = "updated source".to_string();
    package.digest = "updated-digest".to_string();
    host.grants.insert(
        package.manifest.id.clone(),
        grant(SourceKind::Official, &package),
    );
    fs::write(&path, serde_json::to_vec(&host.grants).unwrap()).unwrap();
    let mut restarted = test_host(app(), path, false);
    assert!(!restarted.list()[0].enabled);
    assert!(restarted.start(&request()).is_err());
    restarted.toggle(&package.manifest.id, true).unwrap();
    assert!(restarted.start(&request()).is_ok());
}

#[test]
fn local_plugin_install_reload_remove_and_shadow_protection() {
    let dir = tempfile::tempdir().unwrap();
    let grants_path = dir.path().join("grants.json");
    let work_dir = tempfile::tempdir().unwrap();
    let sample = r#"/* actone
{
  "id": "author.hello",
  "name": "Hello Author",
  "version": "1.0.0",
  "minActOneVersion": "0.1.0",
  "api": 1,
  "scope": "project",
  "description": "Local test plugin",
  "permissions": [],
  "commands": [{ "id": "greet", "title": "Greet" }]
}
*/
ActOne.command("greet", async () => { console.log("hi"); });
"#;
    let src_file = work_dir.path().join("Hello.actPlugin");
    fs::write(&src_file, sample).unwrap();

    let mut host = test_host(app(), grants_path.clone(), false);
    let installed_id = host.install_from_path(work_dir.path()).unwrap();
    assert_eq!(installed_id, "author.hello");
    assert!(src_file.exists());

    let local_item = host
        .list()
        .into_iter()
        .find(|p| p.id == "author.hello")
        .unwrap();
    assert_eq!(local_item.source, "Local · Author");
    assert!(!local_item.enabled);

    host.toggle("author.hello", true).unwrap();
    assert!(
        host.list()
            .into_iter()
            .find(|p| p.id == "author.hello")
            .unwrap()
            .enabled
    );

    let installed_file = host
        .local_dir()
        .join("author.hello")
        .join("Hello.actPlugin");
    fs::write(&installed_file, format!("{sample}\n// edited\n")).unwrap();
    host.scan_local(Some("author.hello"));
    let reloaded = host
        .list()
        .into_iter()
        .find(|p| p.id == "author.hello")
        .unwrap();
    assert!(!reloaded.enabled);
    assert_eq!(reloaded.status, "Disabled");

    fs::write(&installed_file, "broken without header").unwrap();
    host.scan_local(Some("author.hello"));
    let faulted = host
        .list()
        .into_iter()
        .find(|p| p.id == "author.hello")
        .unwrap();
    assert!(!faulted.enabled);
    assert_eq!(faulted.status, "Faulted");
    assert!(faulted.error.is_some());

    let restarted = test_host(app(), grants_path, false);
    assert!(
        restarted
            .list()
            .iter()
            .any(|p| p.id == "author.hello" && p.status == "Faulted")
    );

    let shadow_dir = tempfile::tempdir().unwrap();
    let shadow_src = sample.replace("author.hello", &probe().manifest.id);
    fs::write(shadow_dir.path().join("Shadow.actPlugin"), shadow_src).unwrap();
    assert!(host.install_from_path(shadow_dir.path()).is_err());

    host.remove_local("author.hello").unwrap();
    assert!(!host.list().iter().any(|p| p.id == "author.hello"));
}

#[test]
fn plugin_store_preferences_storage_quota_and_bounded_logs() {
    let dir = tempfile::tempdir().unwrap();
    let s = Arc::new(Mutex::new(PluginStore::new(Some(dir.path().to_path_buf()))));
    let mut manifest = probe().manifest;
    manifest.permissions = vec![];
    let source = r#"
        ActOne.command("extract", async () => {
            ActOne.preferences.set("theme", { dark: true });
            if (!ActOne.preferences.get("theme").dark) throw Error("pref mismatch");
            ActOne.storage.set("k1", "v1");
            if (ActOne.storage.get("k1") !== "v1") throw Error("storage mismatch");
            for (let i = 0; i < 205; i++) console.log("msg", i);
            console.warn("warned");
        });
    "#;
    let (tx, _rx) = mpsc::sync_channel(1);
    runtime::run(
        source,
        &manifest,
        "extract",
        Stop::default(),
        tx,
        s.clone(),
        None,
        None,
    )
    .unwrap();

    let guard = s.lock().unwrap();
    assert_eq!(guard.logs().len(), 200);
    assert_eq!(guard.logs().last().unwrap().level, "warn");
    assert_eq!(guard.logs().last().unwrap().message, "warned");
    drop(guard);

    let big = "x".repeat(1024 * 1024 + 1);
    assert!(s.lock().unwrap().storage_set("big".into(), big).is_err());
}

#[test]
fn runtime_isolation_blocks_native_access_and_recovers() {
    let mut manifest = probe().manifest;
    manifest.permissions = vec![];
    let check_iso = r#"
        ActOne.command("extract", async () => {
            if (typeof require !== "undefined" || typeof process !== "undefined") {
                throw Error("native access leaked");
            }
            if (!Object.isFrozen(ActOne)) throw Error("ActOne not frozen");
        });
    "#;
    let (tx, _rx) = mpsc::sync_channel(1);
    runtime::run(
        check_iso,
        &manifest,
        "extract",
        Stop::default(),
        tx,
        store(),
        None,
        None,
    )
    .unwrap();

    let (tx1, _rx1) = mpsc::sync_channel(1);
    assert!(
        runtime::run(
            "while(true){}",
            &manifest,
            "extract",
            Stop::default(),
            tx1,
            store(),
            None,
            None
        )
        .is_err()
    );
    let (tx2, _rx2) = mpsc::sync_channel(1);
    runtime::run(
        check_iso,
        &manifest,
        "extract",
        Stop::default(),
        tx2,
        store(),
        None,
        None,
    )
    .unwrap();
}

#[test]
fn script_read_api_and_permission_gating() {
    let mut manifest = probe().manifest;
    manifest.permissions = vec![];
    let snap = Arc::new(Mutex::new(Some(
        r#"{"apiVersion":1,"scriptId":"s1","generation":1,"revision":1,"titlePage":{},"lines":[{"id":"l1","lineNumber":1,"kind":"scene_heading","rawText":"INT. ROOM - DAY","displayText":"INT. ROOM - DAY","from":0,"to":15,"sceneId":"scene:l1","sectionId":null,"dual":false}],"scenes":[{"id":"scene:l1","heading":"INT. ROOM - DAY","lineId":"l1","lineNumber":1,"from":0,"to":15,"sectionId":null}],"sections":[],"synopses":[],"characters":[],"dialogues":[],"currentLineId":"l1","currentSceneId":"scene:l1","selection":{"from":0,"to":0,"lineIds":["l1"]}}"#.to_string(),
    )));
    let read_code = r#"
        ActOne.command("extract", async () => {
            if (ActOne.lines().length !== 1) throw Error("expected 1 line");
            if (ActOne.lineById("l1").displayText !== "INT. ROOM - DAY") throw Error("bad lineById");
            if (ActOne.currentScene().heading !== "INT. ROOM - DAY") throw Error("bad currentScene");
        });
    "#;
    let (tx1, _rx1) = mpsc::sync_channel(1);
    assert!(
        runtime::run(
            read_code,
            &manifest,
            "extract",
            Stop::default(),
            tx1,
            store(),
            Some(snap.clone()),
            None
        )
        .is_err()
    );

    manifest.permissions = vec![package::SCRIPT_READ.into()];
    assert!(interface::authorize(&manifest, "replaceScript", false).is_err());
    manifest.permissions.push(package::SCRIPT_WRITE.into());
    assert!(interface::authorize(&manifest, "replaceScript", false).is_ok());
    assert!(interface::authorize(&manifest, "createScript", false).is_err());
    manifest.permissions.push(package::SCRIPT_CREATE.into());
    assert!(interface::authorize(&manifest, "createScript", false).is_ok());
    let (tx2, _rx2) = mpsc::sync_channel(1);
    runtime::run(
        read_code,
        &manifest,
        "extract",
        Stop::default(),
        tx2,
        store(),
        Some(snap),
        None,
    )
    .unwrap();
}

#[test]
fn status_bar_and_decorations_permission_gating() {
    let mut manifest = probe().manifest;
    manifest.permissions = vec![package::STATUS_BAR.into(), package::DECORATIONS.into()];
    let ui = Arc::new(Mutex::new(PluginUiState::default()));
    let code = r#"
        ActOne.command("extract", async () => {
            ActOne.ui.statusBar.set({ id: "daily", text: "Daily: 42", tooltip: "Daily goal" });
            ActOne.ui.decorations.set(1, [{ from: 0, to: 5, kind: "highlight" }]);
        });
    "#;
    let (tx, _rx) = mpsc::sync_channel(1);
    runtime::run(
        code,
        &manifest,
        "extract",
        Stop::default(),
        tx,
        store(),
        None,
        Some(ui.clone()),
    )
    .unwrap();
    let guard = ui.lock().unwrap();
    assert_eq!(guard.status_bar.len(), 1);
    assert_eq!(guard.status_bar[0].text, "Daily: 42");
    assert_eq!(guard.decorations.len(), 1);
}

#[test]
fn removal_requires_an_installed_local_entry() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = test_host(app(), dir.path().join("prefs"), false);
    let sentinel = h.base_dir().join("sentinel");
    fs::create_dir_all(&sentinel).unwrap();
    for invalid in [
        "../sentinel",
        "..",
        "",
        "unregistered",
        "actone.test-probe",
    ] {
        assert!(h.remove_local(invalid).is_err());
    }
    assert!(sentinel.exists());
}

#[cfg(target_os = "linux")]
#[test]
fn isolated_worker_keeps_event_state_and_recovers_after_failure() {
    let mut manifest = probe().manifest;
    manifest.permissions = vec![package::STATUS_BAR.into()];
    let ui = Arc::new(Mutex::new(PluginUiState::default()));
    let source = r#"let n=0; ActOne.on("textChange",()=>ActOne.ui.statusBar.set({id:"n",text:String(++n)}))"#;
    let mut worker = helper::Worker::launch(source, &manifest, true).unwrap();
    for count in 1..=2 {
        worker
            .invoke(
                "textChange",
                &manifest,
                Stop::default(),
                None,
                store(),
                None,
                ui.clone(),
            )
            .unwrap();
        assert_eq!(ui.lock().unwrap().status_bar[0].text, count.to_string());
    }
    let mut broken = helper::Worker::launch("while(true){}", &manifest, true).unwrap();
    assert!(
        broken
            .invoke(
                "textChange",
                &manifest,
                Stop::default(),
                None,
                store(),
                None,
                ui.clone()
            )
            .unwrap_err().contains("250 ms")
    );
    worker
        .invoke(
            "textChange",
            &manifest,
            Stop::default(),
            None,
            store(),
            None,
            ui.clone(),
        )
        .unwrap();
    assert_eq!(ui.lock().unwrap().status_bar[0].text, "3");
}

#[cfg(windows)]
#[test]
fn windows_workers_launch_concurrently_with_the_same_profile() {
    let manifest = probe().manifest;
    let gate = std::sync::Barrier::new(4);
    let launch = || {
        gate.wait();
        let mut worker =
            helper::Worker::launch("ActOne.command('extract', () => {})", &manifest, false)
                .unwrap();
        worker
            .invoke(
                "extract",
                &manifest,
                Stop::default(),
                None,
                store(),
                None,
                Arc::new(Mutex::new(PluginUiState::default())),
            )
            .unwrap();
    };
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(launch);
        }
    });
}

#[cfg(target_os = "linux")]
#[test]
fn resident_scene_count_updates_and_cancelled_replies_cannot_restore_ui() {
    let source = SCENE_COUNT;
    let manifest = parse(&[("SceneCount.actPlugin", source.as_bytes())])
        .unwrap()
        .manifest;
    manifest.compatible(&app()).unwrap();
    let invalid = source.replace("Ctrl+Alt+Shift+J", "Ctrl+S");
    assert!(parse(&[("SceneCount.actPlugin", invalid.as_bytes())]).is_err());
    let mut child = helper::Worker::launch(source, &manifest, true).unwrap();
    let ui = Arc::new(Mutex::new(PluginUiState::default()));
    for (event, count) in [("scriptChange", 1), ("textChange", 2)] {
        let snapshot = serde_json::json!({"scenes":vec![0;count]}).to_string();
        child
            .invoke(
                event,
                &manifest,
                Stop::default(),
                None,
                store(),
                Some(snapshot),
                ui.clone(),
            )
            .unwrap();
        let guard = ui.lock().unwrap();
        assert_eq!(guard.status_bar[0].text, format!("Scenes: {count}"));
        assert_eq!(guard.status_bar[0].command, "example.scene-count:count");
    }
    let stopped = Stop::default();
    stopped.store(true, Ordering::Release);
    ui.lock().unwrap().remove_plugin(&manifest.id);
    assert!(
        child
            .invoke(
                "textChange",
                &manifest,
                stopped,
                None,
                store(),
                None,
                ui.clone()
            )
            .is_err()
    );
    assert!(ui.lock().unwrap().status_bar.is_empty());
}

fn frame(script: &str, revision: u32) -> String {
    serde_json::json!({"scriptId":script,"revision":revision,"scenes":[{"id":script}]}).to_string()
}

#[test]
fn rapid_switch_rejects_late_snapshot_cursor_and_command() {
    let dir = tempfile::tempdir().unwrap();
    let mut host = test_host(app(), dir.path().join("prefs"), false);
    let source = dir.path().join("SceneCount.actPlugin");
    fs::write(&source, SCENE_COUNT).unwrap();
    let id = host.install_from_path(&source).unwrap();
    host.toggle(&id, true).unwrap();
    let a = r#"["project","A"]"#;
    let b = r#"["project","B"]"#;
    let cursor = Some(serde_json::json!({"revision":1}));
    let mut req = request();
    req.command = format!("{id}:count");
    for epoch in 1..=100 {
        let key = if epoch % 2 == 1 { a } else { b };
        assert_eq!(
            host.publish(
                epoch,
                1,
                Some(key.into()),
                Some(frame(key, 1)),
                cursor.clone()
            )
            .unwrap(),
            Some(true)
        );
        if epoch > 1 {
            assert!(host.start(&req).is_err());
            assert_eq!(
                host.publish(epoch - 1, 300, None, None, None).unwrap(),
                None
            );
            assert_eq!(
                host.publish(
                    epoch - 1,
                    301,
                    Some(a.into()),
                    Some(frame(a, 1)),
                    cursor.clone()
                )
                .unwrap(),
                None
            );
        }
        req.target.script_id = Some(serde_json::json!([epoch, key]).to_string());
        let (_, stop, ..) = host.start(&req).unwrap();
        assert_eq!(
            host.publish(epoch, 3, Some(key.into()), None, cursor.clone())
                .unwrap(),
            None
        );
        assert_eq!(
            host.publish(
                epoch,
                3,
                Some(key.into()),
                Some(frame(key, 1)),
                cursor.clone()
            )
            .unwrap(),
            Some(false)
        );
        assert!(
            host.active_snapshot
                .lock()
                .unwrap()
                .as_ref()
                .unwrap()
                .contains("\"resync\":true")
        );
        assert_eq!(
            host.publish(epoch, 2, Some(key.into()), None, cursor.clone())
                .unwrap(),
            None
        );
        assert_eq!(
            host.publish(epoch, 4, Some(key.into()), None, cursor.clone())
                .unwrap(),
            Some(false)
        );
        assert_eq!(
            host.publish(
                epoch,
                5,
                Some(key.into()),
                Some(frame("wrong", 1)),
                cursor.clone()
            )
            .unwrap(),
            None
        );
        assert_eq!(
            host.publish(epoch + 1, 0, None, None, None).unwrap(),
            Some(true)
        );
        assert!(stop.load(Ordering::Acquire));
        assert!(host.active_snapshot.lock().unwrap().is_none());
        host.jobs.clear();
    }
}

#[cfg(target_os = "linux")]
#[test]
fn resident_stress_isolates_failure_reload_disable_and_recovery() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = test_host(app(), dir.path().join("prefs"), false);
    let sample = SCENE_COUNT;
    for n in 0..4 {
        let id = format!("example.tool{n}");
        let file = dir.path().join(format!("Tool{n}.actPlugin"));
        let mut code = sample.replace("example.scene-count", &id);
        if n == 3 {
            code.push_str("\nActOne.on('activate',()=>{while(true){}})")
        }
        fs::write(&file, code).unwrap();
        h.install_from_path(&file).unwrap();
        h.toggle(&id, true).unwrap();
    }
    let app = tauri::test::mock_app();
    h.publish(
        1,
        1,
        Some("doc".into()),
        Some(frame("doc", 1)),
        Some(serde_json::json!({"revision":1})),
    )
    .unwrap();
    let shared = Arc::new(Mutex::new(h));
    for cycle in 0..4 {
        {
            let mut h = shared.lock().unwrap();
            for _ in 0..100 {
                queue_event(
                    &mut h,
                    app.handle().clone(),
                    shared.clone(),
                    "textChange".into(),
                );
            }
            for worker in h.residents.values() {
                assert!(worker.pending.lock().unwrap().len() <= 2);
            }
        }
        let start = Instant::now();
        loop {
            let h = shared.lock().unwrap();
            let items = h.ui_state.lock().unwrap().status_bar.clone();
            let recovered = cycle == 3;
            if items.len() == (if recovered { 4 } else { 3 })
                && h.entries["example.tool3"].error.is_none() == recovered
            {
                assert!(items.iter().all(
                    |i| i.text == "Scenes: 1" && i.command == format!("{}:count", i.plugin_id)
                ));
                break;
            }
            assert!(
                start.elapsed() < Duration::from_secs(6),
                "cycle {cycle}: {items:?}"
            );
            drop(h);
            thread::sleep(Duration::from_millis(20));
        }
        let mut h = shared.lock().unwrap();
        for n in 0..4 {
            let id = format!("example.tool{n}");
            h.toggle(&id, false).unwrap();
            if cycle == 2 && n == 3 {
                fs::write(
                    h.local_dir().join(&id).join("Tool3.actPlugin"),
                    sample.replace("example.scene-count", &id),
                )
                .unwrap();
            }
            h.scan_local(Some(&id));
            h.toggle(&id, true).unwrap();
        }
        assert!(h.residents.is_empty());
        assert!(h.ui_state.lock().unwrap().status_bar.is_empty());
    }
    shared.lock().unwrap().shutdown();
}

#[cfg(target_os = "linux")]
#[test]
fn worker_resync_metadata_and_cursor_only_delivery() {
    let source = r#"ActOne.on("selectionChange",e=>{
        ActOne.ui.statusBar.set({id:"test",text:[e.activation,e.sequence,e.resync,e.origin,ActOne.selection().from,ActOne.scenes()[0].id].join("/")})
    })"#;
    let manifest = parse(&[("SceneCount.actPlugin", SCENE_COUNT.as_bytes())])
        .unwrap()
        .manifest;
    let mut child = helper::Worker::launch(source, &manifest, true).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let mut h = test_host(app(), dir.path().join("prefs"), false);
    for seq in [1, 2, 4, 5] {
        let rev = if seq == 5 { 2 } else { 1 };
        let scene = if seq == 5 { "new" } else { "doc" };
        let cursor = serde_json::json!({"revision":rev,"selection":{"from":seq}});
        h.publish(
            7,
            seq,
            Some("doc".into()),
            (seq != 2).then(|| {
                serde_json::json!({"scriptId":"doc","revision":rev,"scenes":[{"id":scene}]})
                    .to_string()
            }),
            Some(cursor),
        )
        .unwrap();
        child
            .invoke(
                "selectionChange",
                &manifest,
                Stop::default(),
                None,
                store(),
                h.active_snapshot.lock().unwrap().clone(),
                h.ui_state.clone(),
            )
            .unwrap();
        assert_eq!(
            h.ui_state.lock().unwrap().status_bar[0].text,
            format!("7/{seq}/{}/editor/{seq}/{scene}", matches!(seq, 1 | 4))
        );
    }
}

#[test]
fn folder_import_preserves_nested_assets_and_revalidates_replacements() {
    let dir = tempfile::tempdir().unwrap();
    let mut h = test_host(app(), dir.path().join("prefs"), false);
    let src = dir.path().join("My plugin 🎬");
    let entry = src.join("Hello.actplugin");
    let asset = src.join("assets/notes.txt");
    fs::create_dir_all(asset.parent().unwrap()).unwrap();
    let sample = HELLO_WORLD;
    fs::write(&entry, sample).unwrap();
    fs::write(&asset, b"binary\0\xff").unwrap();
    assert!(
        h.install_from_path(&entry)
            .unwrap_err()
            .contains("Import Plugin Folder")
    );
    let id = h.install_from_path(&src).unwrap();
    let installed = h.local_dir().join(&id);
    let copy = installed.join("assets/notes.txt");
    assert_eq!(fs::read(&copy).unwrap(), b"binary\0\xff");
    assert!(!h.entries[&id].enabled);
    h.toggle(&id, true).unwrap();
    h.install_from_path(&src).unwrap();
    assert!(h.entries[&id].enabled);
    fs::write(&asset, b"new data").unwrap();
    fs::write(&entry, sample.replace("0.9.0", "900.0.0")).unwrap();
    assert!(
        h.install_from_path(&src)
            .unwrap_err()
            .contains("Requires ActOne")
    );
    assert_eq!(fs::read(&copy).unwrap(), b"binary\0\xff");
    assert!(h.entries[&id].enabled);
    fs::write(&entry, sample).unwrap();
    h.install_from_path(&src).unwrap();
    assert_eq!(fs::read(&copy).unwrap(), b"new data");
    assert!(!h.entries[&id].enabled);
    h.toggle(&id, true).unwrap();
    fs::write(&copy, b"local change").unwrap();
    h.scan_local(Some(&id));
    assert!(!h.entries[&id].enabled);
    h.remove_local(&id).unwrap();
    assert!(!installed.exists());
    assert_eq!(fs::read(&asset).unwrap(), b"new data");
    assert_eq!(fs::read_to_string(entry).unwrap(), sample);
}

#[test]
fn folder_import_rejects_invalid_layout_and_oversized_files() {
    let dir = tempfile::tempdir().unwrap();
    let src = dir.path().join("tool");
    fs::create_dir(&src).unwrap();
    let entry = src.join("Tool.actPlugin");
    let code = BUNDLE_COPY.as_bytes();
    fs::write(&entry, code).unwrap();
    assert!(package::parse_dir(dir.path()).is_err());
    let other = src.join("Second.actplugin");
    fs::write(&other, code).unwrap();
    assert!(package::parse_dir(&src).is_err());
    fs::remove_file(other).unwrap();
    let extra = src.join("unknown.txt");
    fs::write(&extra, "surprise").unwrap();
    assert!(
        package::inventory(&src)
            .err()
            .unwrap()
            .contains("undeclared")
    );
    File::create(&extra)
        .unwrap()
        .set_len(8 * 1024 * 1024 + 1)
        .unwrap();
    assert!(
        package::inventory(&src)
            .err()
            .unwrap()
            .contains("size limit")
    );
    let lower = dir.path().join("Single.actplugin");
    fs::write(&lower, code).unwrap();
    let mut h = test_host(app(), dir.path().join("prefs"), false);
    assert_eq!(
        h.install_from_path(&lower).unwrap(),
        "example.bundle-copy-test"
    );
}

#[cfg(unix)]
#[test]
fn folder_import_rejects_root_and_nested_links() {
    use std::os::unix::fs::symlink;
    let dir = tempfile::tempdir().unwrap();
    let src = dir.path().join("tool");
    fs::create_dir(&src).unwrap();
    let entry = src.join("Tool.actPlugin");
    fs::write(&entry, BUNDLE_COPY).unwrap();
    let alias = dir.path().join("alias");
    symlink(&src, &alias).unwrap();
    assert!(package::parse_dir(&alias).is_err());
    symlink(&entry, src.join("asset")).unwrap();
    assert!(package::inventory(&src).err().unwrap().contains("links"));
}

#[test]
fn hello_world_folder_import_runs_without_asset_or_window_permissions() {
    let dir = tempfile::tempdir().unwrap();
    let mut host = test_host(app(), dir.path().join("prefs"), false);
    let src = dir.path().join("hello-world");
    fs::create_dir_all(src.join("assets")).unwrap();
    fs::write(src.join("HelloWorld.actPlugin"), HELLO_WORLD).unwrap();
    fs::write(src.join("assets/notes.txt"), "notes").unwrap();
    let id = host.install_from_path(&src).unwrap();
    let mut command = request();
    command.command = format!("{id}:hello");
    assert!(host.start(&command).is_err());
    host.toggle(&id, true).unwrap();
    let (_, stop, source, manifest, name, data, _) = host.start(&command).unwrap();
    assert!(manifest.permissions.is_empty());
    assert_eq!(manifest.assets, ["assets/notes.txt"]);
    let (tx, _rx) = mpsc::sync_channel(1);
    runtime::run(
        &source,
        &manifest,
        &name,
        stop,
        tx,
        data.clone(),
        None,
        None,
    )
    .unwrap();
    assert_eq!(
        data.lock().unwrap().logs()[0].message,
        "Hello from a folder plugin!"
    );
}

#[test]
fn ui_permissions_and_schema_are_bounded() {
    let mut m = probe().manifest;
    assert!(interface::authorize(&m, "alert", false).is_err());
    m.permissions = vec!["ui.dialog".into()];
    assert!(interface::authorize(&m, "alert", false).is_ok());
    assert!(interface::authorize(&m, "alert", true).is_err());
    m.permissions.push("ui.automatic".into());
    assert!(interface::authorize(&m, "form", true).is_ok());
    assert!(interface::authorize(&m, "openWindow", false).is_err());
    assert!(interface::authorize(&m, "unknown", true).is_err());
    let field = serde_json::json!({"id":"goal","type":"number","min":1,"default":100});
    assert!(interface::validate_fields(std::slice::from_ref(&field)).is_ok());
    assert!(interface::validate_fields(&[field.clone(), field]).is_err());
    assert!(
        interface::validate_fields(&[
            serde_json::json!({"id":"goal","type":"number","min":1,"default":0})
        ])
        .is_err()
    );
}

#[cfg(target_os = "linux")]
#[test]
fn ui_worker_wait_resumes_and_task_calls_are_ordered() {
    let mut m = probe().manifest;
    m.permissions = vec!["ui.dialog".into(), "ui.statusBar".into()];
    let source = r#"ActOne.command('extract',async input=>{
 if(input.test!==42)throw Error('input');
 if(!await ActOne.ui.confirm("Continue?"))throw Error('dismissed');
 const t=await ActOne.ui.progress({title:'Running'});
 await t.update(50);await t.complete('done')
 })"#;
    let events = Arc::new(Mutex::new(Vec::new()));
    let seen = events.clone();
    let handler: interface::Handler = Box::new(move |op, o, _| {
        if op == "confirm" {
            thread::sleep(Duration::from_millis(350));
        }
        seen.lock()
            .unwrap()
            .push(o["action"].as_str().unwrap_or(op).to_string());
        Ok(serde_json::json!(true))
    });
    helper::Worker::launch(source, &m, false)
        .unwrap()
        .with_input(r#"{"test":42}"#.into())
        .with_ui(handler)
        .invoke(
            "extract",
            &m,
            Stop::default(),
            None,
            store(),
            None,
            Arc::new(Mutex::new(PluginUiState::default())),
        )
        .unwrap();
    assert_eq!(
        *events.lock().unwrap(),
        ["confirm", "start", "update", "complete"]
    );
}

#[cfg(target_os = "linux")]
#[test]
fn playground_package_runs_dashboard_and_returns_controlled_actions() {
    let package = package::parse_dir(Path::new("../test-plugins/ui-playground")).unwrap();
    let m = package.manifest;
    m.compatible(&app()).unwrap();
    let ui = Arc::new(Mutex::new(PluginUiState::default()));
    for (name, value, expected) in [
        ("open", "", "openWindow"),
        ("test", "pane", "openPanel"),
        ("test", "float", "popover"),
        ("test", "form", "form"),
        ("test", "settings", "openSettings"),
        ("test", "progress", "progress"),
        ("test", "theme", "theme"),
        ("test", "suggest", "suggestions"),
    ] {
        let ops = Arc::new(Mutex::new(Vec::new()));
        let seen = ops.clone();
        let grant = m.clone();
        let mut worker = helper::Worker::launch(&package.source, &m, false)
            .unwrap()
            .with_input(serde_json::json!({"value":value}).to_string())
            .with_ui(Box::new(move |op, _, _| {
                interface::authorize(&grant, op, false)?;
                seen.lock().unwrap().push(op.to_string());
                Ok(serde_json::Value::Null)
            }));
        worker
            .invoke(
                name,
                &m,
                Stop::default(),
                None,
                store(),
                Some(r#"{"characters":[],"scenes":[]}"#.into()),
                ui.clone(),
            )
            .unwrap();
        assert_eq!(ops.lock().unwrap()[0], expected);
    }
}

#[test]
fn dialog_commit_preserves_concurrent_writes_and_deletes() {
    let mut live = PluginStore::new(None);
    live.storage_set("old".into(), "initial".into()).unwrap();
    let base = live.clone();
    let mut worker = base.clone();
    live.storage_remove("old");
    live.storage_set("event".into(), "saved".into()).unwrap();
    worker
        .storage_set("dialog".into(), "answer".into())
        .unwrap();
    live.commit_delta(&base, worker).unwrap();
    assert_eq!(live.storage_get("old"), None);
    assert_eq!(live.storage_get("event").as_deref(), Some("saved"));
    assert_eq!(live.storage_get("dialog").as_deref(), Some("answer"));
}

#[cfg(all(target_os = "linux", feature = "catalog-integration"))]
#[test]
fn fountain_fix_official_plugin_formats_through_validated_edit() {
    let package = package::parse_dir(&PathBuf::from(std::env::var_os("ACTONE_PLUGINS").expect("Set ACTONE_PLUGINS to the plugin repo")).join("Plugins/Official/FountainFix")).unwrap();
    let manifest = package.manifest;
    manifest.compatible(&app()).unwrap();
    assert_eq!(manifest.id, "actone.fountain-fix");
    assert_eq!(manifest.name, "Fountain Fix");
    assert!(
        manifest
            .permissions
            .iter()
            .any(|p| p == package::SCRIPT_WRITE)
    );
    // Include the full line metadata used by editor snapshots in the worker budget.
    let long_input = "INT. ROOM - DAY\n\nShe waits.\n\nMIRA\n\n(quietly)\n\nHello.\n\n".repeat(1200);
    let long_expected = "INT. ROOM - DAY\n\nShe waits.\n\nMIRA\n(quietly)\nHello.\n\n".repeat(1200);
    for (input, expected) in [
        (long_input.as_str(), long_expected.trim_end()),
        (
            "JOHN\n\n(nervous)\n\nHello.\n\nALICE\n\nHi.",
            "JOHN\n(nervous)\nHello.\n\nALICE\nHi.",
        ),
        (
            "EXT. HOUSE - DAY\n\n\n\nJohn walks to the door.\n\n\n\nHe knocks.",
            "EXT. HOUSE - DAY\n\nJohn walks to the door.\n\nHe knocks.",
        ),
        (
            ". INT. HOUSE - DAY\n\n# ACT 1\n\n= Synopsis of scene\n\n@ John\nHello [[ Note ]].\n\n! Action forced\n\n~ Lyrics here",
            ".INT. HOUSE - DAY\n\n#ACT 1\n\n=Synopsis of scene\n\n@John\nHello [[Note]].\n\n!Action forced\n\n~Lyrics here",
        ),
        (
            "Line 1 of action.\nLine 2 of action.\n\n\nAnother paragraph.",
            "Line 1 of action.\nLine 2 of action.\n\nAnother paragraph.",
        ),
        (
            "Title: Movie\nAuthor: Me\n\n\nEXT. HOUSE - DAY",
            "Title: Movie\nAuthor: Me\n\nEXT. HOUSE - DAY",
        ),
    ] {
        let snapshot = serde_json::json!({
            "apiVersion": 1,
            "scriptId": "[\"project\",\"script\"]",
            "generation": 1,
            "revision": 7,
            "lines": input.split('\n').enumerate().map(|(i, raw)| serde_json::json!({
                "rawText": raw, "displayText":raw, "id":format!("line-{i}"),
                "lineNumber":i+1, "kind":"action", "from":i*20, "to":i*20+raw.len(),
                "dual":false, "sceneId":"scene-1","sectionId":null
            })).collect::<Vec<_>>(),
        })
        .to_string();
        let snapshot = format!("{}\n{snapshot}", serde_json::json!({"bodySequence":1,"sequence":1,"activation":1}));
        let edited = Arc::new(Mutex::new(None));
        let seen = edited.clone();
        let grants = manifest.clone();
        let mut worker = helper::Worker::launch(&package.source, &manifest, false)
            .unwrap()
            .with_ui(Box::new(move |op, options, _| {
                interface::authorize(&grants, op, false)?;
                if op == "replaceScript" {
                    assert_eq!(options["scriptId"], "[\"project\",\"script\"]");
                    assert_eq!(options["revision"], 7);
                    *seen.lock().unwrap() = Some(options["text"].as_str().unwrap().to_string());
                    return Ok(serde_json::json!({"ok": true}));
                }
                Ok(serde_json::Value::Null)
            }));
        worker
            .invoke(
                "fix",
                &manifest,
                Stop::default(),
                None,
                store(),
                Some(snapshot),
                Arc::new(Mutex::new(PluginUiState::default())),
            )
            .unwrap();
        assert_eq!(edited.lock().unwrap().as_deref(), Some(expected));
    }
}

#[cfg(all(target_os = "linux", feature = "catalog-integration"))]
#[test]
fn every_line_by_character_official_plugin_creates_fountain_script() {
    let package = package::parse_dir(&PathBuf::from(std::env::var_os("ACTONE_PLUGINS").expect("Set ACTONE_PLUGINS to the plugin repo")).join("Plugins/Official/EveryLineByCharacter")).unwrap();
    let manifest = package.manifest;
    manifest.compatible(&app()).unwrap();
    assert_eq!(manifest.id, "actone.every-line-by-character");
    assert_eq!(manifest.name, "Every Line by a Character");
    assert!(
        manifest
            .permissions
            .iter()
            .any(|p| p == package::SCRIPT_CREATE)
    );
    assert!(manifest.permissions.iter().any(|p| p == "ui.window"));
    assert!(!manifest.permissions.iter().any(|p| p == "ui.dialog"));
    assert!(manifest.assets.is_empty());
    let snapshot = serde_json::json!({
        "apiVersion": 1,
        "scriptId": "[\"project\",\"script\"]",
        "scriptName": "Interstellar",
        "revision": 1,
        "characters": [{"name":"ALICE"},{"name":"BOB"}],
        "lines": [
            {"kind":"heading","rawText":"INT. ROOM - DAY","displayText":"INT. ROOM - DAY"},
            {"kind":"empty","rawText":"","displayText":""},
            {"kind":"action","rawText":"A door opens."},
            {"kind":"empty","rawText":""},
            {"kind":"character","rawText":"@ALICE (V.O.)","displayText":"@ALICE (V.O.)"},
            {"kind":"dialogue","rawText":"Hello.","displayText":"Hello."},
            {"kind":"empty","rawText":"","displayText":""},
            {"kind":"character","rawText":"BOB","displayText":"BOB"},
            {"kind":"dialogue","rawText":"Hi.","displayText":"Hi."},
            {"kind":"empty","rawText":"","displayText":""},
            {"kind":"character","rawText":"ALICE","displayText":"ALICE"},
            {"kind":"dialogue","rawText":"Again."},
            {"kind":"empty","rawText":""},
            {"kind":"heading","rawText":"INT. EMPTY - DAY"},
            {"kind":"action","rawText":"ALICE waves."},
            {"kind":"character","rawText":"ALICE","displayText":"ALICE"},
            {"kind":"empty","rawText":""},
            {"kind":"heading","rawText":"EXT. STREET - NIGHT #4#","displayText":"EXT. STREET - NIGHT #4#"},
            {"kind":"empty","rawText":"","displayText":""},
            {"kind":"character","rawText":"ALICE","displayText":"ALICE"},
            {"kind":"parenthetical","rawText":"(quietly)","displayText":"(quietly)"},
            {"kind":"dialogue","rawText":"Bye.","displayText":"Bye."},
            {"kind":"empty","rawText":"","displayText":""},
            {"kind":"section","rawText":"# Boneyard","displayText":"# Boneyard"},
            {"kind":"character","rawText":"ALICE","displayText":"ALICE"},
            {"kind":"dialogue","rawText":"Deleted scene line.","displayText":"Deleted scene line."}
        ]
    })
    .to_string();
    let opened = Arc::new(Mutex::new(None));
    let seen_open = opened.clone();
    let grants = manifest.clone();
    let mut open_worker = helper::Worker::launch(&package.source, &manifest, false)
        .unwrap()
        .with_ui(Box::new(move |op, options, _| {
            interface::authorize(&grants, op, false)?;
            assert_eq!(op, "openWindow");
            *seen_open.lock().unwrap() = Some(options.clone());
            Ok(serde_json::Value::Null)
        }));
    open_worker
        .invoke(
            "open",
            &manifest,
            Stop::default(),
            None,
            store(),
            Some(snapshot.clone()),
            Arc::new(Mutex::new(PluginUiState::default())),
        )
        .unwrap();
    let form = opened.lock().unwrap().clone().unwrap();
    assert_eq!(form["type"], "picker");
    assert_eq!(form["options"], serde_json::json!(["ALICE", "BOB"]));
    assert_eq!(form["command"], "create");
    assert_eq!(form["submitText"], "Create Script");
    assert_eq!(form["summary"], "Interstellar");
    assert!(form.get("html").is_none());
    assert_eq!(form["modes"], serde_json::json!(["Dialogue with scene headings", "Full scenes"]));
    for mode in ["Dialogue with scene headings", "Full scenes"] {
        let created = Arc::new(Mutex::new(None));
        let seen = created.clone();
        let grants = manifest.clone();
        let mut create_worker = helper::Worker::launch(&package.source, &manifest, false)
            .unwrap()
            .with_input(serde_json::json!({"value":"ALICE","fields":{"mode":mode}}).to_string())
            .with_ui(Box::new(move |op, options, _| {
                interface::authorize(&grants, op, false)?;
                if op == "surface" {
                    assert_eq!(options["action"], "close");
                    return Ok(serde_json::Value::Bool(true));
                }
                if op == "createScript" {
                    *seen.lock().unwrap() = Some((options["name"].as_str().unwrap().to_string(), options["text"].as_str().unwrap().to_string()));
                    return Ok(serde_json::Value::String("Interstellar_ALICE_Dialogue".into()));
                }
                Ok(serde_json::Value::Null)
            }));
        create_worker
            .invoke(
                "create",
                &manifest,
                Stop::default(),
                None,
                store(),
                Some(snapshot.clone()),
                Arc::new(Mutex::new(PluginUiState::default())),
            )
            .unwrap();
        let (name, text) = created.lock().unwrap().clone().unwrap();
        if mode == "Full scenes" {
            assert_eq!(name, "Interstellar_ALICE_Scenes");
            assert_eq!(text, "INT. ROOM - DAY\n\nA door opens.\n\n@ALICE (V.O.)\nHello.\n\nBOB\nHi.\n\nALICE\nAgain.\n\nEXT. STREET - NIGHT #4#\n\nALICE\n(quietly)\nBye.\n");
            continue;
        }
        assert_eq!(name, "Interstellar_ALICE_Dialogue");
        assert_eq!(
            text,
            "INT. ROOM - DAY #1#\n\n@ALICE (V.O.)\nHello.\n\nALICE\nAgain.\n\nEXT. STREET - NIGHT #4#\n\nALICE\n(quietly)\nBye.\n"
        );
        assert!(!text.contains("Deleted scene line"));
        assert!(!text.contains("BOB"));
    }
}

#[cfg(target_os = "linux")]
#[test]
fn ui_examples_run_with_declared_grants() {
    for name in ["daily-word-count", "ui-playground"] {
        let p = package::parse_dir(&Path::new("../test-plugins").join(name))
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        let m = p.manifest;
        m.compatible(&app()).unwrap();
        let grants = m.clone();
        let mut worker = helper::Worker::launch(&p.source, &m, false)
            .unwrap()
            .with_ui(Box::new(move |op, _, _| {
                interface::authorize(&grants, op, false)?;
                Ok(serde_json::Value::Null)
            }));
        worker.invoke("open",&m,Stop::default(),None,store(),Some(r#"{"revision":1,"scriptId":"demo","lines":[],"scenes":[],"sections":[],"characters":[]}"#.into()),Arc::new(Mutex::new(PluginUiState::default()))).unwrap_or_else(|e|panic!("{name}: {e}"));
    }
}

#[cfg(target_os = "linux")]
#[test]
fn playground_controls_have_live_worker_handlers() {
    let package = package::parse_dir(Path::new("../test-plugins/ui-playground")).unwrap();
    let manifest = package.manifest;
    let dashboard = include_str!("../../../test-plugins/ui-playground/ui/index.html");
    let tool = include_str!("../../../test-plugins/ui-playground/ui/tool.html");
    let mut seen = HashSet::new();
    let storage = store();
    for markup in [dashboard, tool] {
        for button in markup.split("data-value=\"").skip(1) {
            let action = button.split('"').next().unwrap();
            assert!(seen.insert(action), "duplicate action {action}");
            let grants = manifest.clone();
            let mut worker = helper::Worker::launch(&package.source, &manifest, false)
                .unwrap()
                .with_input(
                    serde_json::json!({"id":"browser","fields":{"query":""},"value":action})
                        .to_string(),
                )
                .with_ui(Box::new(move |op, options, _| {
                    interface::authorize(&grants, op, false)?;
                    if !options["data"]["failedAction"].is_null() {
                        return Err(options["data"]["result"].to_string());
                    }
                    if op=="prompt"{return Ok(serde_json::json!("Changed"));}
                    // No native picker or extraction is permitted in this test.
                    Ok(serde_json::Value::Null)
                }));
            worker.invoke("test",&manifest,Stop::default(),None,storage.clone(),Some(r#"{"generation":1,"selection":{"from":0,"to":2},"lines":[{"from":0,"to":2,"id":"l","rawText":"Hi"},{"from":3,"to":4,"id":"m","rawText":"A"}],"characters":[],"scenes":[],"sections":[],"synopses":[],"dialogues":[],"revision":1,"scriptId":"s"}"#.into()),Arc::new(Mutex::new(PluginUiState::default()))).unwrap_or_else(|e|panic!("{action}: {e}"));
        }
    }
    assert!(seen.len() >= 84);
}

#[test]
fn independent_editor_permissions_and_no_resident_edits() {
    let mut m = probe().manifest;
    m.scope = "script".into();
    for (op, grant) in [
        ("scrollLine", "script.navigate"),
        ("selectLine", "script.select"),
        ("editRanges", "script.write"),
    ] {
        m.permissions = vec!["script.read".into()];
        assert!(interface::authorize(&m, op, false).is_err());
        m.permissions.push(grant.into());
        assert!(interface::authorize(&m, op, false).is_ok());
        assert!(interface::authorize(&m, op, true).is_err());
        for other in ["scrollLine", "selectLine", "editRanges"] {
            if other != op {
                assert!(interface::authorize(&m, other, false).is_err())
            }
        }
    }
}

#[cfg(target_os = "linux")]
#[test]
fn line_editing_fixture_uses_active_snapshot() {
    let p = package::parse_dir(Path::new("../test-plugins/line-editing")).unwrap();
    let m = p.manifest;
    m.compatible(&app()).unwrap();
    for (command, expected) in [
        ("show", "scrollLine"),
        ("select", "selectLine"),
        ("uppercase", "editRanges"),
    ] {
        let grants = m.clone();
        let calls = Arc::new(Mutex::new(Vec::new()));
        let received = calls.clone();
        let mut worker = helper::Worker::launch(&p.source, &m, false)
            .unwrap()
            .with_ui(Box::new(move |op, o, _| {
                interface::authorize(&grants, op, false)?;
                received.lock().unwrap().push((op.to_owned(), o));
                Ok(serde_json::json!({"ok":true}))
            }));
        let snapshot = "{\"activation\":7,\"bodySequence\":1,\"cursor\":{}}\n".to_string()
            + r#"{"scriptId":"draft","generation":2,"revision":3,"lines":[{"id":"first","rawText":"hi"},{"id":"last","rawText":"there"}]}"#;
        worker
            .invoke(
                command,
                &m,
                Stop::default(),
                None,
                store(),
                Some(snapshot),
                Arc::new(Mutex::new(PluginUiState::default())),
            )
            .unwrap();
        let calls = calls.lock().unwrap();
        assert_eq!(calls.len(), 1);
        let (op, o) = &calls[0];
        assert_eq!(op, expected);
        assert_eq!(o["expectedActivation"], 7);
        assert_eq!(o["generation"], 2);
        assert_eq!(o["revision"], 3);
        if command == "uppercase" {
            assert_eq!(o["edits"][1]["text"], "THERE");
            assert_eq!(o["preview"], true)
        } else {
            assert_eq!(o["lineId"], "first")
        }
    }
}

#[test]
fn api_v1_contract_and_complete_example_inventory() {
    execute(r#"
        const contract = [
          [ActOne,"command lines lineById scenes outline sections synopses characters dialogues currentLine currentScene selection revision scriptId scriptName on line replaceSelection edit replaceScript createScript"],
          [ActOne.project,"extractSavedBundle"],
          [ActOne.preferences,"get set delete"],
          [ActOne.storage,"get set remove clear"],
          [ActOne.commands,"update"],
          [ActOne.theme,"current"],
          [ActOne.settings,"get set"],
          [ActOne.ui,"alert confirm prompt dialog form select multiSelect notify openSettings openFile chooseFolder saveFile openWindow openPanel popover send surface toolbar suggestions reset progress"],
          [ActOne.ui.statusBar,"set remove"],
          [ActOne.ui.decorations,"set clear"]
        ]
        for (const [group,names] of contract) {
          if (!Object.isFrozen(group)) throw Error("Mutable v1 namespace")
          for (const name of names.split(" ")) if (typeof group[name] !== "function") throw Error("Missing " + name)
        }
    "#).unwrap();
    let mut packages = vec![probe()];
    for dir in fs::read_dir("../test-plugins").unwrap() {
        let path = dir.unwrap().path();
        if path.is_dir() {
            packages.push(package::parse_dir(&path).unwrap());
        }
    }
    let mut ids = HashSet::new();
    for p in packages {
        let mut m = p.manifest;
        assert!(ids.insert(m.id.clone()));
        assert_eq!(m.api, 1);
        m.compatible(&app()).unwrap();
        m.api = 2;
        assert!(m.compatible(&app()).is_err());
    }
    assert!(ids.len() >= 4);
}

#[test]
fn grant_reset_is_atomic_and_keeps_installs_and_user_data_without_a_project() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("grants.json");
    let mut host = test_host(app(), path.clone(), false);
    let local = host.install_from_path(Path::new("../test-plugins/line-editing")).unwrap();
    let official = probe().manifest.id;
    for id in [&official, &local] {
        host.toggle(id, true).unwrap();
    }
    let data = host.data_dir(&local);
    fs::create_dir_all(&data).unwrap();
    let file = data.join("keep.txt");
    fs::write(&file, "keep").unwrap();
    host.path = file.join("invalid");
    assert!(host.reset_grants().is_err());
    assert!(host.entries[&local].enabled);
    host.path = path.clone();
    let (_, stop, ..) = host.start(&request()).unwrap();
    host.reset_grants().unwrap();
    assert!(stop.load(Ordering::Acquire));
    assert!(host.start(&request()).is_err());
    let mut restarted = test_host(app(), path.clone(), false);
    assert!(restarted.grants.is_empty());
    assert!(!restarted.entries[&local].enabled);
    assert_eq!(fs::read_to_string(file).unwrap(), "keep");
    restarted.toggle(&local, true).unwrap();
    let mut safe = test_host(app(), path.clone(), true);
    assert!(safe.toggle(&local, true).is_err());
    safe.reset_grants().unwrap();
    assert!(!test_host(app(), path, false).entries[&local].enabled);
}

#[test]
#[ignore = "manual API v1 heap and cancellation measurements"]
fn api_v1_resources() {
    use rquickjs::{Context, Runtime};
    let rt = Runtime::new().unwrap();
    rt.set_memory_limit(16 * 1024 * 1024);
    rt.set_max_stack_size(512 * 1024);
    let context = Context::full(&rt).unwrap();
    context.with(|ctx| {
        let bootstrap: rquickjs::Function = ctx.eval(include_str!("bridge.js")).unwrap();
        bootstrap.call::<_, ()>(("[]",)).unwrap();
        ctx.eval::<(), _>(r#"
          globalThis.sequence = 0
          globalThis.body = JSON.stringify({lines:Array.from({length:5000}, (_,id)=>({id,rawText:"Action line",kind:"action"}))})
          globalThis.__host_snapshot_header = () => JSON.stringify({bodySequence:sequence,cursor:{revision:sequence}})
          globalThis.__host_script_snapshot = () => "\n" + body
          ActOne.on("textChange", () => { if (ActOne.lines().length !== 5000) throw Error("Invalid body") })
        "#).unwrap();
    });
    for round in 1..=100 {
        context.with(|ctx| {
            let promise: rquickjs::Promise = ctx.eval("++sequence; __host_dispatch_event('textChange')").unwrap();
            promise.finish::<()>().unwrap();
        });
        if round == 1 || round == 100 {
            rt.run_gc();
            eprintln!("round {round} retained JS heap {} bytes", rt.memory_usage().memory_used_size);
        }
    }
    let mut times = Vec::new();
    for _ in 0..20 {
        let (tx, rx) = mpsc::sync_channel(1);
        let stop = Stop::default();
        let flag = stop.clone();
        let worker = thread::spawn(move || {
            let p = probe();
            runtime::run(&p.source, &p.manifest, "extract", flag, tx, store(), None, None)
        });
        let _hold = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        let start = Instant::now();
        stop.store(true, Ordering::Release);
        assert!(worker.join().unwrap().is_err());
        times.push(start.elapsed());
    }
    times.sort();
    eprintln!("native wait cancellation p50/p95/max {:?}/{:?}/{:?}", times[9], times[18], times[19]);
}

#[cfg(target_os = "linux")]
#[test]
fn api_v1_quickstart_runs_as_printed() {
    let tutorial = include_str!("../../../docs/plugin-documentation/guides/building-your-first-plugin.md");
    let source = tutorial.split_once("```js\n").unwrap().1.split_once("\n```").unwrap().0;
    let package = parse(&[("SceneTotal.actPlugin", source.as_bytes())]).unwrap();
    let manifest = package.manifest;
    manifest.compatible(&app()).unwrap();
    let grants = manifest.clone();
    let (tx, rx) = mpsc::channel();
    let mut worker = helper::Worker::launch(&package.source, &manifest, false)
        .unwrap()
        .with_ui(Box::new(move |op, options, _| {
            interface::authorize(&grants, op, false)?;
            assert_eq!(op, "alert");
            tx.send(options["message"].clone()).unwrap();
            Ok(serde_json::Value::Null)
        }));
    worker.invoke("count", &manifest, Stop::default(), None, store(),
        Some(r#"{"revision":1,"scriptId":"demo","scenes":[{},{}]}"#.into()),
        Arc::new(Mutex::new(PluginUiState::default()))).unwrap();
    assert_eq!(rx.try_recv().unwrap(), "Scenes in this script — 2");
}

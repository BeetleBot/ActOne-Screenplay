#![cfg(windows)]

// Keep the host independent of Tauri's test runtime. Launch the actual application
// worker using the production AppContainer, environment and pipe implementation.
#[allow(dead_code)]
#[path = "../src/plugins/helper/windows.rs"]
mod windows;

use serde_json::{Value, json};
use std::{
    io::{BufRead, BufReader, Write},
    process::Command,
    sync::Barrier,
    thread,
    time::{Duration, Instant},
};

const SCENES: &str = r#"/* actone
{
  "id": "example.scene-count",
  "name": "Scene Count",
  "description": "Shows the number of scenes in the active screenplay.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "script",
  "permissions": ["script.read", "ui.statusBar"],
  "commands": [{"id":"count","title":"Refresh Scene Count"}]
}
*/
function count() {
  ActOne.ui.statusBar.set({ id: "count", text: "Scenes: " + ActOne.scenes().length })
}
ActOne.command("count", count)
ActOne.on("scriptChange", count)
ActOne.on("textChange", count)
"#;
const STATS: &str = r#"/* actone
{
  "id": "actone.script-stats",
  "name": "ActOne Script Stats",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "script",
  "description": "Logs scene, character, dialogue, and line counts for the active screenplay.",
  "permissions": ["script.read"],
  "commands": [{"id":"stats","title":"Script Stats: Log Summary"}]
}
*/
ActOne.command("stats", async () => {
  const lines = ActOne.lines();
  const scenes = ActOne.scenes();
  const characters = ActOne.characters();
  const dialogues = ActOne.dialogues();
  console.log(
    `Scenes: ${scenes.length}, Characters: ${characters.length}, Dialogues: ${dialogues.length}, Lines: ${lines.length}`
  );
});
"#;
const EXTRACT: &str = r#"/* actone
{"id":"actone.test-probe","name":"Permission probe","version":"1.0.0",
"minActOneVersion":"0.9.0","api":1,"scope":"project",
"permissions":["project.extractSavedBundle"],"commands":[{"id":"extract","title":"Test RPC"}]}
*/
ActOne.command("extract", () => ActOne.project.extractSavedBundle())
"#;

fn exchange(source: &str, resident: bool, inputs: Vec<Value>) -> Vec<Value> {
    let manifest: Value = serde_json::from_str(
        source
            .strip_prefix("/* actone")
            .unwrap()
            .split_once("*/")
            .unwrap()
            .0,
    )
    .unwrap();
    let (mut child, reader, mut writer) = windows::launch_executable(
        env!("CARGO_BIN_EXE_actone").as_ref(),
        &["--actone-plugin-worker"],
    )
    .unwrap();
    let mut reader = BufReader::new(reader);
    writeln!(writer, "{}", json!([source, manifest, resident])).unwrap();
    let mut replies = Vec::new();
    for input in inputs {
        writeln!(writer, "{input}").unwrap();
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        let reply: Value = serde_json::from_str(&line).expect("worker must return a JSON frame");
        assert!(reply.get("Failed").is_none(), "{}: {reply}", manifest["id"]);
        replies.push(reply);
    }
    drop(writer);
    child.wait().unwrap();
    replies
}

fn input(name: &str, snapshot: Option<String>) -> Value {
    json!({"name":name,"snapshot":snapshot,
        "store":{"prefs":{},"storage":{},"logs":[]},
        "ui":{"activation":1,"sequence":1,"statusBar":[],"decorations":[]}})
}

fn snapshot(sequence: usize, scene_count: usize) -> String {
    let lines = vec![json!({"rawText":"A short line of dialogue.", "kind":"dialogue"}); 2000];
    let scenes = vec![json!({}); scene_count];
    let body = json!({"scriptId":"draft","lines":lines,"scenes":scenes,"characters":[{},{}],"dialogues":[{},{},{}]});
    format!(
        "{}\n{body}",
        json!({"activation":1,"sequence":sequence,"bodySequence":sequence})
    )
}

fn startup() {
    let gate = Barrier::new(4);
    thread::scope(|scope| {
        for source in [SCENES, STATS, EXTRACT, STATS] {
            let gate = &gate;
            scope.spawn(move || {
                gate.wait();
                match source {
                    SCENES => {
                        let replies = exchange(
                            SCENES,
                            true,
                            vec![
                                input("scriptChange,textChange", Some(snapshot(1, 1))),
                                input("textChange", Some(snapshot(2, 3))),
                                input("textChange", Some(snapshot(3, 2))),
                            ],
                        );
                        for (reply, expected) in
                            replies.iter().zip(["Scenes: 1", "Scenes: 3", "Scenes: 2"])
                        {
                            assert_eq!(reply["Done"][1]["statusBar"][0]["text"], expected);
                        }
                    }
                    STATS => {
                        let replies =
                            exchange(STATS, false, vec![input("stats", Some(snapshot(1, 1)))]);
                        assert_eq!(
                            replies[0]["Done"][0]["logs"][0]["message"],
                            "Scenes: 1, Characters: 2, Dialogues: 3, Lines: 2000"
                        );
                    }
                    _ => {
                        let replies =
                            exchange(EXTRACT, false, vec![input("extract", None), json!(true)]);
                        assert_eq!(replies[0], "Extract");
                        assert!(replies[1]["Done"].is_array());
                    }
                }
            });
        }
    });
}

#[test]
fn windows_plugin_restarts() {
    // A fresh process resets PROFILE_READY. Bound the whole run, including
    // synchronous pipe reads, so a broken handshake cannot hang the test suite.
    const HOST: &str = "ACTONE_TEST_PLUGIN_HOST";
    if std::env::var_os(HOST).is_some() {
        startup();
        startup();
        return;
    }
    for _ in 0..3 {
        let mut host = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "windows_plugin_restarts", "--nocapture"])
            .env(HOST, "1")
            .spawn()
            .unwrap();
        let started = Instant::now();
        loop {
            if let Some(status) = host.try_wait().unwrap() {
                assert!(status.success(), "plugin host exited with {status}");
                break;
            }
            if started.elapsed() > Duration::from_secs(30) {
                let _ = host.kill();
                let _ = host.wait();
                panic!("plugin startup or IPC stalled");
            }
            thread::sleep(Duration::from_millis(50));
        }
    }
}

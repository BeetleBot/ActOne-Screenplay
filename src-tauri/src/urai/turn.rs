use super::{Delta, provider::Completion, tools::SceneRef, types::estimated_tokens};
use regex::Regex;
use serde_json::{Value, json};
use std::sync::LazyLock;
use std::time::{Duration, Instant};
use tauri::Emitter;

pub(super) struct LiveTurn<'a> {
    pub window: &'a tauri::WebviewWindow,
    request_id: &'a str,
    snapshots: bool,
    raw: String,
    activities: Vec<Value>,
    sources: Vec<SceneRef>,
    source_ids: Vec<String>,
    sequence: usize,
    requests: usize,
    estimated_input: Option<usize>,
    activity_id: usize,
    last_emit: Option<Instant>,
}

static TOOL_START: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?m)^[ \t]*(?:```(?:json)?[ \t]*\r?\n[ \t]*)?\{\s*"tool"\s*:"#).unwrap()
});
static TOOL_HEADING: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:^|\n)[ \t#*_`]*(?:scene[- ]read|tool[- ]call(?:ing)?)[ \t*_`:]*\r?\n[\s]*$")
        .unwrap()
});

fn hide_tool_protocol(text: &str) -> String {
    let mut visible = String::new();
    let mut rest = text;
    while let Some(start) = TOOL_START.find(rest) {
        let prefix = &rest[..start.start()];
        let json_start = start.start() + start.as_str().find('{').unwrap();
        let mut values =
            serde_json::Deserializer::from_str(&rest[json_start..]).into_iter::<Value>();
        match values.next() {
            Some(Ok(value)) if value.get("tool").is_some() => {
                visible.push_str(&TOOL_HEADING.replace(prefix, "\n"));
                rest = &rest[json_start + values.byte_offset()..];
                if start.as_str().contains("```") {
                    rest = rest.trim_start().strip_prefix("```").unwrap_or(rest);
                }
            }
            Some(Err(_)) => {
                visible.push_str(&TOOL_HEADING.replace(prefix, "\n"));
                return visible;
            }
            _ => {
                visible.push_str(&rest[..start.end()]);
                rest = &rest[start.end()..];
            }
        }
    }
    visible.push_str(rest);
    visible
}

pub(super) fn strip_thoughts(raw: &str) -> String {
    let mut remaining = raw;
    let mut reply = String::new();
    while let Some(start) = remaining.to_ascii_lowercase().find("<think>") {
        reply.push_str(&remaining[..start]);
        let thinking = &remaining[start + 7..];
        let Some(end) = thinking.to_ascii_lowercase().find("</think>") else {
            return reply;
        };
        remaining = &thinking[end + 8..];
    }
    reply.push_str(remaining);
    reply
}

pub(super) fn reply_content(raw: &str) -> String {
    hide_tool_protocol(&strip_thoughts(raw)).trim().to_owned()
}

// An event may stop inside a protocol marker. Hold the ambiguous suffix until
// the next cumulative snapshot. Terminal answers retain literal punctuation.
fn streaming_content(raw: &str) -> String {
    let mut visible = reply_content(raw);
    let tail = visible.rsplit('\n').next().unwrap_or_default().trim_start();
    let lower = tail.to_ascii_lowercase();
    for marker in ["<think>", "```json", "```"] {
        for end in 1..marker.len() {
            if lower.ends_with(&marker[..end]) {
                visible.truncate(visible.len() - end);
                return visible;
            }
        }
    }
    if let Some((_, suffix)) = tail.rsplit_once('{') {
        if r#""tool":"#.starts_with(&suffix.split_whitespace().collect::<String>()) {
            visible.truncate(visible.len() - suffix.len() - 1);
        }
    }
    visible
}

impl<'a> LiveTurn<'a> {
    pub fn new(window: &'a tauri::WebviewWindow, request_id: &'a str, snapshots: bool) -> Self {
        Self {
            window,
            request_id,
            snapshots,
            raw: String::new(),
            activities: vec![],
            sources: vec![],
            source_ids: vec![],
            sequence: 0,
            requests: 0,
            estimated_input: None,
            activity_id: 0,
            last_emit: None,
        }
    }

    fn snapshot(&mut self, status: &str, usage: Option<&Completion>) -> Value {
        self.sequence += 1;
        let content = if status == "completed" {
            reply_content(&self.raw)
        } else {
            streaming_content(&self.raw)
        };
        let tokens = usage
            .and_then(|result| result.output_tokens)
            .unwrap_or_else(|| estimated_tokens(&content) as u64);
        json!({
            "requestId": self.request_id, "status": status, "content": content, "toolCalls": self.activities,
            "sources": self.sources, "tokens": tokens, "inputTokens": usage.and_then(|result| result.input_tokens),
            "sequence": self.sequence, "sourceIds": self.source_ids,
            "requests": self.requests, "estimatedInput": self.estimated_input,
        })
    }

    fn emit(&mut self, status: &str, usage: Option<&Completion>) {
        if !self.snapshots {
            return;
        }
        let snapshot = self.snapshot(status, usage);
        let _ = self
            .window
            .emit_to(self.window.label(), "urai-turn", snapshot);
        self.last_emit = Some(Instant::now());
    }

    pub fn start(&mut self) {
        self.emit("running", None);
        self.last_emit = None;
    }

    pub fn generation(&mut self, estimate: usize, ids: Vec<String>) {
        self.requests += 1;
        self.estimated_input = Some(estimate);
        self.source_ids = ids;
    }

    pub fn push(&mut self, text: &str) {
        if !self.snapshots {
            let _ = self.window.emit_to(
                self.window.label(),
                "urai-delta",
                Delta {
                    request_id: self.request_id.into(),
                    text: text.into(),
                },
            );
            return;
        }
        self.raw.push_str(text);
        if self
            .last_emit
            .is_none_or(|time| time.elapsed() >= Duration::from_millis(33))
        {
            self.emit("running", None);
        }
    }

    pub fn activity(
        &mut self,
        name: &str,
        args: Value,
        result: &str,
        sources: &[SceneRef],
        status: &str,
    ) {
        if !self.snapshots {
            let _ = self.window.emit_to(self.window.label(), "urai-tool", json!({"requestId": self.request_id, "name": name, "args": args, "result": result, "sources": sources, "status": status}));
            return;
        }
        self.activity_id += 1;
        if name == "index_screenplay" {
            self.activities.retain(|activity| activity["name"] != name);
        }
        self.activities.push(json!({"id": self.activity_id.to_string(), "name": name, "args": args, "result": result, "sources": sources, "status": status}));
        for source in sources {
            if !self.sources.iter().any(|previous| previous.id == source.id) {
                self.sources.push(source.clone());
            }
        }
        self.emit("running", None);
    }

    pub fn finish(&mut self, result: &Result<Completion, String>) -> Option<Value> {
        match result {
            Ok(completion) => {
                if self.snapshots {
                    self.raw.clone_from(&completion.text);
                    return Some(self.snapshot("completed", Some(completion)));
                }
            }
            Err(error) => self.emit(
                if error == "Aborted" {
                    "cancelled"
                } else {
                    "failed"
                },
                None,
            ),
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_partial_protocol_boundary_stays_hidden() {
        for protocol in [
            "<think>draft notes</think>",
            "{ \"tool\" : \"read_passage\", \"args\": {\"id\":\"S1\"} }",
            "{\"tool\":invalid}",
        ] {
            for (end, _) in protocol.char_indices() {
                let raw = format!("சென்னை\n{}", &protocol[..end]);
                assert_eq!(streaming_content(&raw).trim(), "சென்னை");
            }
        }
        assert_eq!(reply_content("தமிழ்\n```text\n{"), "தமிழ்\n```text\n{");
        assert_eq!(reply_content("A\n{\"tool\": malformed"), "A");
    }

    #[test]
    fn mixed_tool_protocol_is_hidden_without_losing_the_answer() {
        let reply = "**scene-read**\n\n{\"tool\":\"read_scene\",\"args\":{\"label\":\"#16#\"}}\n\n**Scene summary**\n\nMaya leaves.";
        assert_eq!(reply_content(reply), "**Scene summary**\n\nMaya leaves.");
        assert_eq!(
            reply_content("Text\n\n```json\n{\"tool\":\"read_scene\",\"args\":{}}\n```\n\nMore"),
            "Text\n\n\n\nMore"
        );
        assert_eq!(
            reply_content("Text\n{\"tool\":\"read_scene\",\"args\":"),
            "Text"
        );
        assert_eq!(reply_content("{\"example\":true}"), "{\"example\":true}");
    }

    #[test]
    fn model_thoughts_do_not_appear_in_projected_replies() {
        assert_eq!(
            reply_content("<THINK>notes</think> **Answer**"),
            "**Answer**"
        );
        assert_eq!(reply_content("Reply <think>still thinking"), "Reply");
    }
}

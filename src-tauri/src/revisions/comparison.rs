use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    LazyLock,
};
use unicode_segmentation::UnicodeSegmentation;

#[derive(Deserialize)]
pub(crate) struct CompareRequest {
    original: String,
    modified: String,
    #[serde(default)]
    formatting: bool,
}

#[derive(Serialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CompareChunk {
    pub kind: &'static str,
    pub change: usize,
    pub words: usize,
    pub position: f64,
    pub original_from: usize,
    pub original_to: usize,
    pub modified_from: usize,
    pub modified_to: usize,
}

#[derive(Clone, Copy)]
struct Token<'a> {
    value: &'a str,
    from: usize,
    to: usize,
}

// Split at hidden notes so no generated range can cover a production tag.
fn tokens(text: &str, formatting: bool, ticket: Option<u64>) -> Result<Vec<Token<'_>>, String> {
    static NOTES: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
        r"(?i)\[\[\s*(?:marker[^\]]*|color\s[^\]]*|storyline[^\]]*|red|blue|green|pink|magenta|gray|purple|cyan|teal|yellow|orange|brown|(?:breakdown\s+[^:\]]+|cast|props?|costumes?|make\s*up|hair\s*&\s*makeup|extras|vehicles?|animals?|stunts?|set\s*design|camera|vfx|sfx|special\s*effects|sound|music|other)\s*:[^\]]*)\]\]"
    ).unwrap()
    });
    static EMPHASIS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\*{1,3}[^*\n]+\*{1,3}|_[^_\n]+_").unwrap());
    let mut output = Vec::new();
    let mut offset = 0;
    for line in text.split_inclusive('\n') {
        if ticket.is_some_and(|id| id != LATEST.load(Ordering::Relaxed)) {
            return Err("Comparison cancelled".into());
        }
        let base = offset;
        offset += line.encode_utf16().count();
        let mut hidden: Vec<_> = NOTES.find_iter(line).map(|m| m.range()).collect();
        if !formatting {
            static NUMBER: LazyLock<Regex> =
                LazyLock::new(|| Regex::new(r"\s+#[^#\n]+#\s*$").unwrap());
            if let Some(number) = NUMBER.find(line[..hidden.first().map_or(line.len(), |m| m.start)].trim_end()) {
                hidden.push(number.range());
            }
            if line.trim_end().ends_with('>') && line.starts_with('>') {
                let end = line.trim_end().len();
                hidden.push(end - 1..end);
            }
            if line.trim_end().ends_with('^') {
                let end = line.trim_end().len();
                hidden.push(end - 1..end);
            }
            for m in EMPHASIS.find_iter(line) {
                let delimiter = m.as_str().chars().next().unwrap();
                let inner = m.as_str().trim_matches(delimiter);
                if let Some(start) = m.as_str().find(inner) {
                    hidden.push(m.start()..m.start() + start);
                    hidden.push(m.start() + start + inner.len()..m.end());
                }
            }
            if line.starts_with(['!', '@', '>', '~'])
                || line.starts_with('.') && !line.starts_with("..")
            {
                hidden.push(0..1);
            }
        }
        hidden.sort_unstable_by_key(|r| r.start);
        let mut cursor = 0;
        let mut pos = base;
        let first = output.len();
        for skip in hidden
            .into_iter()
            .chain(std::iter::once(line.len()..line.len()))
        {
            if skip.start >= cursor {
                for word in line[cursor..skip.start].split_word_bounds() {
                    let end = pos + word.encode_utf16().count();
                    let value = if !formatting && word.trim().is_empty() && word != "\n" {
                        " "
                    } else {
                        word
                    };
                    if value == " " && output.len() > first && output.last().is_some_and(|t: &Token| t.value == " " && t.to < pos) {
                        pos = end;
                        continue;
                    }
                    output.push(Token {
                        value,
                        from: pos,
                        to: end,
                    });
                    pos = end;
                }
            }
            if skip.end > cursor {
                pos += line[skip.start.max(cursor)..skip.end]
                    .encode_utf16()
                    .count();
                cursor = skip.end;
            }
        }
        if !formatting || line.contains("[[") {
            let newline = line.ends_with('\n') as usize;
            let mut end = output.len().saturating_sub(newline);
            while end > first && output[end - 1].value.trim().is_empty() {
                end -= 1;
            }
            if end == first && line.contains("[[") && NOTES.is_match(line) {
                output.truncate(first);
            } else if end > first && (!formatting || NOTES.is_match(line)) {
                output.drain(end..output.len() - newline);
            }
        }
    }
    Ok(output)
}

static LATEST: AtomicU64 = AtomicU64::new(0);
struct Alignment {
    operations: Vec<&'static str>,
    ticket: Option<u64>,
}
impl Alignment {
    fn check(&self) -> Result<(), String> {
        if self
            .ticket
            .is_some_and(|id| id != LATEST.load(Ordering::Relaxed))
        {
            return Err("Comparison cancelled".into());
        }
        Ok(())
    }

    // Anchor matching headings with their surrounding scene before repeated dialogue can
    // pull the line alignment across a scene boundary.
    fn scenes(&mut self, left: &[Token], right: &[Token]) -> Result<(), String> {
        fn headings(tokens: &[Token]) -> Vec<(usize, String)> {
            let mut result = Vec::new();
            let mut start = 0;
            for line in tokens.split_inclusive(|t| t.value == "\n") {
                if matches!(line[0].value, "INT" | "EXT" | "INT/EXT" | "I" | "EST" | ".") {
                    let key = line.iter().map(|t| t.value).collect::<String>();
                    if ["INT.", "EXT.", "INT/EXT.", "I/E.", "EST.", "."]
                        .iter()
                        .any(|prefix| key.starts_with(prefix))
                    {
                        result.push((start, key));
                    }
                }
                start += line.len();
            }
            result
        }
        let mut locations = HashMap::new();
        for (at, key) in headings(right) {
            locations.entry(key).or_insert_with(Vec::new).push(at);
        }
        let (mut a, mut b) = (0, 0);
        for (at, key) in headings(left) {
            self.check()?;
            if let Some(matches) = locations.get(&key) {
                let index = matches.partition_point(|&offset| offset < b);
                if let Some(&offset) = matches.get(index) {
                    if at == a && offset == b {
                        continue;
                    }
                    self.align(&left[a..at], &right[b..offset], true)?;
                    a = at;
                    b = offset;
                }
            }
        }
        self.align(&left[a..], &right[b..], true)
    }

    // Match unchanged lines first. Bound the word table for independent rewrite blocks.
    fn align(&mut self, mut a: &[Token], mut b: &[Token], lines: bool) -> Result<(), String> {
        self.check()?;
        while !a.is_empty() && !b.is_empty() && a[0].value == b[0].value {
            self.operations.push("equal");
            a = &a[1..];
            b = &b[1..];
        }
        let mut suffix = 0;
        while !a.is_empty() && !b.is_empty() && a.last().unwrap().value == b.last().unwrap().value {
            suffix += 1;
            a = &a[..a.len() - 1];
            b = &b[..b.len() - 1];
        }
        if a.is_empty() || b.is_empty() {
            self.replace(a.len(), b.len());
        } else if lines || a.len().saturating_mul(b.len()) > 500_000 {
            let mut locations = HashMap::new();
            let mut start = 0;
            for (i, t) in b.iter().enumerate() {
                if t.value == "\n" {
                    if i > start {
                        locations
                            .entry(b[start..i].iter().map(|w| w.value).collect::<String>())
                            .or_insert_with(Vec::new)
                            .push((start, i + 1));
                    }
                    start = i + 1;
                }
            }
            let (mut left, mut right, mut line) = (0, 0, 0);
            for (i, t) in a.iter().enumerate() {
                if t.value != "\n" {
                    continue;
                }
                self.check()?;
                let key: String = a[line..i].iter().map(|w| w.value).collect();
                if let Some(candidates) = locations.get(&key) {
                    let k = candidates.partition_point(|&(at, _)| at < right);
                    if let Some(&(at, end)) = candidates.get(k) {
                        if end - at == i + 1 - line
                            && a[line..=i]
                                .iter()
                                .zip(&b[at..end])
                                .all(|(x, y)| x.value == y.value)
                        {
                            self.align(&a[left..line], &b[right..at], false)?;
                            self.operations
                                .extend(std::iter::repeat_n("equal", end - at));
                            left = i + 1;
                            right = end;
                        }
                    }
                }
                line = i + 1;
            }
            if !lines && left == 0 {
                self.replace(a.len(), b.len());
            } else {
                self.align(&a[left..], &b[right..], false)?;
            }
        } else {
            let width = b.len() + 1;
            let mut table = vec![0u32; (a.len() + 1) * width];
            for i in (0..a.len()).rev() {
                self.check()?;
                for j in (0..b.len()).rev() {
                    table[i * width + j] = if a[i].value == b[j].value {
                        table[(i + 1) * width + j + 1] + 1
                    } else {
                        table[(i + 1) * width + j].max(table[i * width + j + 1])
                    };
                }
            }
            let (mut i, mut j) = (0, 0);
            while i < a.len() || j < b.len() {
                if i < a.len() && j < b.len() && a[i].value == b[j].value {
                    self.operations.push("equal");
                    i += 1;
                    j += 1;
                } else if i < a.len()
                    && (j == b.len() || table[(i + 1) * width + j] >= table[i * width + j + 1])
                {
                    self.operations.push("delete");
                    i += 1;
                } else {
                    self.operations.push("insert");
                    j += 1;
                }
            }
        }
        self.operations.extend(std::iter::repeat_n("equal", suffix));
        Ok(())
    }
    fn replace(&mut self, a: usize, b: usize) {
        self.operations.extend(std::iter::repeat_n("delete", a));
        self.operations.extend(std::iter::repeat_n("insert", b));
    }
}

fn compare(
    original: &str,
    modified: &str,
    formatting: bool,
    ticket: Option<u64>,
) -> Result<Vec<CompareChunk>, String> {
    let mut alignment = Alignment {
        operations: vec![],
        ticket,
    };
    alignment.check()?;
    let left = tokens(original, formatting, ticket)?;
    let right = tokens(modified, formatting, ticket)?;
    alignment.scenes(&left, &right)?;
    alignment.check()?;
    let mut change = 0;
    let mut result: Vec<CompareChunk> = Vec::new();
    let (mut i, mut j) = (0, 0);
    let original_len = original.encode_utf16().count();
    let modified_len = modified.encode_utf16().count();
    for kind in alignment.operations {
        if kind != "equal" && result.last().is_none_or(|chunk| chunk.kind == "equal") {
            change += 1;
        }
        let word = if kind == "delete" { left[i] } else { right[j] };
        let words = usize::from(kind != "equal" && word.value.unicode_words().next().is_some());
        let original_from = left.get(i).map_or(original_len, |x| x.from);
        let modified_from = right.get(j).map_or(modified_len, |x| x.from);
        let mut original_to = original_from;
        let mut modified_to = modified_from;
        if kind != "insert" {
            original_to = left[i].to;
            i += 1;
        }
        if kind != "delete" {
            modified_to = right[j].to;
            j += 1;
        }
        if let Some(last) = result.last_mut().filter(|part| {
            part.kind == kind
                && part.original_to == original_from
                && part.modified_to == modified_from
        }) {
            last.words += words;
            last.original_to = original_to;
            last.modified_to = modified_to;
        } else {
            result.push(CompareChunk {
                kind,
                change,
                words,
                position: (original_from + modified_from) as f64
                    / (original_len + modified_len).max(1) as f64,
                original_from,
                original_to,
                modified_from,
                modified_to,
            });
        }
    }
    Ok(result)
}

#[cfg(test)]
pub(crate) fn comparison_chunks(original: &str, modified: &str) -> Vec<CompareChunk> {
    compare(original, modified, false, None).unwrap()
}

#[tauri::command]
pub(crate) async fn compare_screenplays(
    request: CompareRequest,
) -> Result<Vec<CompareChunk>, String> {
    let ticket = LATEST.fetch_add(1, Ordering::Relaxed) + 1;
    tauri::async_runtime::spawn_blocking(move || {
        compare(
            &request.original,
            &request.modified,
            request.formatting,
            Some(ticket),
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_production_data_and_maps_around_hidden_offsets() {
        let text =
            "INT. ROOM #2# [[red]]\n[[marker green: wait]]\n!**She** [[props: case]] waits.\n";
        let plain = "INT. ROOM\nShe waits.\n";
        let chunks = compare(plain, text, false, None).unwrap();
        assert!(
            chunks.iter().all(|chunk| chunk.kind == "equal"),
            "{chunks:?}"
        );
        assert!(compare(plain, text, true, None)
            .unwrap()
            .iter()
            .any(|chunk| chunk.kind != "equal"));
        let chunks = compare("", "🎥 [[props: Ana]] **walks**", false, None).unwrap();
        let encoded = "🎥 [[props: Ana]] **walks**"
            .encode_utf16()
            .collect::<Vec<_>>();
        let visible = chunks
            .iter()
            .map(|part| String::from_utf16(&encoded[part.modified_from..part.modified_to]).unwrap())
            .collect::<String>();
        assert_eq!(visible, "🎥 walks");
        assert_eq!(chunks.iter().map(|part| part.words).sum::<usize>(), 1);
        assert!(chunks
            .iter()
            .all(|part| part.change == 1 && (0.0..=1.0).contains(&part.position)));
    }

    #[test]
    fn groups_replacements_and_preserves_graphemes() {
        let parts = comparison_chunks("👩‍💻 café\nold words", "👩‍💻 café\nfresh words");
        let changes: Vec<_> = parts.iter().filter(|part| part.kind != "equal").collect();
        assert_eq!(changes.len(), 2);
        assert_eq!(changes[0].change, changes[1].change);
        assert_eq!(changes[0].words, 1);
        assert_eq!(changes[1].words, 1);
        assert_eq!(changes[1].modified_from, 11);
        assert!(comparison_chunks("", "").is_empty());
        assert!(comparison_chunks("unchanged", "unchanged")
            .iter()
            .all(|part| part.kind == "equal"));
        assert!(compare("a", "b", false, Some(u64::MAX)).is_err());
    }

    #[test]
    fn repeated_scenes_moves_and_bounded_rewrites() {
        let scene = "INT. SHOP - DAY\n\nANN\nYes.\n\n";
        let other = "EXT. YARD - DAY\n\nANN\nYes.\n\n";
        let a = format!("{scene}{scene}{other}");
        let b = format!("{scene}{other}{scene}");
        let moved = comparison_chunks(&a, &b);
        assert_eq!(moved, comparison_chunks(&a, &b));
        assert!(moved.iter().any(|c| c.kind == "delete"));
        assert!(moved.iter().any(|c| c.kind == "insert"));
        let changed = comparison_chunks(&"old words\n".repeat(10000), &"new text\n".repeat(10000));
        assert!(changed.len() <= 5);
        assert_eq!(changed.last().unwrap().modified_to, 90000);
    }
}

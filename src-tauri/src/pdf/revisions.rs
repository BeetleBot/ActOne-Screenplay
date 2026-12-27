use super::export::layout::LayoutInfo;
use crate::revisions::{
    marks::{Affinity, Marks, Offsets, lf},
    revision_generations,
};
use krilla::{
    geom::{PathBuilder, Point, Rect},
    surface::Surface,
};
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap};

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Highlight {
    None,
    Text,
    Background,
}
#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Removal {
    Strike,
    Keep,
    Omit,
}

#[derive(Deserialize)]
pub struct PrintOptions {
    #[serde(flatten)]
    marks: Marks,
    selected: Vec<u8>,
    include: bool,
    highlight: Highlight,
    removal: Removal,
    header: Option<u8>,
    #[serde(default)]
    dates: Option<HashMap<String, String>>,
}

#[derive(Default, Clone, Copy, PartialEq, Eq, Debug)]
pub struct Ink {
    pub generation: u8,
    pub strike: bool,
    symbol: u8,
}

impl Ink {
    pub fn merge(self, other: Self) -> Self {
        Self {
            generation: self.generation.max(other.generation),
            strike: self.strike || other.strike,
            symbol: self.symbol.max(other.symbol),
        }
    }
}

struct Row {
    source: Vec<(char, Ink)>,
    anchors: Vec<(usize, u8)>,
}

pub struct RevisionMap {
    rows: Vec<Row>,
    original_lines: Vec<usize>,
    visible: Vec<usize>,
    header: Option<String>,
    highlight: Highlight,
    symbols: Vec<&'static str>,
}

pub struct Cursor<'a> {
    map: &'a RevisionMap,
    page: &'a mut BTreeMap<i32, u8>,
    bytes: Vec<Ink>,
    pub scene_number: bool,
}

// CodeMirror offsets are UTF-16. Filter suggested cuts before parsing, retaining
// original line numbers for preview clicks and a separate, non-printing ink map.
pub fn prepare(
    input: &str,
    options: Option<PrintOptions>,
) -> std::io::Result<(std::borrow::Cow<'_, str>, Option<RevisionMap>)> {
    let Some(mut job) = options else {
        return Ok((input.into(), None));
    };
    if (!job.include || job.selected.is_empty()) && job.removal != Removal::Omit {
        return Ok((input.into(), None));
    }
    let source = lf(input);
    job.marks
        .validate(&Offsets::new(&source))
        .map_err(|err| std::io::Error::new(std::io::ErrorKind::InvalidInput, err))?;
    job.marks.normalize();
    let active = |id| job.include && job.selected.contains(&id);
    let len = source.encode_utf16().count();
    let mut inks = vec![Ink::default(); len];
    let mut omit = vec![false; len];
    for span in &job.marks.ranges {
        if active(span.generation) {
            inks[span.from..span.to].fill(Ink {
                generation: span.generation,
                symbol: span.generation,
                strike: false,
            });
        }
    }
    for span in &job.marks.removals {
        if job.removal == Removal::Omit && (!job.include || active(span.generation)) {
            omit[span.from..span.to].fill(true);
        } else if job.removal == Removal::Strike && active(span.generation) {
            inks[span.from..span.to].fill(Ink {
                generation: span.generation,
                symbol: span.generation,
                strike: true,
            });
        }
    }
    let mut output = String::new();
    let mut origins = vec![1];
    let mut rows = vec![Row {
        source: vec![],
        anchors: vec![],
    }];
    let mut boundaries = HashMap::new();
    let anchors = job
        .marks
        .anchors
        .iter()
        .map(|a| a.from)
        .collect::<std::collections::HashSet<_>>();
    let mut offset = 0;
    let mut original = 1;
    for ch in source.chars() {
        let index = rows.len() - 1;
        if anchors.contains(&offset) {
            boundaries.insert(offset, (index, rows[index].source.len()));
        }
        if ch == '\n' {
            original += 1;
        }
        if !omit[offset] {
            output.push(ch);
            if ch == '\n' {
                rows.push(Row {
                    source: vec![],
                    anchors: vec![],
                });
                origins.push(original);
            } else {
                if rows[index].source.is_empty() {
                    origins[index] = original;
                }
                let ink = inks[offset];
                if ch == '\t' {
                    rows[index].source.extend([(' ', ink); 4]);
                } else {
                    rows[index].source.push((ch, ink));
                }
            }
        }
        offset += ch.len_utf16();
    }
    boundaries.insert(len, (rows.len() - 1, rows.last().unwrap().source.len()));
    let mut visible = Vec::new();
    for (number, line) in super::parser::source_lines(&output) {
        if !line.trim().is_empty() {
            visible.push(number - 1);
        }
    }
    for anchor in job.marks.anchors.iter().filter(|a| active(a.generation)) {
        let (row, col) = boundaries[&anchor.from];
        let pos = visible.partition_point(|&n| n < row);
        let next = visible.get(pos).copied();
        let previous = pos.checked_sub(1).map(|i| visible[i]);
        let target = if next == Some(row) {
            next
        } else if anchor.affinity == Affinity::Before {
            previous.or(next)
        } else {
            next.or(previous)
        };
        if let Some(target) = target {
            let at = if target < row {
                rows[target].source.len()
            } else if target > row {
                0
            } else {
                col
            };
            rows[target].anchors.push((at, anchor.generation));
        }
    }
    let catalog = revision_generations();
    let header = job.header.filter(|&id| active(id)).and_then(|id| {
        let date = job.dates.as_ref()?.get(&id.to_string())?;
        let date = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
        Some(format!(
            "{} Revision   {}",
            catalog.get(id as usize)?.name,
            date
        ))
    });
    let symbols = catalog.iter().map(|g| g.symbol).collect();
    Ok((
        output.into(),
        Some(RevisionMap {
            rows,
            visible,
            original_lines: origins,
            header,
            highlight: job.highlight,
            symbols,
        }),
    ))
}

impl RevisionMap {
    pub fn restore_lines(
        &self,
        breaks: &mut [usize],
        regions: Option<&mut Vec<super::PdfSourceRegion>>,
    ) {
        let restore = |line: &mut usize| {
            if let Some(n) = line.checked_sub(1).and_then(|i| self.original_lines.get(i)) {
                *line = *n;
            }
        };
        for line in breaks {
            restore(line);
        }
        for region in regions.into_iter().flatten() {
            restore(&mut region.line_number);
        }
    }

    pub fn cursor<'a>(&'a self, page: &'a mut BTreeMap<i32, u8>) -> Cursor<'a> {
        Cursor {
            map: self,
            page,
            bytes: Vec::new(),
            scene_number: false,
        }
    }

    pub fn finish_page(&self, surface: &mut Surface, layout: &LayoutInfo, page: BTreeMap<i32, u8>) {
        let mut label = |x, y, text: &str| {
            surface.draw_text(
                Point::from_xy(x, y),
                layout.fonts.courier.bold.clone(),
                10.,
                text,
                false,
                krilla::text::TextDirection::LeftToRight,
            )
        };
        if let Some(header) = &self.header {
            label(layout.margins.heading.left, 19., header);
        }
        for (baseline, id) in page {
            label(
                layout.size.x - 38.,
                baseline as f32 / 10.,
                self.symbols[id as usize],
            );
        }
    }
}

impl Cursor<'_> {
    // Match only inside this physical source row. Fountain delimiters, notes
    // and forced prefixes have no glyphs. Shaping uses UTF-8 byte clusters.
    pub fn offset_line(&self, first: usize, index: usize) -> usize {
        let pos = self.map.visible.partition_point(|&row| row + 1 < first);
        self.map
            .visible
            .get(pos + index)
            .map_or(first + index, |row| row + 1)
    }

    pub fn bind(&mut self, line: Option<usize>, plain: &str) {
        self.bytes.clear();
        let Some(base) = line.and_then(|n| n.checked_sub(1)) else {
            return;
        };
        for (index, text) in plain.split('\n').enumerate() {
            if index > 0 {
                self.bytes.push(Ink::default());
            }
            let Some(row) = self.map.rows.get(self.offset_line(base + 1, index) - 1) else {
                break;
            };
            if self.scene_number {
                let token = format!("#{text}#");
                let raw: String = row.source.iter().map(|entry| entry.0).collect();
                if let Some((prefix, _)) = raw.rsplit_once(&token) {
                    let start = prefix.chars().count() + 1;
                    for (ch, ink) in &row.source[start..start + text.chars().count()] {
                        self.bytes.extend(std::iter::repeat_n(*ink, ch.len_utf8()));
                    }
                }
            } else {
                row.project(text, &mut self.bytes);
            }
        }
    }

    pub fn cluster(&mut self, start: usize, end: usize, y: f32) -> Ink {
        let ink = self
            .bytes
            .get(start..end)
            .unwrap_or_default()
            .iter()
            .copied()
            .fold(Ink::default(), Ink::merge);
        if ink.symbol > 0 {
            let symbol = self.page.entry((y * 10.).round() as i32).or_default();
            *symbol = (*symbol).max(ink.symbol);
        }
        ink
    }

    pub fn highlight(&self) -> Highlight {
        self.map.highlight
    }
}

impl Row {
    fn project(&self, text: &str, bytes: &mut Vec<Ink>) {
        let start = bytes.len();
        bytes.resize(start + text.len(), Ink::default());
        if self.anchors.is_empty() && self.source.iter().all(|(_, ink)| ink.symbol == 0) {
            return;
        }
        let mut source = self.source.iter().copied().enumerate().peekable();
        let mut positions = Vec::new();
        let mut expansion = 0;
        for (byte, ch) in text.char_indices() {
            if expansion > 0 {
                let ink = bytes[start + byte - 1];
                bytes[start + byte..start + byte + ch.len_utf8()].fill(ink);
                expansion -= 1;
                continue;
            }
            // A generated suffix or a sanitizer replacement must not consume
            // the remaining source and shift later highlights.
            let mut candidate = source.clone();
            while let Some((pos, (raw, ink))) = candidate.next() {
                if let Some(&(_, (next, _))) = candidate.peek()
                    && matches!((raw, next), ('[', '[') | ('/', '*'))
                {
                    let end = if raw == '[' { (']', ']') } else { ('*', '/') };
                    let mut previous = ' ';
                    for (_, (c, _)) in candidate.by_ref() {
                        if (previous, c) == end {
                            break;
                        }
                        previous = c;
                    }
                    continue;
                }
                let expanded = raw.to_uppercase().count() > 1
                    && text[byte..].starts_with(&raw.to_uppercase().to_string());
                if ch == raw || ch.to_uppercase().eq(raw.to_uppercase()) || expanded {
                    source = candidate;
                    positions.push((pos, start + byte));
                    bytes[start + byte..start + byte + ch.len_utf8()].fill(ink);
                    if expanded {
                        expansion = raw.to_uppercase().count() - 1;
                    }
                    break;
                }
            }
        }
        for &(pos, id) in &self.anchors {
            if let Some(&(_, at)) = positions
                .iter()
                .find(|(p, _)| *p >= pos)
                .or(positions.last())
            {
                bytes[at].symbol = bytes[at].symbol.max(id);
            }
        }
    }
}

pub fn rectangle(surface: &mut Surface, x: f32, y: f32, w: f32, h: f32) {
    if let Some(rect) = Rect::from_xywh(x, y, w, h) {
        let mut path = PathBuilder::new();
        path.push_rect(rect);
        path.close();
        if let Some(path) = path.finish() {
            surface.draw_path(&path);
        }
    }
}

pub fn color(surface: &mut Surface, id: u8, background: bool) {
    let (r, g, b) = [
        (0, 0, 0),
        (7, 84, 189),
        (174, 24, 109),
        (145, 110, 0),
        (0, 115, 60),
        (170, 84, 0),
        (138, 94, 60),
        (191, 51, 45),
        (166, 0, 40),
    ][id as usize];
    surface.set_fill(Some(krilla::paint::Fill {
        paint: krilla::color::rgb::Color::new(r, g, b).into(),
        opacity: krilla::num::NormalizedF32::new(if background { 0.23 } else { 1. }).unwrap(),
        rule: Default::default(),
    }));
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn expanded_uppercase_marks_stop_before_the_next_character() {
        let ink = Ink {
            symbol: 1,
            generation: 1,
            strike: true,
        };
        let row = Row {
            source: vec![('ΐ', ink), ('x', Ink::default())],
            anchors: vec![],
        };
        let mut bytes = Vec::new();
        row.project(&"ΐx".to_uppercase(), &mut bytes);
        assert_eq!(bytes.pop(), Some(Ink::default()));
        assert_eq!(bytes, vec![ink; "ΐ".to_uppercase().len()]);
    }

    fn options() -> PrintOptions {
        serde_json::from_value(json!({
            "ranges":[],"anchors":[],"removals":[
                {"from":0,"to":2,"generation":1},
                {"from":2,"to":5,"generation":2}
            ],
            "include":true,"selected":[2],"highlight":"none","header":null,"removal":"omit"
        }))
        .unwrap()
    }

    #[test]
    fn omission_uses_all_cuts_only_for_clean_jobs_and_restores_source_navigation() {
        let original = "A\nBC\nEnd";
        let (filtered, map) = prepare(original, Some(options())).unwrap();
        assert_eq!(filtered, "A\nEnd");
        let mut lines = vec![1, 2];
        map.unwrap().restore_lines(&mut lines, None);
        assert_eq!(lines, [1, 3]);
        let mut clean = options();
        clean.include = false;
        assert_eq!(prepare(original, Some(clean)).unwrap().0, "End");
        let mut keep = options();
        keep.removal = Removal::Keep;
        assert_eq!(prepare(original, Some(keep)).unwrap().0, original);
    }

    #[test]
    fn utf16_spans_survive_hidden_notes_markup_uppercase_and_cluster_shaping() {
        let raw = "😀 [[prop: key]] **key** Straße தமிழ்";
        let at = |pos| raw[..pos].encode_utf16().count();
        let mut job = options();
        job.marks.removals.clear();
        for word in ["key**", "ß", "தமிழ்"] {
            let index = raw.find(word).unwrap();
            job.marks.ranges.push(crate::revisions::marks::Span {
                from: at(index),
                to: at(index + word.trim_end_matches('*').len()),
                generation: 2,
            });
        }
        let (_, map) = prepare(raw, Some(job)).unwrap();
        let map = map.unwrap();
        let mut page = BTreeMap::new();
        let mut cursor = map.cursor(&mut page);
        let printed = "😀  key STRASSE தமிழ்";
        cursor.bind(Some(1), printed);
        for word in ["key", "SS", "தமிழ்"] {
            let index = printed.find(word).unwrap();
            assert_eq!(
                cursor.cluster(index, index + word.len(), 70.).generation,
                2,
                "{word}"
            );
        }
        assert_eq!(cursor.cluster(0, 4, 70.).generation, 0);
        assert_eq!(page.len(), 1);
    }

    #[test]
    fn anchor_at_a_hard_break_marks_the_next_surviving_line_without_coloring_it() {
        let mut job = options();
        job.marks.removals.clear();
        job.marks.anchors.push(crate::revisions::marks::Anchor {
            from: 6,
            generation: 2,
            affinity: Affinity::After,
        });
        let (_, map) = prepare("Wait.\n\n[[prop: key]]\nNext.", Some(job)).unwrap();
        let map = map.unwrap();
        let mut page = BTreeMap::new();
        let mut cursor = map.cursor(&mut page);
        cursor.bind(Some(4), "Next.");
        assert_eq!(cursor.cluster(0, 1, 72.).generation, 0);
        assert_eq!(page.get(&720), Some(&2));
    }
}

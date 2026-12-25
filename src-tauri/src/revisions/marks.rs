use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use unicode_segmentation::UnicodeSegmentation;

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
pub struct Span {
    pub from: usize,
    pub to: usize,
    pub generation: u8,
}

#[derive(Default, Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq, Ord, PartialOrd)]
#[serde(rename_all = "camelCase")]
pub enum Affinity {
    Before,
    #[default]
    After,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq, Ord, PartialOrd)]
#[serde(deny_unknown_fields)]
pub struct Anchor {
    pub from: usize,
    pub generation: u8,
    #[serde(default)]
    pub affinity: Affinity,
}

#[derive(Debug, Default, Clone, Deserialize, Serialize, PartialEq)]
pub struct Marks {
    pub ranges: Vec<Span>,
    pub removals: Vec<Span>,
    pub anchors: Vec<Anchor>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Edit {
    pub from: usize,
    pub to: usize,
    pub insert: String,
}

pub fn lf(text: &str) -> String {
    text.replace("\r\n", "\n")
}

/// Table indexed by UTF-16 position. A surrogate interior has no byte offset.
pub struct Offsets {
    bytes: Vec<Option<usize>>,
    graphemes: Vec<usize>,
}
impl Offsets {
    pub fn new(text: &str) -> Self {
        let mut bytes = vec![];
        for (i, c) in text.char_indices() {
            bytes.push(Some(i));
            if c.len_utf16() == 2 {
                bytes.push(None);
            }
        }
        bytes.push(Some(text.len()));
        let mut graphemes = vec![0];
        let mut n = 0;
        for g in text.graphemes(true) {
            n += g.encode_utf16().count();
            graphemes.push(n);
        }
        Self { bytes, graphemes }
    }
    pub fn byte(&self, pos: usize) -> Result<usize, String> {
        self.bytes
            .get(pos)
            .copied()
            .flatten()
            .ok_or_else(|| "Invalid UTF-16 offset".into())
    }
    pub fn check(&self, from: usize, to: usize) -> Result<(), String> {
        self.byte(from)?;
        self.byte(to)?;
        if from > to {
            return Err("Reversed selection".into());
        }
        Ok(())
    }
    /// Project a visible source run onto its rendered UTF-16 origin. Call once
    /// per retained run so hidden Fountain syntax never shifts the highlights.
    pub fn fragment(
        &self,
        span: Span,
        from: usize,
        to: usize,
        origin: usize,
    ) -> Result<Option<Span>, String> {
        self.check(from, to)?;
        self.check(span.from, span.to)?;
        let start = from.max(span.from);
        let end = to.min(span.to);
        if start >= end {
            return Ok(None);
        }
        let left = self.graphemes[self.graphemes.partition_point(|&p| p <= start) - 1].max(from);
        let right = self.graphemes[self.graphemes.partition_point(|&p| p < end)].min(to);
        let map = |pos: usize| {
            origin
                .checked_add(pos - from)
                .ok_or("Rendered offset overflow")
        };
        Ok(Some(Span {
            from: map(left)?,
            to: map(right)?,
            ..span
        }))
    }
}

pub fn check_generation(g: u8) -> Result<(), String> {
    if (1..=8).contains(&g) {
        Ok(())
    } else {
        Err("Invalid revision generation".into())
    }
}

fn merge(list: &mut Vec<Span>) {
    list.sort_by_key(|m| m.from);
    let mut out: Vec<Span> = Vec::new();
    for mark in list.drain(..) {
        if let Some(last) = out.last_mut() {
            if last.generation == mark.generation && last.to == mark.from {
                last.to = mark.to;
                continue;
            }
        }
        out.push(mark);
    }
    *list = out;
}

impl Marks {
    pub fn validate(&self, index: &Offsets) -> Result<(), String> {
        for m in self.ranges.iter().chain(&self.removals) {
            check_generation(m.generation)?;
            index.check(m.from, m.to)?;
            if m.from == m.to {
                return Err("Empty revision span".into());
            }
        }
        for a in &self.anchors {
            check_generation(a.generation)?;
            index.byte(a.from)?;
        }
        Ok(())
    }
    // Sweep endpoints in source order. Removals win over additions, then the
    // highest pass wins within each kind. Input index breaks ties deterministically.
    pub fn normalize(&mut self) {
        let mut events = vec![];
        for (remove, list) in [(false, &self.ranges), (true, &self.removals)] {
            for (i, m) in list.iter().enumerate() {
                let key = (remove, m.generation, i);
                events.push((m.from, true, key));
                events.push((m.to, false, key));
            }
        }
        events.sort_unstable();
        self.ranges.clear();
        self.removals.clear();
        let mut active = BTreeSet::new();
        let mut prev = 0;
        for (pos, begin, key) in events {
            if pos > prev {
                if let Some(&(remove, generation, _)) = active.last() {
                    let out = if remove {
                        &mut self.removals
                    } else {
                        &mut self.ranges
                    };
                    out.push(Span {
                        from: prev,
                        to: pos,
                        generation,
                    });
                }
            }
            if begin {
                active.insert(key);
            } else {
                active.remove(&key);
            }
            prev = pos;
        }
        merge(&mut self.ranges);
        merge(&mut self.removals);
        self.anchors.sort_unstable();
        self.anchors.dedup();
    }

    pub fn transform(
        &mut self,
        selection: Option<(usize, usize)>,
        change: impl Fn(u8) -> Option<u8>,
    ) {
        for list in [&mut self.ranges, &mut self.removals] {
            let mut out = vec![];
            for m in list.drain(..) {
                let (from, to) = selection.unwrap_or((m.from, m.to));
                if m.to <= from || m.from >= to {
                    out.push(m);
                    continue;
                }
                if m.from < from {
                    out.push(Span { to: from, ..m });
                }
                if let Some(generation) = change(m.generation) {
                    out.push(Span {
                        from: m.from.max(from),
                        to: m.to.min(to),
                        generation,
                    });
                }
                if m.to > to {
                    out.push(Span { from: to, ..m });
                }
            }
            *list = out;
        }
        self.anchors.retain_mut(|a| {
            if selection.is_some_and(|(from, to)| a.from < from || a.from >= to) {
                return true;
            }
            if let Some(g) = change(a.generation) {
                a.generation = g;
                true
            } else {
                false
            }
        });
    }

    pub fn edit(&mut self, edit: &Edit, tracking: Option<u8>) {
        let Edit { from, to, .. } = *edit;
        let inserted = edit.insert.encode_utf16().count();
        let after = from + inserted;
        let mut own = 0;
        for (is_addition, list) in [(true, &mut self.ranges), (false, &mut self.removals)] {
            let mut out = vec![];
            for m in list.drain(..) {
                if m.from < from {
                    out.push(Span {
                        to: m.to.min(from),
                        ..m
                    });
                }
                if m.to > to {
                    out.push(Span {
                        from: after + (m.from.max(to) - to),
                        to: after + (m.to - to),
                        ..m
                    });
                }
                if is_addition && Some(m.generation) == tracking && m.to > from && m.from < to {
                    own += m.to.min(to) - m.from.max(from);
                }
            }
            *list = out;
        }
        for a in &mut self.anchors {
            if a.from > to {
                a.from = after + (a.from - to);
            } else if a.from >= from {
                a.from = if a.affinity == Affinity::Before {
                    from
                } else {
                    after
                };
            }
        }
        if let Some(generation) = tracking {
            if inserted > 0 {
                self.ranges.push(Span {
                    from,
                    to: after,
                    generation,
                });
            } else if to - from > own {
                self.anchors.push(Anchor {
                    from,
                    generation,
                    affinity: Affinity::After,
                });
            }
        }
        self.normalize();
    }
}

//! Screenplay revision operations are pure plans. The caller owns the document.
#[path = "revisions/marks.rs"]
pub(crate) mod marks;
use chrono::{DateTime, FixedOffset, Local, NaiveDate};
use marks::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Serialize)]
pub(crate) struct Generation {
    id: u8,
    pub(crate) name: &'static str,
    pub(crate) symbol: &'static str,
}

#[path = "revisions/comparison.rs"]
mod comparison;
pub(crate) use comparison::*;
#[tauri::command]
pub(crate) fn revision_generations() -> Vec<Generation> {
    [
        ("White", ""),
        ("Blue", "*"),
        ("Pink", "**"),
        ("Yellow", "+"),
        ("Green", "++"),
        ("Goldenrod", "@"),
        ("Buff", "@@"),
        ("Rose", "#"),
        ("Cherry", "##"),
    ]
    .into_iter()
    .enumerate()
    .map(|(id, (name, symbol))| Generation {
        id: id as u8,
        name,
        symbol,
    })
    .collect()
}

#[derive(Deserialize, Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
struct State {
    version: u8,
    tracking: bool,
    active_generation: u8,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    dates: BTreeMap<String, String>,
    #[serde(flatten)]
    marks: Marks,
    #[serde(flatten)]
    options: BTreeMap<String, Value>,
}

impl State {
    fn validate(&self, index: &Offsets) -> Result<(), String> {
        if self.version != 1 {
            return Err("Unknown revision schema".into());
        }
        check_generation(self.active_generation)?;
        self.marks.validate(index)?;
        for (key, date) in &self.dates {
            if key.len() != 1 {
                return Err("Invalid generation date key".into());
            }
            check_generation(key.parse().map_err(|_| "Invalid date key")?)?;
            validate_date(date)?;
        }
        for key in ["visibleGenerations", "pdfGenerations"] {
            if let Some(values) = self.options.get(key) {
                for g in values.as_array().ok_or("Invalid generation list")? {
                    if !matches!(g.as_u64(), Some(1..=8)) {
                        return Err("Invalid generation filter".into());
                    }
                }
            }
        }
        if self
            .options
            .get("firstActivatedAt")
            .is_some_and(|v| !v.is_string())
            || self
                .options
                .get("pdfOptions")
                .is_some_and(|v| !v.is_object())
        {
            return Err("Invalid revision options".into());
        }
        Ok(())
    }
}

fn validate_date(date: &str) -> Result<(), String> {
    if date.len() != 10 || NaiveDate::parse_from_str(date, "%Y-%m-%d").is_err() {
        return Err("Choose a valid production date (YYYY-MM-DD)".into());
    }
    Ok(())
}

pub(crate) fn validate_marks(value: &Value, content: &str) -> Result<(), String> {
    let state: State = serde_json::from_value(value.clone()).map_err(|e| e.to_string())?;
    state.validate(&Offsets::new(&lf(content)))
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Target {
    project_id: String,
    document_id: String,
    edit_version: u64,
}

#[derive(Deserialize)]
struct Selection {
    from: usize,
    to: usize,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
enum Action {
    Inspect,
    Select {
        generation: u8,
    },
    Tracking {
        enabled: bool,
    },
    Date {
        generation: u8,
        date: Option<String>,
    },
    Mark {
        selection: Selection,
        generation: u8,
        removal: bool,
    },
    Clear {
        selection: Selection,
    },
    Convert {
        generation: u8,
        target: u8,
        selection: Option<Selection>,
    },
    Remove {
        generation: u8,
        selection: Option<Selection>,
    },
    Generate {
        generation: u8,
        ranges: Vec<Selection>,
        anchors: Vec<usize>,
        #[serde(rename = "replaceConflicts")]
        replace_conflicts: bool,
    },
    Commit,
    Edit {
        edits: Vec<Edit>,
    },
    Project {
        from: usize,
        to: usize,
        origin: usize,
    },
}

#[derive(Deserialize)]
pub(crate) struct Request {
    target: Target,
    text: String,
    revisions: State,
    action: Action,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Plan {
    target: Target,
    text: String,
    revisions: State,
    edits: Vec<Edit>,
    line_counts: [usize; 8],
    navigation: Vec<Span>,
    fragments: Marks,
}

fn summary(text: &str, marks: &Marks) -> ([usize; 8], Vec<Span>) {
    let mut starts = vec![0];
    let mut pos = 0;
    for c in text.chars() {
        pos += c.len_utf16();
        if c == '\n' {
            starts.push(pos);
        }
    }
    let line = |offset| starts.partition_point(|&n| n <= offset) - 1;
    let mut counts = [0; 8];
    let mut ends = [None; 8];
    let mut nav: Vec<_> = marks
        .ranges
        .iter()
        .chain(&marks.removals)
        .copied()
        .collect();
    nav.extend(marks.anchors.iter().map(|a| Span {
        from: a.from,
        to: a.from,
        generation: a.generation,
    }));
    nav.sort_by_key(|m| (m.from, m.to, m.generation));
    for m in &nav {
        let g = (m.generation - 1) as usize;
        let first = line(m.from);
        let last = line(m.to.saturating_sub(1).max(m.from));
        let start = ends[g].map_or(first, |end: usize| first.max(end));
        counts[g] += (last + 1).saturating_sub(start);
        ends[g] = Some(start.max(last + 1));
    }
    (counts, nav)
}

fn apply_edits(
    text: &str,
    index: &Offsets,
    marks: &mut Marks,
    edits: &mut [Edit],
    tracking: Option<u8>,
) -> Result<String, String> {
    let mut result = String::new();
    let mut last = 0;
    for e in edits.iter_mut() {
        index.check(e.from, e.to)?;
        let start = index.byte(e.from)?;
        let end = index.byte(e.to)?;
        if start < last {
            return Err("Edits must be ordered and disjoint".into());
        }
        e.insert = lf(&e.insert);
        result.push_str(&text[last..start]);
        result.push_str(&e.insert);
        last = end;
    }
    result.push_str(&text[last..]);
    if tracking.is_none()
        && marks.ranges.is_empty()
        && marks.removals.is_empty()
        && marks.anchors.is_empty()
    {
        return Ok(result);
    }
    for e in edits.iter().rev() {
        if text[index.byte(e.from)?..index.byte(e.to)?] != e.insert {
            marks.edit(e, tracking);
        }
    }
    Ok(result)
}

fn plan_at(req: Request, now: DateTime<FixedOffset>) -> Result<Plan, String> {
    let Request {
        target,
        text,
        mut revisions,
        action,
    } = req;
    if target.project_id.trim().is_empty()
        || target.document_id.trim().is_empty()
        || target.edit_version > 9_007_199_254_740_991
    {
        return Err("Invalid document target".into());
    }
    let mut text = lf(&text);
    let index = Offsets::new(&text);
    revisions.validate(&index)?;
    let marks = &mut revisions.marks;
    marks.normalize();
    let before = marks.clone();
    let mut fragments = Marks::default();
    let mut edits = vec![];
    let check = |s: Selection| {
        index.check(s.from, s.to)?;
        if s.from == s.to {
            return Err("Select text first".to_string());
        }
        Ok((s.from, s.to))
    };
    let mut used = None;
    match action {
        Action::Inspect => (),
        Action::Tracking { enabled } => {
            revisions.tracking = enabled;
            if enabled {
                revisions
                    .options
                    .entry("firstActivatedAt".into())
                    .or_insert_with(|| json!(now.to_rfc3339()));
            }
        }
        Action::Select { generation } => {
            check_generation(generation)?;
            revisions.active_generation = generation;
        }
        Action::Date { generation, date } => {
            check_generation(generation)?;
            if let Some(value) = date {
                validate_date(&value)?;
                revisions.dates.insert(generation.to_string(), value);
            } else {
                revisions.dates.remove(&generation.to_string());
            }
        }
        Action::Mark {
            selection,
            generation,
            removal,
        } => {
            check_generation(generation)?;
            let (from, to) = check(selection)?;
            marks.transform(Some((from, to)), |_| None);
            let list = if removal {
                &mut marks.removals
            } else {
                &mut marks.ranges
            };
            list.push(Span {
                from,
                to,
                generation,
            });
            used = Some(generation);
        }
        Action::Clear { selection } => marks.transform(Some(check(selection)?), |_| None),
        Action::Convert {
            generation,
            target,
            selection,
        } => {
            check_generation(generation)?;
            check_generation(target)?;
            marks.transform(selection.map(check).transpose()?, |g| {
                Some(if g == generation { target } else { g })
            });
            used = Some(target);
        }
        Action::Remove {
            generation,
            selection,
        } => {
            check_generation(generation)?;
            marks.transform(selection.map(check).transpose()?, |g| {
                (g != generation).then_some(g)
            });
        }
        Action::Generate { generation, ranges, anchors, replace_conflicts } => {
            check_generation(generation)?;
            let mut ranges = ranges;
            let mut anchors = anchors;
            anchors.sort_unstable();
            anchors.dedup();
            for range in &ranges {
                index.check(range.from, range.to)?;
                if range.from == range.to { return Err("Generated revision ranges must contain screenplay text".into()); }
            }
            for &offset in &anchors { index.check(offset, offset)?; }
            // Reapplying a pass is a no-op, including ranges that were merged with adjacent marks.
            ranges.retain(|r| !marks.ranges.iter().any(|m|
                m.generation == generation && m.from <= r.from && r.to <= m.to)
                || marks.removals.iter().any(|m| m.from < r.to && r.from < m.to)
                || marks.anchors.iter().any(|m| r.from <= m.from && m.from < r.to));
            anchors.retain(|at| !marks.anchors.iter().any(|a| a.from == *at && a.generation == generation));
            let conflict = ranges.iter().any(|r| {
                marks.ranges.iter().any(|m| m.generation != generation && m.from < r.to && r.from < m.to)
                    || marks.removals.iter().any(|m| m.from < r.to && r.from < m.to)
                    || marks.anchors.iter().any(|m| r.from <= m.from && m.from < r.to)
            }) || anchors.iter().any(|at| marks.anchors.iter().any(|a| a.from == *at));
            if conflict && !replace_conflicts {
                return Err("Generated revisions overlap existing marks. Confirm replacing those marks.".into());
            }
            if replace_conflicts {
                for range in &ranges {
                    marks.transform(Some((range.from, range.to)), |_| None);
                }
                marks.anchors.retain(|mark| anchors.binary_search(&mark.from).is_err());
            }
            let changed = !ranges.is_empty() || !anchors.is_empty();
            marks.ranges.extend(ranges.into_iter().map(|range| Span { from: range.from, to: range.to, generation }));
            marks.anchors.extend(anchors.into_iter().map(|from| Anchor { from, generation, affinity: Affinity::After }));
            if changed {
                used = Some(generation);
            }
        }
        Action::Commit => {
            edits = marks
                .removals
                .iter()
                .map(|m| Edit {
                    from: m.from,
                    to: m.to,
                    insert: String::new(),
                })
                .collect();
            text = apply_edits(&text, &index, &mut Marks::default(), &mut edits, None)?;
            revisions.marks = Marks::default();
            revisions.tracking = false;
            revisions.active_generation = 1;
            revisions.dates.clear();
            for key in [
                "visibleGenerations",
                "pdfGenerations",
                "firstActivatedAt",
                "pdfOptions",
            ] {
                revisions.options.remove(key);
            }
        }
        Action::Edit { edits: changes } => {
            edits = changes;
            used = revisions.tracking.then_some(revisions.active_generation);
            text = apply_edits(&text, &index, marks, &mut edits, used)?;
        }
        Action::Project { from, to, origin } => {
            index.check(from, to)?;
            for (input, output) in [
                (&marks.ranges, &mut fragments.ranges),
                (&marks.removals, &mut fragments.removals),
            ] {
                for m in input {
                    if let Some(span) = index.fragment(*m, from, to, origin)? {
                        output.push(span);
                    }
                }
            }
            fragments.normalize();
        }
    }
    revisions.marks.normalize();
    if let Some(g) = used.filter(|_| before != revisions.marks) {
        revisions
            .dates
            .entry(g.to_string())
            .or_insert_with(|| now.date_naive().to_string());
    }
    let (line_counts, navigation) = summary(&text, &revisions.marks);
    Ok(Plan {
        target,
        text,
        revisions,
        edits,
        line_counts,
        navigation,
        fragments,
    })
}

#[tauri::command]
pub(crate) async fn plan_revisions(request: Request) -> Result<Plan, String> {
    tauri::async_runtime::spawn_blocking(move || plan_at(request, Local::now().fixed_offset()))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
#[path = "revisions/tests.rs"]
mod tests;

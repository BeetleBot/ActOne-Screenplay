// Screenplay classification adapted from Story Architect (GPL-3.0),
// story-apps/starc@6eb856b1, abstract_document_importer.cpp.
use regex::Regex;
use roxmltree::{Document, Node, ParsingOptions};
use std::{
    collections::HashMap,
    io::{Cursor, Read, Seek},
    sync::LazyLock,
};
use zip::ZipArchive;

const WORD: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const STRICT_WORD: &str = "http://purl.oclc.org/ooxml/wordprocessingml/main";
const XML_LIMIT: u64 = 32 * 1024 * 1024;
// STARC measures 60 pixels at 96 DPI. OOXML measures in twentieths of a point.
const INDENT_THRESHOLD: i64 = 900;

static PLACE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(INT/EXT|EXT/INT|INT|EXT|НАТ/ИНТ|ИНТ/НАТ|ИНТ/ЭКСТ|ИНТ|НАТ|ПАВ|ЭКСТ)[. -]")
        .unwrap()
});
static TIME: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"( - |\. ?)(DAY|NIGHT|LATER|CONTINUES|УТРО|ДЕНЬ|ВЕЧЕР|НОЧЬ)( [0-9]+)?\.?$").unwrap()
});
static NUMBER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(\d\S*)[ \t]+([^\d].*)$").unwrap());
static PAGE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\d+\.?$|^\((MORE|ДАЛЬШЕ)\)").unwrap());
static TITLE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(^|\s)(SUPER TITLE|TITLE|ТИТР): ").unwrap());

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Align {
    #[default]
    Left,
    Center,
    Right,
    Other,
}

#[derive(Clone, Copy)]
struct Layout {
    align: Align,
    left: i64,
    indent: i64,
    before: i64,
    after: i64,
    size: i64,
    caps: bool,
}

impl Default for Layout {
    fn default() -> Self {
        Self {
            align: Align::Left,
            left: 0,
            indent: 0,
            before: 0,
            after: 0,
            size: 24,
            caps: false,
        }
    }
}

fn word(node: Node<'_, '_>, name: &str) -> bool {
    node.is_element()
        && node.tag_name().name() == name
        && matches!(node.tag_name().namespace(), Some(WORD | STRICT_WORD))
}

fn child<'a, 'input>(node: Node<'a, 'input>, name: &str) -> Option<Node<'a, 'input>> {
    node.children().find(|child| word(*child, name))
}

fn attr<'a>(node: Node<'a, '_>, name: &str) -> Option<&'a str> {
    node.attribute((WORD, name))
        .or_else(|| node.attribute((STRICT_WORD, name)))
}

fn number(node: Node<'_, '_>, name: &str) -> Option<i64> {
    attr(node, name)?.parse::<i32>().ok().map(i64::from)
}

fn enabled(node: Node<'_, '_>) -> bool {
    !matches!(attr(node, "val"), Some("false" | "0" | "off"))
}

impl Layout {
    fn apply_paragraph(&mut self, properties: Node<'_, '_>) {
        if let Some(justification) = child(properties, "jc").and_then(|node| attr(node, "val")) {
            self.align = match justification {
                "left" | "start" => Align::Left,
                "right" | "end" => Align::Right,
                "center" => Align::Center,
                _ => Align::Other,
            };
        }
        if let Some(indent) = child(properties, "ind") {
            self.left = number(indent, "left").unwrap_or(self.left);
            self.indent = number(indent, "hanging")
                .map(|value| -value)
                .or_else(|| number(indent, "start"))
                .or_else(|| number(indent, "firstLine"))
                .unwrap_or(self.indent);
        }
        if let Some(spacing) = child(properties, "spacing") {
            self.before = number(spacing, "before").unwrap_or(self.before);
            self.after = number(spacing, "after").unwrap_or(self.after);
        }
        if let Some(run) = child(properties, "rPr") {
            self.apply_run(run);
        }
    }

    fn apply_run(&mut self, run: Node<'_, '_>) {
        if let Some(size) = child(run, "sz").and_then(|node| number(node, "val")) {
            self.size = size.max(1);
        }
        if let Some(caps) = child(run, "caps") {
            self.caps = enabled(caps);
        }
    }
}

struct Paragraph {
    text: String,
    formatted: String,
    layout: Layout,
    space_centered: bool,
    title_style: bool,
    page_boundary: bool,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
struct Emphasis {
    bold: bool,
    italic: bool,
    underline: bool,
}

impl Emphasis {
    fn from_run(run: Node<'_, '_>) -> Self {
        Self {
            bold: child(run, "b").is_some_and(enabled),
            italic: child(run, "i").is_some_and(enabled),
            underline: child(run, "u")
                .is_some_and(|node| attr(node, "val") != Some("none") && enabled(node)),
        }
    }

    fn write(self, text: &str, target: &mut String) {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            target.push_str(text);
            return;
        }
        let start = text.len() - text.trim_start().len();
        let end = start + trimmed.len();
        let stars = &["", "*", "**", "***"][usize::from(self.bold) * 2 + usize::from(self.italic)];
        let underline = if self.underline { "_" } else { "" };
        target.push_str(&text[..start]);
        target.push_str(stars);
        target.push_str(underline);
        target.push_str(trimmed);
        target.push_str(underline);
        target.push_str(stars);
        target.push_str(&text[end..]);
    }
}

const OLD_SCHOOL_INDENT: &str = "                    ";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Heading,
    Character,
    Parenthetical,
    Dialogue,
    Transition,
    Shot,
    SceneCharacters,
    InlineNote,
    Action,
}

fn heading(text: &str) -> bool {
    text == text.to_uppercase() && (PLACE.is_match(text) || TIME.is_match(text))
}

fn classify(
    paragraph: &Paragraph,
    previous: Option<Kind>,
    empty: bool,
    previous_after: i64,
    baseline: i64,
) -> Kind {
    let text = &paragraph.text;
    let layout = paragraph.layout;
    let upper = text.to_uppercase();
    let uppercase = layout.caps || *text == upper;
    let centered = layout.align != Align::Right
        && (layout.align == Align::Center
            || layout.left + layout.indent > baseline + INDENT_THRESHOLD
            || paragraph.space_centered);
    // A Word font size is in half-points. Use its em height for the Qt
    // font-metrics comparison so conversion is independent of installed fonts.
    let line = layout.size * 10;
    let spacing = layout.before.max(previous_after);
    let cue = text
        .split_once('(')
        .map_or(text.as_str(), |(name, _)| name.trim_end());

    if TITLE.is_match(&upper) {
        Kind::Action
    } else if uppercase
        && (PLACE.is_match(&upper) || TIME.is_match(&upper) || NUMBER.is_match(&upper))
    {
        Kind::Heading
    } else if centered {
        if uppercase && text.ends_with(':') {
            Kind::Transition
        } else if text.starts_with('(') {
            Kind::Parenthetical
        } else if (uppercase || cue == cue.to_uppercase())
            && previous != Some(Kind::Character)
            && (empty || spacing > 0)
        {
            Kind::Character
        } else if layout.before < line {
            Kind::Dialogue
        } else {
            Kind::InlineNote
        }
    } else if uppercase
        && matches!(previous, Some(Kind::Heading | Kind::SceneCharacters))
        && !empty
        && spacing < line
    {
        Kind::SceneCharacters
    } else if uppercase && layout.align == Align::Left {
        Kind::Shot
    } else if uppercase && layout.align == Align::Right {
        Kind::Transition
    } else {
        Kind::Action
    }
}

fn part(archive: &mut ZipArchive<impl Read + Seek>, name: &str) -> Result<Option<String>, String> {
    let file = match archive.by_name(name) {
        Ok(file) => file,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(error) => return Err(format!("Could not open Word part {name}: {error}")),
    };
    let mut xml = String::new();
    file.take(XML_LIMIT + 1)
        .read_to_string(&mut xml)
        .map_err(|error| format!("Could not read Word part {name}: {error}"))?;
    if xml.len() as u64 > XML_LIMIT {
        return Err(format!("Word part {name} is too large"));
    }
    Ok(Some(xml))
}

fn parse_xml(xml: &str) -> Result<Document<'_>, String> {
    Document::parse_with_options(
        xml.trim_start_matches('\u{feff}'),
        ParsingOptions {
            nodes_limit: 1_000_000,
            ..Default::default()
        },
    )
    .map_err(|error| format!("Invalid Word XML: {error}"))
}

fn apply_style<'a, 'input>(
    layout: &mut Layout,
    styles: &HashMap<&'a str, Node<'a, 'input>>,
    id: &'a str,
) {
    let mut chain = Vec::new();
    let mut next = Some(id);
    while let Some(style) = next.and_then(|id| styles.get(id).copied()) {
        if chain.contains(&style) {
            break;
        }
        chain.push(style);
        next = child(style, "basedOn").and_then(|parent| attr(parent, "val"));
    }
    for style in chain.into_iter().rev() {
        if let Some(properties) = child(style, "pPr") {
            layout.apply_paragraph(properties);
        }
        if let Some(run) = child(style, "rPr") {
            layout.apply_run(run);
        }
    }
}

pub(super) fn import(bytes: &[u8]) -> Result<String, String> {
    let mut archive = ZipArchive::new(Cursor::new(bytes))
        .map_err(|error| format!("Invalid Word archive: {error}"))?;
    let document_xml =
        part(&mut archive, "word/document.xml")?.ok_or("Word archive has no document.xml")?;
    let styles_xml = part(&mut archive, "word/styles.xml")?;
    let document = parse_xml(&document_xml)?;
    let styles_doc = styles_xml.as_deref().map(parse_xml).transpose()?;
    let styles_root = styles_doc.as_ref().map(Document::root_element);
    let styles: HashMap<_, _> = styles_root
        .into_iter()
        .flat_map(|root| root.children())
        .filter(|node| word(*node, "style"))
        .filter_map(|node| Some((attr(node, "styleId")?, node)))
        .collect();
    let default_style = styles_root
        .into_iter()
        .flat_map(|root| root.children())
        .find(|node| {
            word(*node, "style")
                && attr(*node, "type") == Some("paragraph")
                && matches!(attr(*node, "default"), Some("1" | "true" | "on"))
        })
        .and_then(|node| attr(node, "styleId"));
    let mut defaults = Layout::default();
    if let Some(properties) = styles_root.and_then(|root| child(root, "docDefaults")) {
        if let Some(run) = child(properties, "rPrDefault").and_then(|node| child(node, "rPr")) {
            defaults.apply_run(run);
        }
        if let Some(paragraph) = child(properties, "pPrDefault").and_then(|node| child(node, "pPr"))
        {
            defaults.apply_paragraph(paragraph);
        }
    }
    let root = document.root_element();
    let body = child(root, "body")
        .filter(|_| word(root, "document"))
        .ok_or("Word XML has no document body")?;
    let paragraphs: Vec<_> = body
        .descendants()
        .filter(|node| word(*node, "p"))
        .filter(|node| {
            !node
                .ancestors()
                .skip(1)
                .take_while(|parent| *parent != body)
                .any(|parent| {
                    word(parent, "p")
                        || word(parent, "del")
                        || word(parent, "moveFrom")
                        || word(parent, "txbxContent")
                })
        })
        .map(|node| {
            let mut layout = defaults;
            let properties = child(node, "pPr");
            let style = properties
                .and_then(|props| child(props, "pStyle"))
                .and_then(|style| attr(style, "val"))
                .or(default_style);
            if let Some(style) = style {
                apply_style(&mut layout, &styles, style);
            }
            if let Some(properties) = properties {
                layout.apply_paragraph(properties);
            }
            let mut raw = String::new();
            let mut runs: Vec<(Emphasis, String)> = Vec::new();
            for content in node.descendants() {
                if !["t", "tab", "br", "cr", "noBreakHyphen"]
                    .iter()
                    .any(|name| word(content, name))
                    || content
                        .ancestors()
                        .skip(1)
                        .take_while(|parent| *parent != node)
                        .any(|parent| {
                            word(parent, "del")
                                || word(parent, "moveFrom")
                                || word(parent, "txbxContent")
                        })
                {
                    continue;
                }
                let emphasis;
                let text;
                if word(content, "t") {
                    text = content.text().unwrap_or_default();
                    let run = content
                        .parent()
                        .filter(|parent| word(*parent, "r"))
                        .and_then(|parent| child(parent, "rPr"));
                    if let Some(run) = run {
                        layout.apply_run(run);
                    }
                    emphasis = run.map(Emphasis::from_run).unwrap_or_default();
                } else {
                    text = if word(content, "noBreakHyphen") {
                        "‑"
                    } else {
                        " "
                    };
                    emphasis = Emphasis::default();
                }
                raw.push_str(text);
                if let Some((_, value)) = runs.last_mut().filter(|(last, _)| *last == emphasis) {
                    value.push_str(text);
                } else {
                    runs.push((emphasis, text.into()));
                }
            }
            let mut formatted = String::new();
            for (emphasis, text) in runs {
                emphasis.write(&text, &mut formatted);
            }
            Paragraph {
                space_centered: raw.starts_with(OLD_SCHOOL_INDENT),
                title_style: style.is_some_and(|id| {
                    id.eq_ignore_ascii_case("title")
                        || styles
                            .get(id)
                            .and_then(|style| child(*style, "name"))
                            .and_then(|name| attr(name, "val"))
                            .is_some_and(|name| name.eq_ignore_ascii_case("title"))
                }),
                page_boundary: properties.is_some_and(|props| {
                    child(props, "sectPr").is_some_and(|section| {
                        !matches!(
                            child(section, "type").and_then(|kind| attr(kind, "val")),
                            Some("continuous" | "nextColumn")
                        )
                    })
                }) || node
                    .descendants()
                    .any(|part| word(part, "br") && attr(part, "type") == Some("page")),
                text: simplify(&raw),
                formatted: simplify(&formatted),
                layout,
            }
        })
        .collect();
    to_fountain(&paragraphs)
}

fn simplify(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

// A byline plus cover styling distinguishes a title from an opening shot or cue.
fn split_title_page(paragraphs: &[Paragraph]) -> (Option<String>, &[Paragraph]) {
    let opening = |paragraph: &Paragraph| {
        let text = paragraph.text.to_uppercase();
        heading(&text) || NUMBER.is_match(&text) || text == "FADE IN:"
    };
    let mut nonempty = paragraphs
        .iter()
        .enumerate()
        .filter(|(_, paragraph)| !paragraph.text.is_empty());
    let (Some((_, title)), Some((_, credit)), Some((author_index, author))) =
        (nonempty.next(), nonempty.next(), nonempty.next())
    else {
        return (None, paragraphs);
    };
    let byline = credit.text.trim_end_matches(':').to_ascii_lowercase();
    if !matches!(
        byline.as_str(),
        "written by" | "screenplay by" | "script by" | "by"
    ) || !(title.title_style || title.layout.align == Align::Center)
        || [title, credit, author]
            .iter()
            .any(|paragraph| opening(paragraph) || paragraph.page_boundary)
    {
        return (None, paragraphs);
    }

    let mut metadata = format!(
        "Title: {}\nCredit: {}\nAuthor: {}",
        title.text, credit.text, author.text
    );
    let mut body = &paragraphs[author_index + 1..];
    // Only move additional cover text into Notes when a page boundary
    // separates it from the screenplay. Otherwise keep it in the body.
    for (index, paragraph) in body.iter().enumerate() {
        if opening(paragraph) {
            break;
        }
        if paragraph.page_boundary {
            let notes = body[..=index]
                .iter()
                .filter(|paragraph| !paragraph.text.is_empty());
            for (index, note) in notes.enumerate() {
                if index == 0 {
                    metadata.push_str("\nNotes:");
                }
                metadata.push_str("\n   ");
                metadata.push_str(&note.text);
            }
            body = &body[index + 1..];
            break;
        }
    }
    (Some(metadata), body)
}

fn to_fountain(paragraphs: &[Paragraph]) -> Result<String, String> {
    let (title_page, paragraphs) = split_title_page(paragraphs);
    let baseline = paragraphs
        .iter()
        .find(|paragraph| heading(&paragraph.text))
        .map(|paragraph| paragraph.layout.left.max(0))
        .or_else(|| {
            paragraphs
                .iter()
                .map(|paragraph| paragraph.layout.left)
                .min()
        })
        .unwrap_or(0);
    let mut previous = None;
    let mut previous_after = 0;
    let mut empty = false;
    let mut blocks: Vec<String> = Vec::new();
    for paragraph in paragraphs {
        if paragraph.text.is_empty() {
            empty = true;
        } else if !PAGE.is_match(&paragraph.text) {
            let kind = classify(paragraph, previous, empty, previous_after, baseline);
            let text = paragraph.text.replace('–', "-");
            let formatted = paragraph.formatted.replace('–', "-");
            let line = match kind {
                Kind::Heading => {
                    let (heading, number) =
                        NUMBER
                            .captures(&text)
                            .map_or((text.as_str(), ""), |captures| {
                                (
                                    captures.get(2).unwrap().as_str(),
                                    captures.get(1).unwrap().as_str().trim_end_matches('.'),
                                )
                            });
                    let heading = heading.trim_matches(['.', ',', ':', ' ', '-']);
                    if number.is_empty() {
                        format!(".{heading}")
                    } else {
                        format!(".{heading} #{number}#")
                    }
                }
                Kind::Character => format!("@{}", text.trim_end_matches('.')),
                Kind::Parenthetical if !text.ends_with(')') => format!("{text})"),
                Kind::Parenthetical => text,
                Kind::Dialogue => formatted,
                Kind::Transition => format!("> {text}"),
                Kind::Shot => format!("!! {text}"),
                Kind::InlineNote => format!("![[{text}]]"),
                Kind::SceneCharacters | Kind::Action => format!("!{formatted}"),
            };
            let in_dialogue = matches!(
                previous,
                Some(Kind::Character | Kind::Parenthetical | Kind::Dialogue)
            );
            if matches!(kind, Kind::Dialogue | Kind::Parenthetical) && in_dialogue {
                if let Some(block) = blocks.last_mut() {
                    block.push('\n');
                    block.push_str(&line);
                }
            } else {
                // A loose dialogue-looking paragraph has no speaker in Fountain.
                blocks.push(if matches!(kind, Kind::Dialogue | Kind::Parenthetical) {
                    format!("!{line}")
                } else {
                    line
                });
            }
            previous = Some(kind);
            empty = false;
        }
        previous_after = paragraph.layout.after;
    }
    if blocks.is_empty() {
        return Err("Word document has no screenplay text to import".into());
    }
    if let Some(title_page) = title_page {
        blocks.insert(0, title_page);
    }
    Ok(blocks.join("\n\n"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn archive(document: &str, styles: Option<&str>) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, xml) in [
            ("word/document.xml", Some(document)),
            ("word/styles.xml", styles),
        ] {
            if let Some(xml) = xml {
                zip.start_file(name, zip::write::SimpleFileOptions::default())
                    .unwrap();
                zip.write_all(xml.as_bytes()).unwrap();
            }
        }
        zip.finish().unwrap().into_inner()
    }

    #[test]
    fn routes_word_import_and_uses_inherited_layout_and_dialogue_context() {
        let document = format!(
            r#"<w:document xmlns:w="{WORD}"><w:body>
          <w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t>INT. CAFE - NIGHT</w:t></w:r></w:p>
          <w:p><w:r><w:t>Mithra opens the </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>door</w:t></w:r><w:r><w:t>.</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Cue"/></w:pPr><w:r><w:t>MITHRA</w:t></w:r></w:p>
          <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>(softly)</w:t></w:r></w:p>
          <w:p><w:pPr><w:ind w:left="3000"/></w:pPr><w:r><w:t>வணக்கம்.</w:t></w:r></w:p>
          <w:p><w:pPr><w:ind w:left="3000"/></w:pPr><w:r><w:t>Are you here?</w:t></w:r></w:p>
          <w:p><w:r><w:t>(MORE)</w:t></w:r></w:p>
          <w:p><w:r><w:t>13.</w:t></w:r></w:p>
          <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t>CUT TO:</w:t></w:r></w:p>
          <w:p><w:r><w:t>12A. EXT. STREET - DAY</w:t></w:r></w:p>
        </w:body></w:document>"#
        );
        let styles = format!(
            r#"<w:styles xmlns:w="{WORD}">
          <w:style w:type="paragraph" w:styleId="Cue"><w:basedOn w:val="Indented"/><w:pPr><w:spacing w:before="120"/></w:pPr></w:style>
          <w:style w:type="paragraph" w:styleId="Indented"><w:pPr><w:ind w:left="3600"/></w:pPr></w:style>
          <w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:pPr><w:ind w:left="1440"/></w:pPr></w:style>
        </w:styles>"#
        );
        let output =
            crate::file_formats::import_script("Cafe.DOCX", &archive(&document, Some(&styles)))
                .unwrap();
        assert_eq!(output, ".INT. CAFE - NIGHT\n\n!Mithra opens the **door**.\n\n@MITHRA\n(softly)\nவணக்கம்.\nAre you here?\n\n> CUT TO:\n\n.EXT. STREET - DAY #12A#");
    }

    #[test]
    fn uses_direct_spacing_and_ignores_deleted_text() {
        let document = format!(
            r#"<x:document xmlns:x="{STRICT_WORD}"><x:body>
          <x:p><x:r><x:t>EXT. STREET - DAY</x:t></x:r></x:p>
          <x:p/>
          <x:p><x:r><x:t>                    மித்ரா</x:t></x:r></x:p>
          <x:p><x:pPr><x:jc x:val="center"/></x:pPr><x:r><x:t>என்ன?</x:t></x:r>
          <x:del><x:r><x:t>Deleted line</x:t></x:r></x:del></x:p>
        </x:body></x:document>"#
        );
        assert_eq!(
            import(&archive(&document, None)).unwrap(),
            ".EXT. STREET - DAY\n\n@மித்ரா\nஎன்ன?"
        );
    }

    #[test]
    fn imports_cover_metadata_and_keeps_the_opening_in_the_body() {
        let document = format!(
            r#"<w:document xmlns:w="{WORD}"><w:body>
          <w:p><w:pPr><w:pStyle w:val="Cover"/></w:pPr><w:r><w:t>THE BLUE TIN</w:t></w:r></w:p>
          <w:p/>
          <w:p><w:r><w:t>Written by</w:t></w:r></w:p>
          <w:p><w:r><w:t>FlyAIgh</w:t></w:r></w:p>
          <w:p><w:r><w:t>Example script.</w:t></w:r></w:p>
          <w:p><w:pPr><w:sectPr/></w:pPr></w:p>
          <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t>FADE IN:</w:t></w:r></w:p>
          <w:p><w:r><w:t>INT. CAFE - NIGHT</w:t></w:r></w:p>
        </w:body></w:document>"#
        );
        let styles = format!(
            r#"<w:styles xmlns:w="{WORD}"><w:style w:type="paragraph" w:styleId="Cover"><w:name w:val="Title"/></w:style></w:styles>"#
        );
        assert_eq!(
            import(&archive(&document, Some(&styles))).unwrap(),
            "Title: THE BLUE TIN\nCredit: Written by\nAuthor: FlyAIgh\nNotes:\n   Example script.\n\n> FADE IN:\n\n.INT. CAFE - NIGHT",
        );
    }

    #[test]
    fn centered_opening_without_a_byline_stays_in_the_screenplay() {
        let document = format!(
            r#"<w:document xmlns:w="{WORD}"><w:body>
          <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>OVER BLACK:</w:t></w:r></w:p>
          <w:p><w:r><w:t>A radio plays.</w:t></w:r></w:p>
          <w:p><w:r><w:t>INT. CAFE - NIGHT</w:t></w:r></w:p>
        </w:body></w:document>"#
        );
        assert_eq!(
            import(&archive(&document, None)).unwrap(),
            "> OVER BLACK:\n\n!A radio plays.\n\n.INT. CAFE - NIGHT"
        );
    }

    #[test]
    fn rejects_bad_and_empty_documents() {
        assert!(import(b"not a zip").is_err());
        assert!(import(&archive("<document>", None)).is_err());
        let empty = format!(r#"<w:document xmlns:w="{WORD}"><w:body><w:p/></w:body></w:document>"#);
        assert!(import(&archive(&empty, None)).is_err());
    }
}

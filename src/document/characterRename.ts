import type { EditorState, Text } from "@codemirror/state";
import { invoke } from "@tauri-apps/api/core";
import { LineType, stripFormatting } from "../parser";
import { classifyLines, lineTypesField } from "../editor/fountainSyntax";
import { parseBreakdownNote } from "../parser/breakdownNotes";

type RenameGroup = "Character cues" | "Action" | "Dialogue" | "Scene headings" | "Parentheticals" | "Notes & tags" | "Other elements";

export interface CharacterOccurrence {
  from: number;
  to: number;
  text: string;
  line: number;
  lineText: string;
  scene: string;
  sceneIndex: number;
  group: RenameGroup;
}

export function normalizeCharacterSpeaker(text: string): string {
  return stripFormatting(text)
    .replace(/^@\s*/, "")
    .replace(/\s*\^\s*$/, "")
    .replace(/\s*\([^)]*\)/g, "")
    .trim()
    .toUpperCase();
}

const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ").toUpperCase();
const isCue = (type: LineType) => type === LineType.character || type === LineType.dualDialogueCharacter;
const escapeRegExp = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function validCharacterName(name: string): boolean {
  return !!name.trim() && /[\p{L}\p{N}]/u.test(name) && !/[\r\n\t@^#[\]()*_~!=<>:/\\]/u.test(name);
}

interface Annotation {
  from: number;
  to: number;
  body: string;
  bodyOffset: number;
  structured: boolean;
}

export function createCharacterRenameIndex(doc: Text) {
  const annotations = new Map<number, Annotation[]>();
  for (const match of doc.toString().matchAll(/\[\[[\s\S]*?(?:\]\]|$)|\/\*[\s\S]*?(?:\*\/|$)/g)) {
    const from = match.index;
    const to = from + match[0].length;
    const first = doc.lineAt(from).number;
    const last = doc.lineAt(to - 1).number;
    const inline = match[0].startsWith("[[");
    const closed = match[0].endsWith(inline ? "]]" : "*/");
    for (let number = first; number <= last; number++) {
      const line = doc.line(number);
      const start = Math.max(from, line.from);
      const end = Math.min(to, line.to);
      const bodyStart = Math.min(end, Math.max(from + 2, start));
      const bodyEnd = Math.max(bodyStart, Math.min(closed ? to - 2 : to, end));
      const entries = annotations.get(number) ?? [];
      entries.push({
        from: start - line.from,
        to: end - line.from,
        body: doc.sliceString(bodyStart, bodyEnd),
        bodyOffset: bodyStart - line.from,
        structured: inline && first === last && closed,
      });
      annotations.set(number, entries);
    }
  }
  const sourceLines = Array.from({ length: doc.lines }, (_, i) => {
    const source = doc.line(i + 1);
    const notes = annotations.get(i + 1) ?? [];
    let visible = source.text;
    for (const note of notes)
      visible = visible.slice(0, note.from) + " ".repeat(note.to - note.from) + visible.slice(note.to);
    return { source, visible, notes };
  });
  const types = classifyLines({ lines: doc.lines, line: (number) => ({ text: sourceLines[number - 1].visible }) });
  const names = new Set<string>();
  const lines = types.map((type: LineType, index) => {
    const line = sourceLines[index];
    if (isCue(type)) {
      const name = normalizeName(normalizeCharacterSpeaker(line.visible));
      if (name) names.add(name);
    }
    for (const note of line.notes.filter((note) => note.structured)) {
      const tag = parseBreakdownNote(note.body);
      if (tag?.key === "cast")
        for (const item of tag.items) {
          const name = normalizeName(item);
          if (name) names.add(name);
        }
    }
    return { ...line, type };
  });
  return { doc, lines, names: [...names].sort((a, b) => a.localeCompare(b)) };
}

type RenameIndex = ReturnType<typeof createCharacterRenameIndex>;

function groupFor(type: LineType): RenameGroup {
  if (isCue(type)) return "Character cues";
  if (type === LineType.action) return "Action";
  if (type === LineType.dialogue || type === LineType.dualDialogue) return "Dialogue";
  if (type === LineType.heading) return "Scene headings";
  if (type === LineType.parenthetical || type === LineType.dualDialogueParenthetical) return "Parentheticals";
  if (type === LineType.section || type === LineType.synopse) return "Notes & tags";
  return "Other elements";
}

interface MatchSegment {
  text: string;
  offset: number;
  context: Omit<CharacterOccurrence, "from" | "to" | "text">;
}

interface SegmentMatch {
  segment: number;
  from: number;
  to: number;
}

function characterSegments(index: RenameIndex, name: string): MatchSegment[] {
  const wanted = normalizeName(name);
  const segments: MatchSegment[] = [];
  let scene = "";
  let sceneIndex = -1;
  for (const { source, type, visible, notes } of index.lines) {
    if (type === LineType.heading) {
      scene = stripFormatting(source.text);
      sceneIndex = source.number;
    }
    // Title-page credits and structural scene numbers can share names with characters.
    if (type >= LineType.titlePageTitle && type <= LineType.titlePageUnknown) continue;
    const addMatches = (text: string, offset: number, group: RenameGroup, exact = false) => {
      if (exact && normalizeName(stripFormatting(text)) !== wanted) return;
      if (text.trim())
        segments.push({
          text,
          offset: source.from + offset,
          context: {
            line: source.number,
            lineText: source.text,
            scene,
            sceneIndex,
            group,
          },
        });
    };
    // Each visible segment stops at annotation and scene-number boundaries so
    // multi-word matches can never consume hidden Fountain syntax.
    const blocked = [...notes.map((note) => ({ from: note.from, to: note.to }))];
    if (type === LineType.heading)
      for (const number of visible.matchAll(/#[^#\s]+#/g)) {
        blocked.push({ from: number.index, to: number.index + number[0].length });
      }
    const addVisible = (end: number, group: RenameGroup) => {
      let start = 0;
      for (const range of blocked.sort((a, b) => a.from - b.from)) {
        if (range.from >= end) break;
        if (range.from > start) addMatches(source.text.slice(start, range.from), start, group);
        start = Math.max(start, range.to);
      }
      if (start < end) addMatches(source.text.slice(start, end), start, group);
    };
    if (isCue(type)) {
      if (normalizeName(normalizeCharacterSpeaker(visible)) === wanted) {
        const cue = visible.split(/\(/, 1)[0];
        addVisible(cue.length, "Character cues");
      }
    } else {
      addVisible(source.text.length, groupFor(type));
    }
    for (const note of notes) {
      const { body, bodyOffset: offset } = note;
      if (!note.structured) {
        addMatches(body, offset, "Notes & tags");
        continue;
      }
      const tag = parseBreakdownNote(body);
      const colon = body.indexOf(":");
      if (tag?.key === "cast") {
        const values = body.slice(colon + 1);
        for (const item of values.matchAll(/[^,]+/g))
          addMatches(item[0], offset + colon + 1 + item.index, "Notes & tags", true);
      } else if (tag || /^marker\b/i.test(body)) {
        if (colon >= 0) addMatches(body.slice(colon + 1), offset + colon + 1, "Notes & tags");
      } else if (
        !/^(?:color\b|storyline\b|#[\da-f]{6}$|blue$|brown$|cyan$|green$|magenta$|none$|orange$|pink$|purple$|red$|yellow$)/i.test(
          body.trim(),
        )
      ) {
        addMatches(body, offset, "Notes & tags");
      }
    }
  }
  return segments;
}

function buildOccurrences(segments: MatchSegment[], matches: SegmentMatch[]): CharacterOccurrence[] {
  return matches
    .map((match) => {
      const segment = segments[match.segment];
      return {
        ...segment.context,
        from: segment.offset + match.from,
        to: segment.offset + match.to,
        text: segment.text.slice(match.from, match.to),
      };
    })
    .sort((a, b) => a.from - b.from);
}

export function findCharacterOccurrences(index: RenameIndex, name: string): CharacterOccurrence[] {
  if (!name.trim()) return [];
  const segments = characterSegments(index, name);
  const pattern = name.trim().split(/\s+/).map(escapeRegExp).join("\\s+");
  const matcher = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${pattern}(?![\\p{L}\\p{M}\\p{N}])`, "giu");
  return buildOccurrences(
    segments,
    segments.flatMap(({ text }, segment) =>
      [...text.matchAll(matcher)].map((match) => ({ segment, from: match.index, to: match.index + match[0].length })),
    ),
  );
}

export async function findCharacterOccurrencesAsync(index: RenameIndex, name: string): Promise<CharacterOccurrence[]> {
  if (!name.trim()) return [];
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    const segments = characterSegments(index, name);
    const matches = await invoke<SegmentMatch[]>("find_character_rename_matches", {
      name,
      segments: segments.map((segment) => segment.text),
    });
    return buildOccurrences(segments, matches);
  }
  return findCharacterOccurrences(index, name);
}

export function characterReplacement(occurrence: CharacterOccurrence, newName: string): string {
  const name = newName.trim().replace(/\s+/g, " ");
  const original = occurrence.text;
  if (occurrence.group === "Character cues") {
    const uppercase = name.toUpperCase();
    const needsForcedCue = !/[A-Z]/.test(uppercase) || /^\.|^(?:INT|EXT|I\/?E|E\/I)\b/i.test(uppercase);
    return needsForcedCue && !stripFormatting(occurrence.lineText).startsWith("@") ? `@${uppercase}` : uppercase;
  }
  if (occurrence.group === "Scene headings") return name.toUpperCase();
  if (original === original.toUpperCase() && original !== original.toLowerCase()) return name.toUpperCase();
  if (original === original.toLowerCase() && original !== original.toUpperCase()) return name.toLowerCase();
  if (
    original
      .split(/\s+/)
      .every((word) => word[0] === word[0].toUpperCase() && word.slice(1) === word.slice(1).toLowerCase())
  ) {
    const base = name === name.toUpperCase() || name === name.toLowerCase() ? name.toLowerCase() : name;
    return base.replace(/(^|[\s-])(\p{L})/gu, (_, prefix: string, initial: string) => prefix + initial.toUpperCase());
  }
  return name;
}

export function characterCueAtPosition(state: EditorState, position: number): string | null {
  if (position < 0 || position > state.doc.length) return null;
  const line = state.doc.lineAt(position);
  const types = state.field(lineTypesField, false) ?? classifyLines(state.doc);
  if (!isCue(types[line.number - 1])) return null;
  return normalizeCharacterSpeaker(line.text) || null;
}

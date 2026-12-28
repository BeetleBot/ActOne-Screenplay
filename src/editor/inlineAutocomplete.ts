import { parseSceneHeading, SUPPORTED_COLORS } from "../parser/FountainParser";
import { productionCategories } from "../parser/breakdownNotes";
import { StateField, EditorState } from "@codemirror/state";
import { Decoration } from "@codemirror/view";
import { EditorView, WidgetType, keymap } from "@codemirror/view";
import { CompletionContext, CompletionResult, acceptCompletion, completionStatus, startCompletion } from "@codemirror/autocomplete";
import { lineTypesField, LINE_CHARACTER, LINE_DUAL_CHARACTER, LINE_HEADING, LINE_ACTION } from "./fountainSyntax";

class GhostTextWidget extends WidgetType {
  constructor(readonly text: string, readonly hint?: string) { super(); }
  eq(other: GhostTextWidget) { return other.text === this.text && other.hint === this.hint; }
  toDOM() {
    const wrapper = document.createElement("span");
    const ghostSpan = document.createElement("span");
    ghostSpan.className = "cm-ghost-text";
    ghostSpan.textContent = this.text;
    wrapper.appendChild(ghostSpan);
    if (this.hint) {
      const hintSpan = document.createElement("span");
      hintSpan.className = "cm-ghost-hint";
      const iconSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      iconSvg.setAttribute("width", "12");
      iconSvg.setAttribute("height", "12");
      iconSvg.setAttribute("viewBox", "0 0 12 12");
      iconSvg.style.verticalAlign = "middle";
      iconSvg.style.marginRight = "2px";
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M2 2v8M2 6h7l-3-3M9 6l-3 3");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "1.2");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      iconSvg.appendChild(path);
      hintSpan.appendChild(iconSvg);
      hintSpan.appendChild(document.createTextNode(this.hint));
      wrapper.appendChild(hintSpan);
    }
    return wrapper;
  }
  ignoreEvent() { return true; }
}

interface SuggestionData {
  ghostText: string;
  pos: number;
  type: "character" | "location" | "name" | "time" | "extension" | "marker";
  from?: number;
  to?: number;
  acceptText: string;
}

const CHARACTER_EXTENSIONS = [
  "(V.O.)",
  "(O.S.)",
  "(O.C.)",
  "(PRE-LAP)",
  "(FILTERED)",
  "(ON CALL)",
  "(PHONE CALL)",
  "(PHONE)",
  "(ON PHONE)",
  "(OVER PHONE)",
  "(CELL)",
  "(ON CELL)",
  "(RADIO)",
  "(ON RADIO)",
  "(OVER RADIO)",
  "(INTERCOM)",
  "(SPEAKER)",
  "(ON SPEAKER)",
  "(PA)",
  "(MEGAPHONE)",
  "(DISTORTED)",
  "(ECHO)",
  "(ROBOTIC)",
  "(DIGITAL)",
  "(ON TV)",
  "(TV)",
  "(NARRATOR)",
  "(WHISPER)",
  "(SINGING)",
];

function characterExtensions(state: EditorState, types: number[]) {
  const extensions = new Set(CHARACTER_EXTENSIONS);
  for (let i = 0; i < types.length; i++) {
    if (types[i] !== LINE_CHARACTER && types[i] !== LINE_DUAL_CHARACTER) continue;
    for (const match of state.doc.line(i + 1).text.matchAll(/\(([^()]+)\)/g)) {
      const name = match[1].trim().toUpperCase();
      if (name) extensions.add("(" + name + ")");
    }
  }
  return [...extensions];
}

function extractCharacters(state: EditorState, types: number[], excludeLine?: number): Set<string> {
  const chars = new Set<string>();
  for (let i = 1; i <= state.doc.lines; i++) {
    if (i === excludeLine) continue;
    if (types[i - 1] === LINE_CHARACTER || types[i - 1] === LINE_DUAL_CHARACTER) {
      const lineText = state.doc.line(i).text;
      const name = lineText.trim().replace(/^@/, "").replace(/\s*\^$/, "").replace(/\s*\(.*\)$/, "").trim();
      if (name.length > 1) chars.add(name.toUpperCase());
    }
  }
  return chars;
}

/**
 * Returns character conversation context for the current scene up to line `currentLine`:
 * - `alternatingSpeaker`: The speaker before the most recent speaker in this scene (if they are alternating), or null.
 * - `recentSpeakers`: All speakers in this scene in reverse-chronological order (most recent first).
 */
export function getSceneSpeakerContext(state: EditorState, types: number[], currentLine: number): {
  alternatingSpeaker: string | null;
  recentSpeakers: string[];
} {
  const recentSpeakers: string[] = [];
  const speakerSequence: string[] = [];

  for (let i = currentLine - 1; i >= 1; i--) {
    const t = types[i - 1];
    // Stop at scene boundary
    if (t === LINE_HEADING) break;

    if (t === LINE_CHARACTER || t === LINE_DUAL_CHARACTER) {
      const text = state.doc.line(i).text.trim();
      const name = text.replace(/^@/, "").replace(/\s*\^$/, "").replace(/\s*\(.*\)$/, "").trim().toUpperCase();
      if (name.length > 1) {
        speakerSequence.push(name);
        if (!recentSpeakers.includes(name)) {
          recentSpeakers.push(name);
        }
      }
    }
  }

  // speakerSequence[0] is the most recent speaker (C1).
  // speakerSequence[1] (or first different speaker) is the dialogue partner (C2).
  // In A -> B dialogue, the natural next speaker is A.
  let alternatingSpeaker: string | null = null;
  if (speakerSequence.length >= 2) {
    const lastSpeaker = speakerSequence[0];
    const prevSpeaker = speakerSequence.find(s => s !== lastSpeaker);
    if (prevSpeaker) {
      alternatingSpeaker = prevSpeaker;
    }
  }

  return { alternatingSpeaker, recentSpeakers };
}

/**
 * Sorts/prioritizes character candidates:
 * 1. Alternating speaker (if matching prefix)
 * 2. Recent speakers in current scene (in recency order)
 * 3. All other characters in script (alphabetical)
 */
export function prioritizeCharacters(
  candidates: string[],
  alternatingSpeaker: string | null,
  recentSpeakers: string[]
): string[] {
  const result: string[] = [];
  const remaining = new Set(candidates);

  // 1. Alternating speaker first
  if (alternatingSpeaker && remaining.has(alternatingSpeaker)) {
    result.push(alternatingSpeaker);
    remaining.delete(alternatingSpeaker);
  }

  // 2. Recent scene speakers
  for (const s of recentSpeakers) {
    if (remaining.has(s)) {
      result.push(s);
      remaining.delete(s);
    }
  }

  // 3. Remaining characters sorted alphabetically
  const otherSorted = Array.from(remaining).sort();
  result.push(...otherSorted);

  return result;
}

interface HeadingEntry {
  line: number;
  location: string | null;
  timeOfDay: string | null;
}

function extractLocations(state: EditorState, types: number[]): HeadingEntry[] {
  const headings: HeadingEntry[] = [];
  for (let i = 1; i <= state.doc.lines; i++) {
    if (types[i - 1] !== LINE_HEADING) continue;
    const { location, timeOfDay } = parseSceneHeading(state.doc.line(i).text);
    headings.push({ line: i, location, timeOfDay });
  }
  return headings;
}

function headingChoices(state: EditorState, line: number, input: string) {
  const headings = state.field(cachedLocationsField, false) ?? [];
  const separator = /\s+-\s+(?!.*\s+-\s+)/.exec(input);
  const times = new Set<string>();
  const locations = new Set<string>();
  // Prefer the nearest preceding scene, then offer locations introduced later.
  for (let i = headings.length - 1; i >= 0; i--) {
    const entry = headings[i];
    if (entry.line < line && entry.location) locations.add(entry.location);
  }
  for (const entry of headings) {
    if (entry.line === line) continue;
    if (entry.timeOfDay) times.add(entry.timeOfDay);
    if (entry.line > line && entry.location) locations.add(entry.location);
  }
  const full = input.replace(/^\s*\.?/, "").replace(/^(INT\/EXT|EXT\/INT|INT|EXT|I\/E|E\/I)\b\.?\s*/i, "").toUpperCase();
  const matches = [...locations].filter(l => full && l.startsWith(full) && l !== full);
  const choices = matches.map(label => ({
    label, type: "location" as const, suffix: label.slice(full.length),
  }));
  if (!separator) return choices;
  const prefix = input.slice(separator.index + separator[0].length).toUpperCase();
  for (const time of ["DAY", "NIGHT", "CONTINUOUS", "LATER", "SAME TIME", "MOMENTS LATER", "DAWN", "DUSK"]) times.add(time);
  const timeChoices = [...times].filter(t => t.startsWith(prefix) && t !== prefix)
    .map(label => ({ label, type: "time" as const, suffix: label.slice(prefix.length) }));
  return [...choices, ...timeChoices];
}

export const cachedCharactersField = StateField.define<Set<string>>({
  create(state) {
    const types = state.field(lineTypesField, false);
    return types ? extractCharacters(state, types) : new Set();
  },
  update(value, tr) {
    if (!tr.docChanged) return value;
    const types = tr.state.field(lineTypesField, false);
    if (!types) return value;

    let characterLineChanged = false;
    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      if (characterLineChanged) return;
      const startLine = tr.state.doc.lineAt(fromB).number;
      const endLine = tr.state.doc.lineAt(Math.min(toB, tr.state.doc.length)).number;
      for (let l = startLine; l <= endLine; l++) {
        if (types[l - 1] === LINE_CHARACTER || types[l - 1] === LINE_DUAL_CHARACTER) {
          characterLineChanged = true;
          break;
        }
      }
    });

    if (!characterLineChanged && value.size > 0) return value;
    return extractCharacters(tr.state, types);
  },
});

export const cachedLocationsField = StateField.define<HeadingEntry[]>({
  create(state) {
    return extractLocations(state, state.field(lineTypesField));
  },
  update(value, tr) {
    if (!tr.docChanged) return value;
    const types = tr.state.field(lineTypesField);
    let changed = tr.state.doc.lines !== tr.startState.doc.lines;
    tr.changes.iterChangedRanges((from, _end, start, end) => {
      const first = tr.state.doc.lineAt(start).number;
      const last = tr.state.doc.lineAt(end).number;
      changed ||= types.slice(first - 1, last).includes(LINE_HEADING) ||
        tr.startState.field(lineTypesField)[tr.startState.doc.lineAt(from).number - 1] === LINE_HEADING;
    });
    return changed ? extractLocations(tr.state, types) : value;
  },
});

interface MarkerOption {
  label: string;
  insert: string;
}

const markerColors = SUPPORTED_COLORS.map(label => ({ label, insert: `${label}: ` }));
const sceneTags = [
  ...SUPPORTED_COLORS.map(label => ({ label, insert: `${label}]]` })),
  { label: "storyline", insert: "storyline " },
];
const productionTags = ["cast", ...Array.from(productionCategories.values(), label => label.toLowerCase())];
const bodyTags = [
  { label: "marker", insert: "marker " },
  ...productionTags.map(label => ({ label, insert: `${label}: ` })),
];

function markerCompletion(state: EditorState, pos: number) {
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  const opener = before.lastIndexOf("[[");
  if (opener < 0 || before.lastIndexOf("]]") > opener) return null;

  let from = line.from + opener + 2;
  let prefix = before.slice(opener + 2);
  const types = state.field(lineTypesField, false);
  if (!types) return null;
  let candidates: MarkerOption[] = types[line.number - 1] === LINE_HEADING ? sceneTags : bodyTags;
  const colorPrefix = candidates === bodyTags ? /^marker[ \t]+/i.exec(prefix) : null;
  if (colorPrefix) {
    from += colorPrefix[0].length;
    prefix = prefix.slice(colorPrefix[0].length);
    candidates = markerColors;
  }

  const normalized = prefix.toLowerCase();
  const options = candidates.filter(option => option.label.startsWith(normalized));
  const hasClosingBrackets = line.text.startsWith("]]", pos - line.from);
  return { from, prefix, options, hasClosingBrackets };
}

function applyMarker(view: EditorView, from: number, to: number, insert: string): boolean {
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
  return true;
}

function actionNames(state: EditorState, pos: number, types: number[]) {
  const line = state.doc.lineAt(pos);
  if (pos !== line.to || types[line.number - 1] !== LINE_ACTION) return [];
  const word = line.text.match(/(?:^|[^\p{L}\p{N}_@])([\p{Lu}][\p{L}'’-]{2,})$/u)?.[1];
  if (!word || !/\p{Ll}/u.test(word)) return [];
  const prefix = word.toUpperCase();
  const names = [...state.field(cachedCharactersField, false) ?? []]
    .filter(name => name.startsWith(prefix) && name.length > prefix.length);
  if (!names.length) return [];
  const { recentSpeakers } = getSceneSpeakerContext(state, types, line.number);
  return prioritizeCharacters(names, null, recentSpeakers).map(name => {
    const suffix = name.slice(prefix.length).toLowerCase().replace(/[ '-]\p{L}/gu, part => part.toUpperCase());
    return { label: word + suffix, apply: suffix };
  });
}

function computeSuggestion(state: EditorState): SuggestionData | null {
  const { head } = state.selection.main;
  if (!state.selection.main.empty) return null;

  const marker = markerCompletion(state, head);
  if (marker) {
    const first = marker.options[0];
    if (!first) return null;
    const close = marker.hasClosingBrackets && first.insert.endsWith("]]");
    const suffix = first.insert.slice(marker.prefix.length, close ? -2 : undefined);
    return {
      ghostText: suffix, pos: head, type: "marker", acceptText: first.insert,
      from: marker.from, to: close ? head + 2 : head,
    };
  }

  const line = state.doc.lineAt(head);
  if (head !== line.to) return null;

  const text = line.text;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const types = state.field(lineTypesField, false);
  if (!types) return null;
  const type = types[line.number - 1];

  if (type === LINE_CHARACTER || type === LINE_DUAL_CHARACTER) {
    const parenIndex = trimmed.lastIndexOf("(");
    if (parenIndex >= 0) {
      const afterParen = trimmed.substring(parenIndex + 1);
      if (!afterParen.includes(")")) {
        const typed = afterParen.toUpperCase();
        let best: string | null = null;
        for (const ext of characterExtensions(state, types)) {
          const inner = ext.slice(1, -1);
          if (inner.startsWith(typed) && inner.length > typed.length) {
            best = ext;
            break;
          }
        }
        if (best) {
          const ghostText = best.slice(1 + typed.length);
          return { ghostText, pos: head, type: "extension", acceptText: best };
        }
        return null;
      }
    }

    const prefix = trimmed.startsWith("@") ? trimmed.substring(1).trimStart() : trimmed;
    const upperPrefix = prefix.toUpperCase();
    const chars = state.field(cachedCharactersField, false) || new Set<string>();

    const matching = [...chars].filter(c => c.startsWith(upperPrefix));
    if (matching.length === 0) return null;

    const { alternatingSpeaker, recentSpeakers } = getSceneSpeakerContext(state, types, line.number);
    const prioritized = prioritizeCharacters(matching, alternatingSpeaker, recentSpeakers);

    // Pick top suggestion:
    // If prefix is empty (e.g. just `@`), suggest the prioritized character (e.g. alternating speaker).
    // If prefix is not empty, only suggest candidates longer than prefix.
    const candidate = prefix === "" 
      ? prioritized[0]
      : prioritized.find(c => c.length > upperPrefix.length);

    if (candidate) {
      const suffix = candidate.substring(upperPrefix.length);
      return { ghostText: suffix, pos: head, type: "character", acceptText: candidate };
    }
    return null;
  }

  if (type === LINE_HEADING) {
    const first = headingChoices(state, line.number, text)[0];
    if (!first) return null;
    const { type, suffix } = first;
    return { ghostText: suffix, pos: head, type, acceptText: suffix };
  }

  if (type === LINE_ACTION) {
    const name = actionNames(state, head, types)[0];
    if (name) return { ghostText: name.apply, pos: head, type: "name", acceptText: name.apply };
    const hasForceMarker = trimmed.startsWith("@");
    const prefix = hasForceMarker ? trimmed.substring(1).trimStart() : trimmed;
    if (!hasForceMarker && (!/^[A-Z][A-Z\s.'-]*$/.test(prefix) || prefix.length < 2)) return null;
    const upperPrefix = prefix.toUpperCase();
    const chars = state.field(cachedCharactersField, false) || new Set<string>();

    const matching = [...chars].filter(c => c.startsWith(upperPrefix));
    if (matching.length === 0) return null;

    const { alternatingSpeaker, recentSpeakers } = getSceneSpeakerContext(state, types, line.number);
    const prioritized = prioritizeCharacters(matching, alternatingSpeaker, recentSpeakers);

    const candidate = prefix === "" 
      ? prioritized[0]
      : prioritized.find(c => c.length > upperPrefix.length);

    if (candidate) {
      const suffix = candidate.substring(upperPrefix.length);
      return { ghostText: suffix, pos: head, type: "character", acceptText: candidate };
    }
    return null;
  }

  return null;
}

export function testComputeSuggestion(state: EditorState): SuggestionData | null {
  return computeSuggestion(state);
}

function acceptSuggestion(view: EditorView, sug: SuggestionData): boolean {
  if (!sug) return false;
  if (sug.type === "marker" && sug.from !== undefined && sug.to !== undefined) {
    return applyMarker(view, sug.from, sug.to, sug.acceptText);
  }
  const line = view.state.doc.lineAt(sug.pos);

  if (sug.type === "character") {
    const lineStart = line.from;
    const originalLine = view.state.doc.lineAt(sug.pos).text;
    const startsWithAt = originalLine.trim().startsWith("@");
    const insert = startsWithAt ? "@" + sug.acceptText : sug.acceptText;
    view.dispatch({
      changes: { from: lineStart, to: line.to, insert },
      selection: { anchor: lineStart + insert.length },
    });
    return true;
  }

  if (sug.type === "name" || sug.type === "location" || sug.type === "time") {
    const insert = sug.acceptText + (sug.type === "location" ? " - " : "");
    view.dispatch({
      changes: { from: sug.pos, to: sug.pos, insert },
      selection: { anchor: sug.pos + insert.length },
    });
    return true;
  }

  if (sug.type === "extension") {
    const lineText = line.text;
    const parenIndex = lineText.lastIndexOf("(");
    if (parenIndex >= 0) {
      view.dispatch({
        changes: { from: line.from + parenIndex, to: line.to, insert: sug.acceptText },
        selection: { anchor: line.from + parenIndex + sug.acceptText.length },
      });
      return true;
    }
    return false;
  }

  return false;
}

export function fountainCompletionSource(context: CompletionContext): CompletionResult | null {
  const { state, pos } = context;
  const marker = markerCompletion(state, pos);
  if (marker) {
    if (!marker.options.length) return null;
    return {
      from: marker.from,
      filter: false,
      options: marker.options.map(({ label, insert }) => ({
        label,
        apply: (view, _completion, from, to) => {
          const close = insert.endsWith("]]") && view.state.sliceDoc(to, to + 2) === "]]";
          applyMarker(view, from, close ? to + 2 : to, insert);
        },
      })),
    };
  }
  if (!context.explicit) return null;
  const line = state.doc.lineAt(pos);
  const trimmed = line.text.trim();
  if (!trimmed) return null;

  const types = state.field(lineTypesField, false);
  if (!types) return null;
  const type = types[line.number - 1];

  if (type === LINE_CHARACTER || type === LINE_DUAL_CHARACTER) {
    const parenIndex = trimmed.lastIndexOf("(");
    if (parenIndex >= 0) {
      const afterParen = trimmed.substring(parenIndex + 1);
      if (!afterParen.includes(")")) {
        const typed = afterParen.toUpperCase();
        const options = characterExtensions(state, types)
          .filter(ext => ext.slice(1, -1).startsWith(typed))
          .map(ext => ({
            label: ext,
            apply: (view: EditorView) => {
              const l = view.state.doc.lineAt(view.state.selection.main.head);
              const pi = l.text.lastIndexOf("(");
              if (pi >= 0) {
                view.dispatch({
                  changes: { from: l.from + pi, to: l.to, insert: ext },
                  selection: { anchor: l.from + pi + ext.length },
                });
              }
            },
          }));
        return options.length > 0 ? { from: pos, options } : null;
      }
    }

    const prefix = trimmed.startsWith("@") ? trimmed.substring(1).trimStart() : trimmed;
    const upperPrefix = prefix.toUpperCase();
    const chars = state.field(cachedCharactersField, false) || new Set<string>();

    const matching = [...chars].filter(c => c.startsWith(upperPrefix));
    if (matching.length === 0) return null;

    const { alternatingSpeaker, recentSpeakers } = getSceneSpeakerContext(state, types, line.number);
    const prioritized = prioritizeCharacters(matching, alternatingSpeaker, recentSpeakers);

    const options = prioritized.map(c => ({
      label: c,
      apply: (view: EditorView) => {
        const l = view.state.doc.lineAt(view.state.selection.main.head);
        const startsWithAt = l.text.trim().startsWith("@");
        const insert = startsWithAt ? "@" + c : c;
        view.dispatch({
          changes: { from: l.from, to: l.to, insert },
          selection: { anchor: l.from + insert.length },
        });
      },
    }));
    return options.length > 0 ? { from: pos, options } : null;
  }

  if (type === LINE_HEADING) {
    const options = headingChoices(state, line.number, line.text).map(({ label, suffix, type }) => ({
      label,
      apply: suffix + (type === "location" ? " - " : ""),
    }));
    return options.length ? { from: pos, options, filter: false } : null;
  }

  if (type === LINE_ACTION) {
    const names = actionNames(state, pos, types);
    if (names.length) return { from: pos, options: names, filter: false };
    const hasForceMarker = trimmed.startsWith("@");
    const prefix = hasForceMarker ? trimmed.substring(1).trimStart() : trimmed;
    if (!hasForceMarker && (!/^[A-Z][A-Z\s.'-]*$/.test(prefix) || prefix.length < 2)) return null;
    const upperPrefix = prefix.toUpperCase();
    const chars = state.field(cachedCharactersField, false) || new Set<string>();

    const matching = [...chars].filter(c => c.startsWith(upperPrefix));
    if (matching.length === 0) return null;

    const { alternatingSpeaker, recentSpeakers } = getSceneSpeakerContext(state, types, line.number);
    const prioritized = prioritizeCharacters(matching, alternatingSpeaker, recentSpeakers);

    const options = prioritized.map(c => ({
      label: c,
      apply: (view: EditorView) => {
        const l = view.state.doc.lineAt(view.state.selection.main.head);
        const startsWithAt = l.text.trim().startsWith("@");
        const insert = startsWithAt ? "@" + c : c;
        view.dispatch({
          changes: { from: l.from, to: l.to, insert },
          selection: { anchor: l.from + insert.length },
        });
      },
    }));
    return options.length > 0 ? { from: pos, options } : null;
  }

  return null;
}

export const ghostSuggestionField = StateField.define<SuggestionData | null>({
  create() { return null; },
  update(value, tr) {
    if (tr.selection || tr.docChanged) {
      return computeSuggestion(tr.state);
    }
    return value;
  },
  provide: (f) => {
    const getDeco = (val: SuggestionData | null) => {
      if (!val) return Decoration.none;
      return Decoration.set([
        Decoration.widget({
          widget: new GhostTextWidget(val.ghostText, val.type === "marker" ? "Tab to accept · ↓ for list" : "Tab to accept"),
          side: 1,
        }).range(val.pos),
      ]);
    };
    return EditorView.decorations.from(f, getDeco);
  },
});

export function ghostSuggestionKeymap() {
  return keymap.of([
    {
      key: "Tab",
      run: (view) => {
        if (completionStatus(view.state) === "active") return acceptCompletion(view);
        const sug = view.state.field(ghostSuggestionField);
        return sug ? acceptSuggestion(view, sug) : false;
      },
    },
    {
      key: "ArrowDown",
      run: (view) => {
        if (completionStatus(view.state)) return false;
        const sug = view.state.field(ghostSuggestionField);
        if (sug) {
          return startCompletion(view);
        }
        return false;
      },
    },
  ]);
}

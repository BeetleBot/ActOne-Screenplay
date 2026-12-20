import { EditorSelection, EditorState, StateEffect, StateField, Transaction, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { stripFormatting } from "../parser";
import { stripBreakdownNotes } from "../parser/breakdownNotes";
import {
  classifyLineAt,
  LINE_ACTION,
  LINE_CHARACTER,
  LINE_DUAL_CHARACTER,
  LINE_EMPTY,
  LINE_HEADING,
  LINE_SHOT,
  LINE_TRANSITION,
} from "./fountainSyntax";

interface PendingLine {
  position: number;
  kind: "transition" | "composition";
}
interface UppercaseChange {
  from: number;
  to: number;
  insert: string;
}
interface ProtectedRange {
  from: number;
  to: number;
}

const conventionalTransition =
  /^(?:CUT|MATCH CUT|JUMP CUT|SMASH CUT|HARD CUT|DISSOLVE|CROSS DISSOLVE|FADE|WIPE|IRIS|PAN|TILT|QUICK CUT|SLOW DISSOLVE)\s+TO:$/i;
const completedForcedTransition = /^(?:FADE OUT\.|FADE IN:|CUT TO BLACK\.)$/i;
// Don't capitalize a partially typed ordinary word such as "into" or "extra".
const completeHeadingPrefix = /^(?:INT(?:\.?\/EXT)?|EXT(?:\.?\/INT)?|I\.?\/?E|E\.?\/?I)(?=[.\s/])/i;
const titlePageKey = /^(?:title|credit|authors?|source|contact|draft date|date|notes|copyright)\s*:/i;

const setPendingLines = StateEffect.define<PendingLine[]>();
const pendingLines = StateField.define<PendingLine[]>({
  create: () => [],
  update(previous, transaction) {
    for (const effect of transaction.effects) if (effect.is(setPendingLines)) return effect.value;
    if (transaction.isUserEvent("undo") || transaction.isUserEvent("redo")) return [];
    if (!transaction.docChanged) return previous;
    return previous.map((line) => ({ ...line, position: transaction.changes.mapPos(line.position, 1) }));
  },
});

function isTitlePageLine(doc: Text, number: number): boolean {
  const first = doc.line(1).text.trim();
  if (!first || !first.includes(":")) return false;
  // Explicit Fountain elements and conventional transitions can start the script.
  if (
    !titlePageKey.test(first) &&
    (/^[.@!>#~=]/.test(first) || completeHeadingPrefix.test(first) || conventionalTransition.test(first))
  )
    return false;
  for (let line = 2; line <= number; line++) if (!doc.line(line).text.trim()) return false;
  return true;
}

function protectedRanges(doc: Text, line: ReturnType<Text["line"]>): ProtectedRange[] {
  const ranges: ProtectedRange[] = [];
  let start = 0;
  // A multiline note or boneyard may have started above the edited line.
  if (line.from > 0) {
    const prefix = doc.sliceString(0, line.from);
    if (prefix.lastIndexOf("[[") > prefix.lastIndexOf("]]") || prefix.lastIndexOf("/*") > prefix.lastIndexOf("*/")) {
      for (const annotation of prefix.matchAll(/\[\[[\s\S]*?(?:\]\]|$)|\/\*[\s\S]*?(?:\*\/|$)/g)) {
        const close = annotation[0].startsWith("[[") ? "]]" : "*/";
        if (!annotation[0].endsWith(close)) {
          const end = line.text.indexOf(close);
          start = end < 0 ? line.length : end + close.length;
          ranges.push({ from: 0, to: start });
        }
      }
    }
  }
  for (const annotation of line.text.slice(start).matchAll(/\[\[[^\n]*?(?:\]\]|$)|\/\*[^\n]*?(?:\*\/|$)/g)) {
    const from = start + annotation.index;
    ranges.push({ from, to: from + annotation[0].length });
  }
  return ranges;
}

function normalizedLine(
  doc: Text,
  number: number,
  active: boolean,
  composing: boolean,
): { changes: UppercaseChange[]; pending?: PendingLine } {
  const line = doc.line(number);
  const noChanges = { changes: [] };
  if (line.text === line.text.toUpperCase()) return noChanges;
  const rawClean = stripFormatting(line.text) || line.text.trim();
  if (!/^[.@!>]/.test(rawClean) && !completeHeadingPrefix.test(rawClean) && !conventionalTransition.test(rawClean))
    return noChanges;
  const previous = number === 1 || !stripBreakdownNotes(doc.line(number - 1).text).trim() ? LINE_EMPTY : LINE_ACTION;
  const type = classifyLineAt(doc, number, previous);
  const candidate =
    type === LINE_HEADING ||
    type === LINE_CHARACTER ||
    type === LINE_DUAL_CHARACTER ||
    type === LINE_SHOT ||
    type === LINE_TRANSITION ||
    (previous === LINE_EMPTY && conventionalTransition.test(rawClean));
  if (!candidate || isTitlePageLine(doc, number)) return noChanges;

  const protectedParts = protectedRanges(doc, line);
  let visible = line.text;
  for (const range of protectedParts)
    visible = visible.slice(0, range.from) + " ".repeat(range.to - range.from) + visible.slice(range.to);
  const clean = stripFormatting(visible);
  if (!clean || (type === LINE_HEADING && !clean.startsWith(".") && !completeHeadingPrefix.test(clean)))
    return noChanges;
  if ((type === LINE_CHARACTER || type === LINE_DUAL_CHARACTER) && !clean.startsWith("@")) return noChanges;
  if (type === LINE_TRANSITION && !clean.startsWith(">") && !conventionalTransition.test(clean)) return noChanges;
  if (type === LINE_SHOT && !clean.startsWith("!!")) return noChanges;
  if (composing) return { changes: [], pending: { position: line.from, kind: "composition" } };
  // A single > also starts centered text. Keep its original casing until the
  // writer finishes the line, so adding the closing < preserves mixed case.
  if (
    type === LINE_TRANSITION &&
    clean.startsWith(">") &&
    active &&
    !conventionalTransition.test(clean.slice(1).trim()) &&
    !completedForcedTransition.test(clean.slice(1).trim())
  ) {
    return { changes: [], pending: { position: line.from, kind: "transition" } };
  }
  if (type === LINE_HEADING) {
    for (const sceneNumber of visible.matchAll(/#[^#\s]*(?:#|(?=\s|$))/g)) {
      protectedParts.push({ from: sceneNumber.index, to: sceneNumber.index + sceneNumber[0].length });
    }
  }
  protectedParts.sort((a, b) => a.from - b.from);
  const changes: UppercaseChange[] = [];
  let offset = 0;
  let rangeIndex = 0;
  for (const character of line.text) {
    while (rangeIndex < protectedParts.length && offset >= protectedParts[rangeIndex].to) rangeIndex++;
    const protectedCharacter = rangeIndex < protectedParts.length && offset >= protectedParts[rangeIndex].from;
    const uppercase = character.toUpperCase();
    if (!protectedCharacter && uppercase !== character)
      changes.push({ from: line.from + offset, to: line.from + offset + character.length, insert: uppercase });
    offset += character.length;
  }
  return { changes };
}

function mapPosition(position: number, changes: UppercaseChange[]): number {
  let delta = 0;
  for (const change of changes) {
    if (position <= change.from) break;
    if (position < change.to) return change.from + delta + Math.min(position - change.from, change.insert.length);
    delta += change.insert.length - (change.to - change.from);
  }
  return position + delta;
}

const uppercaseFilter = EditorState.transactionFilter.of((transaction) => {
  if (transaction.startState.readOnly || transaction.isUserEvent("undo") || transaction.isUserEvent("redo"))
    return transaction;
  const composing = transaction.isUserEvent("input.type.compose");
  const input =
    transaction.isUserEvent("input.type") ||
    transaction.isUserEvent("input.paste") ||
    transaction.isUserEvent("input.complete") ||
    transaction.isUserEvent("input.format") ||
    transaction.isUserEvent("delete") ||
    transaction.annotation(Transaction.userEvent) === "input";
  const commit = transaction.isUserEvent("input.commit-uppercase");
  const previousPending = transaction.startState.field(pendingLines);
  if ((!input && !commit && !previousPending.length) || (transaction.docChanged && !input)) return transaction;
  const doc = transaction.newDoc;
  const active = new Set(transaction.newSelection.ranges.map((range) => doc.lineAt(range.head).number));
  const edited = new Set<number>();
  if (input)
    transaction.changes.iterChangedRanges((_fromA, _toA, from, to) => {
      const first = doc.lineAt(from).number;
      const lastLine = doc.lineAt(to);
      const last = to > from && lastLine.from === to ? lastLine.number - 1 : lastLine.number;
      for (let number = first; number <= last; number++) edited.add(number);
    });
  const remaining: PendingLine[] = [];
  for (const pending of previousPending) {
    const position = transaction.changes.mapPos(pending.position, 1);
    const number = doc.lineAt(position).number;
    if (edited.has(number)) continue;
    if (pending.kind === "composition" ? commit || (input && !composing) || !active.has(number) : !active.has(number))
      edited.add(number);
    else remaining.push({ ...pending, position: doc.line(number).from });
  }
  if (!edited.size) return transaction;
  const changes: UppercaseChange[] = [];
  for (const number of [...edited].sort((a, b) => a - b)) {
    const result = normalizedLine(doc, number, active.has(number), composing);
    changes.push(...result.changes);
    if (result.pending) remaining.push(result.pending);
  }
  if (!changes.length && !remaining.length && !previousPending.length) return transaction;
  const selection = changes.length
    ? EditorSelection.create(
        transaction.newSelection.ranges.map((range) =>
          EditorSelection.range(
            mapPosition(range.anchor, changes),
            mapPosition(range.head, changes),
            range.goalColumn,
            range.bidiLevel ?? undefined,
            range.assoc,
          ),
        ),
        transaction.newSelection.mainIndex,
      )
    : undefined;
  return [
    transaction,
    {
      sequential: true,
      changes,
      selection,
      effects: setPendingLines.of(
        remaining.map((line) => ({ ...line, position: mapPosition(line.position, changes) })),
      ),
    },
  ];
});

export const autoUppercaseExtension = [
  pendingLines,
  uppercaseFilter,
  EditorView.domEventObservers({
    compositionend(_event, view) {
      // Let the browser finish committing the IME text before modifying it.
      setTimeout(() => {
        if (
          view.dom.isConnected &&
          !view.composing &&
          view.state.field(pendingLines, false)?.some((line) => line.kind === "composition")
        ) {
          view.dispatch({ userEvent: "input.commit-uppercase" });
        }
      }, 60);
    },
  }),
];

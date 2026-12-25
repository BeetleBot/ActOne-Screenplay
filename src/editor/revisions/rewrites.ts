import DiffMatchPatch from "diff-match-patch";
import type { Text } from "@codemirror/state";
import type { RevisionRange, ScriptRevisions } from "../../utils/bundleMetadata";
import { mapEdit, normalizeMarks, type RevisionEdit } from "./mapping";
import { activationTimestamp } from "../../utils/bundleMetadata";

export function applyRevisionEdits(record: ScriptRevisions, edits: RevisionEdit[], generation?: number) {
  if (!edits.length) return record;
  let result = record;
  for (let i = edits.length - 1; i >= 0; --i) {
    result = { ...result, ...mapEdit(result, edits[i], generation) };
  }
  if (generation && !record.dates?.[generation] &&
      (result.ranges.some(m => m.generation === generation) || result.anchors.some(a => a.generation === generation))) {
    result.dates = { ...record.dates, [generation]: activationTimestamp().slice(0, 10) };
  }
  return result;
}

/** Background tasks can finish after the writer switches to another screenplay. */
export function rewriteRecord(record: ScriptRevisions, before: string, after: string) {
  if (before === after) return record;
  return applyRevisionEdits(record, rewriteEdits(before, after), record.tracking ? record.activeGeneration : undefined);
}

/** Only for explicit rewrites. Keep adjacent delete/insert pairs in a single replacement. */
export function rewriteEdits(before: string, after: string, offset = 0): RevisionEdit[] {
  const edits: RevisionEdit[] = [];
  let position = offset;
  for (const [op, text] of new DiffMatchPatch().diff_main(before, after)) {
    if (!op) {
      position += text.length;
      continue;
    }
    const previous = edits.at(-1);
    const edit = previous?.to === position ? previous : { from: position, to: position, insert: "" };
    if (edit !== previous) edits.push(edit);
    if (op < 0) {
      position += text.length;
      edit.to = position;
    } else edit.insert += text;
  }
  return edits;
}

/** Both outline drag and scene reorder know which original line each output line came from. */
export function moveMarks(record: ScriptRevisions, before: Text, after: Text, lines: Map<number, number>) {
  const destination = (line: number) => {
    const index = lines.get(line - 1);
    return index === undefined ? undefined : after.line(index + 1);
  };
  const project = (list: RevisionRange[]) => {
    const result: RevisionRange[] = [];
    for (const mark of list) {
      const last = before.lineAt(mark.to - 1).number;
      for (let n = before.lineAt(mark.from).number; n <= last; n++) {
        const source = before.line(n), target = destination(n);
        if (!target) continue;
        // Outline reparenting can add or remove leading section markers.
        const shift = target.to - source.to;
        const from = Math.max(target.from, mark.from + shift);
        const to = Math.min(target.to + Number(target.number < after.lines), mark.to + shift);
        if (from < to) result.push({ ...mark, from, to });
      }
    }
    return result;
  };
  const anchors = record.anchors.flatMap(anchor => {
    const source = before.lineAt(anchor.from), target = destination(source.number);
    return target ? [{ ...anchor, from: Math.max(target.from, target.to + anchor.from - source.to) }] : [];
  });
  return normalizeMarks({ ranges: project(record.ranges), removals: project(record.removals), anchors });
}

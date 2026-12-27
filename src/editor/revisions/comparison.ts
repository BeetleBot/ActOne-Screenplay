import { mapRevisionEdits, type RevisionEdit } from "./mapping";
import { invoke } from "@tauri-apps/api/core";
import { readProject, requireNativeFileCore } from "../../utils/fileCore";
import { isActonePath, isNonScreenplay } from "../../utils/scriptMode";
import type { ScriptRevisions } from "../../utils/bundleMetadata";
import type { CompareChunk } from "../../utils/revisionCore";

export interface Draft {
  id: string;
  name: string;
  text: string;
  version: number;
  revisions?: ScriptRevisions;
  path?: string;
}
export interface Comparison {
  cursor?: number;
  sources: Draft[];
  originalId: string;
  modifiedId: string;
  receipt?: { serial: number; version: number; originalVersion: number; originalId: string; formatting: boolean; next: number; accepted: string[] };
}
export interface Pair {
  original: Draft;
  modified: Draft;
  target: Draft;
  formatting: boolean;
}
export type ViewerAction =
  | { pair: Pair; decision: "commit" | "reject" | "all"; key: string }
  | { pair: Pair; goTo: number; side: "original" | "modified" }
  | { pair: Pair; restore: "new" | "replace"; side: "original" | "modified"; backup: boolean }
  | { pair: Pair; generate: number; replaceConflicts: boolean };

export function matchesDraft(a: Draft | undefined, b: Draft) {
  return a?.id === b.id && a.name === b.name && a.version === b.version && a.text === b.text &&
    JSON.stringify(a.revisions) === JSON.stringify(b.revisions);
}

export async function readDrafts(path: string): Promise<Draft[]> {
  requireNativeFileCore();
  const file = path.split(/[/\\]/).pop()!;
  if (isActonePath(path)) {
    const project = await readProject(path, file.replace(/\.(actone|zip)$/i, ""));
    if (project.compatibilityIssue) throw new Error(project.compatibilityIssue);
    const drafts = project.scripts.flatMap((s, index) => isNonScreenplay(s) ? [] : [{
      path, id: JSON.stringify([path, s.id ?? index]), name: file + " / " + s.name,
      text: s.content.replace(/\r\n?/g, "\n"), version: 0, revisions: s.revisions,
    }]);
    if (!drafts.length) throw new Error("This project contains no screenplays.");
    return drafts;
  }
  if (!/\.(fountain|fdx|fadein)$/i.test(path)) throw new Error("Choose a Fountain, FDX, Fade In or ActOne file.");
  const content = await invoke<string>("import_script_content", { path });
  return [{ path, id: JSON.stringify([path]), name: file, text: content.replace(/\r\n?/g, "\n"), version: 0 }];
}

export async function verifyExternal(pair: Pair) {
  const paths = new Set([pair.original.path, pair.modified.path]);
  for (const path of paths) {
    if (!path) continue;
    const sources = await readDrafts(path);
    for (const draft of [pair.original, pair.modified]) {
      if (draft.path === path && !matchesDraft(sources.find(s => s.id === draft.id), draft)) {
        throw new Error("The external draft changed. Reopen it and compare again.");
      }
    }
  }
}

export interface Change {
  cut?: { from: number; to: number; generation: number };
  index: number;
  offset: number;
  insert: boolean;
  remove: boolean;
  start: number;
  end: number;
}

export function groupChanges(chunks: CompareChunk[]) {
  const changes: Change[] = [];
  const ranges = [];
  const anchors: number[] = [];
  let added = 0, deleted = 0;
  for (let i = 0; i < chunks.length; i++) {
    const part = chunks[i];
    if (part.kind === "equal") continue;
    let change = changes.at(-1);
    if (!change || chunks[i - 1].kind === "equal") {
      change = { index: changes.length, offset: part.position ?? 0, insert: false, remove: false, start: i, end: i };
      changes.push(change);
    }
    change.end = i;
    if (part.kind === "insert") {
      change.insert = true;
      added += part.words ?? 0;
      ranges.push({ from: part.modifiedFrom, to: part.modifiedTo });
    } else {
      change.remove = true;
      deleted += part.words ?? 0;
    }
  }
  for (const change of changes) {
    if (!change.insert) anchors.push(chunks[change.start].modifiedFrom);
  }
  return { changes, ranges, anchors, added, deleted };
}

export function previewMarks(plan: ReturnType<typeof groupChanges>, draft: Draft, generation: number) {
  const { ranges, anchors } = plan;
  const record = draft.revisions;
  const conflicts = record ? [
    ...record.ranges.filter(mark => mark.generation !== generation),
    ...record.removals,
    ...record.anchors.map(mark => ({ ...mark, to: mark.from })),
  ].filter(mark => ranges.some(r => mark.from < r.to && (mark.from === mark.to ? mark.from >= r.from : mark.to > r.from)) ||
    (mark.from === mark.to && mark.generation !== generation && anchors.includes(mark.from))) : [];
  const lines = new Set<number>();
  const starts = [0];
  for (let i = 0; i < draft.text.length; i++) if (draft.text[i] === "\n") starts.push(i + 1);
  let line = 0;
  for (const range of [...ranges, ...anchors.map(from => ({ from, to: from }))].sort((a,b) => a.from - b.from)) {
    while (starts[line + 1] <= range.from) line++;
    lines.add(line + 1);
    while (starts[line + 1] < range.to) lines.add(++line + 1);
  }
  return { conflicts, lines: [...lines] };
}

// Original offsets survive edits to the working draft. Accepted comparisons
// belong to this review session only, never to the reference screenplay.
export function sameText(text: string): CompareChunk[] {
  return [{ kind: "equal", originalFrom: 0, originalTo: text.length, modifiedFrom: 0, modifiedTo: text.length }];
}

export function changeKey(change: Change, chunks: CompareChunk[], modified: string) {
  if (change.cut) return "cut:" + change.cut.from + ":" + change.cut.to + ":" + change.cut.generation;
  const first = chunks[change.start], last = chunks[change.end];
  return JSON.stringify([first.originalFrom, last.originalTo, modified.slice(first.modifiedFrom, last.modifiedTo)]);
}

export function reviewChanges(chunks: CompareChunk[], modified: Draft, accepted: string[] = []) {
  const resolved = new Set(accepted);
  const visible = chunks.slice();
  if (resolved.size) {
    for (const change of groupChanges(chunks).changes) {
      if (!resolved.has(changeKey(change, chunks, modified.text))) continue;
      for (let i = change.start; i <= change.end; i++) visible[i] = { ...chunks[i], kind: "equal" };
    }
  }
  const plan = groupChanges(visible);
  let start = 0;
  for (const cut of modified.revisions?.removals ?? []) {
    while (start + 1 < chunks.length && chunks[start].modifiedTo <= cut.from) start++;
    plan.changes.push({ cut, index: 0, start, end: start, insert: false, remove: true,
      offset: cut.from / Math.max(1, modified.text.length) });
  }
  plan.changes.sort((a,b) => (a.cut?.from ?? chunks[a.start].modifiedFrom) - (b.cut?.from ?? chunks[b.start].modifiedFrom));
  plan.changes.forEach((item, i) => { item.index = i; });
  return { chunks: visible, plan };
}

export function decideChanges(pair: Pair, chunks: CompareChunk[], accepted: string[],
  decision: "commit" | "reject" | "all", key: string, record: ScriptRevisions) {
  const { text } = pair.modified;
  const { plan } = reviewChanges(chunks, pair.modified, accepted);
  const index = plan.changes.findIndex(c => changeKey(c, chunks, text) === key);
  if (index < 0) throw new Error("This change is no longer pending. Refresh the comparison.");
  const items = decision === "all" ? plan.changes : [plan.changes[index]];
  const pending = decision === "all" ? [] : plan.changes.filter(c => !c.cut && c.index !== index);
  const edits: RevisionEdit[] = [];
  const resolved = [...accepted];
  const cuts = new Set(items.flatMap(c => c.cut ? [c.cut.from] : []));
  const spans: { from: number; to: number }[] = [];
  const deletions = new Set<number>();
  for (const item of items) {
    if (item.cut) {
      if (decision !== "reject") edits.push({ from: item.cut.from, to: item.cut.to, insert: "" });
      continue;
    }
    const first = chunks[item.start], last = chunks[item.end];
    const from = first.modifiedFrom, to = last.modifiedTo;
    if (decision === "reject") {
      if (record.removals.some(c => c.from < to && c.to > from)) {
        throw new Error("Decide the suggested cut inside this change first.");
      }
      // A hidden production note may split a group into disjoint fragments.
      for (const part of chunks.slice(item.start, item.end + 1)) {
        const insert = pair.original.text.slice(part.originalFrom, part.originalTo);
        const tail = edits.at(-1);
        if (tail && tail.to === part.modifiedFrom) {
          tail.insert += insert;
          tail.to = part.modifiedTo;
        } else edits.push({ from: part.modifiedFrom, to: part.modifiedTo, insert });
      }
    } else resolved.push(changeKey(item, chunks, text));
    if (item.remove) deletions.add(from);
    for (const part of chunks.slice(item.start, item.end + 1)) {
      if (part.kind === "insert") spans.push({ from: part.modifiedFrom, to: part.modifiedTo });
    }
  }
  let ranges = record.ranges;
  for (const span of spans) {
    ranges = ranges.flatMap(mark => {
      if (mark.to <= span.from || mark.from >= span.to) return [mark];
      const left = mark.from < span.from ? [{ ...mark, to: span.from }] : [];
      const right = mark.to > span.to ? [{ ...mark, from: span.to }] : [];
      return [...left, ...right];
    });
  }
  const remaining = { ranges, removals: record.removals.filter(c => !cuts.has(c.from)),
    anchors: record.anchors.filter(a => !deletions.has(a.from)) };
  const mapped = mapRevisionEdits(text, remaining, edits);
  // A committed suggestion becomes a normal deletion in the next comparison.
  // Leave merged changes available if they still contain an undecided edit.
  function acknowledgeCuts(after: CompareChunk[]) {
    const known = new Set(resolved);
    for (const change of groupChanges(after).changes) {
      const first = after[change.start], last = after[change.end];
      if (pending.length && (change.insert || first.modifiedFrom !== edits[0].from ||
        pending.some(c => chunks[c.start].originalFrom <= last.originalTo &&
          chunks[c.end].originalTo >= first.originalFrom))) continue;
      const id = changeKey(change, after, mapped.text);
      if (!known.has(id)) resolved.push(id);
    }
  }
  return { text: mapped.text, edits, revisions: { ...record, ...mapped.marks }, accepted: resolved, next: index,
    acknowledgeCuts: cuts.size && decision !== "reject" ? acknowledgeCuts : undefined };
}

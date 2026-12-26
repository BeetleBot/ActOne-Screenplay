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
  sources: Draft[];
  originalId: string;
  modifiedId: string;
}
export interface Pair {
  original: Draft;
  modified: Draft;
  target: Draft;
  formatting: boolean;
}
export type ViewerAction =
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

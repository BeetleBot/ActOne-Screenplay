import { EditorSelection, type EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { ScriptRevisions, RevisionRange } from "../../utils/bundleMetadata";
import { planRevisions, type RevisionAction } from "../../utils/revisionCore";
import { revisionField, revisionTransaction } from "./state";

export type RevisionPanel = "baselines" | "revise" | "remove" | "clear" | "quick" | "manage" | "start" | "commit" | "compare" | "next" | "previous" | "tracking" | "pause" | "resume";
export interface RevisionEntry {
  project: string;
  document: string;
  panel: RevisionPanel;
  originalId?: string;
}
export function openRevisions(project: string, document: string, panel: RevisionPanel, originalId?: string) {
  window.dispatchEvent(new CustomEvent<RevisionEntry>("actone-revisions", { detail: { project, document, panel, originalId } }));
}

export function originalPass(): ScriptRevisions {
  return { version: 1, activeGeneration: 1, tracking: false, ranges: [], removals: [], anchors: [] };
}

export function revisionSummary(state: EditorState, record: ScriptRevisions) {
  const navigation = [...record.ranges, ...record.removals, ...record.anchors.map(a => ({ ...a, to: a.from }))]
    .sort((a, b) => a.from - b.from || a.to - b.to || a.generation - b.generation);
  const ends = Array<number>(9).fill(0), counts = Array<number>(9).fill(0);
  let total = 0, last = 0;
  for (const mark of navigation) {
    const start = state.doc.lineAt(mark.from).number;
    const end = state.doc.lineAt(Math.max(mark.from, mark.to - 1)).number + 1;
    const id = mark.generation;
    counts[id] += Math.max(0, end - Math.max(start, ends[id]));
    ends[id] = Math.max(end, ends[id]);
    total += Math.max(0, end - Math.max(start, last));
    last = Math.max(last, end);
  }
  return { navigation, counts, total };
}

/** A deletion anchor and replacement can occupy the same position. Visit it once. */
export function revisionStops(list: RevisionRange[], ids: number[], current = 0) {
  const stops: RevisionRange[] = [];
  for (const mark of list) {
    if (current ? current !== mark.generation : !ids.includes(mark.generation)) continue;
    const last = stops.at(-1);
    if (last?.from === mark.from) {
      if (mark.to > last.to || (mark.to === last.to && mark.generation > last.generation)) stops[stops.length - 1] = mark;
    } else stops.push(mark);
  }
  return stops;
}

export function revisionAtCursor(stops: RevisionRange[], state: EditorState) {
  const { from, to } = state.selection.main;
  return stops.findIndex(mark => mark.from === from && mark.to === to ||
    (from === to && mark.from < from && from < mark.to));
}

export function nextRevision(list: RevisionRange[], state: EditorState, direction: number, ids: number[], current = 0) {
  const stops = revisionStops(list, ids, current);
  if (!stops.length) return;
  const index = revisionAtCursor(stops, state);
  if (index !== -1) return stops[(index + direction + stops.length) % stops.length];
  const { from, to } = state.selection.main;
  if (direction > 0) return stops.find(item => item.from >= to) ?? stops[0];
  return stops.reverse().find(item => item.from < from) ?? stops[0];
}

export function jumpToMark(view: EditorView, mark: RevisionRange) {
  const selection = EditorSelection.single(mark.from, mark.to);
  view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.main, { y: "center" }) });
}

/** A confirmation belongs to one editor session and one exact selection. */
export function captureRevision(view: EditorView) {
  const live = view.state.field(revisionField, false);
  if (!live || view.state.readOnly) return;
  const selection = view.state.selection;
  const state = view.state;
  const current = () => {
    if (!view.state.readOnly && view.state.selection.eq(selection) &&
        view.state.field(revisionField, false)?.target === live.target) return live.target;
  };
  return { ...live, state, current, revisions: live.revisions ?? originalPass() };
}

export async function applyManagement(
  view: EditorView, snapshot: NonNullable<ReturnType<typeof captureRevision>>,
  action: RevisionAction, duplicate?: () => Promise<string | null>,
) {
  const { target, revisions, current, state } = snapshot;
  if (!current()) return false;
  const plan = await planRevisions({ target, text: state.doc.toString(), action, revisions }, current);
  if (!plan || !current()) return false;
  const reset = action.type === "commit";
  let transaction = revisionTransaction(view.state, plan, reset);
  if (!transaction) throw new Error("Invalid revision result");
  if (duplicate && !await duplicate()) throw new Error("The screenplay could not be duplicated. Check the name and try again.");
  if (!current()) return false;
  if (duplicate) transaction = revisionTransaction(view.state, plan, reset);
  if (!transaction) throw new Error("Invalid revision result");
  view.dispatch(transaction);
  return true;
}

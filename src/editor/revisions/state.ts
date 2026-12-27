import { Annotation, StateEffect, StateField, Transaction, type EditorState } from "@codemirror/state";
import { invertedEffects, isolateHistory } from "@codemirror/commands";
import { outlineMoveMapping } from "../moveOutlineBlock";
import { applyRevisionEdits, moveMarks, rewriteEdits } from "./rewrites";
import type { ScriptRevisions } from "../../utils/bundleMetadata";
import type { RevisionPlan, RevisionTarget } from "../../utils/revisionCore";
import { normalizeMarks, type RevisionEdit } from "./mapping";

interface LiveRevisions {
  target: RevisionTarget;
  revisions?: ScriptRevisions;
}

// A reopened document must reject plans from its previous editor session.
let nextVersion = 0;
const applyPlan = StateEffect.define<RevisionPlan>();
const resetPasses = Annotation.define<boolean>();
const restore = StateEffect.define<{ record?: ScriptRevisions; textEdit: boolean; full: boolean }>();
const configure = StateEffect.define<ScriptRevisions>();
export const configureRevisions = (record: ScriptRevisions) => ({
  effects: configure.of(record), annotations: [Transaction.addToHistory.of(false), isolateHistory.of("full")],
});
export const hydrateText = Annotation.define<boolean>();

function mapTransaction(record: ScriptRevisions, tr: Transaction) {
  const moved = tr.annotation(outlineMoveMapping);
  if (moved) return { ...record, ...moveMarks(record, tr.startState.doc, tr.newDoc, moved) };
  const generation = record.tracking && !tr.annotation(hydrateText) ? record.activeGeneration : undefined;
  if (!generation && !record.ranges.length && !record.removals.length && !record.anchors.length) return record;
  const edits: RevisionEdit[] = [];
  tr.changes.iterChanges((from, to, _start, _end, inserted) => {
    if (to - from === inserted.length && tr.startState.doc.slice(from, to).eq(inserted)) return;
    if (!tr.annotation(hydrateText) && from < to && inserted.length &&
        (!tr.annotation(Transaction.userEvent) || tr.isUserEvent("rewrite") || tr.isUserEvent("input.rename-character"))) {
      edits.push(...rewriteEdits(tr.startState.sliceDoc(from, to), inserted.toString(), from));
    } else edits.push({ from, to, insert: inserted.toString() });
  });
  return applyRevisionEdits(record, edits, generation);
}

export const revisionField = StateField.define<LiveRevisions | undefined>({
  create: () => undefined,
  update(current, transaction) {
    if (!current) return;
    const effect = transaction.effects.find(e => e.is(applyPlan));
    const settings = transaction.effects.find(e => e.is(configure));
    const replay = transaction.effects.filter(e => e.is(restore)).at(-1);
    if (!transaction.docChanged && !effect && !settings && !replay) return current;
    let revisions = current.revisions;
    if (replay) {
      // A grouped typing event contains inverses in newest-to-oldest order.
      const saved = replay.value.record;
      if (replay.value.full) {
        // Baseline management is independent of screenplay undo and redo.
        revisions = saved && revisions?.baselines !== undefined
          ? { ...saved, baseline: revisions.baseline, baselines: revisions.baselines }
          : saved;
      } else if (!saved && revisions && (replay.value.textEdit || revisions.firstActivatedAt)) {
        revisions = { ...revisions, ranges: [], removals: [], anchors: [], dates: undefined };
      } else if (saved && revisions) {
        revisions = {
          ...revisions, ranges: saved.ranges, removals: saved.removals, anchors: saved.anchors,
          dates: saved.dates,
        };
      } else revisions = saved;
    } else if (settings) revisions = settings.value;
    else if (effect) revisions = effect.value.revisions;
    else if (revisions) revisions = mapTransaction(revisions, transaction);
    return {
      target: { ...current.target, editVersion: ++nextVersion },
      revisions,
    };
  },
});

export function revisionExtension(projectId: string, documentId?: string, revisions?: ScriptRevisions) {
  if (!documentId) return [];
  return [revisionField.init(() => ({
    target: { projectId, documentId, editVersion: ++nextVersion },
    revisions: revisions && { ...revisions, ...normalizeMarks(revisions) },
  })), invertedEffects.of(tr => {
    const live = tr.startState.field(revisionField);
    if (!live || tr.annotation(hydrateText)) return [];
    if (tr.effects.some(e => e.is(applyPlan) || e.is(restore)) || tr.docChanged) {
      const full = !!tr.annotation(resetPasses) || tr.effects.some(e => e.is(restore) && e.value.full);
      return [restore.of({ record: live.revisions, textEdit: tr.docChanged, full })];
    }
    return [];
  })];
}

/** Dispatch immediately against the current state for both selection and bulk commands. */
export function revisionTransaction(state: EditorState, plan: RevisionPlan, reset = false) {
  const target = state.field(revisionField, false)?.target;
  if (!target || target.projectId !== plan.target.projectId ||
      target.documentId !== plan.target.documentId || target.editVersion !== plan.target.editVersion) return;
  const changes = state.changes(plan.edits);
  if (!changes.apply(state.doc).eq(state.toText(plan.text))) return;
  return { changes, effects: applyPlan.of(plan), annotations: [isolateHistory.of("full"), resetPasses.of(reset)] };
}

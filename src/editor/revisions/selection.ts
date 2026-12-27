import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { planRevisions } from "../../utils/revisionCore";
import { configureRevisions, revisionField, revisionTransaction } from "./state";
import { activationTimestamp } from "../../utils/bundleMetadata";

export type SelectionCommand = "revise" | "remove" | "clear" | "tracking" |
  { generation: number; type: "select" | "visibility"; ids: number[] };

export function removalTarget(state?: EditorState) {
  if (!state || state.readOnly || state.selection.main.empty) return;
  const live = state.field(revisionField, false);
  return live?.revisions?.tracking ? live.target : undefined;
}

export async function reviseSelection(
  editor: { current: EditorView | null },
  command: SelectionCommand,
  selection: { from: number; to: number },
  saveAsProject?: (project: string, script: string, text: string) => Promise<boolean>,
) {
  const view = editor.current;
  if (!view) return;
  const current = () => {
    const { state } = view;
    const main = state.selection.main;
    if (editor.current !== view || state.readOnly || main.from !== selection.from || main.to !== selection.to) return;
    return command === "remove" ? removalTarget(state) : state.field(revisionField, false)?.target;
  };
  const target = current();
  if (!target || (typeof command === "string" && command !== "tracking" && selection.from === selection.to)) return;
  const existing = view.state.field(revisionField)?.revisions;
  if (!existing && command === "clear") return;
  const revisions = existing ?? {
    version: 1, tracking: false, activeGeneration: 1, ranges: [], removals: [], anchors: [],
  };
  if (command === "tracking" || typeof command === "object") {
    if (saveAsProject && !await saveAsProject(target.projectId, target.documentId, view.state.doc.toString())) return;
    if (current() !== target) return;
    const next = { ...revisions };
    if (command === "tracking") {
      next.tracking = !next.tracking;
      if (next.tracking) next.firstActivatedAt ??= activationTimestamp();
    } else if (command.type === "select") next.activeGeneration = command.generation;
    else {
      const shown = revisions.visibleGenerations ?? command.ids;
      next.visibleGenerations = shown.includes(command.generation)
        ? shown.filter(id => id !== command.generation) : [...shown, command.generation].sort((a, b) => a - b);
    }
    view.dispatch(configureRevisions(next));
    return;
  }
  const text = view.state.doc.toString();
  const plan = await planRevisions({
    target, text, revisions,
    action: command === "clear" ? { type: "clear", selection } : {
      type: "mark", selection, generation: revisions.activeGeneration, removal: command === "remove",
    },
  }, current);
  if (!plan) return;
  if (saveAsProject && !await saveAsProject(target.projectId, target.documentId, text)) return;
  if (!current()) return;
  const spec = revisionTransaction(view.state, plan);
  if (spec) view.dispatch(spec);
}

import { EditorState, Prec } from "@codemirror/state";

// Transaction filters run in reverse precedence order. Check the proposed ranges
// before any field or plugin reads tr.state and tries to resolve a NaN position.
export const selectionGuard = Prec.lowest(EditorState.transactionFilter.of(tr => {
  if (!tr.selection || tr.selection.ranges.every(({ from, to }) =>
    Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= tr.changes.newLength
  )) return tr;

  // Keep edits, annotations and effects, including edits that replaced the document.
  return [tr, { sequential: true, selection: tr.startState.selection.map(tr.changes) }];
}));

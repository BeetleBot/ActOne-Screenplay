import type { EditorView } from "@codemirror/view";

export function insertProsePageBreak(view: EditorView) {
  const { doc, selection } = view.state;
  const { from } = selection.main;
  const before = doc.sliceString(Math.max(0, from - 2), from);
  const after = doc.sliceString(from, Math.min(doc.length, from + 2));
  // Reuse existing blank lines and leave the cursor just past the break.
  let prefix = "\n\n";
  if (from === 0 || before === "\n\n") prefix = "";
  else if (before.endsWith("\n")) prefix = "\n";

  let suffix = "\n\n";
  if (after === "\n\n") suffix = "";
  else if (after.startsWith("\n")) suffix = "\n";

  const marker = prefix + "===";
  view.dispatch({
    changes: { from, insert: marker + suffix },
    selection: { anchor: from + marker.length + 2 },
    scrollIntoView: true,
    userEvent: "input",
  });
  return true;
}

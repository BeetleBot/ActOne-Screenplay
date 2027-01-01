import { EditorSelection, type Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

export const translationEvent = "rewrite.translation";

// Translation preserves Fountain line boundaries. Keep unchanged lines, their
// editor IDs and the reader's selection intact as earlier paragraphs reflow.
export function applyTranslationUpdate(view: EditorView, text: string, area: HTMLElement | null) {
  const before = view.state.doc;
  const lines = text.split("\n");
  const changes: { from: number; to: number; insert: string }[] = [];
  if (before.lines === lines.length) {
    lines.forEach((insert, i) => {
      const line = before.line(i + 1);
      if (line.text !== insert) changes.push({ from: line.from, to: line.to, insert });
    });
  } else {
    changes.push({ from: 0, to: before.length, insert: text });
  }
  if (!changes.length) return;

  const set = view.state.changes(changes);
  const after = set.apply(before);
  const map = (pos: number) => {
    const line = before.lineAt(pos);
    const target = after.line(Math.min(line.number, after.lines));
    return Math.min(target.to, target.from + pos - line.from);
  };
  const selection = view.state.selection;
  const top = area?.scrollTop ?? 0;
  const anchor = area && top > 0
    ? view.lineBlockAtHeight(Math.max(0, area.getBoundingClientRect().top - view.documentTop))
    : null;

  view.dispatch({
    changes: set,
    selection: EditorSelection.create(
      selection.ranges.map(range => EditorSelection.range(map(range.anchor), map(range.head))),
      selection.mainIndex,
    ),
    userEvent: translationEvent,
    scrollIntoView: false,
  });

  if (!area || !anchor) return;
  const doc: Text = view.state.doc;
  const pos = map(anchor.from);
  view.requestMeasure({
    read(v) {
      if (v.state.doc !== doc || area.scrollTop !== top) return 0;
      return v.lineBlockAt(pos).top - anchor.top;
    },
    write(delta, v) {
      // Never override a wheel/trackpad scroll that arrived during layout.
      if (delta && v.state.doc === doc && area.scrollTop === top) area.scrollTop = top + delta;
    },
  });
}

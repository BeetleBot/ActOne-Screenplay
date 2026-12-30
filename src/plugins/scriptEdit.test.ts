import { it, expect, vi, afterEach } from "vitest";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { history, undo, redo } from "@codemirror/commands";
import { lineIdsField, resetLineIdsEffect } from "../editor/lineIds";
import { revisionExtension, revisionField } from "../editor/revisions/state";
import { executeEditorRequest, pluginOrigin, type PluginEditRequest } from "./scriptEdit";
let view: EditorView;
function setup(readOnly = false) {
  view = new EditorView({
    doc: "Hi 🎬\nScript",
    extensions: [
      lineIdsField,
      history(),
      EditorState.readOnly.of(readOnly),
      revisionExtension("project", "script", {
        version: 1,
        tracking: true,
        activeGeneration: 2,
        ranges: [],
        removals: [],
        anchors: [],
      }),
    ],
  });
  const { generation, revision, ids } = view.state.field(lineIdsField);
  const request: PluginEditRequest = {
    owner: "fixture",
    scriptId: "A",
    activation: 4,
    expectedActivation: 4,
    revision,
    generation,
    op: "editRanges",
    edits: [
      { lineId: ids[1], text: "Writer" },
      { from: 0, to: 2, text: "Hello" },
    ],
  };
  const flush = vi.fn();
  const run = (patch: Partial<PluginEditRequest> = {}, key = "A", token = 4) =>
    executeEditorRequest(view, { ...request, ...patch }, key, token, flush);
  return { ids, run, flush };
}
afterEach(() => view.destroy());
it("scrolls without selecting and selects without writing", () => {
  const { ids, run, flush } = setup(true);
  expect(run({ op: "scrollLine", lineId: ids[1] }).ok).toBe(true);
  expect(view.state.selection.main.head).toBe(0);
  expect(run({ op: "selectLine", lineId: ids[1] }).ok).toBe(true);
  expect(view.state.selection.main.from).toBe(6);
  expect(run()).toMatchObject({ code: "readonly" });
  expect(flush).not.toHaveBeenCalled();
});
it("rejects a changed selection, switched script, return to A, reset IDs and concurrent typing", () => {
  const { run } = setup();
  expect(run({ preview: true })).toMatchObject({
    preview: expect.arrayContaining([expect.objectContaining({ after: "Writer" })]),
  });
  expect(run({}, "B")).toMatchObject({ code: "stale" });
  expect(run({ activation: 6 }, "A", 6)).toMatchObject({ code: "stale" });
  expect(run({ generation: 99 })).toMatchObject({ code: "stale" });
  view.dispatch({ selection: { anchor: 1 } });
  expect(run({ edits: [{ selection: true, from: 0, to: 0, text: "a" }] })).toMatchObject({ code: "selection" });
  view.dispatch({ changes: { from: 0, insert: "X" } });
  expect(run()).toMatchObject({ code: "stale" });
  view.dispatch({ effects: resetLineIdsEffect.of() });
  expect(run()).toMatchObject({ code: "stale" });
  expect(view.state.doc.toString()).toBe("XHi 🎬\nScript");
});
it("rejects the complete proposal on missing lines, split emoji, invalid bounds or overlap", () => {
  const { run } = setup();
  for (const edit of [
    { lineId: "gone", text: "" },
    { from: 4, to: 4, text: "" },
    { from: 3, to: 20, text: "" },
    { from: 1, to: 2, text: "" },
    { from: 0, to: 0, text: "" },
  ]) {
    expect(run({ edits: [{ from: 0, to: 2, text: "x" }, edit] }).ok).toBe(false);
  }
  expect(view.state.doc.toString()).toBe("Hi 🎬\nScript");
});
it("previews and applies a tracked batch in one undo group, then reopens the edited text", () => {
  const { run, flush } = setup();
  expect(run({ preview: true }).ok).toBe(true);
  expect(flush).not.toHaveBeenCalled();
  expect(run()).toEqual({ ok: true });
  expect(flush).toHaveBeenCalledOnce();
  expect(pluginOrigin.get(view.state.doc)).toBe("fixture");
  expect(view.state.field(revisionField)?.revisions?.ranges.length).toBeGreaterThan(0);
  expect(undo(view)).toBe(true);
  expect(view.state.doc.toString()).toBe("Hi 🎬\nScript");
  expect(undo(view)).toBe(false);
  expect(redo(view)).toBe(true);
  expect(view.state.doc.toString()).toBe("Hello 🎬\nWriter");
  const reopened = EditorState.create({ doc: view.state.doc.toString(), extensions: [lineIdsField] });
  expect(reopened.field(lineIdsField).ids).not.toEqual(view.state.field(lineIdsField).ids);
  expect(reopened.doc.eq(view.state.doc)).toBe(true);
});
it("replaces exactly the selected range and normalizes line endings", () => {
  const { run } = setup();
  view.dispatch({ selection: { anchor: 0, head: 2 } });
  expect(run({ edits: [{ selection: true, from: 0, to: 2, text: "A\r\nB" }] }).ok).toBe(true);
  expect(view.state.doc.toString()).toBe("A\nB 🎬\nScript");
});

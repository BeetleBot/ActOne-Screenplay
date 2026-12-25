import { EditorState } from "@codemirror/state";
import { history, undo, redo } from "@codemirror/commands";
import { configureRevisions } from "./state";
import { rewriteRecord } from "./rewrites";
import { outlineMoveMapping } from "../moveOutlineBlock";
import { expect, it } from "vitest";
import type { RevisionPlan } from "../../utils/revisionCore";
import { hydrateText, revisionExtension, revisionField, revisionTransaction } from "./state";
import type { ScriptRevisions } from "../../utils/bundleMetadata";

function tracked(doc: string, overrides: Partial<ScriptRevisions> = {}) {
  return EditorState.create({ doc, extensions: revisionExtension("show", "script", {
    version: 1, tracking: true, activeGeneration: 2, ranges: [], removals: [], anchors: [], ...overrides,
  }) });
}

function marks(state: EditorState) {
  return state.field(revisionField)!.revisions!;
}

it("keeps a newly activated pass when undoing typing that predates tracking", () => {
  const editor = session();
  editor.dispatch(editor.state.update({ changes: { from: 0, insert: "new" } }));
  editor.dispatch(editor.state.update(configureRevisions(marks(tracked("newabc")))));
  expect(undo(editor)).toBe(true);
  expect(marks(editor.state).tracking).toBe(true);
  expect(marks(editor.state).anchors).toEqual([]);
  expect(redo(editor)).toBe(true);
  expect(marks(editor.state).ranges).toEqual([]);
  expect(editor.state.doc.toString()).toBe("newabc");
});

it("maps background screenplay updates through the live editor policy", () => {
  const state = tracked("abc waits", { ranges: [{ from: 4, to: 9, generation: 1 }] });
  const after = state.update({ changes: { from: 0, to: 9, insert: "xyz waits" }, userEvent: "rewrite" }).state;
  expect(rewriteRecord(marks(state), "abc waits", "xyz waits")).toEqual(marks(after));
  const paused = rewriteRecord({ ...marks(state), tracking: false }, "abc waits", "abc then waits");
  expect(paused.ranges).toEqual([{ from: 9, to: 14, generation: 1 }]);
  expect(paused.anchors).toEqual([]);
});

it("moves additions, suggestions and deletion anchors by source line, even for repeated dialogue", () => {
  const state = tracked("INT. A\nHi\nINT. B\nHi", {
    ranges: [{ from: 7, to: 9, generation: 1 }],
    removals: [{ from: 17, to: 19, generation: 3 }],
    anchors: [{ from: 0, generation: 1 }],
  });
  const next = state.update({
    changes: { from: 0, to: state.doc.length, insert: "INT. B\nHi\nINT. A\nHi" },
    annotations: outlineMoveMapping.of(new Map([[0, 2], [1, 3], [2, 0], [3, 1]])),
    userEvent: "move.scene",
  }).state;
  expect(marks(next).ranges).toEqual([{ from: 17, to: 19, generation: 1 }]);
  expect(marks(next).removals).toEqual([{ from: 7, to: 9, generation: 3 }]);
  expect(marks(next).anchors[0].from).toBe(10);
});

it.each(["rewrite", "input.rename-character", undefined])("scopes %s rewrites to changed words", userEvent => {
  const state = tracked("Old waits. Old runs.", { ranges: [{ from: 4, to: 9, generation: 1 }] });
  const next = state.update({ changes: { from: 0, to: state.doc.length, insert: "New waits. New runs." }, userEvent }).state;
  expect(marks(next).ranges).toEqual([
    { from: 0, to: 3, generation: 2 }, { from: 4, to: 9, generation: 1 }, { from: 11, to: 14, generation: 2 },
  ]);
  expect(marks(next).anchors).toEqual([]);
});

function session(initial?: ScriptRevisions) {
  let state = EditorState.create({ doc: "abc", extensions: [history(), revisionExtension("show", "pilot", initial)] });
  return {
    get state() { return state; },
    dispatch(transaction: import("@codemirror/state").Transaction) { state = transaction.state; },
  };
}

it("undoes a suggestion, commit and their redos as complete events", () => {
  const editor = session();
  const mark = command(editor.state);
  editor.dispatch(editor.state.update(revisionTransaction(editor.state, mark)!));
  const commit = command(editor.state);
  commit.edits = [{ from: 1, to: 2, insert: "" }];
  commit.text = "ac";
  commit.revisions.removals = [];
  editor.dispatch(editor.state.update(revisionTransaction(editor.state, commit)!));
  expect(undo(editor)).toBe(true);
  expect(editor.state.doc.toString()).toBe("abc");
  expect(marks(editor.state)).toEqual(mark.revisions);
  expect(undo(editor)).toBe(true);
  expect(marks(editor.state)).toBeUndefined();
  expect(redo(editor)).toBe(true);
  expect(marks(editor.state)).toEqual(mark.revisions);
  expect(redo(editor)).toBe(true);
  expect(editor.state.doc.toString()).toBe("ac");
  expect(marks(editor.state)).toEqual(commit.revisions);
});

it("restores Blue ownership on undo and Pink on redo while keeping Pink hidden", () => {
  const editor = session(marks(tracked("abc", {
    ranges: [{ from: 0, to: 3, generation: 1 }],
  })));
  editor.dispatch(editor.state.update({ changes: { from: 0, to: 3, insert: "new" }, userEvent: "input.type" }));
  editor.dispatch(editor.state.update({ changes: { from: 3, insert: "!" }, userEvent: "input.type" }));
  editor.dispatch(editor.state.update(configureRevisions({ ...marks(editor.state), tracking: false, visibleGenerations: [1] })));
  expect(undo(editor)).toBe(true);
  expect(editor.state.doc.toString()).toBe("abc");
  expect(marks(editor.state).ranges).toEqual([{ from: 0, to: 3, generation: 1 }]);
  expect(redo(editor)).toBe(true);
  expect(editor.state.doc.toString()).toBe("new!");
  expect(marks(editor.state).ranges).toEqual([{ from: 0, to: 4, generation: 2 }]);
  expect(marks(editor.state).visibleGenerations).toEqual([1]);
  expect(marks(editor.state).tracking).toBe(false);
});

it("splits and shifts existing marks while paused without marking new text", () => {
  const state = tracked("abcdef", {
    tracking: false, ranges: [{ from: 0, to: 3, generation: 1 }],
    removals: [{ from: 4, to: 6, generation: 3 }], anchors: [{ from: 6, generation: 1 }],
  });
  const next = state.update({ changes: [{ from: 1, insert: "XX" }, { from: 3, to: 5 }] }).state;
  expect(marks(next).ranges).toEqual([{ from: 0, to: 1, generation: 1 }, { from: 3, to: 5, generation: 1 }]);
  expect(marks(next).removals).toEqual([{ from: 5, to: 6, generation: 3 }]);
  expect(marks(next).anchors).toEqual([{ from: 6, generation: 1, affinity: "after" }]);
  expect(marks(next).dates).toBeUndefined();
});

it("ignores hydration, selection changes and identical replacements", () => {
  const state = tracked("abc");
  const next = state.update({ changes: { from: 0, to: 3, insert: "updated" }, annotations: hydrateText.of(true) }).state;
  expect(marks(next)).toBe(marks(state));
  expect(marks(next.update({ selection: { anchor: 2 } }).state)).toBe(marks(state));
  expect(marks(next.update({ changes: { from: 0, to: 7, insert: "updated" } }).state)).toBe(marks(state));
});

it.each(["input.type", "input.paste", "input.type.compose"])("tracks %s with original neighbors", userEvent => {
  const state = tracked("abcd", { ranges: [{ from: 0, to: 4, generation: 1 }] });
  const next = state.update({ changes: { from: 1, to: 3, insert: "🎬\nZ" }, userEvent }).state;
  expect(marks(next).ranges).toEqual([
    { from: 0, to: 1, generation: 1 }, { from: 1, to: 5, generation: 2 }, { from: 5, to: 6, generation: 1 },
  ]);
  expect(marks(next).dates?.[2]).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(marks(next).anchors).toEqual([]);
});

it("updates repeated composition and cancels a split when the line is joined again", () => {
  const state = tracked("ab");
  const composing = state.update({ changes: { from: 1, insert: "n" }, userEvent: "input.type.compose" }).state;
  const composed = composing.update({ changes: { from: 1, to: 2, insert: "に" }, userEvent: "input.type.compose" }).state;
  const split = composed.update({ changes: { from: 2, insert: "\n" } }).state;
  expect(marks(split).ranges).toEqual([{ from: 1, to: 3, generation: 2 }]);
  const joined = split.update({ changes: { from: 2, to: 3 } }).state;
  expect(marks(joined)).toEqual(marks(composed));
});

it.each([
  ["INT. ROOM\nAction\n\nEXT. CAR", 0, 18, "EXT. CAR", 0],
  ["a\nb", 0, 2, "b", 0], ["a\nb\nc", 2, 4, "a\nc", 2],
  ["a\nb", 1, 3, "a", 1], ["a", 0, 1, "", 0], ["a\nb", 1, 2, "ab", 1],
] as const)("anchors a deletion in %j at its surviving boundary", (doc, from, to, expected, position) => {
  const next = tracked(doc).update({ changes: { from, to } }).state;
  expect(next.doc.toString()).toBe(expected);
  expect(marks(next).anchors).toEqual([{ from: position, generation: 2, affinity: "after" }]);
  expect(next.doc.lineAt(position).number).toBe(position === 2 ? 2 : 1);
});

it("coalesces backspaces and cancels same-generation typing without losing earlier deletions", () => {
  let state = tracked("abc");
  for (const from of [2, 1]) state = state.update({ changes: { from, to: from + 1 } }).state;
  expect(marks(state).anchors).toEqual([{ from: 1, generation: 2, affinity: "after" }]);
  const typed = state.update({ changes: { from: 1, insert: "new" } }).state;
  expect(marks(typed).anchors).toHaveLength(1);
  expect(marks(typed.update({ changes: { from: 1, to: 4 } }).state)).toEqual(marks(state));
});

it("keeps deletion anchors separate across generations and cancels only the writer's new text", () => {
  const state = tracked("abc", { anchors: [{ from: 2, generation: 1 }] });
  const erased = state.update({ changes: { from: 1, to: 2 } }).state;
  expect(marks(erased).anchors.map(a => a.generation)).toEqual([1, 2]);
  const typed = tracked("").update({ changes: { from: 0, insert: "draft" } }).state;
  const cancelled = typed.update({ changes: { from: 0, to: 5 } }).state;
  expect(marks(cancelled).ranges).toEqual([]);
  expect(marks(cancelled).anchors).toEqual([]);
});

function open() {
  return EditorState.create({ doc: "abc", extensions: revisionExtension("project", "pilot") });
}

function command(state: EditorState): RevisionPlan {
  return {
    target: state.field(revisionField)!.target, text: "abc", edits: [],
    revisions: {
      version: 1, tracking: false, activeGeneration: 1, anchors: [], ranges: [],
      removals: [{ from: 1, to: 2, generation: 1 }],
    },
    lineCounts: [], navigation: [], fragments: { ranges: [], removals: [], anchors: [] },
  };
}

it("applies a manual suggestion and a bulk commit atomically", () => {
  const state = open();
  const mark = command(state);
  const marked = state.update(revisionTransaction(state, mark)!).state;
  expect(marked.doc.toString()).toBe("abc");
  expect(marked.field(revisionField)?.revisions).toEqual(mark.revisions);
  expect(revisionTransaction(marked, mark)).toBeUndefined();
  const commit = command(marked);
  commit.edits = [{ from: 1, to: 2, insert: "" }];
  commit.text = "ac";
  commit.revisions.removals = [];
  const committed = marked.update(revisionTransaction(marked, commit)!).state;
  expect(committed.doc.toString()).toBe("ac");
  expect(committed.field(revisionField)?.revisions?.removals).toEqual([]);
});

it("rejects mismatched text, edits, reopened sessions and foreign targets", () => {
  const state = open();
  const plan = command(state);
  expect(revisionTransaction(state, { ...plan, text: "xyz" })).toBeUndefined();
  expect(revisionTransaction(state.update({ changes: { from: 0, insert: "x" } }).state, plan)).toBeUndefined();
  expect(revisionTransaction(open(), plan)).toBeUndefined();
  for (const target of [{ ...plan.target, documentId: "other" }, { ...plan.target, projectId: "other" }]) {
    expect(revisionTransaction(state, { ...plan, target })).toBeUndefined();
  }
  expect(revisionTransaction(EditorState.create(), plan)).toBeUndefined();
});

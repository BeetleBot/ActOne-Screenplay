import { EditorView } from "@codemirror/view";
import { history, redo, undo } from "@codemirror/commands";
import { foldEffect, codeFolding } from "@codemirror/language";
import { afterEach, expect, it, vi } from "vitest";
import { packActoneBundle, unpackActoneBundle } from "../../utils/actone";
import type { ScriptRevisions } from "../../utils/bundleMetadata";
import { revisionExtension, revisionField } from "./state";
import { catalogField, displayField, revisionDisplay, setCatalog, setDisplay, visibleSymbols } from "./display";
import { reviseSelection } from "./selection";
import { revisionGenerations } from "../../utils/revisionCore";

vi.mock("../../utils/revisionCore", () => ({ revisionGenerations: vi.fn(), planRevisions: vi.fn() }));

const catalog = [{ id: 1, name: "Blue", symbol: "*" }, { id: 2, name: "Pink", symbol: "**" }];
const views: EditorView[] = [];
const record: ScriptRevisions = {
  version: 1, activeGeneration: 1, tracking: true, ranges: [{ from: 0, to: 3, generation: 1 }],
  removals: [], anchors: [],
};
function open(doc: string, data = record) {
  const view = new EditorView({
    doc, parent: document.body, extensions: [history(), codeFolding(), revisionExtension("series", "pilot", data), revisionDisplay],
  });
  views.push(view);
  view.dispatch({ effects: setCatalog.of(catalog) });
  return view;
}
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  vi.restoreAllMocks();
});

it("isolates presentation from source text, tracking, history and the screenplay's line layout", () => {
  const view = open("abc\nwrapped dialogue");
  const doc = view.state.doc;
  const options = view.state.field(displayField);
  expect(options).toEqual({ marks: true, underline: true, color: false, symbols: true });
  const span = () => view.dom.querySelector<HTMLElement>(".cm-revision-1");
  expect(span()?.textContent).toBe("abc");
  expect(span()?.getAttribute("style")).toContain("underline");
  expect(view.contentDOM.getAttribute("aria-description")).toContain("Blue");
  const lines = Array.from(view.dom.querySelectorAll(".cm-line"), line => line.textContent);
  view.dispatch({ effects: setDisplay.of({ ...options, color: true, underline: false }) });
  expect(span()?.getAttribute("style")).toContain("color:");
  expect(span()?.getAttribute("style")).not.toContain("underline");
  view.dispatch({ effects: setDisplay.of({ ...options, marks: false }) });
  expect(span()).toBeNull();
  expect(view.state.doc).toBe(doc);
  expect(view.state.field(revisionField)?.revisions?.tracking).toBe(true);
  expect(Array.from(view.dom.querySelectorAll(".cm-line"), line => line.textContent)).toEqual(lines);
  expect(undo(view)).toBe(false);
});

it("selects the highest visible pass on wrapped rows and handles zoom, scrolling and empty pages", () => {
  const view = open("abcdefgh\nX", { ...record, ranges: [
    { from: 0, to: 2, generation: 1 }, { from: 2, to: 8, generation: 2 },
  ], anchors: [{ from: 9, generation: 1 }] });
  const coords = vi.spyOn(view, "coordsAtPos").mockImplementation(pos => new DOMRect(0, 30 * Math.floor(pos / 4), 4, 30));
  vi.spyOn(view, "moveToLineBoundary").mockImplementation(cursor => ({ ...cursor, head: cursor.head < 4 ? 4 : 8 } as typeof cursor));
  vi.spyOn(view, "scaleY", "get").mockReturnValue(2);
  vi.spyOn(view, "scaleX", "get").mockReturnValue(2);
  vi.spyOn(view.contentDOM, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 100));
  const rows = visibleSymbols(view);
  expect(rows.map(row => row.draw().textContent)).toEqual(["**", "**", "*"]);
  expect(rows.map(row => row.top)).toEqual([0, 15, 30]);
  expect(rows[0].left).toBe(304);
  expect(rows[0].height).toBe(15);
  expect(rows[0].draw().textContent).toBe("**");
  expect(view.dom.querySelector(".cm-revision-margin")?.getAttribute("aria-hidden")).toBe("true");
  vi.spyOn(view, "visibleRanges", "get").mockReturnValue([{ from: 9, to: 10 }]);
  coords.mockClear();
  expect(visibleSymbols(view).map(row => row.generation.id)).toEqual([1]);
  expect(coords).toHaveBeenCalledTimes(1);
  view.dispatch({ effects: setDisplay.of({ ...view.state.field(displayField), symbols: false }) });
  expect(visibleSymbols(view)).toEqual([]);
  const empty = open("", { ...record, ranges: [], anchors: [{ from: 0, generation: 2 }] });
  vi.spyOn(empty, "coordsAtPos").mockReturnValue(new DOMRect(0, 0, 1, 18));
  expect(visibleSymbols(empty)[0].generation.id).toBe(2);
  expect(empty.state.doc.length).toBe(0);
});

it("round-trips the hidden second pass after undo and redo through a project", async () => {
  const view = open("abc");
  const editor = { current: view };
  const selection = { from: 0, to: 0 };
  const live = () => view.state.field(revisionField)!.revisions!;
  await reviseSelection(editor, { type: "select", generation: 2, ids: [1, 2] }, selection);
  view.dispatch({ changes: { from: 0, to: 3, insert: "new" }, userEvent: "input.type" });
  await reviseSelection(editor, { type: "visibility", generation: 2, ids: [1, 2] }, selection);
  expect(view.dom.querySelector(".cm-revision-2")).toBeNull();
  expect(undo(view)).toBe(true);
  expect(live().ranges).toEqual([{ from: 0, to: 3, generation: 1 }]);
  expect(live().visibleGenerations).toEqual([1]);
  expect(view.dom.querySelector(".cm-revision-1")?.textContent).toBe("abc");
  expect(redo(view)).toBe(true);
  expect(view.dom.querySelector(".cm-revision-2")).toBeNull();
  expect(live().ranges).toEqual([{ from: 0, to: 3, generation: 2 }]);
  const content = view.state.doc.toString();
  const bundle = packActoneBundle([{
    id: "pilot", name: "Pilot", fileName: "files/pilot.fountain", content, savedContent: content, revisions: live(),
  }], {});
  const script = unpackActoneBundle(bundle).scripts[0];
  const reopened = open(script.content, script.revisions!);
  expect(reopened.state.doc.toString()).toBe("new");
  expect(reopened.state.field(revisionField)?.revisions).toEqual(live());
  expect(reopened.dom.querySelector(".cm-revision-2")).toBeNull();
  await reviseSelection({ current: reopened }, { type: "visibility", generation: 2, ids: [1, 2] }, selection);
  expect(reopened.dom.querySelector(".cm-revision-2")?.textContent).toBe("new");
});

it("keeps the pass name accessible in focus mode and updates the viewport without native calls", () => {
  const view = open("abc\nxyz", {
    ...record, ranges: [...record.ranges, { from: 4, to: 7, generation: 2 }],
  });
  view.dom.classList.add("cm-line-focus-mode");
  view.dispatch({ selection: { anchor: 4 } });
  expect(view.contentDOM.getAttribute("aria-description")).toContain(catalog[1].name);
  view.dispatch({ effects: setDisplay.of({ ...view.state.field(displayField), symbols: false }) });
  expect(view.contentDOM.getAttribute("aria-description")).toContain(catalog[1].name);
  const stringify = vi.spyOn(view.state.doc, "toString");
  view.dispatch({ changes: { from: 7, insert: "!" }, userEvent: "input.type" });
  expect(stringify).not.toHaveBeenCalled();
  expect(revisionGenerations).not.toHaveBeenCalled();
  expect(view.dom.querySelector(".cm-revision-2")?.textContent).toBe("xyz");
  expect(view.dom.querySelector(".cm-revision-1")?.textContent).toBe("abc");
});

it("keeps folded action hidden and avoids measuring its revision spans", () => {
  const view = open("INT. ROOM\nHidden action\nEXT. CAR", {
    ...record, ranges: [{ from: 10, to: 23, generation: 2 }],
  });
  view.dispatch({ effects: foldEffect.of({ from: 9, to: 23 }) });
  const coords = vi.spyOn(view, "coordsAtPos");
  expect(view.dom.querySelector(".cm-foldPlaceholder")).toBeTruthy();
  expect(view.dom.querySelector(".cm-revision-2")).toBeNull();
  expect(visibleSymbols(view)).toEqual([]);
  expect(coords).not.toHaveBeenCalled();
  view.dispatch({ effects: setDisplay.of({ ...view.state.field(displayField), marks: false }) });
  expect(view.dom.querySelector(".cm-foldPlaceholder")).toBeTruthy();
  expect(view.state.doc.line(2).text).toBe("Hidden action");
});

it("pauses and resumes without rewriting the document or duplicating anchors", async () => {
  const view = open("abc");
  const toggle = () => reviseSelection({ current: view }, "tracking", { from: 0, to: 0 });
  await toggle();
  view.dispatch({ changes: { from: 0, insert: "X" } });
  await toggle();
  view.dispatch({ changes: { from: 0, to: 1 } });
  const live = view.state.field(revisionField)?.revisions;
  expect(live?.ranges).toEqual(record.ranges);
  expect(live?.anchors).toHaveLength(1);
  expect(view.state.field(catalogField)).toEqual(catalog);
});

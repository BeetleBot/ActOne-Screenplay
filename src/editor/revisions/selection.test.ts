import { originalPass } from "./management";
import { EditorView } from "@codemirror/view";
import { afterEach, expect, it, vi } from "vitest";
import { planRevisions } from "../../utils/revisionCore";
import { configureRevisions, revisionExtension, revisionField } from "./state";
import { revisionDisplay } from "./display";
import { reviseSelection } from "./selection";

vi.mock("../../utils/revisionCore", () => ({ planRevisions: vi.fn() }));
const selection = { from: 1, to: 4 };
const span = { ...selection, generation: 1 };
const views: EditorView[] = [];
function open(tracking = true) {
  const view = new EditorView({
    doc: "abcde", selection: { anchor: 1, head: 4 },
    extensions: [revisionExtension("show", "pilot", { ...originalPass(), tracking }), revisionDisplay],
  });
  views.push(view);
  return { current: view };
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  vi.resetAllMocks();
});

function nativeResponse(removals: typeof span[], ranges: typeof span[] = []) {
  vi.mocked(planRevisions).mockImplementationOnce(async ({ target, text, revisions }) => ({
    target, text, revisions: { ...revisions, removals, ranges }, edits: [], lineCounts: [],
    navigation: [], fragments: { removals: [], ranges: [], anchors: [] },
  }));
}

it("rejects removal when tracking is off, including a pause during planning", async () => {
  const editor = open(false);
  await reviseSelection(editor, "remove", selection);
  expect(planRevisions).not.toHaveBeenCalled();
  editor.current.dispatch(configureRevisions({ ...originalPass(), tracking: true }));
  nativeResponse([span]);
  const pending = reviseSelection(editor, "remove", selection);
  editor.current.dispatch(configureRevisions(originalPass()));
  await pending;
  expect(editor.current.state.field(revisionField)?.revisions?.removals).toEqual([]);
});

it("suggests removal while tracking and allows clearing while paused, keeping the original words", async () => {
  const editor = open();
  const view = editor.current;
  const record = () => view.state.field(revisionField)?.revisions;
  nativeResponse([span]);
  await reviseSelection(editor, "remove", selection);
  expect(planRevisions).toHaveBeenCalledWith(expect.objectContaining({
    action: { type: "mark", removal: true, generation: 1, selection },
  }), expect.any(Function));
  expect(record()?.tracking).toBe(true);
  view.dispatch(configureRevisions({ ...record()!, tracking: false }));
  expect(view.dom.querySelector(".cm-revision-removal")?.textContent).toBe("bcd");
  nativeResponse([]);
  await reviseSelection(editor, "clear", selection);
  expect(planRevisions).toHaveBeenLastCalledWith(expect.objectContaining({
    action: { type: "clear", selection },
  }), expect.any(Function));
  expect(view.dom.querySelector(".cm-revision-removal")).toBeNull();
  nativeResponse([], [span]);
  await reviseSelection(editor, "revise", selection);
  expect(planRevisions).toHaveBeenLastCalledWith(expect.objectContaining({
    action: { type: "mark", removal: false, generation: 1, selection },
  }), expect.any(Function));
  expect(record()?.ranges).toEqual([span]);
  expect(view.state.doc.toString()).toBe("abcde");
});

it("discards cancelled project saves and delayed responses after the selection changes", async () => {
  const editor = open();
  nativeResponse([span]);
  await reviseSelection(editor, "remove", selection, async () => false);
  expect(editor.current.state.field(revisionField)?.revisions).toEqual({ ...originalPass(), tracking: true });
  nativeResponse([span]);
  const pending = reviseSelection(editor, "remove", selection);
  editor.current.dispatch({ selection: { anchor: 0 } });
  await pending;
  expect(editor.current.state.field(revisionField)?.revisions).toEqual({ ...originalPass(), tracking: true });
});

it("maps a paused suggestion across typing and removes only its decoration when cleared", async () => {
  const editor = open();
  nativeResponse([span]);
  await reviseSelection(editor, "remove", selection);
  const view = editor.current;
  view.dispatch(configureRevisions({ ...view.state.field(revisionField)!.revisions!, tracking: false }));
  view.dispatch({ changes: { from: 2, insert: "!" } });
  const strikes = view.dom.querySelectorAll(".cm-revision-removal");
  expect(Array.from(strikes, node => node.textContent)).toEqual(["b", "cd"]);
  expect(view.state.doc.toString()).toBe("ab!cde");
});

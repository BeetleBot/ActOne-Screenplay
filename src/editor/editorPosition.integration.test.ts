import { createElement, StrictMode, useRef } from "react";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useCoreCodeMirror } from "./useCoreCodeMirror";
import { readEditorPosition } from "../utils/editorPosition";
import { flushPendingEditorEdits, rewriteOpenScreenplay } from "./pendingEdits";
import { undo } from "@codemirror/commands";
import { revisionField } from "./revisions/state";
import type { ScriptRevisions } from "../utils/bundleMetadata";

const app = vi.hoisted(() => ({
  activeScriptId: undefined as string | undefined,
  activeRevisions: undefined as ScriptRevisions | undefined,
  text: "", fileId: "first-session", path: "C:/file1.actone", script: "files/test.md", index: 0,
  setRawText: vi.fn(), setEditorView: vi.fn(), setActiveLineNumber: vi.fn(),
}));
vi.mock("../context", () => ({
  useDocumentText: () => app.text,
  useFileActions: () => ({ setRawText: app.setRawText }),
  useWorkspaceMetadata: () => ({
    activeScriptIndex: app.index, activeFileId: app.fileId, scriptFileName: app.script, filePath: app.path,
    activeScriptId: app.activeScriptId, activeRevisions: app.activeRevisions, isProse: app.script.endsWith(".md"),
  }),
  useParsedScreenplay: () => ({ screenplayText: app.text }),
  useUI: () => ({ typewriterMode: false, lineFocusEnabled: false, isZenMode: false, spellcheckEnabled: false }),
  useEditor: () => ({ setEditorView: app.setEditorView }),
  useCursor: () => ({ setActiveLineNumber: app.setActiveLineNumber }),
}));

// jsdom does not implement text geometry; these tests exercise state/lifecycle,
// not native WebView layout or font metrics.
Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });

const areas: HTMLElement[] = [];
function mount() {
  const area = document.createElement("div");
  area.className = "editor-scroll-area";
  const container = document.createElement("div");
  area.appendChild(container);
  document.body.appendChild(area);
  areas.push(area);
  const containerRef = { current: container };
  return { area, ...renderHook(() => useCoreCodeMirror({ containerRef }), { wrapper: StrictMode }) };
}

beforeEach(() => {
  localStorage.clear();
  app.fileId = "first-session";
  app.path = "C:/file1.actone";
  app.index = 0;
  app.activeScriptId = undefined;
  app.activeRevisions = undefined;
  vi.clearAllMocks();
});
afterEach(() => { for (const area of areas.splice(0)) area.remove(); });

it("flushes a burst of tracked changes with its original text and stable script identity", () => {
  app.script = "files/pilot.fountain";
  app.text = "abc";
  app.activeScriptId = "pilot";
  app.activeRevisions = {
    version: 1, tracking: true, activeGeneration: 2, removals: [], anchors: [], ranges: [],
  };
  const editor = mount();
  const view = editor.result.current.current!;
  act(() => {
    view.dispatch({ changes: { from: 1, insert: "x" } });
    view.dispatch({ changes: { from: 2, insert: "y" } });
    flushPendingEditorEdits();
  });
  expect(app.setRawText).toHaveBeenCalledWith("axybc", expect.objectContaining({
    scriptId: "pilot", revisionEdit: {
      previousContent: "abc", revisions: view.state.field(revisionField)?.revisions,
    },
  }));
  editor.unmount();
});

it("hydrates only the selected screenplay, including switches with identical text", () => {
  app.script = "files/a.fountain";
  app.text = "Action";
  app.activeScriptId = "a";
  app.activeRevisions = {
    version: 1, tracking: true, activeGeneration: 2, removals: [], anchors: [],
    ranges: [{ from: 0, to: 3, generation: 1 }],
  };
  const editor = mount();
  const live = () => editor.result.current.current!.state.field(revisionField, false);
  const first = live()!;
  expect(first.revisions).toEqual(app.activeRevisions);
  expect(first.revisions?.ranges).not.toBe(app.activeRevisions.ranges);
  app.activeScriptId = "b";
  app.script = "files/b.fountain";
  app.activeRevisions = undefined;
  editor.rerender();
  expect(live()?.target.documentId).toBe("b");
  expect(live()?.revisions).toBeUndefined();
  app.script = "files/notes.md";
  app.activeScriptId = "notes";
  editor.rerender();
  expect(live()).toBeUndefined();
  editor.unmount();
});

it("creates a fresh editor after switching types without retaining old undo history", () => {
  app.script = "files/prose.md";
  app.text = "Original prose";
  const prose = mount();
  act(() => prose.result.current.current!.dispatch({ changes: { from: app.text.length, insert: " edited" } }));
  prose.unmount();
  app.text = "INT. ROOM - DAY";
  app.script = "files/script.fountain";
  const script = mount();
  script.unmount();
  app.script = "files/prose.md";
  app.text = "Original prose edited";
  const restored = mount();
  act(() => { expect(undo(restored.result.current.current!)).toBe(false); });
  expect(restored.result.current.current!.state.doc.toString()).toBe("Original prose edited");
  restored.unmount();
  app.text = "Externally replaced prose";
  const replaced = mount();
  expect(replaced.result.current.current!.state.doc.toString()).toBe(app.text);
  act(() => { expect(undo(replaced.result.current.current!)).toBe(false); });
  replaced.unmount();
});

it.each(["md", "fountain"])("restores selection and scroll in a reopened %s document after another project", async extension => {
  app.script = `files/test.${extension}`;
  app.text = Array.from({ length: 90 }, (_, index) => extension === "md" ? `Prose line ${index + 1}` : `Action line ${index + 1}`).join("\n");
  const first = mount();
  const view = first.result.current.current!;
  const line40 = view.state.doc.line(40).from;
  act(() => { view.dispatch({ selection: { anchor: line40, head: line40 + 5 } }); });
  // Let initial layout restoration finish before simulating the user's scroll.
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
  document.dispatchEvent(new Event("wheel"));
  first.area.scrollTop = 640;
  first.area.scrollLeft = 12;
  act(() => flushPendingEditorEdits(app.fileId));
  expect(readEditorPosition(app.path, app.script)?.head).toBe(line40 + 5);
  first.unmount();

  app.path = "C:/other.actone";
  app.fileId = "other-session";
  const other = mount();
  other.unmount();
  app.path = "C:/file1.actone";
  app.fileId = "new-session-id";
  const reopened = mount();
  expect(reopened.result.current.current!.state.selection.main.anchor).toBe(line40);
  expect(reopened.result.current.current!.state.selection.main.head).toBe(line40 + 5);
  await waitFor(() => expect(reopened.area.scrollTop).toBe(640));
  expect(reopened.area.scrollLeft).toBe(12);
  expect(app.setActiveLineNumber).toHaveBeenLastCalledWith(39);
  expect(app.setRawText).not.toHaveBeenCalled();
  reopened.unmount();
});

it("saves the outgoing document before switching, and restores independent positions", async () => {
  app.script = "files/first.fountain";
  app.text = "INT. ROOM - DAY\n\nSome action here.";
  const editor = mount();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
  act(() => editor.result.current.current!.dispatch({ selection: { anchor: 22 } }));
  document.dispatchEvent(new Event("wheel"));
  editor.area.scrollTop = 150;
  app.script = "files/second.fountain";
  app.index = 1;
  app.text = "EXT. PARK - DAY\n\nOther action.";
  editor.rerender();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
  act(() => editor.result.current.current!.dispatch({ selection: { anchor: 17 } }));
  document.dispatchEvent(new Event("wheel"));
  editor.area.scrollTop = 350;
  app.script = "files/first.fountain";
  app.index = 0;
  app.text = "INT. ROOM - DAY\n\nSome action here.";
  editor.rerender();
  expect(editor.result.current.current!.state.selection.main.head).toBe(22);
  await waitFor(() => expect(editor.area.scrollTop).toBe(150));
  expect(readEditorPosition(app.path, "files/second.fountain")?.head).toBe(17);
  editor.unmount();
});

it("clamps an old selection when the saved document has become shorter", () => {
  app.script = "files/shorter.md";
  app.text = "A long original document with a selection near the end.";
  const first = mount();
  act(() => first.result.current.current!.dispatch({ selection: { anchor: 30, head: 40 } }));
  first.unmount();
  app.text = "Short";
  app.fileId = "reopened-shorter";
  const reopened = mount();
  expect(reopened.result.current.current!.state.selection.main.anchor).toBe(5);
  expect(reopened.result.current.current!.state.selection.main.head).toBe(5);
  reopened.unmount();
});


it("restores both prose and screenplay positions when switching editor types inside one project", async () => {
  const documents = [
    { name: "files/test.md", text: "Prose document with its own position", cursor: 20, scroll: 250 },
    { name: "files/script.fountain", text: "INT. ROOM - DAY\n\nAction here.", cursor: 24, scroll: 600 },
  ];
  for (const doc of documents) {
    app.script = doc.name;
    app.text = doc.text;
    const editor = mount();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
    act(() => editor.result.current.current!.dispatch({ selection: { anchor: doc.cursor } }));
    document.dispatchEvent(new Event("wheel"));
    editor.area.scrollTop = doc.scroll;
    editor.unmount();
  }
  for (const doc of documents) {
    app.script = doc.name;
    app.text = doc.text;
    const editor = mount();
    expect(editor.result.current.current!.state.selection.main.head).toBe(doc.cursor);
    await waitFor(() => expect(editor.area.scrollTop).toBe(doc.scroll));
    editor.unmount();
  }
});


it.each(["md", "fountain"])("saves the %s viewport before React removes its scrollable content", async extension => {
  app.script = `files/remove.${extension}`;
  app.text = "A document being closed or replaced by another editor type.";
  function EditorFixture() {
    const containerRef = useRef<HTMLDivElement | null>(null);
    useCoreCodeMirror({ containerRef });
    return createElement("div", { className: "editor-scroll-area" }, createElement("div", { ref: containerRef }));
  }
  const editor = render(createElement(EditorFixture));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
  const area = editor.container.querySelector<HTMLElement>(".editor-scroll-area")!;
  let top = 640;
  // Real browsers clamp when removed content no longer supplies scroll height.
  Object.defineProperty(area, "scrollTop", {
    get: () => area.isConnected ? top : 0,
    set: (value: number) => { top = value; },
  });
  editor.unmount();
  expect(area.scrollTop).toBe(0);
  expect(readEditorPosition(app.path, app.script)?.scrollTop).toBe(640);
});

it("keeps the reader on the same line across translation checkpoints", () => {
  app.script = "files/translation.fountain";
  app.activeScriptId = "translation";
  app.text = Array.from({ length: 100 }, (_, i) => "Action " + i).join("\n");
  const editor = mount();
  const view = editor.result.current.current!;
  act(() => view.dispatch({ selection: { anchor: view.state.doc.line(65).from + 3 } }));
  for (const [index, top] of [640, 850].entries()) {
    editor.area.scrollTop = top;
    const lines = view.state.doc.toString().split("\n");
    lines[index] = "அவள் கதவைத் திறக்கிறாள்.";
    act(() => {
      expect(rewriteOpenScreenplay(app.fileId, "translation", lines.join("\n"), true)).toBe(true);
    });
    expect(view.state.selection.main.head).toBe(view.state.doc.line(65).from + 3);
    expect(editor.area.scrollTop).toBe(top);
  }
  editor.unmount();
});

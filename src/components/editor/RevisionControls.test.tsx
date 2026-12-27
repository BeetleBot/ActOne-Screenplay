import { open as selectFile } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { history, undo, redo } from "@codemirror/commands";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { revisionExtension, revisionField } from "../../editor/revisions/state";
import * as displayPlugin from "../../editor/revisions/display";
import { revisionDisplay, setCatalog, displayField } from "../../editor/revisions/display";
import { openRevisions, originalPass, type RevisionPanel } from "../../editor/revisions/management";
import { compareScreenplays, planRevisions } from "../../utils/revisionCore";
import { RevisionControls } from "./RevisionControls";

const mock = vi.hoisted(() => ({
  addScript: vi.fn(), duplicateScript: vi.fn(), persistScriptRevisions: vi.fn(), path: "pilot.actone", index: 0,
  scripts: [
    { id: "pilot", name: "Pilot", content: "Keep cut" },
    { id: "episode", name: "Episode", content: "Other" },
  ],
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../context", () => ({ useFile: () => ({
  ...mock, activeFileId: "series", files: [{ id: "series", filePath: mock.path, activeScriptIndex: mock.index, scripts: mock.scripts }],
}) }));
vi.mock("../../utils/revisionCore", () => ({ compareScreenplays: vi.fn(), planRevisions: vi.fn(), revisionGenerations: vi.fn() }));
const passes = ["White", "Blue", "Pink", "Yellow", "Green", "Goldenrod", "Buff", "Rose", "Cherry"]
  .map((name, id) => ({ id, name, symbol: "*".repeat(id) }));
const marked = {
  ...originalPass(), tracking: true, activeGeneration: 2, firstActivatedAt: "2026-02-28T12:00:00+05:30",
  dates: { 1: "2026-02-28", 2: "2026-03-01" }, visibleGenerations: [2], pdfGenerations: [1, 2],
  ranges: [{ from: 0, to: 4, generation: 1 }], removals: [{ from: 4, to: 8, generation: 2 }],
};
const views: EditorView[] = [];
function open(data = originalPass(), id = "pilot", preload = true) {
  const view = new EditorView({
    doc: "Keep cut", extensions: [history(), revisionExtension("series", id, data), revisionDisplay,
      EditorView.updateListener.of(update => {
        if (update.docChanged || update.selectionSet || update.startState.field(revisionField) !== update.state.field(revisionField))
          window.dispatchEvent(new Event("actone-revision-update"));
      })],
  });
  vi.spyOn(view, "coordsAtPos").mockReturnValue(null);
  views.push(view);
  if (preload) view.dispatch({ effects: setCatalog.of(passes) });
  return view;
}
const record = (view: EditorView) => view.state.field(revisionField)!.revisions!;
const show = (panel: RevisionPanel) => act(() => openRevisions("series", "pilot", panel));
async function click(name: string) {
  const action = name;
  const actions = ["Start Another Pass", "Convert Revisions", "Remove Marks", "Commit Revisions", "Open Diff Viewer"];
  if (actions.includes(action) && !screen.queryByRole("button", { name: action })) {
    fireEvent.click(await screen.findByRole("button", { name: "Pass actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: action }));
    return;
  }
  fireEvent.click(await screen.findByRole("button", { name: action }));
}
function preferences() {
  const gear = screen.getByRole("button", { name: "Display settings" });
  if (gear.getAttribute("aria-expanded") === "false") fireEvent.click(gear);
}
beforeEach(() => {
  // jsdom lacks the Range geometry used by CodeMirror when scrolling to marks.
  if (!Range.prototype.getClientRects) Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true, value: () => [],
  });
  if (!Range.prototype.getBoundingClientRect) Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true, value: () => new DOMRect(),
  });
  mock.index = 0;
  mock.path = "pilot.actone";
  mock.duplicateScript.mockResolvedValue("Duplicate");
  mock.persistScriptRevisions.mockResolvedValue(true);
  vi.mocked(planRevisions).mockImplementation(async ({ text, target, revisions, action }) => {
    const commit = action.type === "commit";
    return {
      target, text: commit ? "Keep" : text,
      revisions: commit ? originalPass() : { ...revisions, tracking: true, firstActivatedAt: marked.firstActivatedAt },
      edits: commit ? [{ from: 4, to: 8, insert: "" }] : [],
      lineCounts: [], navigation: [], fragments: { ranges: [], removals: [], anchors: [] },
    };
  });
});
afterEach(() => {
  mock.scripts[1].content = "Other";
  cleanup();
  for (const view of views.splice(0)) view.destroy();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("opens from a keyboard command, names the target and keeps a named inactive copy by default", async () => {
  const view = open();
  render(<RevisionControls view={view} />);
  show("tracking");
  expect(await screen.findByRole("heading", { name: /Start Tracking.*Pilot/ })).toBeVisible();
  expect(screen.getByLabelText("Keep a duplicate")).toBeChecked();
  expect(screen.getByRole("combobox")).toHaveTextContent("Blue");
  const field = screen.getByLabelText<HTMLInputElement>("Duplicate name");
  fireEvent.focus(field);
  expect(field.selectionEnd).toBe(field.value.length);
  expect(field.selectionStart).toBe(0);
  fireEvent.change(field, { target: { value: " " } });
  expect(screen.getByRole("button", { name: "Start Tracking" })).toBeDisabled();
  fireEvent.change(field, { target: { value: "Production draft" } });
  await act(async () => { await click("Start Tracking"); });
  await waitFor(() => expect(record(view).tracking).toBe(true));
  expect(mock.duplicateScript).toHaveBeenCalledWith(0, "Production draft", false);
  expect(record(view).activeGeneration).toBe(1);
  expect(view.state.doc.toString()).toBe("Keep cut");
});

it("offers an optional later copy and cancels without changing the pass", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("quick");
  await click("Start Another Pass");
  expect(screen.getByLabelText("Keep a duplicate")).not.toBeChecked();
  await click("Cancel");
  expect(record(view)).toEqual(marked);
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(planRevisions).not.toHaveBeenCalled();
});

it("changes visibility independently of tracking and navigates to the visible pass", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("quick");
  fireEvent.click(screen.getByLabelText("Show all passes"));
  expect(record(view).visibleGenerations).toHaveLength(8);
  fireEvent.click(screen.getByLabelText("Show all passes"));
  expect(record(view).visibleGenerations).toEqual([]);
  expect(record(view).tracking).toBe(true);
  fireEvent.click(screen.getByLabelText("Show all passes"));
  expect(record(view).visibleGenerations).toHaveLength(8);
  preferences();
  fireEvent.click(screen.getByLabelText("Show Marks"));
  expect(view.state.field(displayField).marks).toBe(false);
  fireEvent.click(screen.getByLabelText("Track revisions"));
  expect(record(view).tracking).toBe(false);
  expect(record(view).ranges).toEqual(marked.ranges);
  fireEvent.click(screen.getByLabelText("Track revisions"));
  expect(record(view).tracking).toBe(true);
  preferences();
  fireEvent.click(screen.getByLabelText("Active pass only"));
  await click("Next revision");
  expect(view.state.selection.main.from).toBe(4);
});

it("requires a project before activation and respects cancellation", async () => {
  mock.path = "pilot.fountain";
  mock.persistScriptRevisions.mockResolvedValue(false);
  const view = open();
  render(<RevisionControls view={view} />);
  show("start");
  await act(async () => { await click("Start Tracking"); });
  await waitFor(() => expect(screen.getByRole("button", { name: "Start Tracking" })).toBeEnabled());
  expect(mock.persistScriptRevisions).toHaveBeenCalled();
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(planRevisions).not.toHaveBeenCalled();
  expect(record(view).tracking).toBe(false);
});

it.each(["start", "commit"] as const)("keeps changes out of the editor when %s duplication fails", async panel => {
  const view = open(panel === "start" ? originalPass() : marked);
  const before = view.state;
  mock.duplicateScript.mockResolvedValue(null);
  render(<RevisionControls view={view} />);
  show(panel);
  await click(panel === "start" ? "Start Tracking" : "Commit Revisions");
  expect(await screen.findByRole("alert")).toHaveTextContent(/duplicated/);
  expect(view.state).toBe(before);
  expect(undo(view)).toBe(false);
});

it("commits both passes after preserving a marked copy and restores all metadata with undo", async () => {
  const view = open(marked);
  let duplicate;
  mock.duplicateScript.mockImplementation(async () => {
    duplicate = structuredClone(record(view));
    return "Marked";
  });
  render(<RevisionControls view={view} />);
  show("commit");
  expect(await screen.findByText(/revised line/)).toHaveTextContent("1 revised line");
  expect(screen.getByText(/Blue/)).toBeVisible();
  expect(screen.getByText(/Pink/)).toBeVisible();
  expect(screen.getByLabelText("Keep a duplicate")).toBeChecked();
  await click("Commit Revisions");
  await waitFor(() => expect(view.state.doc.toString()).toBe("Keep"));
  expect(duplicate).toEqual(marked);
  expect(record(view)).toEqual(originalPass());
  act(() => { undo(view); });
  expect(view.state.doc.toString()).toBe("Keep cut");
  expect(record(view)).toEqual(marked);
  act(() => { redo(view); });
  expect(record(view)).toEqual(originalPass());
});

it.each(["Convert Revisions", "Remove Marks", "Commit Revisions"])("previews %s and supports Escape", async title => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("quick");
  await click(title);
  if (title.startsWith("Commit")) expect(screen.getByText(/^suggested cut/)).toHaveTextContent("1 suggested cut");
  else expect(screen.getByText(/affected marks/)).toBeVisible();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("heading", { name: new RegExp(title) })).toBeNull());
  expect(planRevisions).not.toHaveBeenCalled();
  expect(record(view)).toEqual(marked);
});

it("invalidates confirmation on selection changes and closes when switching screenplays", async () => {
  const first = open(marked);
  const mounted = render(<RevisionControls view={first} />);
  show("commit");
  await screen.findByRole("heading", { name: /Commit Revisions/ });
  act(() => first.dispatch({ selection: { anchor: 3 } }));
  expect(screen.getByRole("alert")).toHaveTextContent(/changed/);
  mock.index = 1;
  const second = open(originalPass(), "episode");
  mounted.rerender(<RevisionControls view={second} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "Commit Revisions" })).toBeNull();
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(record(first)).toEqual(marked);
});

it("hides revision controls for documents without a screenplay field", () => {
  const view = new EditorView({ doc: "Notes" });
  views.push(view);
  render(<RevisionControls view={view} />);
  expect(screen.queryByRole("button")).toBeNull();
});


it("switches passes without committing or copying and handles arrow-key navigation", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("quick");
  const picker = await screen.findByRole("combobox");
  fireEvent.keyDown(picker, { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /Blue/ }));
  expect(record(view).activeGeneration).toBe(1);
  expect(record(view).removals).toEqual(marked.removals);
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(planRevisions).not.toHaveBeenCalled();
});

it("closes while the same editor is waiting for the next screenplay", async () => {
  const first = open(marked);
  const mounted = render(<RevisionControls view={first} />);
  show("quick");
  await screen.findByRole("dialog", { name: /Pilot/ });
  mock.index = 1;
  mounted.rerender(<RevisionControls view={first} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  const second = open(originalPass(), "episode");
  act(() => first.setState(second.state));
  mounted.rerender(<RevisionControls view={first} />);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("cancels an in-flight operation when the user switches documents", async () => {
  const first = open(marked);
  const mounted = render(<RevisionControls view={first} />);
  let resolve!: () => void;
  const gate = new Promise<void>(done => { resolve = done; });
  const plan = vi.mocked(planRevisions).getMockImplementation()!;
  vi.mocked(planRevisions).mockImplementationOnce(async (...args) => {
    await gate;
    return plan(...args);
  });
  show("commit");
  await click("Commit Revisions");
  await waitFor(() => expect(planRevisions).toHaveBeenCalledTimes(1));
  mock.index = 1;
  const other = open(originalPass(), "episode");
  mounted.rerender(<RevisionControls view={other} />);
  await act(async () => { resolve(); await gate; });
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(record(first)).toEqual(marked);
  expect(record(other)).toEqual(originalPass());
});

it.each(["convert", "remove"] as const)("confirms %s against the captured selection with one undoable command", async type => {
  const view = open(marked);
  act(() => view.dispatch({ selection: { anchor: 4, head: 6 } }));
  const revised = { ...marked, removals: [{ from: 6, to: 8, generation: 2 }],
    activeGeneration: 2 };
  vi.mocked(planRevisions).mockImplementationOnce(async ({ text, target }) => ({
    target, text, revisions: revised, edits: [], lineCounts: [], navigation: [],
    fragments: { ranges: [], removals: [], anchors: [] },
  }));
  render(<RevisionControls view={view} />);
  show("quick");
  const caption = { convert: "Convert Revisions", remove: "Remove Marks" }[type];
  await click(caption);
  await act(async () => { await click(caption); });
  await waitFor(() => expect(record(view)).toEqual(revised));
  const action = vi.mocked(planRevisions).mock.calls[0][0].action;
  expect(action).toEqual({
    type, generation: 2, ...(type === "convert" ? { target: 1 } : {}),
    selection: { from: 4, to: 6 },
  });
  act(() => { expect(undo(view)).toBe(true); });
  expect(record(view)).toEqual(marked);
  expect(view.state.doc.toString()).toBe("Keep cut");
  act(() => { expect(redo(view)).toBe(true); });
  expect(record(view)).toEqual(revised);
});


it("verifies the quick controls, editable dates, pass picker, screen filters and comparison launch", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  expect(screen.queryByRole("button", { name: /Revisions/ })).toBeNull();
  show("quick");
  expect(await screen.findByRole("dialog", { name: /Pilot/ })).toBeVisible();
  const tools = screen.getByRole("group", { name: "Revision tools" });
  expect(tools).toContainElement(screen.getByRole("button", { name: "Pass actions" }));
  expect(screen.getByRole("combobox", { name: /Active Pass/ })).toHaveTextContent("Pink");
  expect(screen.getByLabelText("Track revisions")).toBeChecked();
  expect(screen.queryByRole("button", { name: "Manage Revisions" })).toBeNull();
  const date = await screen.findByLabelText("Blue revision date");
  fireEvent.change(date, { target: { value: "2026-04-19" } });
  expect(record(view).dates?.[1]).toBe("2026-04-19");
  expect(screen.getAllByRole("checkbox").length).toBeGreaterThanOrEqual(8);
  vi.mocked(compareScreenplays).mockResolvedValue([
    { kind: "delete", originalFrom: 0, originalTo: 5, modifiedFrom: 0, modifiedTo: 0 },
    { kind: "insert", originalFrom: 5, originalTo: 5, modifiedFrom: 0, modifiedTo: 8 },
  ]);
  await click("Open Diff Viewer");
  expect(await screen.findByRole("heading", { name: "Diff Viewer" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Swap drafts" })).toBeEnabled();
  expect(await screen.findByText("Other", { selector: "[data-change-index]" })).toBeVisible();
  expect(screen.getByRole("textbox", { name: /Read-only screenplay/ })).toHaveTextContent("Keep cut");
});

it("can wrap backwards across visible marks while preserving hidden passes", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("previous");
  await waitFor(() => expect(view.state.selection.main.from).toBe(4));
  expect(record(view).visibleGenerations).toEqual([2]);
  expect(record(view).ranges).toEqual(marked.ranges);
});

it("keeps the working screenplay intact when a late plan is rejected", async () => {
  const view = open(marked);
  vi.mocked(planRevisions).mockResolvedValueOnce(undefined);
  render(<RevisionControls view={view} />);
  show("commit");
  await act(async () => { await click("Commit Revisions"); });
  expect(await screen.findByRole("alert")).toHaveTextContent(/changed/);
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(view.state.doc.toString()).toBe("Keep cut");
  expect(record(view)).toEqual(marked);
});


it("supports starting without a duplicate and covers all eight pass rows", async () => {
  const view = open();
  render(<RevisionControls view={view} />);
  show("start");
  fireEvent.click(await screen.findByLabelText("Keep a duplicate"));
  await act(async () => { await click("Start Tracking"); });
  await waitFor(() => expect(record(view).tracking).toBe(true));
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  show("quick");
  expect(await screen.findAllByLabelText(/revision date$/)).toHaveLength(8);
  expect(screen.getByLabelText("Track revisions")).toBeChecked();
});

it("cancels the commit preview without a copy or transaction", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("commit");
  await click("Cancel");
  expect(planRevisions).not.toHaveBeenCalled();
  expect(mock.duplicateScript).not.toHaveBeenCalled();
  expect(record(view)).toEqual(marked);
  expect(undo(view)).toBe(false);
});

it("enables tracking and the pass picker on first open when the native catalog arrives late", async () => {
  let resolve!: (value: typeof passes) => void;
  const loading = new Promise<typeof passes>(done => { resolve = done; });
  vi.spyOn(displayPlugin, "loadCatalog").mockReturnValue(loading);
  const view = open(originalPass(), "pilot", false);
  render(<RevisionControls view={view} />);
  show("quick");
  const switchInput = await screen.findByLabelText("Track revisions");
  expect(switchInput).toBeDisabled();
  await act(async () => { resolve(passes); await loading; });
  expect(switchInput).toBeEnabled();
  const picker = screen.getByRole("combobox");
  expect(picker).toHaveTextContent("Blue");
  expect(picker.querySelector('[data-pass-dot="1"]')).toBeVisible();
  fireEvent.mouseDown(picker);
  await screen.findByRole("option", { name: /Pink/ });
  const menu = screen.getAllByRole("option");
  expect(menu).toHaveLength(8);
  for (const [index, option] of menu.entries()) {
    expect(option.querySelector("[data-pass-dot]")).toHaveAttribute("data-pass-dot", String(index + 1));
  }
  fireEvent.click(menu[1]);
  expect(picker.querySelector('[data-pass-dot="2"]')).toBeVisible();
  expect(record(view).activeGeneration).toBe(2);
  expect(picker).toHaveTextContent("Pink");
  fireEvent.click(switchInput);
  expect(await screen.findByRole("heading", { name: /Start Tracking/ })).toBeVisible();
  expect(screen.getByRole("combobox")).toHaveTextContent("Pink");
  await act(async () => { await click("Start Tracking"); });
  await waitFor(() => expect(screen.getByLabelText("Track revisions")).toBeChecked());
  expect(record(view).activeGeneration).toBe(2);
  expect(record(view).tracking).toBe(true);
});

it("updates every checkbox and the editor immediately without a selection or document change", async () => {
  const view = open({ ...marked, visibleGenerations: undefined });
  render(<RevisionControls view={view} />);
  show("quick");
  await screen.findByRole("dialog", { name: /Pilot/ });
  const check = (name: string | RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
  preferences();
  const options = {
    marks: "Show Marks", underline: "Underlines", color: "Colored Text", symbols: "Margin Symbols",
  };
  const source = view.state.doc;
  const selection = view.state.selection;
  for (const [field, name] of Object.entries(options)) {
    const before = check(name).checked;
    fireEvent.click(check(name));
    expect(check(name).checked).toBe(!before);
    expect(view.state.field(displayField)[field as keyof typeof options]).toBe(!before);
    if (field === "marks") expect(view.dom.querySelector(".cm-revision-1")).toBeNull();
    fireEvent.click(check(name));
    expect(check(name).checked).toBe(before);
    expect(view.dom.querySelector(".cm-revision-1")?.textContent).toBe("Keep");
  }
  for (const pass of passes.slice(1)) {
    const input = check(new RegExp("^" + pass.name));
    expect(input).toBeChecked();
    fireEvent.click(input);
    expect(input).not.toBeChecked();
    expect(record(view).visibleGenerations).not.toContain(pass.id);
  }
  fireEvent.click(screen.getByLabelText("Show all passes"));
  expect(record(view).visibleGenerations).toEqual([1,2,3,4,5,6,7,8]);
  for (const pass of passes.slice(1)) expect(check(new RegExp("^" + pass.name))).toBeChecked();
  fireEvent.click(screen.getByLabelText("Show all passes"));
  expect(record(view).visibleGenerations).toEqual([]);
  expect(view.dom.querySelector(".cm-revision-1")).toBeNull();
  expect(view.dom.querySelector(".cm-revision-removal")).toBeNull();
  for (const pass of passes.slice(1)) expect(check(new RegExp("^" + pass.name))).not.toBeChecked();
  expect(record(view).tracking).toBe(true);
  expect(view.state.doc).toBe(source);
  expect(view.state.selection.eq(selection)).toBe(true);
});

it("keeps options open during navigation and tracking, then closes on script switch", async () => {
  const view = open({ ...marked, visibleGenerations: undefined });
  const mounted = render(<RevisionControls view={view} />);
  show("quick");
  await click("Next revision");
  expect(view.state.selection.main.from).toBe(0);
  await click("Next revision");
  expect(view.state.selection.main.from).toBe(4);
  await click("Previous revision");
  expect(view.state.selection.main.from).toBe(0);
  preferences();
  fireEvent.click(screen.getByLabelText("Active pass only"));
  expect(screen.getByLabelText("Active pass only")).toBeChecked();
  await click("Next revision");
  expect(view.state.selection.main.from).toBe(4);
  fireEvent.click(screen.getByLabelText("Track revisions"));
  expect(screen.getByLabelText("Track revisions")).not.toBeChecked();
  expect(record(view).tracking).toBe(false);
  fireEvent.click(screen.getByLabelText("Track revisions"));
  expect(screen.getByLabelText("Track revisions")).toBeChecked();
  mock.index = 1;
  const second = open(originalPass(), "episode");
  mounted.rerender(<RevisionControls view={second} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  act(() => openRevisions("series", "episode", "quick"));
  expect(await screen.findByRole("dialog", { name: /Episode/ })).toBeVisible();
  expect(screen.getByLabelText("Track revisions")).not.toBeChecked();
  expect(screen.getByRole("combobox")).toHaveTextContent("Blue");
  expect(record(view).activeGeneration).toBe(2);
  expect(record(view).tracking).toBe(true);
});

it("keeps the same pinned toolbar when suggesting a cut or clearing it", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("quick");
  await click("Minify and pin");
  const bar = screen.getByRole("group", { name: /Pinned revisions/ });
  act(() => view.dispatch({ selection: { anchor: 1, head: 4 } }));
  for (const action of ["remove", "clear"] as const) {
    await act(async () => show(action));
    expect(planRevisions).toHaveBeenCalledWith(expect.objectContaining({
      action: expect.objectContaining({ type: action === "remove" ? "mark" : "clear", selection: { from: 1, to: 4 } }),
    }), expect.any(Function));
    expect(screen.getByRole("group", { name: /Pinned revisions/ })).toBe(bar);
    expect(screen.queryByRole("dialog")).toBeNull();
  }
});

it("pins review tools, navigates, pauses, previews commit and restores the full window", async () => {
  const view = open({ ...marked, visibleGenerations: undefined });
  render(<RevisionControls view={view} />);
  show("quick");
  await click("Pass actions");
  expect(screen.queryByText("Downgrade Revisions")).toBeNull();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await click("Minify and pin");
  expect(screen.queryByRole("dialog")).toBeNull();
  const toolbar = screen.getByRole("group", { name: /Pinned revisions/ });
  expect(toolbar).toHaveTextContent("Tracking");
  expect(toolbar).not.toHaveTextContent("Pink");
  expect(toolbar.querySelector('[data-pass-dot="2"]')).toBeVisible();
  await click("Next revision");
  expect(screen.getByText("1 of 2")).toBeVisible();
  await click("Previous revision");
  expect(screen.getByText("2 of 2")).toBeVisible();
  show("pause");
  expect(record(view).tracking).toBe(false);
  expect(screen.getByRole("button", { name: "Resume tracking" })).toBeVisible();
  show("resume");
  expect(record(view).tracking).toBe(true);
  await click("Pause tracking");
  await click("Resume tracking");
  await click("Commit");
  expect(screen.getByRole("heading", { name: /Commit Revisions/ })).toBeVisible();
  expect(planRevisions).not.toHaveBeenCalled();
  await click("Cancel");
  await click("Open Revision Options");
  expect(screen.getByRole("dialog", { name: /Pilot/ })).toBeVisible();
  expect(record(view).ranges).toEqual(marked.ranges);
});

it("offers first activation from a clean pinned screenplay and closes the toolbar without editing", async () => {
  const view = open();
  render(<RevisionControls view={view} />);
  show("quick");
  await click("Minify and pin");
  expect(screen.queryByRole("button", { name: "Next revision" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Commit" })).toBeNull();
  await click("Start tracking");
  expect(screen.getByLabelText("Keep a duplicate")).toBeChecked();
  await click("Cancel");
  await click("Close pinned revisions");
  expect(screen.queryByRole("group", { name: /Pinned revisions/ })).toBeNull();
  expect(planRevisions).not.toHaveBeenCalled();
});

it("fades the pinned toolbar while typing and returns to idle after the last input", async () => {
  const view = open(marked);
  render(<RevisionControls view={view} />);
  show("quick");
  await click("Minify and pin");
  const toolbar = screen.getByRole("group", { name: /Pinned revisions/ });
  expect(toolbar).toHaveStyle({ opacity: "1" });
  vi.useFakeTimers();
  try {
    fireEvent.input(view.contentDOM);
    expect(toolbar).toHaveStyle({ opacity: "0.25" });
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.input(view.contentDOM);
    act(() => vi.advanceTimersByTime(1000));
    expect(toolbar).toHaveStyle({ opacity: "0.25" });
    act(() => vi.advanceTimersByTime(500));
    expect(toolbar).toHaveStyle({ opacity: "1" });
  } finally {
    vi.useRealTimers();
  }
});

function compareDrafts(initial = originalPass()) {
  const view = open(initial);
  vi.mocked(compareScreenplays).mockResolvedValue([
    { kind: "delete", originalFrom: 0, originalTo: 5, modifiedFrom: 0, modifiedTo: 0, words: 1 },
    { kind: "insert", originalFrom: 5, originalTo: 5, modifiedFrom: 0, modifiedTo: 8, words: 2 },
  ]);
  render(<RevisionControls view={view} />);
  show("compare");
  return view;
}

it("renders screenplay cues in the read-only editor and swaps comparison drafts", async () => {
  const view = open();
  const text = "INT. ROOM - DAY\n\nMAYA\nHello.";
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  vi.mocked(compareScreenplays).mockResolvedValue([{ kind: "insert", originalFrom: 0, originalTo: 0, modifiedFrom: 0, modifiedTo: text.length }]);
  render(<RevisionControls view={view} />);
  show("compare");
  const reader = await screen.findByRole("textbox", { name: /Read-only screenplay/ });
  expect(reader.closest(".editor-paper")).toBeTruthy();
  expect(reader.querySelector(".cm-fountain-heading")).toHaveTextContent("INT. ROOM - DAY");
  expect(reader.querySelector(".cm-fountain-character")).toHaveTextContent("MAYA");
  expect(reader.querySelector(".cm-fountain-dialogue")).toHaveTextContent("Hello.");
  expect(screen.getByRole("button", { name: "Original draft: Episode" })).toBeVisible();
  vi.mocked(compareScreenplays).mockResolvedValueOnce([]);
  await click("Swap drafts");
  await waitFor(() => expect(compareScreenplays).toHaveBeenLastCalledWith(text, "Other", false));
  expect(screen.getByRole("button", { name: "Modified draft: Episode" })).toBeVisible();
});

it("keeps the unsaved editor independent through comparison, navigation, copy and both full texts", async () => {
  const view = open();
  view.dispatch({ changes: { from: 8, insert: "!" } });
  const clipboard = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });
  vi.mocked(compareScreenplays).mockResolvedValue([
    { kind: "delete", originalFrom: 0, originalTo: 5, modifiedFrom: 0, modifiedTo: 0 },
    { kind: "equal", originalFrom: 5, originalTo: 5, modifiedFrom: 0, modifiedTo: 5 },
    { kind: "insert", originalFrom: 5, originalTo: 5, modifiedFrom: 5, modifiedTo: 9 },
  ]);
  const previous = view.state;
  render(<RevisionControls view={view} />);
  show("compare");
  const reader = () => screen.getByRole("textbox", { name: /Read-only screenplay/ });
  await screen.findByRole("textbox", { name: /Read-only screenplay/ });
  expect(compareScreenplays).toHaveBeenCalledWith("Other", "Keep cut!", false);
  expect(screen.getByRole("status")).toHaveTextContent("1 of 2");
  await click("Next change");
  expect(screen.getByRole("status")).toHaveTextContent("2 of 2");
  await click("Previous change");
  for (const mode of ["Original","Modified","Compare"]) {
    await click(mode);
    const content = reader();
    expect(content).toHaveAttribute("aria-readonly","true");
    expect(content).toHaveAttribute("contenteditable","false");
    const before = content.textContent;
    fireEvent.keyDown(content,{ key: "Delete" });
    fireEvent.keyDown(content,{ key: "b", ctrlKey: true });
    fireEvent.compositionStart(content);
    fireEvent.compositionEnd(content,{ data: "x" });
    expect(fireEvent.paste(content)).toBe(false);
    expect(fireEvent.cut(content)).toBe(false);
    expect(fireEvent.drop(content)).toBe(false);
    expect(content.textContent).toBe(before);
    if (mode !== "Compare") await click("Copy " + mode);
  }
  expect(clipboard.mock.calls).toEqual([["Other"],["Keep cut!"]]);
  const originalScripts = structuredClone(mock.scripts);
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  try {
    vi.mocked(selectFile).mockResolvedValueOnce(null).mockResolvedValueOnce("C:/scripts/outside.fountain");
    vi.mocked(invoke).mockResolvedValue("Other");
    fireEvent.click(screen.getByRole("button", { name: "Open external Original" }));
    await waitFor(() => expect(selectFile).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "Open external Original" })).toBeEnabled());
    expect(compareScreenplays).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Open external Original" }));
    await waitFor(() => expect(compareScreenplays).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/outside.fountain/)).toBeVisible();
    expect(compareScreenplays).toHaveBeenLastCalledWith("Other", "Keep cut!", false);
    await click("Next change");
    await click("Original");
    expect(reader().textContent).toBe("Other");
    expect(screen.getByRole("button", { name: "Go to Editor" })).toBeDisabled();
    await click("Modified");
    expect(reader().textContent).toBe("Keep cut!");
    expect(screen.getByRole("button", { name: "Generate Revisions" })).toBeEnabled();
    vi.mocked(invoke).mockRejectedValueOnce("File unavailable");
    fireEvent.focus(window);
    expect(await screen.findByText(/File unavailable/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Generate Revisions" })).toBeDisabled();
  } finally {
    Reflect.deleteProperty(window, "__TAURI_INTERNALS__");
  }
  await click("Back");
  expect(mock.scripts).toEqual(originalScripts);
  expect(view.state).toBe(previous);
  expect(mock.addScript).not.toHaveBeenCalled();
  expect(mock.persistScriptRevisions).not.toHaveBeenCalled();
});

it("applies a replacement once as undoable Blue metadata with tracking off", async () => {
  const view = compareDrafts();
  const before = record(view);
  const blue = { ...before, ranges: [{ from: 0, to: 8, generation: 1 }] };
  vi.mocked(planRevisions).mockImplementation(async ({ text, target }) => ({
    target, text, revisions: blue, edits: [], lineCounts: [], navigation: [], fragments: blue,
  }));
  await click("Generate Revisions");
  expect(await screen.findByText(/0 deletion anchors/)).toBeVisible();
  await click("Apply Marks");
  await waitFor(() => expect(record(view)).toEqual(blue));
  expect(planRevisions).toHaveBeenCalledWith(expect.objectContaining({
    action: { type: "generate", generation: 1, ranges: [{ from:0, to:8 }], anchors: [], replaceConflicts:false },
  }),expect.any(Function));
  expect(view.state.doc.toString()).toBe("Keep cut");
  act(() => { expect(undo(view)).toBe(true); });
  expect(record(view)).toEqual(before);
  act(() => { expect(redo(view)).toBe(true); });
  expect(record(view)).toEqual(blue);
  expect(view.state.doc.toString()).toBe("Keep cut");
});

it("protects pending cuts and invalidates both confirmation and result on a live change", async () => {
  const view = compareDrafts(marked);
  await click("Generate Revisions");
  expect(await screen.findByRole("button", { name: "Apply Marks" })).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Replace overlapping marks/));
  expect(screen.getByRole("button", { name: "Apply Marks" })).toBeEnabled();
  act(() => view.dispatch({ changes: { from: 8, insert: "!" } }));
  expect(screen.getByRole("button", { name: "Apply Marks" })).toBeDisabled();
  await click("Cancel");
  expect(await screen.findByRole("button", { name: "Generate Revisions" })).toBeDisabled();
  expect(planRevisions).not.toHaveBeenCalled();
});

it("rejects a stale generation even after approval while the worker is running", async () => {
  const view = compareDrafts();
  let resolve!: () => void;
  const gate = new Promise<void>(done => { resolve = done; });
  const plan = vi.mocked(planRevisions).getMockImplementation()!;
  vi.mocked(planRevisions).mockImplementationOnce(async (...args) => { await gate; return plan(...args); });
  await click("Generate Revisions");
  await click("Apply Marks");
  await waitFor(() => expect(planRevisions).toHaveBeenCalled());
  act(() => view.dispatch({ changes: { from: 8, insert: "!" } }));
  await act(async () => resolve());
  expect(view.state.doc.toString()).toBe("Keep cut!");
  expect(record(view)).toEqual(originalPass());
  expect(await screen.findByText(/draft changed/i)).toBeVisible();
});

it("offers a backup and restores the exact previous text and marks on undo", async () => {
  const view = compareDrafts(marked);
  await click("Original");
  await click("Replace Active Script");
  expect(screen.getByLabelText(/Duplicate the active script/)).toBeChecked();
  fireEvent.click(screen.getByLabelText(/Confirm replacement/));
  fireEvent.click(screen.getAllByRole("button", { name: "Replace Active Script" }).at(-1)!);
  await waitFor(() => expect(view.state.doc.toString()).toBe("Other"));
  expect(mock.duplicateScript).toHaveBeenCalledWith(0,expect.any(String),false);
  expect(record(view)).toEqual(originalPass());
  act(() => { expect(undo(view)).toBe(true); });
  expect(view.state.doc.toString()).toBe("Keep cut");
  expect(record(view)).toEqual(marked);
  act(() => { expect(redo(view)).toBe(true); });
  expect(record(view)).toEqual(originalPass());
});

it("cancels restore and leaves both drafts intact when creating a new script fails", async () => {
  const view = compareDrafts();
  await click("Original");
  await click("Restore as New Script");
  await click("Cancel");
  expect(mock.addScript).not.toHaveBeenCalled();
  mock.addScript.mockResolvedValue(null);
  await click("Restore as New Script");
  await click("Create Script");
  expect(await screen.findByText(/Could not restore/)).toBeVisible();
  expect(mock.addScript).toHaveBeenCalledWith("Episode (Restored)", "fountain", "Other", undefined);
  expect(view.state.doc.toString()).toBe("Keep cut");
  expect(record(view)).toEqual(originalPass());
});

it("keeps unsaved sources explicit and discards a late result after selecting a different comparison", async () => {
  let finish!: () => void;
  const late = new Promise<void>(done => { finish = done; });
  vi.mocked(compareScreenplays).mockImplementationOnce(async () => {
    await late;
    return [{ kind: "insert", originalFrom: 0, originalTo: 0, modifiedFrom: 0, modifiedTo: 8 }];
  }).mockResolvedValueOnce([]);
  const view = open();
  render(<RevisionControls view={view} />);
  show("compare");
  fireEvent.click(await screen.findByLabelText("Compare Formatting"));
  expect(await screen.findByText("Drafts match")).toBeVisible();
  await act(async () => finish());
  expect(screen.getByText("Drafts match")).toBeVisible();
  expect(screen.getByRole("button", { name: "Generate Revisions" })).toBeDisabled();
  expect(view.state.doc.toString()).toEqual("Keep cut");
});

it("stops replacement before changing the target if its backup fails", async () => {
  const view = compareDrafts(marked);
  mock.duplicateScript.mockResolvedValueOnce(null);
  await click("Original");
  await click("Replace Active Script");
  fireEvent.click(screen.getByLabelText(/Confirm replacement/));
  fireEvent.click(screen.getAllByRole("button", { name: "Replace Active Script" }).at(-1)!);
  expect(await screen.findByText(/Could not create the backup/)).toBeVisible();
  expect(view.state.doc.toString()).toBe("Keep cut");
  expect(record(view)).toEqual(marked);
});

it("disables Commit All when the active script has no outstanding marks", async () => {
  const view = open();
  render(<RevisionControls view={view} />);
  show("quick");
  expect(await screen.findByRole("button", { name: "Commit All" })).toBeDisabled();
});

it("keeps Revision Options open independently and reviews a suggested cut with undo", async () => {
  const view = open(marked);
  mock.scripts[1].content = "Keep cut";
  vi.mocked(compareScreenplays).mockImplementation(async (_, modified) => modified === "Keep" ? [
    { kind: "equal", originalFrom: 0, originalTo: 4, modifiedFrom: 0, modifiedTo: 4 },
    { kind: "delete", originalFrom: 4, originalTo: 8, modifiedFrom: 4, modifiedTo: 4 },
  ] : [{ kind: "equal", originalFrom: 0, originalTo: 8, modifiedFrom: 0, modifiedTo: 8 }]);
  render(<RevisionControls view={view} />);
  show("quick");
  const options = await screen.findByRole("dialog", { name: /Pilot/ });
  await click("Open Diff Viewer");
  const reader = await screen.findByRole("textbox", { name: /Read-only screenplay/ });
  expect(reader.querySelector(".diff-suggested")).toHaveTextContent("cut");
  expect(options).toBeVisible();
  const compare = vi.mocked(compareScreenplays).getMockImplementation()!;
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  const pending = vi.fn(async (...args: Parameters<typeof compareScreenplays>) => {
    await gate;
    return compare(...args);
  });
  vi.mocked(compareScreenplays).mockImplementationOnce(pending);
  await click("Commit");
  await waitFor(() => expect(pending).toHaveBeenCalled());
  fireEvent.click(options.querySelector('[title="Close"]')!);
  await act(async () => resume());
  await waitFor(() => expect(view.state.doc.toString()).toBe("Keep"));
  expect(record(view).removals).toEqual([]);
  expect(record(view).ranges).toEqual(marked.ranges);
  expect(record(view).tracking).toBe(true);
  await waitFor(() => expect(screen.getByRole("button", { name: "Commit All" })).toBeDisabled());
  act(() => { expect(undo(view)).toBe(true); });
  expect(record(view).removals).toEqual(marked.removals);
  expect(view.state.doc.toString()).toBe("Keep cut");
});

it("rejects a suggested cut without deleting text or clearing the neighboring pass", async () => {
  const view = open(marked);
  vi.mocked(compareScreenplays).mockResolvedValue([
    { kind: "equal", originalFrom: 0, originalTo: 5, modifiedFrom: 0, modifiedTo: 8 },
  ]);
  render(<RevisionControls view={view} />);
  show("compare");
  await waitFor(() => expect(document.querySelector(".diff-suggested")).toHaveTextContent("cut"));
  await click("Don’t Commit");
  await waitFor(() => expect(record(view).removals).toEqual([]));
  expect(view.state.doc.toString()).toBe("Keep cut");
  expect(record(view).ranges).toEqual(marked.ranges);
  await waitFor(() => expect(screen.getByRole("button", { name: "Commit All" })).toBeDisabled());
  act(() => { expect(undo(view)).toBe(true); });
  expect(record(view).removals).toEqual(marked.removals);
});

it("restores the old words in the active editor with one undo step", async () => {
  const view = compareDrafts();
  await screen.findByText("Other", { selector: "[data-change-index]" });
  await click("Don’t Commit");
  await waitFor(() => expect(view.state.doc.toString()).toBe("Other"));
  expect(mock.scripts[1].content).toBe("Other");
  act(() => { expect(undo(view)).toBe(true); });
  expect(view.state.doc.toString()).toBe("Keep cut");
});

it("retains individual decisions when saving rebuilds the script list, but blocks real draft edits", async () => {
  const view = open({ ...originalPass(), ranges: [
    { from: 0, to: 4, generation: 1 }, { from: 5, to: 8, generation: 2 },
  ] });
  mock.scripts[1].content = "Kept old";
  const chunks: Awaited<ReturnType<typeof compareScreenplays>> = [
    { kind: "delete", originalFrom: 0, originalTo: 4, modifiedFrom: 0, modifiedTo: 0 },
    { kind: "insert", originalFrom: 4, originalTo: 4, modifiedFrom: 0, modifiedTo: 4 },
    { kind: "equal", originalFrom: 4, originalTo: 5, modifiedFrom: 4, modifiedTo: 5 },
    { kind: "delete", originalFrom: 5, originalTo: 8, modifiedFrom: 5, modifiedTo: 5 },
    { kind: "insert", originalFrom: 8, originalTo: 8, modifiedFrom: 5, modifiedTo: 8 },
  ];
  let finish!: () => void;
  const delayed = new Promise<void>(resolve => { finish = resolve; });
  const compare = vi.mocked(compareScreenplays);
  compare.mockResolvedValue(chunks).mockResolvedValueOnce(chunks).mockResolvedValueOnce(chunks)
    .mockImplementationOnce(async () => { await delayed; return chunks; });
  const { rerender } = render(<RevisionControls view={view} />);
  show("compare");
  await screen.findByText("Kept", { selector: "[data-change-index]" });
  const reader = screen.getByRole("textbox", { name: /Read-only screenplay/ });
  await click("Commit");
  await waitFor(() => expect(compare).toHaveBeenCalledTimes(3));
  expect(reader).toBeVisible();
  expect(screen.getByRole("button", { name: "Commit" })).toBeDisabled();
  expect(screen.queryByText(/A screenplay changed/)).toBeNull();
  await act(async () => finish());
  await waitFor(() => expect(screen.getByRole("button", { name: "Commit" })).toBeEnabled());
  expect(screen.getByRole("textbox", { name: /Read-only screenplay/ })).toBe(reader);
  await waitFor(() => expect(record(view).ranges).toHaveLength(1));
  mock.scripts = structuredClone(mock.scripts);
  rerender(<RevisionControls view={view} />);
  expect(screen.queryByText(/A screenplay changed/)).toBeNull();
  expect(screen.queryByText("Kept", { selector: "[data-change-index]" })).toBeNull();
  expect(screen.getByText("old", { selector: "[data-change-index]" })).toBeVisible();
  await click("Commit");
  await screen.findByText("Review complete");
  expect(screen.getByRole("textbox", { name: /Read-only screenplay/ })).toBe(reader);
  expect(record(view).ranges).toEqual([]);
  mock.scripts[1].content = "Real edit";
  rerender(<RevisionControls view={view} />);
  expect(await screen.findByText(/A screenplay changed/)).toBeVisible();
});

it("commits a replacement and disables all decisions after the last review", async () => {
  const view = compareDrafts({ ...originalPass(), ranges: marked.ranges });
  await screen.findByText("Other", { selector: "[data-change-index]" });
  await click("Commit");
  await waitFor(() => expect(record(view).ranges).toEqual([]));
  expect(view.state.doc.toString()).toBe("Keep cut");
  await waitFor(() => expect(screen.getByRole("button", { name: "Commit All" })).toBeDisabled());
  expect(screen.getByRole("button", { name: "Commit" })).toBeDisabled();
  act(() => { expect(undo(view)).toBe(true); });
  expect(record(view).ranges).toEqual(marked.ranges);
});

it("confirms all pending comparison decisions and applies them in a single transaction", async () => {
  const view = compareDrafts(marked);
  await screen.findByText("Other", { selector: "[data-change-index]" });
  await click("Commit All");
  expect(view.state.doc.toString()).toBe("Keep cut");
  await click("Commit All Changes");
  await waitFor(() => expect(view.state.doc.toString()).toBe("Keep"));
  expect(record(view).ranges).toEqual([]);
  expect(record(view).removals).toEqual([]);
  act(() => { expect(undo(view)).toBe(true); });
  expect(record(view).ranges).toEqual(marked.ranges);
  expect(record(view).removals).toEqual(marked.removals);
});

it("keeps Commit All gray and disabled in an identical comparison", async () => {
  const view = open();
  vi.mocked(compareScreenplays).mockResolvedValue([]);
  render(<RevisionControls view={view} />);
  show("compare");
  await screen.findByText("Drafts match");
  expect(screen.getByRole("button", { name: "Commit All" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Commit" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Don’t Commit" })).toBeDisabled();
});

it("shows cuts in a standalone script, even with tracking paused", async () => {
  const other = mock.scripts.pop()!;
  try {
    const view = open({ ...marked, tracking: false });
    render(<RevisionControls view={view} />);
    show("compare");
    await waitFor(() => expect(document.querySelector(".diff-suggested")).toHaveTextContent("cut"));
    await click("Commit");
    await waitFor(() => expect(view.state.doc.toString()).toBe("Keep"));
    expect(record(view).tracking).toBe(false);
  } finally {
    mock.scripts.push(other);
  }
});

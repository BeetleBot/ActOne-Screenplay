import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import { EditorView, type ViewUpdate } from "@codemirror/view";
import { history, undo } from "@codemirror/commands";
import { expect, it, vi } from "vitest";
import { CharacterRenamePane } from "./CharacterRenamePane";

let editorView: EditorView;
const setActiveRightPane = vi.fn();
vi.mock("../context", () => ({
  useEditor: () => ({ editorView }),
  useFile: () => ({ activeFileId: "file", scriptFileName: "script.fountain", parsedDoc: { settings: {} } }),
  useUI: () => ({
    activeRightPane: "rename-character",
    setActiveRightPane,
    timelineFilter: { type: "default", values: [] },
  }),
}));

const request = { name: "ARUN", fileId: "file", scriptFileName: "script.fountain", id: 1 };
function makeEditor(doc: string): EditorView {
  const editor = {
    state: EditorState.create({ doc, extensions: [history()] }),
    focus: vi.fn(),
    dispatch(spec: TransactionSpec) {
      const transaction = editor.state.update(spec);
      editor.state = transaction.state;
      for (const listener of editor.state.facet(EditorView.updateListener))
        listener({ docChanged: transaction.docChanged, state: editor.state } as ViewUpdate);
    },
  };
  return editor as unknown as EditorView;
}

it("previews element-specific changes, honors excluded occurrences and undoes the selected rename in one step", async () => {
  const original = "INT. ARUN'S ROOM - DAY\n\nArun watches.\n\nARUN\nArun!";
  editorView = makeEditor(original);
  const { container } = render(<CharacterRenamePane request={request} />);
  expect(screen.getByPlaceholderText("Find character…")).toHaveValue("ARUN");
  expect(screen.getByPlaceholderText("Rename to…")).toHaveValue("");
  expect(container.querySelector(".MuiInputLabel-root")).toBeNull();
  fireEvent.change(screen.getByLabelText("New name"), { target: { value: "Ram" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Rename (4)" })).toBeEnabled());
  expect(screen.getByText(/4 occurrences · 1 scene/)).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox")).toHaveLength(4);
  expect(screen.getAllByRole("checkbox").every(checkbox => (checkbox as HTMLInputElement).checked)).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "Include occurrence on line 3" }));
  fireEvent.click(screen.getByRole("button", { name: "Rename (3)" }));
  expect(editorView.state.doc.toString()).toBe("INT. RAM'S ROOM - DAY\n\nArun watches.\n\nRAM\nRam!");
  act(() => {
    undo(editorView);
  });
  expect(editorView.state.doc.toString()).toBe(original);
});

it("requires an explicit merge decision for a destination character and invalidates edits during preview", async () => {
  editorView = makeEditor("ARUN\nHi!\n\nRAM\nHello!");
  render(<CharacterRenamePane request={request} />);
  fireEvent.change(screen.getByLabelText("New name"), { target: { value: "Ram" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Rename (1)" })).toBeDisabled());
  fireEvent.click(screen.getByRole("checkbox", { name: /Merge with existing character RAM/ }));
  expect(screen.getByRole("button", { name: "Rename (1)" })).toBeEnabled();
  act(() => editorView.dispatch({ changes: { from: 0, insert: "\n" } }));
  expect(screen.getByRole("button", { name: "Rename Character" })).toBeDisabled();
  await waitFor(() => expect(screen.getByRole("button", { name: "Rename (1)" })).toBeDisabled());
});

it("scrolls the character picker in both directions with the mouse wheel", () => {
  editorView = makeEditor(Array.from({ length: 30 }, (_, index) => `CHARACTER ${index}\nHello.`).join("\n\n"));
  render(<CharacterRenamePane request={{ ...request, name: "" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  const listbox = screen.getByRole("listbox");
  Object.defineProperties(listbox, { clientHeight: { value: 200 }, scrollHeight: { value: 1000 } });
  const down = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
  fireEvent(listbox, down);
  expect(listbox.scrollTop).toBe(120);
  expect(down.defaultPrevented).toBe(true);
  fireEvent.wheel(listbox, { deltaY: -3, deltaMode: 1 });
  expect(listbox.scrollTop).toBe(72);
  fireEvent.wheel(listbox, { deltaY: -200 });
  expect(listbox.scrollTop).toBe(0);
});

it("scrolls the results viewport when the mouse wheel is over a rename occurrence", async () => {
  editorView = makeEditor("INT. ROOM - DAY\n\n" + Array.from({ length: 30 }, () => "Arun enters.").join("\n"));
  render(<CharacterRenamePane request={request} />);
  const list = await screen.findByRole("list");
  Object.defineProperties(list, { clientHeight: { value: 200 }, scrollHeight: { value: 1000 } });
  const row = screen.getAllByRole("listitem")[0];
  const down = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
  fireEvent(row, down);
  expect(list.scrollTop).toBe(120);
  expect(down.defaultPrevented).toBe(true);
  fireEvent.wheel(row, { deltaY: -3, deltaMode: 1 });
  expect(list.scrollTop).toBe(72);
  fireEvent.wheel(row, { deltaY: 2000 });
  expect(list.scrollTop).toBe(800);
});

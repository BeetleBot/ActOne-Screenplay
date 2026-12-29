import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import React from "react";

const mocks = vi.hoisted(() => ({ view: { current: null as Pick<EditorView, "state" | "posAtCoords" | "dispatch" | "focus"> | null }, openCharacterRename: vi.fn() }));

vi.mock("../context", () => ({
  useWorkspaceMetadata: () => ({ activeScriptId: "script-1", isProse: false }),
  useFile: () => ({ parsedDoc: null, activeScriptIndex: 0, activeScriptName: "script.fountain", scriptFileName: "script.fountain", duplicateScript: vi.fn(), activeFileId: "file1", updateFileScriptContent: vi.fn() }),
  useUI: () => ({ fontFamily: "font-courier", setActiveRightPane: vi.fn(), setActiveTab: vi.fn(), setAiStatus: vi.fn(), translationState: "idle", setTranslationState: vi.fn(), registerTranslationAbort: vi.fn(), openCharacterRename: mocks.openCharacterRename }),
  useCustomModal: () => ({ prompt: vi.fn() }),
  useEditor: () => ({ updateSettings: vi.fn() }),
  useParking: () => ({ addItem: vi.fn() }),
}));

vi.mock("../editor", () => ({
  useScriptCodeMirror: () => mocks.view,
}));

vi.mock("../hooks/usePromptConfig", () => ({
  usePromptConfig: () => ({
    rephrasePresets: [],
    translateLanguages: ["Spanish", "French"],
    rephraseTemp: 0.7,
    translateTemp: 0.3,
  }),
}));

import { ScriptEditor } from "./ScriptEditor";

describe("ScriptEditor Component", () => {
  it("renders without crashing and renders CoreEditor", () => {
    const { container } = render(<ScriptEditor />);
    expect(container.querySelector(".editor-font-wrapper")).toBeTruthy();
  });

  it("prefills Rename Character from the editor context menu", () => {
    const doc = "INT. ROOM - DAY\n\nARUN (V.O.)\nHello.";
    const position = doc.indexOf("ARUN");
    mocks.view.current = { state: EditorState.create({ doc, selection: { anchor: position } }), posAtCoords: () => position, dispatch: vi.fn(), focus: vi.fn() };
    try {
      const { container } = render(<ScriptEditor />);
      fireEvent.contextMenu(container.querySelector(".editor-font-wrapper")!);
      fireEvent.click(screen.getByText("Rename Character…"));
      expect(mocks.openCharacterRename).toHaveBeenCalledWith("ARUN", "file1", "script.fountain");
    } finally { mocks.view.current = null; }
  });

  it.each(["INT.", "Arun enters", "Hello"])("hides Rename Character when right-clicking %s outside a cue", clickedText => {
    const doc = "INT. ROOM - DAY\n\nArun enters.\n\nARUN\nHello.";
    const cueStart = doc.indexOf("ARUN");
    mocks.view.current = { state: EditorState.create({ doc, selection: { anchor: cueStart, head: cueStart + 4 } }), posAtCoords: () => doc.indexOf(clickedText), dispatch: vi.fn(), focus: vi.fn() };
    try {
      const { container } = render(<ScriptEditor />);
      fireEvent.contextMenu(container.querySelector(".editor-font-wrapper")!);
      expect(screen.getByText("UrAI")).toBeInTheDocument();
      expect(screen.queryByText("Rename Character…")).not.toBeInTheDocument();
    } finally { mocks.view.current = null; }
  });
});

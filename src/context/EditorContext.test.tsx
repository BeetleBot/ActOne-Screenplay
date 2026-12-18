import { describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import React from "react";
import { UIProvider } from "./UIContext";
import { CustomModalProvider } from "./CustomModalContext";
import { FileProvider } from "./FileContext";
import { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { EditorProvider, useEditor } from "./EditorContext";

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(
    UIProvider,
    null,
    React.createElement(
      CustomModalProvider,
      null,
      React.createElement(
        FileProvider,
        null,
        React.createElement(EditorProvider, null, children)
      )
    )
  );
}

describe("EditorContext", () => {
  it("provides generic editor functions and initial state", () => {
    const { result } = renderHook(() => useEditor(), { wrapper });
    expect(result.current.editorView).toBeNull();
    expect(typeof result.current.setEditorView).toBe("function");
    expect(typeof result.current.scrollToLine).toBe("function");
    expect(typeof result.current.updateLineText).toBe("function");
    expect(typeof result.current.updateSettings).toBe("function");
  });

  it("forwards scene navigation to Preview without focusing the hidden editor", () => {
    const { result } = renderHook(() => useEditor(), { wrapper });
    const focus = vi.fn();
    const dispatch = vi.fn();
    const listener = vi.fn();
    const view = { state: EditorState.create({ doc: "First scene\nSecond scene" }), focus, dispatch } as unknown as EditorView;
    act(() => result.current.setEditorView(view));
    const unsubscribe = result.current.subscribeToLineNavigation(listener);
    act(() => result.current.scrollToLine(1, true));
    expect(listener).toHaveBeenCalledWith(1);
    act(() => result.current.scrollToLine(0));
    expect(listener).toHaveBeenCalledWith(0);
    expect(focus).not.toHaveBeenCalled();
    unsubscribe();
    act(() => result.current.scrollToLine(1));
    expect(focus).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("throws error when used outside EditorProvider", () => {
    expect(() => {
      renderHook(() => useEditor());
    }).toThrow("useEditor must be used within an EditorProvider");
  });
});

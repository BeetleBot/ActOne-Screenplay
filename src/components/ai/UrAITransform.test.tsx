import { lineIdsField } from "../../editor/lineIds";
import { STORAGE_KEYS } from "../../constants";
import { undo, history } from "@codemirror/commands";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useUrAITransform } from "./UrAITransform";
import type { PromptConfig } from "../../hooks/usePromptConfig";

const { transform } = vi.hoisted(() => ({ transform: vi.fn() }));
vi.mock("../../lib/urai", async (original) => ({
  ...(await original<typeof import("../../lib/urai")>()),
  isUrAIDesktop: () => true,
  nativeTransform: transform,
}));
const config = {
  provider: "ollama",
  ollamaUrl: "http://localhost:11434",
  model: "test",
  translatePrompt: "natural",
} as PromptConfig;
function Harness({ view }: { view: EditorView }) {
  const action = useUrAITransform(config);
  return (
    <>
      <button onClick={() => action.start(view, 0, view.state.doc.length, "rephrase", "make clear")}>Start</button>
      <button onClick={() => action.start(view, 3, 8, "translate", "", "Spanish")}>Translate</button>
      {action.dialog}
    </>
  );
}

describe("UrAI inline writing actions", () => {
  it("applies the completed suggestion without an approval dialog", async () => {
    const view = new EditorView({ state: EditorState.create({ extensions: [lineIdsField], doc: "He walks slowly." }) });
    localStorage.setItem(STORAGE_KEYS.PROMPT_PREVIEW, "false");
    transform.mockResolvedValueOnce([{ id: view.state.field(lineIdsField).ids[0], text: "He takes his time." }]);
    const rendered = render(<Harness view={view} />);
    fireEvent.click(screen.getByText("Start"));
    await waitFor(() => expect(view.state.doc.toString()).toBe("He takes his time."));
    expect(screen.queryByRole("button", { name: "Approve suggestion" })).toBeNull();
    localStorage.removeItem(STORAGE_KEYS.PROMPT_PREVIEW);
    rendered.unmount();
    view.destroy();
  });

  it("previews by UID, preserves cues and supports a single undo", async () => {
    const doc = "INT. ROOM - DAY\n\nMARY\nHello there.\n\nHe walks slowly.";
    const view = new EditorView({ state: EditorState.create({ extensions: [lineIdsField, history()], doc }) });
    const ids = view.state.field(lineIdsField).ids;
    transform.mockResolvedValueOnce([
      { id: ids[5], text: "He strolls." },
      { id: ids[3], text: "Hi." },
    ]);
    const rendered = render(<Harness view={view} />);
    fireEvent.click(screen.getByText("Start"));
    const accept = await screen.findByText("Accept");
    expect(transform.mock.lastCall?.[2]).toEqual([
      { id: ids[3], text: "Hello there.", kind: "dialogue", speaker: "MARY" },
      { id: ids[5], text: "He walks slowly.", kind: "action", speaker: "" },
    ]);
    expect(view.state.doc.toString()).toBe(doc);
    fireEvent.click(accept);
    expect(view.state.doc.toString()).toBe("INT. ROOM - DAY\n\nMARY\nHi.\n\nHe strolls.");
    expect(view.state.field(lineIdsField).ids).toEqual(ids);
    act(() => {
      undo(view);
    });
    expect(view.state.doc.toString()).toBe(doc);
    rendered.unmount();
    view.destroy();
  });

  it("translates only the selected span and rejects a stale preview", async () => {
    const view = new EditorView({ state: EditorState.create({ extensions: [lineIdsField], doc: "He walks slowly." }) });
    const id = view.state.field(lineIdsField).ids[0];
    transform.mockResolvedValueOnce([{ id, text: "camina" }]);
    const rendered = render(<Harness view={view} />);
    fireEvent.click(screen.getByText("Translate"));
    const accept = await screen.findByText("Accept");
    expect(transform.mock.lastCall?.[2]).toEqual([{ id, text: "walks", kind: "action", speaker: "" }]);
    act(() => view.dispatch({ changes: { from: 0, insert: "Now " } }));
    fireEvent.click(accept);
    await screen.findByText(/The document changed/);
    expect(view.state.doc.toString()).toBe("Now He walks slowly.");
    rendered.unmount();
    view.destroy();
  });

  it("cancels without applying a late response", async () => {
    const view = new EditorView({ state: EditorState.create({ extensions: [lineIdsField], doc: "He walks slowly." }) });
    let finish!: (result: unknown) => void;
    transform.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const rendered = render(<Harness view={view} />);
    fireEvent.click(screen.getByText("Start"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(transform.mock.lastCall?.[3].signal.aborted).toBe(true);
    await act(async () => finish([{ id: view.state.field(lineIdsField).ids[0], text: "He stops." }]));
    expect(screen.queryByText("Accept")).toBeNull();
    expect(view.state.doc.toString()).toBe("He walks slowly.");
    rendered.unmount();
    view.destroy();
  });

  it("does not overwrite edits made while a request is running", async () => {
    let finish!: (value: { id: string; text: string }[]) => void;
    transform.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const view = new EditorView({ state: EditorState.create({ extensions: [lineIdsField], doc: "He walks slowly." }) });
    const rendered = render(<Harness view={view} />);
    fireEvent.click(screen.getByText("Start"));
    act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "New writing." } }));
    await act(async () => finish([{ id: view.state.field(lineIdsField).ids[0], text: "He takes his time." }]));
    await screen.findByText(/The document changed while UrAI was working/);
    expect(view.state.doc.toString()).toBe("New writing.");
    localStorage.removeItem(STORAGE_KEYS.PROMPT_PREVIEW);
    rendered.unmount();
    view.destroy();
  });
});

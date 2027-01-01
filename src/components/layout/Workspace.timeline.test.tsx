import { motion } from "../../theme/motion";
import React from "react";
import { createPortal } from "react-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ empty: false, loading: false, index: 0, rightPane: null as string | null, addScript: vi.fn(), importScript: vi.fn() }));

vi.mock("../../context", () => ({
  useUI: () => ({
    activeTab: "outline",
    paperSize: "a4",
    zoomLevel: 100,
    sidebarWidth: 300,
    isZenMode: false,
    typewriterMode: false,
    showTimeline: true,
    activeRightPane: mock.rightPane,
    rightPaneWidth: 320,
    setRightPaneWidth: vi.fn(),
    setActiveRightPane: vi.fn(),
    setSidebarWidth: vi.fn(),
  }),
  useEditor: () => ({ editorView: null }),
  useFileActions: () => ({ addScript: mock.addScript, importScript: mock.importScript }),
  useWorkspaceMetadata: () => ({ hasNoScripts: mock.empty, isProse: false, scripts: [], activeScriptIndex: mock.index, activeFileId: "project", isDocumentLoading: mock.loading }),
}));
vi.mock("../SidebarViews", () => ({ SidebarViews: () => <div data-testid="navigator">Navigator</div> }));
vi.mock("../ScriptEditor", () => ({ ScriptEditor: () => <div>Editor</div> }));
vi.mock("../ProseEditor", () => ({ ProseEditor: () => null }));
vi.mock("../SearchPanel", () => ({ SearchPanel: () => <div>Find panel contents</div> }));
vi.mock("../ai/UrAIChatPane", () => ({ UrAIChatPane: () => <div>Chat panel contents</div> }));
vi.mock("../EditorPdfPreview", () => ({
  EditorPdfPreview: ({ settingsContainer, onOpenExportOptions }: { settingsContainer: HTMLDivElement | null; onOpenExportOptions?: () => void }) => (
    <>
      <div>Preview pages</div>
      {onOpenExportOptions && <button onClick={onOpenExportOptions}>Export PDF</button>}
      {settingsContainer && createPortal(<button>Export PDF</button>, settingsContainer)}
    </>
  ),
}));
vi.mock("../TimelineView", () => ({ TimelineView: () => <div data-testid="timeline">Timeline</div> }));
import { Workspace } from "./Workspace";

describe("editor timeline placement", () => {
  it("keeps the editor container square", () => {
    const { container } = render(<Workspace isSidebarOpen />);
    expect(container.querySelector(".editor-container")).toHaveStyle({ borderRadius: "0" });
  });

  it("keeps navigator content at its full width throughout a closing transition", () => {
    vi.useFakeTimers();
    const view = render(<Workspace isSidebarOpen />);
    try {
      const navigator = screen.getByTestId("navigator");
      const content = navigator.closest(".sidebar-content");
      view.rerender(<Workspace isSidebarOpen={false} />);
      expect(navigator.closest(".sidebar")).toHaveAttribute("inert");
      expect(content).toHaveStyle({ width: "300px", minWidth: "300px", maxWidth: "300px" });
      act(() => vi.advanceTimersByTime(motion.duration.smooth - 1));
      expect(screen.getByTestId("navigator")).toBe(navigator);
      act(() => vi.advanceTimersByTime(1));
      expect(screen.queryByTestId("navigator")).toBeNull();
    } finally {
      view.unmount();
      vi.useRealTimers();
    }
  });

  it("keeps the same pane shells and resize handles across open, switch, and close", async () => {
    const view = render(<Workspace isSidebarOpen={false} />);
    const right = view.container.querySelector(".right-pane");
    const leftHandle = view.container.querySelector(".sidebar-resizer");
    expect(right).toHaveAttribute("inert");
    try {
      mock.rightPane = "search";
      view.rerender(<Workspace isSidebarOpen />);
      expect((await screen.findByText("Find panel contents")).closest(".right-pane")).toBe(right);
      mock.rightPane = "prompt";
      view.rerender(<Workspace isSidebarOpen={false} />);
      expect((await screen.findByText("Chat panel contents")).closest(".right-pane")).toBe(right);
      mock.rightPane = null;
      view.rerender(<Workspace isSidebarOpen />);
      expect(view.container.querySelector(".right-pane")).toBe(right);
      expect(right).toHaveAttribute("inert");
      expect((await screen.findByText("Chat panel contents")).closest(".right-pane")).toHaveAttribute("inert");
      expect(view.container.querySelector(".sidebar-resizer")).toBe(leftHandle);
    } finally {
      mock.rightPane = null;
      view.unmount();
    }
  });
  it("keeps Preview Options and Export PDF separate without close buttons", async () => {
    const close = vi.fn();
    const view = render(<Workspace isSidebarOpen={false} previewOpen onCloseExportOptions={close} />);
    const right = view.container.querySelector(".right-pane");
    expect(right).toHaveAttribute("data-pane-type", "preview-options");
    expect(right).not.toHaveAttribute("inert");
    expect(screen.getByRole("heading", { name: "Preview Options" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close pane" })).toBeNull();
    view.rerender(<Workspace isSidebarOpen previewOpen onCloseExportOptions={close} />);
    expect(screen.getByTestId("navigator").closest(".sidebar")).not.toHaveAttribute("inert");
    expect(right).toHaveAttribute("data-pane-type", "preview-options");
    view.rerender(<Workspace isSidebarOpen={false} exportOptionsOpen onCloseExportOptions={close} />);
    expect(right).toHaveAttribute("data-pane-type", "preview");
    expect(right).toContainElement(await screen.findByRole("button", { name: "Export PDF" }));
    expect(screen.queryByRole("button", { name: "Close pane" })).toBeNull();
    view.rerender(<Workspace isSidebarOpen={false} previewOpen={false} exportOptionsOpen={false} />);
    expect(right).toHaveAttribute("inert");
  });
  it("does not mount hidden sidebar views", () => {
    const view = render(<Workspace isSidebarOpen={false} />);
    expect(screen.queryByTestId("navigator")).toBeNull();
    view.rerender(<Workspace isSidebarOpen />);
    expect(screen.getByTestId("navigator")).toBeInTheDocument();
    view.unmount();
  });
  it("replaces the previous editor with an embedded loader while a new script prepares", async () => {
    const view = render(<Workspace isSidebarOpen />);
    await waitFor(() => expect(screen.getByText("Editor")).toBeInTheDocument());
    mock.index = 1;
    mock.loading = true;
    view.rerender(<Workspace isSidebarOpen={false} />);
    expect(screen.queryByText("Editor")).toBeNull();
    expect(screen.getByRole("status", { name: "Loading document" })).toHaveClass("actone-window-loading-embedded", "actone-document-loading");
    mock.loading = false;
    view.rerender(<Workspace isSidebarOpen />);
    await waitFor(() => expect(screen.getByText("Editor")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading document" })).toBeNull());
    view.unmount();
    mock.index = 0;
  });
  it("opens the empty-project landing page and creates Canvas without menu context", () => {
    mock.empty = true;
    const view = render(<Workspace isSidebarOpen />);
    expect(screen.getByRole("heading", { name: "ActOne Screenplay" })).toBeVisible();
    for (const format of [".fountain", ".md", ".excalidraw"]) expect(screen.getByText(format)).toBeVisible();
    expect(screen.getByRole("button", { name: /Screenplay Structure Template/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /New Screenplay/ }));
    expect(mock.addScript).toHaveBeenCalledWith(undefined, "fountain");
    fireEvent.click(screen.getByRole("button", { name: /New Prose Document/ }));
    expect(mock.addScript).toHaveBeenCalledWith(undefined, "markdown");
    fireEvent.click(screen.getByRole("button", { name: /Import File/ }));
    expect(mock.importScript).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /New Canvas File/ }));
    expect(mock.addScript).toHaveBeenCalledWith(undefined, "canvas");
    view.unmount();
    mock.empty = false;
  });
  it("keeps the timeline out of the rounded editor container", () => {
    render(<Workspace isSidebarOpen />);
    expect(screen.queryByTestId("timeline")).toBeNull();
    expect(screen.getByTestId("navigator").closest("#sidebar-container")).not.toBeNull();
  });
});

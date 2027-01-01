import { useEffect, useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MainLayout } from "./MainLayout";
const exitPreview = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ showTimeline: true, isZenMode: false, isProse: false, hasNoScripts: false }));
vi.mock("../../context", () => ({ useEditor: () => ({ editorView: null }), useUI: () => ({ ...state, setActiveTab: vi.fn() }), useWorkspaceMetadata: () => ({ ...state, scripts: [{ type: "fountain" }], activeScriptIndex: 0 }) }));
vi.mock("./HeaderBar", () => ({ HeaderBar: () => null }));
vi.mock("./ActivityBar", () => ({ ActivityBar: ({ onTogglePreview }: { onTogglePreview: () => void }) => <button onClick={onTogglePreview}>Preview</button> }));
vi.mock("./Workspace", () => ({
  Workspace: ({ previewOpen, registerPreviewExit, onClosePreview }: {
    previewOpen?: boolean;
    registerPreviewExit?: (handler: () => void) => () => void;
    onClosePreview?: () => void;
  }) => {
    useEffect(() => {
      if (previewOpen) return registerPreviewExit?.(() => {
        exitPreview();
        onClosePreview?.();
      });
    }, [previewOpen, registerPreviewExit, onClosePreview]);
    return <div className="editor-container">{previewOpen ? "Preview" : "Editor"}</div>;
  },
}));
vi.mock("./StatusBar", () => ({ StatusBar: () => <div data-testid="status">Status</div> }));
vi.mock("../TimelineView", () => ({ TimelineView: () => <div data-testid="timeline">Timeline</div> }));
afterEach(cleanup);
beforeEach(() => { exitPreview.mockClear(); Object.assign(state, { showTimeline: true, isZenMode: false, isProse: false, hasNoScripts: false }); });
function LayoutWithPreviewState() {
  const [previewOpen, setPreviewOpen] = useState(false);
  return <MainLayout isSidebarOpen={false} setIsSidebarOpen={vi.fn()} onOpenSettingsModal={vi.fn()} onOpenPalette={vi.fn()} previewOpen={previewOpen} onTogglePreview={() => setPreviewOpen(open => !open)} />;
}
const mount = () => render(<LayoutWithPreviewState />);
it("shares a footer with StatusBar outside the editor", () => {
  mount();
  const footer = screen.getByRole("contentinfo");
  expect(footer).toContainElement(screen.getByTestId("timeline"));
  expect(footer).toContainElement(screen.getByTestId("status"));
  expect(screen.getByTestId("timeline").closest(".editor-container")).toBeNull();
});
it.each(["isZenMode", "isProse", "hasNoScripts"] as const)("hides timeline when %s", key => {
  state[key] = true; mount();
  expect(screen.queryByTestId("timeline")).toBeNull();
  expect(screen.getByTestId("status")).toBeInTheDocument();
});
it("respects the timeline visibility preference", () => { state.showTimeline = false; mount(); expect(screen.queryByTestId("timeline")).toBeNull(); });

it.each([false, true])("toggles the embedded preview in prose mode %s", isProse => {
  state.isProse = isProse;
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  expect(screen.getByText("Preview", { selector: ".editor-container" })).toBeInTheDocument();
  if (isProse) expect(screen.queryByTestId("timeline")).toBeNull();
  else expect(screen.getByTestId("timeline").closest("[inert]")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  expect(screen.getByText("Editor")).toBeInTheDocument();
  expect(exitPreview).toHaveBeenCalledOnce();
});

it.each([false, true])("keeps the workspace frame aligned in Zen mode %s", isZenMode => {
  state.isZenMode = isZenMode;
  mount();
  const frame = screen.getByTestId("workspace-frame");
  expect(frame).toContainElement(screen.getByRole("contentinfo"));
  const editor = screen.getByText("Editor");
  expect(frame).toContainElement(editor);
  const gutter = editor.parentElement!.nextElementSibling!;
  expect(gutter).toHaveStyle({ width: isZenMode ? "0px" : "8px" });
  expect(getComputedStyle(gutter).borderRightStyle).toBe("none");
  expect(getComputedStyle(frame).borderRightStyle).toBe("none");
});

it("hides timeline when Export PDF view is open", () => {
  render(
    <MainLayout
      isSidebarOpen={false}
      setIsSidebarOpen={vi.fn()}
      onOpenSettingsModal={vi.fn()}
      onOpenPalette={vi.fn()}
      previewOpen={false}
      onTogglePreview={vi.fn()}
      previewExportOptionsOpen
    />,
  );
  expect(screen.queryByTestId("timeline")).toBeNull();
  expect(screen.getByTestId("status")).toBeInTheDocument();
});

it.each([true, false])("removes the outer spacer for preview or export (preview %s)", previewOpen => {
  render(<MainLayout isSidebarOpen={false} setIsSidebarOpen={vi.fn()} onOpenSettingsModal={vi.fn()}
    onOpenPalette={vi.fn()} previewOpen={previewOpen} previewExportOptionsOpen={!previewOpen} onTogglePreview={vi.fn()} />);
  const pane = screen.getByTestId("workspace-frame").querySelector(".editor-container")!;
  expect(pane.parentElement!.nextElementSibling).toHaveStyle({ width: "0px" });
});

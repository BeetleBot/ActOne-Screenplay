import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { usePdfPreview } from "./usePdfPreview";

vi.mock("../editor/pendingEdits", () => ({ flushPendingEditorEdits: vi.fn() }));

function useWorkspacePreview() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  return { sidebarOpen, setSidebarOpen, ...usePdfPreview(false, "script.fountain", () => setSidebarOpen(false)) };
}

describe("PDF workspace entry", () => {
  it.each(["openPreview", "openExportPdf"] as const)("%s closes the sidebar once and permits reopening it", action => {
    const { result } = renderHook(useWorkspacePreview);
    act(() => result.current[action]());
    expect(result.current.previewOpen).toBe(action === "openPreview");
    expect(result.current.previewExportOptionsOpen).toBe(action === "openExportPdf");
    expect(result.current.sidebarOpen).toBe(false);

    act(() => result.current.setSidebarOpen(true));
    expect(result.current.sidebarOpen).toBe(true);
    expect(result.current.previewOpen).toBe(action === "openPreview");
    expect(result.current.previewExportOptionsOpen).toBe(action === "openExportPdf");

    act(() => {
      if (action === "openPreview") result.current.closePreview();
      else result.current.closeExportOptions();
    });
    expect(result.current.sidebarOpen).toBe(true);
    expect(result.current.previewOpen).toBe(false);
    expect(result.current.previewExportOptionsOpen).toBe(false);
  });

  it("leaves the sidebar alone when preview is unavailable", () => {
    const closeSidebar = vi.fn();
    const { result } = renderHook(() => usePdfPreview(true, "", closeSidebar));
    act(() => result.current.openPreview());
    act(() => result.current.openExportPdf());
    expect(closeSidebar).not.toHaveBeenCalled();
    expect(result.current.previewOpen).toBe(false);
  });
});

import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import React from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { revisionExtension } from "../../editor/revisions/state";
import { originalPass } from "../../editor/revisions/management";

vi.mock("../../context", () => ({
  useUI: () => ({ fontFamily: "font-courier", spellcheckEnabled: true }),
  useEditor: () => ({ updateSettings: vi.fn() }),
  useParking: () => ({ addItem: vi.fn() }),
  useFile: () => ({ files: [{ id: "project", scripts: [{ id: "pilot", fileName: "Pilot.fountain" }] }], activeFileId: "project" }),
}));

import { CoreEditor } from "./CoreEditor";

describe("CoreEditor Component", () => {
  it.each([
    { tracking: true, selected: true, readOnly: false, visible: true },
    { tracking: false, selected: true, readOnly: false, visible: false },
    { tracking: true, selected: false, readOnly: false, visible: false },
    { tracking: true, selected: true, readOnly: true, visible: false },
  ])("shows Mark for Removal only for a tracked editable selection ($tracking, $selected, $readOnly)", async ({ tracking, selected, readOnly, visible }) => {
    const view = new EditorView({ doc: "A short line", selection: { anchor: 0, head: selected ? 7 : 0 },
      extensions: [EditorState.readOnly.of(readOnly), revisionExtension("project", "pilot", { ...originalPass(), tracking })] });
    vi.spyOn(view, "posAtCoords").mockReturnValue(0);
    const receive = vi.fn();
    window.addEventListener("actone-revisions", receive);
    const { container, unmount } = render(<CoreEditor containerRef={React.createRef()} viewRef={{ current: view }} />);
    try {
      fireEvent.contextMenu(container.querySelector(".editor-font-wrapper")!);
      await screen.findByRole("menuitem", { name: "Copy" });
      const item = screen.queryByRole("menuitem", { name: "Mark for Removal" });
      if (visible) {
        expect(item).toBeVisible();
        fireEvent.click(item!);
        expect(receive).toHaveBeenCalledWith(expect.objectContaining({
          detail: expect.objectContaining({ project: "project", document: "pilot", panel: "remove" }),
        }));
        expect(view.state.doc.toString()).toBe("A short line");
      } else expect(item).toBeNull();
    } finally {
      window.removeEventListener("actone-revisions", receive);
      unmount();
      view.destroy();
    }
  });

  it("renders container element properly", () => {
    const containerRef = React.createRef<HTMLDivElement>();
    const viewRef = { current: null };

    const { container } = render(
      <CoreEditor
        containerRef={containerRef}
        viewRef={viewRef}
      />
    );

    expect(container.querySelector(".editor-font-wrapper")).toBeTruthy();
  });

  it("passes custom context menu items correctly", () => {
    const containerRef = React.createRef<HTMLDivElement>();
    const viewRef = { current: null };
    const mockExtraItems = vi.fn().mockReturnValue([{ label: "Custom Action", action: vi.fn() }]);

    const { container } = render(
      <CoreEditor
        containerRef={containerRef}
        viewRef={viewRef}
        extraContextMenuItems={mockExtraItems}
      />
    );

    expect(container.querySelector(".editor-font-wrapper")).toBeTruthy();
  });
});

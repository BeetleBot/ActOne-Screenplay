import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuickGuideModal } from "./QuickGuideModal";
import { WIKI_URL } from "../utils/openWiki";

it("opens the Wiki from the Quick Guide footer and dismisses the guide", () => {
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  const onClose = vi.fn();

  try {
    render(<QuickGuideModal isOpen onClose={onClose} />);
    expect(screen.getByRole("button", { name: "Quick Actions" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Wiki" }));
    expect(open).toHaveBeenCalledWith(WIKI_URL, "_blank", "noopener,noreferrer");
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    open.mockRestore();
  }
});

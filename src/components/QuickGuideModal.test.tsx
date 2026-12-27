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

it("explains how to preserve a distributed draft and suggest cuts", () => {
  render(<QuickGuideModal isOpen onClose={vi.fn()} />);
  expect(screen.getByText("Revision Options via Command Palette")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Quick Actions" }));
  expect(screen.getByText(/Selecting Blue alone filters the marks/)).toHaveTextContent(/move page breaks/);
  expect(screen.getByText(/Delete removes words immediately/)).toHaveTextContent("Mark for Removal");
});

it("provides the Live Theme integration instructions in the Quick Guide", () => {
  render(<QuickGuideModal isOpen onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Live Theme" }));
  expect(screen.getByText("Matugen (Linux and Windows)")).toBeInTheDocument();
  expect(screen.getByText("Pywal / Pywal16")).toBeInTheDocument();
  expect(screen.getByText("Windows Accent")).toBeInTheDocument();
  expect(screen.getByText(/\[templates\.actone\]/)).toBeInTheDocument();
  expect(screen.queryByPlaceholderText("Search syntax...")).not.toBeInTheDocument();
});

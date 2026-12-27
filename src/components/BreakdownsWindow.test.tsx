import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EventCallback } from "@tauri-apps/api/event";
import { parseScreenplay } from "../parser";
import type { BreakdownWindowData } from "../document/breakdownWindowBridge";
import { BreakdownsWindow } from "./BreakdownsWindow";

const { listen, emitTo, exportBreakdown, closeWindow } = vi.hoisted(() => ({
  listen: vi.fn(),
  emitTo: vi.fn().mockResolvedValue(undefined),
  exportBreakdown: vi.fn().mockResolvedValue(true),
  closeWindow: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen, emitTo }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ close: closeWindow }),
}));
vi.mock("../utils/exportBreakdown", () => ({ exportBreakdown }));
vi.mock("./TitleBar", () => ({ TitleBar: () => null }));
vi.mock("./WindowResizeHandles", () => ({ WindowResizeHandles: () => null }));
vi.mock("./WindowLoading", () => ({
  WindowLoading: ({ label }: { label?: string }) => <div role="status" aria-label={label} />,
}));

afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.clearAllMocks();
});

it("shows loading state, sidebar navigation, summary stats, search filter, collapsible tag syntax, and exports CSV", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  let receive: EventCallback<BreakdownWindowData>;
  listen.mockImplementation(async (_event, callback: EventCallback<BreakdownWindowData>) => {
    receive = callback;
    return vi.fn();
  });

  render(<BreakdownsWindow />);
  expect(screen.getByRole("status", { name: "Loading screenplay breakdowns" })).toBeInTheDocument();

  await waitFor(() => expect(emitTo).toHaveBeenCalledWith("main", "breakdowns:ready"));
  act(() => receive({
    event: "breakdowns:document",
    id: 1,
    payload: {
      lines: parseScreenplay(
        "INT. HOUSE - DAY\n\nDEEPAK\nHello.\n\nEXT. STREET - NIGHT\n\nARUN\nHey.\n[[extras: 100 police]]",
      ).lines,
      title: "Test screenplay",
    },
  }));

  const verificationNote = "For best accuracy, check this breakdown against your screenplay.";
  expect(screen.getByText(verificationNote)).toBeVisible();

  const summary = screen.getByLabelText("Screenplay summary");
  expect(within(summary).getByText("Scenes")).toBeInTheDocument();
  expect(within(summary).getByText("Tagged elements")).toBeInTheDocument();

  const nav = screen.getByRole("navigation", { name: "Breakdown categories" });
  fireEvent.click(within(nav).getByRole("button", { name: /Extras/i }));
  expect(screen.getByText(verificationNote)).toBeVisible();

  // Tag syntax is collapsed until toggled
  const tagToggle = screen.getByRole("button", { name: "Tag syntax" });
  expect(tagToggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(tagToggle);
  expect(tagToggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("[[extras: 100 police, 20 common people, 10 dogs]]")).toBeInTheDocument();
  expect(screen.queryByText(/\[\[props:/)).not.toBeInTheDocument();

  // Switch to Cast via sidebar and filter entries
  fireEvent.click(within(nav).getByRole("button", { name: /Cast/i }));
  expect(screen.getByText(/Only characters with dialogue are added automatically/)).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "DEEPAK" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "ARUN" })).toBeInTheDocument();

  const filterInput = screen.getByRole("textbox", { name: "Filter entries" });
  fireEvent.change(filterInput, { target: { value: "ARUN" } });
  expect(screen.queryByRole("cell", { name: "DEEPAK" })).not.toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "ARUN" })).toBeInTheDocument();
  expect(screen.getByText("1 of 2 entries")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
  expect(screen.getByRole("cell", { name: "DEEPAK" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  await screen.findByText("Cast CSV saved.");
  expect(exportBreakdown).toHaveBeenCalledWith(expect.objectContaining({ id: "cast" }), "Test screenplay");

  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() => expect(closeWindow).toHaveBeenCalledOnce());
});

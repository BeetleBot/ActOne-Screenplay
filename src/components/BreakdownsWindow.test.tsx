import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EventCallback } from "@tauri-apps/api/event";
import { parseScreenplay } from "../parser";
import type { BreakdownWindowData } from "../document/breakdownWindowBridge";
import { BreakdownsWindow } from "./BreakdownsWindow";

const { listen, emitTo, exportBreakdown } = vi.hoisted(() => ({
  listen: vi.fn(),
  emitTo: vi.fn().mockResolvedValue(undefined),
  exportBreakdown: vi.fn().mockResolvedValue(true),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen, emitTo }));
vi.mock("../utils/exportBreakdown", () => ({ exportBreakdown }));
vi.mock("./TitleBar", () => ({ TitleBar: () => null }));
vi.mock("./WindowResizeHandles", () => ({ WindowResizeHandles: () => null }));

afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.clearAllMocks();
});

it("shows the verification note across reports, explains automatic cast, and exports the selected report", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  let receive: EventCallback<BreakdownWindowData>;
  listen.mockImplementation(async (_event, callback: EventCallback<BreakdownWindowData>) => {
    receive = callback;
    return vi.fn();
  });

  render(<BreakdownsWindow />);
  await waitFor(() => expect(emitTo).toHaveBeenCalledWith("main", "breakdowns:ready"));
  act(() => receive({
    event: "breakdowns:document",
    id: 1,
    payload: {
      lines: parseScreenplay("INT. HOUSE - DAY\n\nDEEPAK\nHello.").lines,
      title: "Test screenplay",
    },
  }));
  const verificationNote = "For best accuracy, check this breakdown against your screenplay.";
  expect(screen.getByText(verificationNote)).toBeVisible();

  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Breakdown" }));
  fireEvent.click(screen.getByRole("option", { name: "Extras" }));
  expect(screen.getByText(verificationNote)).toBeVisible();
  expect(screen.getByText("[[extras: 100 police, 20 common people, 10 dogs]]")).toBeInTheDocument();
  expect(screen.queryByText(/\[\[props:/)).not.toBeInTheDocument();

  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Breakdown" }));
  fireEvent.click(screen.getByRole("option", { name: "Cast" }));
  expect(screen.getByText(verificationNote)).toBeVisible();
  expect(screen.getByText(/Only characters with dialogue are added automatically/)).toBeInTheDocument();
  expect(screen.getByText(/Confirm that each detected character/)).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "DEEPAK" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  await screen.findByText("Cast CSV saved.");
  expect(exportBreakdown).toHaveBeenCalledWith(expect.objectContaining({ id: "cast" }), "Test screenplay");
});

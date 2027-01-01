import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ThemeManagerWindow } from "./ThemeManagerWindow";

vi.mock("./TitleBar", () => ({ TitleBar: () => null }));
vi.mock("./WindowResizeHandles", () => ({ WindowResizeHandles: () => null }));

it("keeps Live Theme controls outside the library and hides them for other themes on Linux", async () => {
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("X11; Linux x86_64");
  try {
    render(<ThemeManagerWindow />);
    const library = screen.getByRole("navigation", { name: "Theme library" });
    expect(within(library).getByRole("button", { name: "Live Theme" }).querySelector('[data-theme-swatch="live"]')).toBeInTheDocument();
    fireEvent.click(within(library).getByRole("button", { name: "Live Theme" }));
    const settings = await screen.findByRole("region", { name: "Live Theme settings" });
    expect(library).not.toContainElement(settings);
    expect(within(settings).getAllByRole("combobox")).toHaveLength(2);
    expect(within(settings).getByLabelText("Live palette colours")).toBeInTheDocument();
    fireEvent.click(within(settings).getByText("Integration guide"));
    expect(within(settings).getAllByText("Matugen").length).toBeGreaterThanOrEqual(1);
    expect(within(settings).getByText("Pywal / Pywal16")).toBeVisible();
    expect(within(settings).queryByText("Windows Accent")).not.toBeInTheDocument();
    fireEvent.click(within(library).getByRole("button", { name: "Sage" }));
    expect(settings).not.toBeInTheDocument();
  } finally {
    agent.mockRestore();
  }
});

it("shows Windows Accent only with Synchronize and Intensity controls on Windows", async () => {
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
  try {
    render(<ThemeManagerWindow />);
    const library = screen.getByRole("navigation", { name: "Theme library" });
    fireEvent.click(within(library).getByRole("button", { name: "Live Theme" }));
    const settings = await screen.findByRole("region", { name: "Live Theme settings" });
    expect(within(settings).getByText("Windows Accent")).toBeVisible();
    expect(within(settings).getAllByRole("combobox")).toHaveLength(2);
    fireEvent.click(within(settings).getByText("Integration guide"));
    expect(within(settings).getByText(/On Windows, Live Theme uses your Windows Accent/)).toBeVisible();
    expect(within(settings).queryByText("Matugen")).not.toBeInTheDocument();
    expect(within(settings).queryByText("Pywal / Pywal16")).not.toBeInTheDocument();
  } finally {
    agent.mockRestore();
  }
});

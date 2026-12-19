import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ThemeManagerWindow } from "./ThemeManagerWindow";

vi.mock("./TitleBar", () => ({ TitleBar: () => null }));
vi.mock("./WindowResizeHandles", () => ({ WindowResizeHandles: () => null }));

it("keeps Live Theme controls outside the library and hides them for other themes", async () => {
  render(<ThemeManagerWindow />);
  const library = screen.getByRole("navigation", { name: "Theme library" });
  expect(within(library).getByRole("button", { name: "Live Theme" }).querySelector('[data-theme-swatch="live"]')).toBeInTheDocument();
  fireEvent.click(within(library).getByRole("button", { name: "Live Theme" }));
  const settings = await screen.findByRole("region", { name: "Live Theme settings" });
  expect(library).not.toContainElement(settings);
  expect(within(settings).getAllByRole("combobox")).toHaveLength(2);
  fireEvent.click(within(settings).getByText("Integration guide"));
  expect(within(settings).getByText("Windows Accent")).toBeVisible();
  fireEvent.click(within(library).getByRole("button", { name: "Sage" }));
  expect(settings).not.toBeInTheDocument();
});

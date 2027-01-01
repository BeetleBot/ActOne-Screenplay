import { desktopMetrics } from "../../theme/desktopMetrics";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { describe, expect, it, vi } from "vitest";
import { createActOneTheme, themes } from "../../theme/muiTheme";
import { contrast, luminance } from "../../theme/paletteEngine";
import { ActivityBar, activeButtonInk } from "./ActivityBar";

const setPaperSize = vi.fn();

vi.mock("../../context", () => ({
  useUI: () => ({
    paperSize: "a4",
    setPaperSize,
    setTypewriterMode: vi.fn(),
    setHideSyntaxEnabled: vi.fn(),
    setFountainColorsEnabled: vi.fn(),
    setActiveRightPane: vi.fn(),
  }),
  useTheme: () => ({ theme: "light", setTheme: vi.fn(), customThemes: [] }),
  useWorkspaceMetadata: () => ({
    filePath: null,
    hasNoScripts: false,
    isProse: false,
    scripts: [],
    activeScriptIndex: 0,
  }),
}));

describe("ActivityBar square controls", () => {
  it("keeps page-size buttons and preview actions square", () => {
    const { container } = render(
      <ThemeProvider theme={createActOneTheme(themes[0])}>
        <ActivityBar
          activeTab="outline"
          setActiveTab={vi.fn()}
          isSidebarOpen
          setIsSidebarOpen={vi.fn()}
          onOpenSettingsModal={vi.fn()}
        />
      </ThemeProvider>,
    );

    const buttons = container.querySelectorAll("#activity-bar button");
    expect(buttons.length).toBeGreaterThan(4);
    buttons.forEach(button => {
      const upper = button.id !== "quick-settings";
      expect(button).toHaveStyle({ height: (upper ? desktopMetrics.title : desktopMetrics.status) + "px", boxSizing: "border-box" });
    });
    for (const name of ["Preview", "Export PDF"]) {
      expect(screen.getByRole("button", { name })).toHaveStyle({ borderRadius: "0" });
    }

    fireEvent.click(container.querySelector("#quick-settings")!);
    const letter = screen.getByRole("button", { name: "Letter" });
    const a4 = screen.getByRole("button", { name: "A4" });
    expect(letter).toHaveStyle({ borderRadius: "0" });
    expect(a4).toHaveStyle({ borderRadius: "0" });
    fireEvent.click(letter);
    expect(setPaperSize).toHaveBeenCalledWith("letter");
  });

  it("softens dark active button ink with the background color while preserving light ink", () => {
    expect(activeButtonInk("#555555", "#f5f5f5")).toBe("#f5f5f5");

    const tinted = activeButtonInk("#cba6f7", "#202124");
    expect(tinted).not.toBe("#202124");
    expect(luminance(tinted)).toBeGreaterThan(luminance("#202124"));
    expect(contrast(tinted, "#cba6f7")).toBeGreaterThanOrEqual(3);

    const periwinkle = activeButtonInk("#8993d6", "#202124");
    expect(luminance(periwinkle)).toBeGreaterThan(luminance("#2a2c36"));
    expect(contrast(periwinkle, "#8993d6")).toBeGreaterThanOrEqual(3);
  });
});

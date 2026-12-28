import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { describe, expect, it, vi } from "vitest";
import { createActOneTheme, themes } from "../../theme/muiTheme";
import { ActivityBar } from "./ActivityBar";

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
});

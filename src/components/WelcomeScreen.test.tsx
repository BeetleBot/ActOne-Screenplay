import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WelcomeScreenWindow } from "./WelcomeScreen";
import { invoke } from "@tauri-apps/api/core";
import { readFileSync } from "node:fs";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue([]),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

vi.mock("../hooks/useStoreUpdateCheck", () => ({
  useStoreUpdateCheck: () => ({
    updateAvailable: null,
    installUpdate: vi.fn(),
  }),
}));

vi.mock("../context/WindowContext", () => ({
  useModalWindows: () => ({
    openTutorialsWindow: vi.fn(),
  }),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    close: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    unmaximize: vi.fn(),
    isMaximized: vi.fn().mockResolvedValue(false),
    isResizable: vi.fn().mockResolvedValue(false),
    onResized: vi.fn().mockResolvedValue(() => {}),
    startDragging: vi.fn(),
  }),
}));

const mockRecentFiles = Array.from({ length: 12 }).map((_, i) => ({
  path: `/fake/path/script${i}.fountain`,
  name: `Script ${i}.fountain`,
  lastOpened: Date.now() - i * 60000,
  thumbnailSrc: i < 2 ? `/project-${i}.png` : undefined,
  genre: i === 0 ? "Science fiction" : undefined,
  logline: i === 0 ? "A pilot charts an unmarked route home." : undefined,
}));

vi.mock("../context/FileContext", () => ({
  useFile: () => ({
    newFile: vi.fn(),
    openFile: vi.fn(),
    recentFiles: mockRecentFiles,
    openFilePath: vi.fn(),
    removeFromRecent: vi.fn(),
    importAsActoneProject: vi.fn(),
  }),
}));

vi.mock("../context/ThemeContext", () => ({
  useTheme: () => ({
    theme: "light",
    setTheme: vi.fn(),
    mode: "light",
    toggleMode: vi.fn(),
    customThemes: [],
    addCustomTheme: vi.fn(),
    updateCustomTheme: vi.fn(),
    deleteCustomTheme: vi.fn(),
  }),
}));

describe("WelcomeScreenWindow", () => {
  beforeAll(() => {
    vi.stubGlobal("__APP_VERSION__", "test-version");
    vi.stubGlobal("__APP_CHANNEL__", "beta");
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("renders up to 6 recent files", () => {
    render(<WelcomeScreenWindow />);

    for (let i = 0; i < 6; i++) {
      expect(screen.getByText(`Script ${i}.fountain`)).toBeInTheDocument();
    }

    expect(screen.queryByText("Script 6.fountain")).not.toBeInTheDocument();
    expect(screen.queryByText("Script 10.fountain")).not.toBeInTheDocument();
    expect(screen.queryByText("Script 11.fountain")).not.toBeInTheDocument();
  });

  it("keeps recent card rows independent of the available window height", () => {
    const welcomeStyles = readFileSync("src/components/welcome.css", "utf8");
    expect(welcomeStyles.match(/grid-auto-rows:[^;]+;/g)).toEqual(["grid-auto-rows: 190px;"]);
    expect(welcomeStyles).not.toMatch(/grid-template-rows:/);
  });

  it("renders the version number in status bar", () => {
    render(<WelcomeScreenWindow />);
    expect(screen.getByText("vtest-version [beta]")).toBeInTheDocument();
  });

  it("renders the ActOne Screenplay title", () => {
    render(<WelcomeScreenWindow />);
    expect(screen.getByRole("heading", { name: "ActOne Screenplay" })).toBeInTheDocument();
  });

  it("places the title and project actions before the recent files pane", () => {
    render(<WelcomeScreenWindow />);
    const actions = screen.getByRole("region", { name: "ActOne Screenplay" });
    const recents = screen.getByRole("region", { name: "Recent files" });
    expect(actions).toContainElement(screen.getByText("New Project"));
    expect(actions.compareDocumentPosition(recents) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renders the project actions as buttons in one band", () => {
    render(<WelcomeScreenWindow />);
    const band = screen.getByRole("navigation", { name: "Project actions" });
    for (const name of ["New Project", "Open Project", "Import Script", "Templates", "Tutorials"]) {
      expect(band).toContainElement(screen.getByRole("button", { name }));
    }
  });

  it.each([
    ["Fountain (.fountain, .txt)", ".fountain,.txt"],
    ["Final Draft (.fdx)", ".fdx"],
    ["Fade In (.fadein)", ".fadein"],
  ])("opens a browser picker filtered to %s", (label, accept) => {
    const picker = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
      expect(this.accept).toBe(accept);
    });
    try {
      render(<WelcomeScreenWindow />);
      fireEvent.click(screen.getByRole("button", { name: "Import Script" }));
      expect(picker).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("menuitem", { name: label }));
      expect(picker).toHaveBeenCalledOnce();
    } finally {
      picker.mockRestore();
    }
  });

  it("opens the desktop picker with the selected Word format", () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    try {
      vi.mocked(invoke).mockClear();
      render(<WelcomeScreenWindow standalone />);
      fireEvent.click(screen.getByRole("button", { name: "Import Script" }));
      expect(invoke).not.toHaveBeenCalledWith("import_script_dialog", expect.anything());
      fireEvent.click(screen.getByRole("menuitem", { name: "Microsoft Word (.docx)" }));
      expect(invoke).toHaveBeenCalledWith("import_script_dialog", { format: "docx" });
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal("__APP_VERSION__", "test-version");
      vi.stubGlobal("__APP_CHANNEL__", "beta");
    }
  });

  it("renders Discord and Wiki buttons", () => {
    render(<WelcomeScreenWindow />);
    expect(screen.getByText("Discord")).toBeInTheDocument();
    expect(screen.queryByText("Theme")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Wiki")).toBeInTheDocument();
  });

  it("shows shortcut hints for the standalone welcome window", () => {
    const { rerender } = render(<WelcomeScreenWindow standalone />);
    expect(screen.getByRole("button", { name: "New Project" })).toHaveAttribute("title", "New Project (Ctrl+N)");
    expect(screen.getByRole("button", { name: "Open Project" })).toHaveAttribute("title", "Open Project (Ctrl+O)");

    rerender(<WelcomeScreenWindow />);
    expect(screen.getByRole("button", { name: "New Project" })).not.toHaveAttribute("title");
    expect(screen.getByRole("button", { name: "Open Project" })).not.toHaveAttribute("title");
  });

  it("renders Recent files header", () => {
    render(<WelcomeScreenWindow />);
    expect(screen.getByText("Recent files")).toBeInTheDocument();
  });

  it("features the latest script and shows project thumbnails with an icon fallback", () => {
    const { container } = render(<WelcomeScreenWindow />);
    expect(screen.getByText("Continue Writing")).toBeInTheDocument();
    expect(screen.getByText("Science fiction")).toBeInTheDocument();
    expect(screen.getByText("A pilot charts an unmarked route home.")).toBeInTheDocument();
    const images = container.querySelectorAll(".welcome-project-thumbnail");
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute("src", "/project-0.png");
    expect(images[1]).toHaveAttribute("src", "/project-1.png");
    const thumbnail = images[0].parentElement!;
    fireEvent.error(images[0]);
    expect(thumbnail.querySelector("img")).toBeNull();
    expect(thumbnail.querySelector("svg")).toBeInTheDocument();
  });

  it("does not show update button when no update available", () => {
    render(<WelcomeScreenWindow />);
    expect(screen.queryByText("Update Available")).not.toBeInTheDocument();
  });
});

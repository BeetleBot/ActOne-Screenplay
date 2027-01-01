import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WelcomeScreenWindow } from "./WelcomeScreen";
import { invoke } from "@tauri-apps/api/core";
import { readFileSync } from "node:fs";
import { getCurrentWindow } from "@tauri-apps/api/window";

const { startDragging, setTheme } = vi.hoisted(() => ({
  startDragging: vi.fn().mockResolvedValue(undefined),
  setTheme: vi.fn(),
}));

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

const openPluginsWindow = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("../hooks/useModalWindows", () => ({
  useModalWindows: () => ({
    openTutorialsWindow: vi.fn(),
    openPluginsWindow,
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
    startDragging,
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

const files = {
    newFile: vi.fn(),
    openFile: vi.fn(),
    recentFiles: mockRecentFiles,
    openFilePath: vi.fn(),
    removeFromRecent: vi.fn(),
    importAsActoneProject: vi.fn(),
};

vi.mock("../context/ThemeContext", () => ({
  useTheme: () => ({
    theme: "light",
    setTheme,
    mode: "light",
    toggleMode: vi.fn(),
    customThemes: [],
    addCustomTheme: vi.fn(),
    updateCustomTheme: vi.fn(),
    deleteCustomTheme: vi.fn(),
  }),
}));

describe("WelcomeScreenWindow", () => {
  beforeEach(() => {
    vi.stubGlobal("__APP_VERSION__", "test-version");
    vi.stubGlobal("__APP_CHANNEL__", "beta");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("filters recent thumbnails and supports keyboard navigation", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    const first = screen.getByRole("button", { name: "Continue Writing Script 0.fountain" });
    fireEvent.keyDown(first, { key: "End" });
    expect(screen.getByRole("button", { name: "Open Script 11.fountain" })).toHaveFocus();
    fireEvent.change(screen.getByRole("searchbox", { name: "Find projects" }), { target: { value: "script 10" } });
    expect(screen.queryByText("Script 0.fountain")).toBeNull();
    expect(screen.getByText("Script 10.fountain")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /list view|thumbnail view/i })).toBeNull();
    expect(screen.getByText("Script 10.fountain").closest("li")?.querySelector(".welcome-recent-thumb")).toBeTruthy();
  });

  it("keeps recent card rows independent of the available window height", () => {
    const welcomeStyles = readFileSync("src/components/welcome.css", "utf8");
    expect(welcomeStyles.match(/grid-auto-rows:[^;]+;/g)).toEqual(["grid-auto-rows: 190px;"]);
    expect(welcomeStyles).not.toMatch(/grid-template-rows:/);
  });

  it("keeps resources and version information in the project sidebar", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    const sidebar = screen.getByRole("region", { name: "ActOne Screenplay" });
    expect(sidebar).toContainElement(screen.getByText("vtest-version [beta]"));
    for (const name of ["Wiki", "Discord", "Theme", "Settings", "Support Us", "© 2026 iyal.ink"]) {
      expect(sidebar).toContainElement(screen.getByRole("button", { name }));
    }
  });

  it("opens Plugin Manager from the desktop welcome screen without a project", () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    try {
      render(<WelcomeScreenWindow standalone files={files} editor={files} />);
      fireEvent.click(screen.getByRole("button", { name: "Plugin Manager" }));
      expect(openPluginsWindow).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders the ActOne Screenplay title", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    const header = screen.getByRole("heading", { name: "ActOne Screenplay" }).closest("header")!;
    expect(header.parentElement).toContainElement(screen.getByTitle("Minimize"));
    expect(readFileSync("src/components/welcome.css", "utf8")).toMatch(/\.welcome-action-band button \{[^}]*border: 0;/);
  });

  it("places the title and project actions before the recent files pane", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    const actions = screen.getByRole("region", { name: "ActOne Screenplay" });
    const recents = screen.getByRole("region", { name: "Recent files" });
    expect(actions).toContainElement(screen.getByText("New Project"));
    expect(actions.compareDocumentPosition(recents) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renders the project actions as buttons in one band", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    const band = screen.getByRole("navigation", { name: "Project actions" });
    for (const name of ["New Project", "Open Project", "Import Script", "Templates", "Tutorials"]) {
      expect(band).toContainElement(screen.getByRole("button", { name }));
    }
  });

  it("opens one browser picker for all supported screenplay formats", () => {
    const picker = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
      expect(this.accept).toBe(".fountain,.txt,.fdx,.fadein,.scrite");
    });
    try {
      render(<WelcomeScreenWindow files={files} editor={files} />);
      fireEvent.click(screen.getByRole("button", { name: "Import Script" }));
      expect(picker).toHaveBeenCalledOnce();
    } finally {
      picker.mockRestore();
    }
  });

  it("opens the desktop picker directly with the combined filter", () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    try {
      vi.mocked(invoke).mockClear();
      render(<WelcomeScreenWindow files={files} editor={files} standalone />);
      fireEvent.click(screen.getByRole("button", { name: "Import Script" }));
      expect(invoke).toHaveBeenCalledWith("import_script_dialog");
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal("__APP_VERSION__", "test-version");
      vi.stubGlobal("__APP_CHANNEL__", "beta");
    }
  });

  it("renders Discord and Wiki buttons", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    expect(screen.getByText("Discord")).toBeInTheDocument();
    expect(screen.getByText("Theme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wiki" })).toBeInTheDocument();
  });

  it("selects themes and dismisses on backdrop clicks without starting native window dragging", async () => {
    vi.mocked(getCurrentWindow().startDragging).mockClear();
    setTheme.mockClear();
    render(<WelcomeScreenWindow files={files} editor={files} standalone />);
    fireEvent.click(screen.getByRole("button", { name: "Theme" }));
    const dark = screen.getByRole("button", { name: "Classic Dark" });
    fireEvent.mouseDown(dark.firstElementChild!);
    fireEvent.click(dark);
    expect(setTheme).toHaveBeenCalledWith("dark");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Classic Dark" })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Theme" }));
    const backdrop = document.querySelector(".MuiPopover-root .MuiBackdrop-root")!;
    expect(backdrop).toBeInTheDocument();
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Classic Dark" })).not.toBeInTheDocument());
    expect(startDragging).not.toHaveBeenCalled();
  });

  it("shows workspace swatches and groups automatic themes first", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    fireEvent.click(screen.getByRole("button", { name: "Theme" }));
    const light = screen.getByRole("button", { name: "Classic Light" });
    const live = screen.getByRole("button", { name: "Live Theme" });
    expect(light).toHaveStyle({ width: "36px", height: "32px", flexShrink: "0" });
    expect(live).toHaveStyle({ width: "36px", height: "32px", flexShrink: "0" });
    const lightSwatch = light.querySelector('[data-theme-swatch="light"]')!;
    expect(lightSwatch.children).toHaveLength(2);
    const classicAuto = screen.getByRole("button", { name: "Classic Auto" });
    const pitchAuto = screen.getByRole("button", { name: "Pitch Auto" });
    expect(classicAuto.querySelector('[data-theme-swatch="adaptive"]')?.children).toHaveLength(2);
    expect(pitchAuto.querySelector('[data-theme-swatch="pitch-adaptive"]')?.children).toHaveLength(2);
    expect(classicAuto.compareDocumentPosition(light) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(live.querySelector('[data-theme-swatch="live"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Solarized Dark" })).toBeVisible();
  });

  it("shows shortcut hints for the standalone welcome window", () => {
    const { rerender } = render(<WelcomeScreenWindow files={files} editor={files} standalone />);
    expect(screen.getByRole("button", { name: "New Project" })).toHaveAttribute("title", "New Project (Ctrl+N)");
    expect(screen.getByRole("button", { name: "Open Project" })).toHaveAttribute("title", "Open Project (Ctrl+O)");

    rerender(<WelcomeScreenWindow files={files} editor={files} />);
    expect(screen.getByRole("button", { name: "New Project" })).not.toHaveAttribute("title");
    expect(screen.getByRole("button", { name: "Open Project" })).not.toHaveAttribute("title");
  });

  it("renders Recent files header", () => {
    render(<WelcomeScreenWindow files={files} editor={files} />);
    expect(screen.getByText("Recent files")).toBeInTheDocument();
  });

  it("features the latest script and shows project thumbnails with an icon fallback", () => {
    const { container } = render(<WelcomeScreenWindow files={files} editor={files} />);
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
    render(<WelcomeScreenWindow files={files} editor={files} />);
    expect(screen.queryByText("Update Available")).not.toBeInTheDocument();
  });
});

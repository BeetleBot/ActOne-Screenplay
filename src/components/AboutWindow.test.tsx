import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AboutWindow } from "./AboutWindow";

const mocks = vi.hoisted(() => ({
  close: vi.fn().mockResolvedValue(undefined),
  copy: vi.fn().mockResolvedValue(true),
  theme: "light",
  mode: "light",
}));

vi.mock("./TitleBar", () => ({ TitleBar: () => null }));
vi.mock("./ThemeLogo", () => ({ ThemeLogo: () => null }));
vi.mock("../context/ThemeContext", () => ({
  useTheme: () => ({ theme: mocks.theme, mode: mocks.mode, customThemes: [] }),
}));
vi.mock("../utils/errorReport", () => ({
  getSystemDiagnostics: () => ({ osVersion: "Windows 11", architecture: "x86_64" }),
}));
vi.mock("../utils", () => ({
  copyToClipboard: mocks.copy,
  getTauriWindow: () => ({ close: mocks.close }),
}));

describe("AboutWindow", () => {
  beforeEach(() => {
    vi.stubGlobal("__APP_VERSION__", "0.8.0");
    vi.stubGlobal("__APP_CHANNEL__", "beta");
    vi.stubGlobal("__TAURI_INTERNALS__", {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("renders the Welcome branding and installed version in a standalone view", () => {
    render(<AboutWindow />);
    expect(screen.getByRole("heading", { name: "ActOne Screenplay" })).toBeTruthy();
    expect(screen.getByText(`v${__APP_VERSION__}`)).toBeTruthy();
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: "Release notes" })).toBeTruthy();
  });

  it("shows searchable major dependencies", () => {
    render(<AboutWindow />);
    expect(screen.getByRole("link", { name: "GPL-3.0" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Major dependencies" }));
    expect(screen.getByRole("link", { name: "Excalidraw" })).toBeTruthy();
    expect(screen.getByText("Canvas drawing and storyboarding")).toBeTruthy();
    expect(screen.queryByText(/^(npm|Cargo)$/)).toBeNull();

    const searchbox = screen.getByRole("textbox", { name: "Search dependencies" });
    fireEvent.change(searchbox, { target: { value: " prose editing " } });
    const codeMirror = screen.getByRole("link", { name: "CodeMirror" });
    expect(codeMirror.getAttribute("href")).toBe("https://www.npmjs.com/package/@codemirror/view");
    expect(screen.queryByRole("link", { name: "Excalidraw" })).toBeNull();
    fireEvent.change(searchbox, { target: { value: "adler2" } });
    expect(screen.queryByRole("link", { name: "adler2" })).toBeNull();
    expect(screen.getByText("No matching packages.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("link", { name: "GPL-3.0" })).toBeTruthy();
  });

  it("copies support details and closes on Escape", async () => {
    render(<AboutWindow />);
    fireEvent.click(screen.getByRole("button", { name: "Copy support details" }));
    await waitFor(() => expect(screen.getByText("Copied support details.")).toBeTruthy());
    expect(mocks.copy).toHaveBeenCalledWith([
      "ActOne Screenplay 0.8.0 (Beta)",
      "OS: Windows 11",
      "Architecture: x86_64",
    ].join("\n"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(mocks.close).toHaveBeenCalledOnce();
  });
});

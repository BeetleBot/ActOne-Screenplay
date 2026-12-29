import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useModalWindows } from "./useModalWindows";
const { createWindow, getByLabel } = vi.hoisted(() => ({
  createWindow: vi.fn(),
  getByLabel: vi.fn(),
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: class {
    static getByLabel = getByLabel;

    constructor(label: string, options: unknown) {
      createWindow(label, options);
    }

    async once(event: string, callback: () => void) {
      if (event === "tauri://created") callback();
    }
  },
}));
it("opens a resizable Theme Manager without maximizing", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  const { result } = renderHook(() => useModalWindows());
  await act(async () => { await result.current.openThemeManagerWindow(); });
  await waitFor(() => expect(createWindow).toHaveBeenCalledWith("theme-manager", expect.objectContaining({ width: 1000, height: 700, resizable: true })));
  expect(createWindow.mock.calls[0][1]).not.toHaveProperty("maximized", true);
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

it("opens Breakdowns separately and focuses it on a repeat request", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  try {
    const { result } = renderHook(() => useModalWindows());
    getByLabel.mockResolvedValueOnce(null);
    await act(async () => { await result.current.openBreakdownsWindow(); });
    expect(createWindow).toHaveBeenCalledWith("breakdowns", expect.objectContaining({
      url: expect.stringContaining("/?modal=breakdowns"),
      resizable: true,
    }));

    const existing = {
      isMinimized: vi.fn().mockResolvedValue(true),
      unminimize: vi.fn().mockResolvedValue(undefined),
      setFocus: vi.fn().mockResolvedValue(undefined),
    };
    getByLabel.mockResolvedValueOnce(existing);
    await act(async () => { await result.current.openBreakdownsWindow(); });
    expect(existing.unminimize).toHaveBeenCalledOnce();
    expect(existing.setFocus).toHaveBeenCalledOnce();
  } finally {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  }
});

it("opens Plugin Manager with the compact desktop frame and focuses it again", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  try {
    const { result } = renderHook(() => useModalWindows());
    getByLabel.mockResolvedValueOnce(null);
    await act(async () => { await result.current.openPluginsWindow(); });
    expect(createWindow).toHaveBeenCalledWith("plugins", expect.objectContaining({
      url: expect.stringContaining("/?modal=plugins"),
      decorations: false, resizable: false, width: 500, height: 380,
    }));
    const windowRef = { isMinimized: vi.fn().mockResolvedValue(false), setFocus: vi.fn() };
    getByLabel.mockResolvedValueOnce(windowRef);
    await act(async () => { await result.current.openPluginsWindow(); });
    expect(windowRef.setFocus).toHaveBeenCalledOnce();
  } finally {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  }
});

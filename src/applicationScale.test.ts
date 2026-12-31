import { describe, expect, it, vi } from "vitest";
import { fitWindow, installApplicationScale, scaleShortcut } from "./applicationScale";
import { getThemeState, initThemeEngine, resetThemeEngine, setThemeState } from "./theme/ThemeEngine";
import { STORAGE_KEYS } from "./constants";

const zoom = vi.fn();
vi.mock("@tauri-apps/api/webview", () => ({ getCurrentWebview: () => ({ setZoom: zoom }) }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue({ app_scale: 125, theme_id: "light", custom_themes: "[]" }) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));

describe("application scale", () => {
  it("keeps fixed windows within the monitor's logical work area", () => {
    expect(fitWindow([500, 600], 2, { width: 1920, height: 1080 }, 2)).toEqual([960, 540]);
    expect(fitWindow([500, 600], 1.25, { width: 3840, height: 2160 }, 2)).toEqual([625, 750]);
  });

  it("leaves editor shortcuts alone and stops at the scale limits", () => {
    const key = (key: string, altKey = true) => new KeyboardEvent("keydown", { key, altKey, ctrlKey: true });
    expect(scaleShortcut(key("+", false), 100)).toBeUndefined();
    expect(scaleShortcut(key("0", false), 150)).toBeUndefined();
    const steps = [80, 90, 100, 125, 150];
    expect(steps.map(value => scaleShortcut(key("+"), value))).toEqual([90, 100, 125, 150, 150]);
    expect(steps.map(value => scaleShortcut(key("-"), value))).toEqual([80, 80, 90, 100, 125]);
    expect(scaleShortcut(key("="), 100)).toBe(125);
    expect(scaleShortcut(key("-"), 125)).toBe(100);
    expect(scaleShortcut(key("+"), 150)).toBe(150);
    expect(scaleShortcut(key("-"), 80)).toBe(80);
    expect(scaleShortcut(key("0"), 150)).toBe(100);
  });

  it("applies the saved zoom on startup and live changes without changing editor zoom", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    document.body.innerHTML = '<div id="root"></div>';
    localStorage.setItem(STORAGE_KEYS.ZOOM_LEVEL, "170");
    installApplicationScale("main");
    expect(document.documentElement.style.getPropertyValue("--window-min-width")).toBe("");
    await initThemeEngine();
    await vi.waitFor(() => expect(zoom).toHaveBeenCalledWith(1.25));
    await setThemeState({ appScale: 999 });
    await vi.waitFor(() => expect(zoom).toHaveBeenLastCalledWith(1.5));
    expect(getThemeState().appScale).toBe(150);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "0", ctrlKey: true, altKey: true }));
    await vi.waitFor(() => expect(zoom).toHaveBeenLastCalledWith(1));
    expect(localStorage.getItem(STORAGE_KEYS.ZOOM_LEVEL)).toBe("170");
    expect(localStorage.getItem(STORAGE_KEYS.APP_SCALE)).toBe("100");
    resetThemeEngine();
    vi.unstubAllGlobals();
  });
});

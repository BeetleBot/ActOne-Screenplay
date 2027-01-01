import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  defaultLiveSource,
  initThemeEngine,
  getThemeState,
  resetThemeEngine,
  setThemeState,
  onThemeChanged,
  getInitialThemeId,
  getInitialCustomThemes,
} from "./ThemeEngine";
import * as tauriCore from "@tauri-apps/api/core";
import * as tauriEvent from "@tauri-apps/api/event";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

describe("ThemeEngine", () => {
  beforeEach(() => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
    localStorage.clear();
    resetThemeEngine();
    vi.clearAllMocks();
  });

  describe("getThemeState & getFallbackState", () => {
    it("returns default fallback state when not initialized", () => {
      const state = getThemeState();
      expect(state).toBeDefined();
      expect(state.themeId).toBe("adaptive");
      expect(state.appScale).toBe(100);
      expect(state.customThemes).toBe("[]");
    });
  });

  describe("getInitialThemeId", () => {
    it("returns adaptive by default if localStorage is empty", () => {
      expect(getInitialThemeId()).toBe("adaptive");
    });

    it("returns cached themeId from localStorage", () => {
      localStorage.setItem("actone-theme-id", "pitch-black");
      expect(getInitialThemeId()).toBe("pitch-black");
    });
  });

  describe("getInitialCustomThemes", () => {
    it("returns empty array by default", () => {
      expect(getInitialCustomThemes()).toEqual([]);
    });

    it("returns parsed custom themes from localStorage", () => {
      const mockCustom = [{ id: "custom-1", name: "Custom 1" }];
      localStorage.setItem("actone-custom-themes", JSON.stringify(mockCustom));
      expect(getInitialCustomThemes()).toEqual(mockCustom);
    });

    it("handles invalid JSON gracefully", () => {
      localStorage.setItem("actone-custom-themes", "invalid-json{");
      expect(getInitialCustomThemes()).toEqual([]);
    });
  });

  describe("initThemeEngine", () => {
    it("reads from localStorage cache initially", async () => {
      localStorage.setItem("actone-theme-id", "catppuccin-latte");
      localStorage.setItem("actone-app-scale", "125");
      localStorage.setItem("actone-custom-themes", JSON.stringify([{ id: "c1", name: "C1" }]));

      vi.mocked(tauriCore.invoke).mockRejectedValueOnce(new Error("No tauri"));

      const state = await initThemeEngine();
      expect(state.themeId).toBe("catppuccin-latte");
      expect(state.appScale).toBe(125);
      expect(state.customThemes).toContain("c1");
    });

    it("invokes get_theme_state from Tauri when available", async () => {
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "sunset",
        app_scale: 200,
        custom_themes: "[]",
      });

      const state = await initThemeEngine();
      expect(tauriCore.invoke).toHaveBeenCalledWith("get_theme_state");
      expect(state.themeId).toBe("sunset");
      expect(state.appScale).toBe(150);
      expect(localStorage.getItem("actone-theme-id")).toBe("sunset");
      expect(localStorage.getItem("actone-app-scale")).toBe("150");
    });

    it("returns existing currentState on second call without re-invoking", async () => {
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "rose",
        app_scale: 100,
        custom_themes: "[]",
      });

      const firstState = await initThemeEngine();
      const secondState = await initThemeEngine();
      expect(firstState).toBe(secondState);
      expect(tauriCore.invoke).toHaveBeenCalledTimes(1);
    });

    it("listens to theme:state-changed Tauri event", async () => {
      let eventCallback: (event: { payload: any }) => void = () => {};
      vi.mocked(tauriEvent.listen).mockImplementationOnce(async (eventName, cb) => {
        eventCallback = cb as any;
        return () => {};
      });

      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "light",
        app_scale: 100,
        custom_themes: "[]",
      });

      await initThemeEngine();
      expect(tauriEvent.listen).toHaveBeenCalledWith("theme:state-changed", expect.any(Function));

      const listenerFn = vi.fn();
      onThemeChanged(listenerFn);

      // Simulate Tauri event
      eventCallback({
        payload: {
          theme_id: "dark",
          app_scale: 120,
          custom_themes: "[{\"id\":\"custom\"}]",
        },
      });

      expect(getThemeState().themeId).toBe("dark");
      expect(getThemeState().appScale).toBe(125);
      expect(localStorage.getItem("actone-theme-id")).toBe("dark");
      expect(listenerFn).toHaveBeenCalledWith(expect.objectContaining({ themeId: "dark", appScale: 125 }));
    });
  });

  describe("setThemeState", () => {
    it("updates local state and invokes set_theme_state", async () => {
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "light",
        app_scale: 100,
        custom_themes: "[]",
      });
      await initThemeEngine();

      vi.mocked(tauriCore.invoke).mockResolvedValueOnce(undefined);

      await setThemeState({ themeId: "mint", appScale: 90 });
      expect(tauriCore.invoke).toHaveBeenCalledWith("set_theme_state", {
        themeId: "mint",
        appScale: 90,
      });
      expect(localStorage.getItem("actone-theme-id")).toBe("mint");
      expect(localStorage.getItem("actone-app-scale")).toBe("90");
    });

    it("updates local state directly if Tauri invoke fails", async () => {
      vi.mocked(tauriCore.invoke).mockRejectedValueOnce(new Error("No tauri"));
      await initThemeEngine();

      vi.mocked(tauriCore.invoke).mockRejectedValueOnce(new Error("Failed invoke"));
      await setThemeState({ themeId: "forest", customThemes: "[{\"id\":\"1\"}]" });

      expect(getThemeState().themeId).toBe("forest");
      expect(getThemeState().customThemes).toBe("[{\"id\":\"1\"}]");
      expect(localStorage.getItem("actone-theme-id")).toBe("forest");
      expect(localStorage.getItem("actone-custom-themes")).toBe("[{\"id\":\"1\"}]");
    });
  });

  describe("onThemeChanged", () => {
    it("calls callback immediately with currentState if present", async () => {
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "dracula",
        app_scale: 100,
        custom_themes: "[]",
      });
      await initThemeEngine();

      const cb = vi.fn();
      const unsubscribe = onThemeChanged(cb);
      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ themeId: "dracula" }));

      unsubscribe();
    });

    it("unsubscribes callback properly", async () => {
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "dracula",
        app_scale: 100,
        custom_themes: "[]",
      });
      await initThemeEngine();

      const cb = vi.fn();
      const unsubscribe = onThemeChanged(cb);
      cb.mockClear();

      unsubscribe();
      // Notify listeners again by re-init or set
      await setThemeState({ themeId: "mint" });
      // Since cb was unsubscribed, it shouldn't be called after unsubscription
      expect(cb).not.toHaveBeenCalled();
    });
  });
});

it("publishes browser changes immediately without calling native APIs", async () => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  resetThemeEngine();
  vi.clearAllMocks();
  const callback = vi.fn();
  const unsubscribe = onThemeChanged(callback);
  await setThemeState({ themeId: "forest" });
  expect(callback).toHaveBeenCalledWith(expect.objectContaining({ themeId: "forest" }));
  expect(tauriCore.invoke).not.toHaveBeenCalled();
  unsubscribe();
});

it("does not let a delayed startup read overwrite a newer selection", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  resetThemeEngine();
  vi.clearAllMocks();
  let resolveRead!: (value: { theme_id: string; app_scale: number; custom_themes: string }) => void;
  vi.mocked(tauriEvent.listen).mockResolvedValue(() => {});
  vi.mocked(tauriCore.invoke).mockImplementation(command => command === "get_theme_state" ? new Promise(resolve => { resolveRead = resolve; }) : Promise.resolve(undefined));
  const initialization = initThemeEngine();
  await Promise.resolve();
  await setThemeState({ themeId: "mint" });
  resolveRead({ theme_id: "dark", app_scale: 100, custom_themes: "[]" });
  await initialization;
  expect(getThemeState().themeId).toBe("mint");
});

it("hot reloads palette changes, preserves custom themes and never writes the generated palette into the user library", async () => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  resetThemeEngine();
  localStorage.clear();
  let emit!: (event: { payload: any }) => void;
  vi.mocked(tauriEvent.listen).mockImplementationOnce(async (_event, cb) => {
    emit = cb as typeof emit;
    return () => {};
  });
  const native = {
    theme_id: "live", app_scale: 100, custom_themes: '[{"id":"user"}]', live_source: "file",
    live_palette: { interface: "#202124", paper: "#fafafa", accent: "#abcdef" },
  };
  vi.mocked(tauriCore.invoke).mockResolvedValueOnce(native);
  await initThemeEngine();
  const listener = vi.fn();
  const unsubscribe = onThemeChanged(listener);
  listener.mockClear();
  emit({ payload: { ...native, live_palette: { ...native.live_palette, accent: "#123456" } } });
  const custom = JSON.parse(getThemeState().customThemes);
  expect(custom.map((t: any) => t.id)).toEqual(["user", "live"]);
  expect(custom[1].colors.accent).toBe("#123456");
  expect(listener).toHaveBeenCalledTimes(1);
  emit({ payload: { ...native, live_palette: { ...native.live_palette, accent: "#123456" } } });
  expect(listener).toHaveBeenCalledTimes(1);
  await setThemeState({ customThemes: JSON.stringify(custom) });
  expect(tauriCore.invoke).toHaveBeenLastCalledWith("set_theme_state", { customThemes: '[{"id":"user"}]' });
  unsubscribe();
});

describe("Live Theme synchronization modes", () => {
  it.each([
    ["workspace", "#18222c", "#f4e7d5"],
    ["interface", "#18222c", "#f7f0e3"],
    ["accent", "#e5dccd", "#f7f0e3"],
  ])("applies %s mode with the selected prior theme", async (live_mode, sidebar, editor) => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
    resetThemeEngine();
    localStorage.clear();
    vi.mocked(tauriEvent.listen).mockResolvedValueOnce(() => {});
    vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
      theme_id: "live", app_scale: 100, custom_themes: "[]",
      live_source: "file", live_mode, live_base_theme: "parchment", live_status: "connected",
      live_palette: { interface: "#18222c", paper: "#f4e7d5", accent: "#123456" },
    });
    const state = await initThemeEngine();
    expect(JSON.parse(state.customThemes)[0].colors).toMatchObject({ sidebar, editor, accent: "#123456" });
    expect(state.liveStatus).toBe("connected");
  });

  it("uses the Windows accent and readable generated foregrounds", async () => {
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    try {
      Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
      resetThemeEngine();
      localStorage.clear();
      vi.mocked(tauriEvent.listen).mockResolvedValueOnce(() => {});
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "live", app_scale: 100, custom_themes: "[]", live_source: "windows",
        live_palette: { interface: "#000000", paper: "#000000", accent: "#0078d4" },
      });
      const state = await initThemeEngine();
      const live = JSON.parse(state.customThemes)[0];
      expect(live.isDark).toBe(true);
      expect(live.colors.accent).toBe("#0078d4");
      expect(live.colors.editorText).toBe("#f5f5f5");
      expect(live.colors.sidebar).toBe("#001626");
      expect(live.colors.editor).toBe("#00070d");
    } finally {
      agent.mockRestore();
    }
  });

  it.each([
    ["subtle", "#000a11", "#000204"],
    ["balanced", "#001626", "#00070d"],
    ["vivid", "#002644", "#000e19"],
  ])("scales Windows Accent expressiveness for %s intensity", async (live_intensity, sidebar, editor) => {
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    try {
      Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
      resetThemeEngine();
      localStorage.clear();
      vi.mocked(tauriEvent.listen).mockResolvedValueOnce(() => {});
      vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
        theme_id: "live", app_scale: 100, custom_themes: "[]", live_source: "windows", live_intensity,
        live_palette: { interface: "#000000", paper: "#000000", accent: "#0078d4" },
      });
      const state = await initThemeEngine();
      expect(state.liveIntensity).toBe(live_intensity);
      expect(JSON.parse(state.customThemes)[0].colors).toMatchObject({ sidebar, editor });
    } finally {
      agent.mockRestore();
    }
  });
});

it.each([
  ["Windows NT 10.0", "windows", "windows"],
  ["X11; Linux x86_64", "file", "pywal"],
])("defaults Live Theme on %s and enforces platform-supported sources", async (platform, expectedDefault, expectedRestored) => {
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue(platform);
  try {
    resetThemeEngine();
    expect(defaultLiveSource()).toBe(expectedDefault);
    expect(getThemeState().liveSource).toBe(expectedDefault);
    vi.mocked(tauriCore.invoke).mockResolvedValueOnce({
      theme_id: "live", app_scale: 100, custom_themes: "[]", live_source: "pywal",
    });
    expect((await initThemeEngine()).liveSource).toBe(expectedRestored);
  } finally {
    agent.mockRestore();
    resetThemeEngine();
  }
});

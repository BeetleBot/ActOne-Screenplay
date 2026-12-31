import { normalizeScale } from "../constants/interfaceSizes";
import { compileTheme, themeIsDark, isHexColor, automaticInk, blend } from "./paletteEngine";
import { resolveThemeConfig, type CustomTheme } from "./themeUtils";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { DEFAULTS } from "../constants/defaults";
import { STORAGE_KEYS } from "../constants";

export interface ThemeState { themeId: string; appScale: number; customThemes: string; liveSource?: string; liveMode?: string; liveStatus?: string; livePywalPath?: string }
interface NativeThemeState { theme_id: string; app_scale: number; custom_themes: string; live_source?: string; live_palette?: Record<string, unknown>; live_mode?: string; live_base_theme?: string; live_status?: string; live_pywal_path?: string }
type ThemeChangeCallback = (state: ThemeState) => void;
let currentState: ThemeState | null = null;
let initializing: Promise<ThemeState> | null = null;
let unlisten: (() => void) | null = null;
let revision = 0;
const listeners = new Set<ThemeChangeCallback>();
const isNative = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export function defaultLiveSource() {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Windows") ? "windows" : "file";
}

function fallback(): ThemeState { return { themeId: String(DEFAULTS[STORAGE_KEYS.THEME_ID]), appScale: Number(DEFAULTS[STORAGE_KEYS.APP_SCALE]), customThemes: "[]", liveSource: defaultLiveSource() }; }
function cached(): ThemeState {
  const state = fallback();
  try {
    state.themeId = localStorage.getItem("actone-theme-id") || state.themeId;
    const scale = Number(localStorage.getItem("actone-app-scale"));
    state.appScale = normalizeScale(scale);
    state.customThemes = localStorage.getItem("actone-custom-themes") || "[]";
  } catch { /* Storage may be disabled. */ }
  return state;
}
function publish(state: ThemeState): void {
  const changed = !currentState || JSON.stringify(currentState) !== JSON.stringify(state);
  currentState = state;
  try {
    localStorage.setItem("actone-theme-id", state.themeId);
    localStorage.setItem("actone-app-scale", String(state.appScale));
    localStorage.setItem("actone-custom-themes", state.customThemes);
  } catch { /* The in-memory theme remains usable. */ }
  if (changed) listeners.forEach(callback => callback(state));
}
function fromNative(state: NativeThemeState): ThemeState {
  let customThemes = state.custom_themes;
  const palette = state.live_palette;
  if (palette && isHexColor(palette.interface) && isHexColor(palette.paper) && isHexColor(palette.accent)) {
    try {
      const custom = JSON.parse(customThemes) as CustomTheme[];
      const base = resolveThemeConfig(state.live_base_theme || "light", custom, typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
      const accentOnly = state.live_mode === "accent";
      const preservePaper = accentOnly || state.live_mode === "interface";
      const surface = state.live_source === "windows" ? blend(palette.accent, palette.interface, 0.06) : palette.interface;
      const paper = state.live_source === "pywal" ? blend(automaticInk(palette.paper), palette.paper, 0.035) : palette.paper;
      const colors = compileTheme({
        interface: accentOnly ? base.colors.sidebar : surface,
        paper: preservePaper ? base.colors.editor : paper,
        accent: palette.accent,
        uiText: accentOnly ? base.colors.text : isHexColor(palette.text) ? palette.text : undefined,
        writingText: preservePaper ? base.colors.editorText ?? base.colors.text : isHexColor(palette.editorText) ? palette.editorText : undefined,
      });
      customThemes = JSON.stringify([...custom.filter(t => t.id !== "live"), { id: "live", name: "Live Theme", colors, isDark: themeIsDark(colors) }]);
    } catch { /* Retain existing themes. */ }
  }
  return { themeId: state.theme_id, appScale: normalizeScale(state.app_scale), customThemes, liveSource: state.live_source || defaultLiveSource(), liveMode: state.live_mode || "workspace", liveStatus: state.live_status || "waiting", livePywalPath: state.live_pywal_path || "" };
}


export function initThemeEngine(): Promise<ThemeState> {
  if (initializing) return initializing;
  if (currentState) return Promise.resolve(currentState);
  currentState = cached();
  const startedAt = revision;
  initializing = (async () => {
    if (isNative()) {
      try {
        unlisten = await listen<NativeThemeState>("theme:state-changed", event => { revision++; publish(fromNative(event.payload)); });
        const native = await invoke<NativeThemeState>("get_theme_state");
        // A theme chosen while startup is in flight always wins over stale startup data.
        if (startedAt === revision) publish(fromNative(native));
      } catch { /* Cached theme supports offline/browser startup. */ }
    }
    listeners.forEach(callback => callback(currentState!));
    return currentState!;
  })().finally(() => { initializing = null; });
  return initializing;
}
export function getThemeState(): ThemeState { return currentState ?? fallback(); }
export function resetThemeEngine(): void { unlisten?.(); unlisten = null; currentState = null; initializing = null; revision++; }

export async function setThemeState(partial: Partial<ThemeState>): Promise<void> {
  if (partial.appScale !== undefined) partial = { ...partial, appScale: normalizeScale(partial.appScale) };
  revision++;
  publish({ ...(currentState ?? cached()), ...partial });
  if (!isNative()) return;
  const payload: Record<string, unknown> = {};
  if (partial.themeId !== undefined) payload.themeId = partial.themeId;
  if (partial.appScale !== undefined) payload.appScale = partial.appScale;
  if (partial.customThemes !== undefined) {
    try { payload.customThemes = JSON.stringify((JSON.parse(partial.customThemes) as CustomTheme[]).filter(t => t.id !== "live")); } catch { payload.customThemes = partial.customThemes; }
  }
  if (partial.liveSource !== undefined) payload.liveSource = partial.liveSource;
  if (partial.liveMode !== undefined) payload.liveMode = partial.liveMode;
  if (partial.livePywalPath !== undefined) payload.livePywalPath = partial.livePywalPath;
  try { await invoke("set_theme_state", payload); } catch { /* Keep the local selection available. */ }
}
export function onThemeChanged(callback: ThemeChangeCallback): () => void {
  listeners.add(callback);
  if (currentState) callback(currentState);
  return () => { listeners.delete(callback); };
}
export function getInitialThemeId(): string { return cached().themeId; }
export function getInitialCustomThemes(): CustomTheme[] {
  try { const parsed: unknown = JSON.parse(cached().customThemes); return Array.isArray(parsed) ? parsed as CustomTheme[] : []; } catch { return []; }
}

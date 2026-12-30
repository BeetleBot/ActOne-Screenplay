import { useCallback, useRef } from "react";
import { logger } from "../utils/logger";

interface ModalWindowsHook {
  openPluginsWindow: () => void;
  openSettingsWindow: (tab?: string) => void;
  openThemeManagerWindow: () => void;
  openXrayWindow: () => void;
  openBreakdownsWindow: () => void;
  openTutorialsWindow: () => void;
  closeAllWindows: () => Promise<void>;
}

function resolveUrl(path: string): string {
  const origin = window.location.origin;
  if (origin.includes("localhost") || origin.includes("127.0.0.1")) {
    return `${origin}${path}`;
  }
  return path;
}

async function createTauriWindow(
  label: string,
  url: string,
  title: string,
  width: number,
  height: number,
  resizable: boolean,
  onClose: () => void,
  maximize = false,
): Promise<boolean> {
  const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (!isTauri) {
    logger.warn("modalWindows", `createTauriWindow not supported on web: ${label}`);
    return false;
  }
  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const webview = new WebviewWindow(label, {
      url: resolveUrl(url),
      title,
      width,
      height,
      resizable,
      decorations: false,
    });
    webview.once("tauri://created", () => {
      logger.info("modalWindows", `Created window: ${label}`);
      if (maximize) {
        webview.maximize().catch(() => {});
      }
    });
    webview.once("tauri://error", (e) => {
      logger.error("modalWindows", `Error creating window: ${label}`, e);
      onClose();
    });
    webview.once("tauri://destroyed", () => {
      logger.info("modalWindows", `Destroyed window: ${label}`);
      onClose();
    });
    return true;
  } catch (e) {
    logger.error("modalWindows", "Failed to load Tauri WebviewWindow", e);
    onClose();
    return false;
  }
}

export function useModalWindows(): ModalWindowsHook {
  const windowsRef = useRef<Map<string, boolean>>(new Map());

  const openSettingsWindow = useCallback(async (tab?: string) => {
    if (windowsRef.current.get("settings")) return;
    windowsRef.current.set("settings", true);
    const path = tab ? `/?modal=settings&tab=${tab}` : "/?modal=settings";
    const ok = await createTauriWindow("settings", path, "ActOne – Settings", 500, 600, false, () => windowsRef.current.delete("settings"));
    if (!ok) {
      windowsRef.current.delete("settings");
    }
  }, []);

  const openThemeManagerWindow = useCallback(async () => {
    if (windowsRef.current.get("theme-manager")) return;
    windowsRef.current.set("theme-manager", true);
    const ok = await createTauriWindow("theme-manager", "/?modal=theme-manager", "ActOne – Theme Manager", 1000, 700, true, () => windowsRef.current.delete("theme-manager"));
    if (!ok) {
      windowsRef.current.delete("theme-manager");
    }
  }, []);

  const openXrayWindow = useCallback(async () => {
    if (windowsRef.current.get("xray")) return;
    windowsRef.current.set("xray", true);
    const ok = await createTauriWindow("xray", "/?modal=xray", "ActOne – X-Ray", 700, 580, true, () => windowsRef.current.delete("xray"));
    if (!ok) {
      windowsRef.current.delete("xray");
    }
  }, []);

  const openToolWindow = useCallback(async (label: "breakdowns" | "plugins") => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    const plugins = label === "plugins";
    if (windowsRef.current.get(label)) return;
    windowsRef.current.set(label, true);
    try {
      const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
      const existing = await WebviewWindow.getByLabel(label);
      if (existing) {
        if (await existing.isMinimized()) await existing.unminimize();
        await existing.setFocus();
      } else {
        const child = new WebviewWindow(label, {
          url: resolveUrl("/?modal=" + label),
          title: plugins ? "ActOne – Plugin Manager" : "ActOne – Breakdowns",
          width: plugins ? 840 : 1000,
          height: plugins ? 560 : 680,
          ...(plugins ? { minWidth: 720, minHeight: 460, resizable: true } : { minWidth: 480, minHeight: 380, resizable: true }),
          decorations: false,
        });
        await new Promise<void>((resolve, reject) => {
          void child.once("tauri://created", () => resolve()).catch(reject);
          void child.once("tauri://error", event => reject(new Error(String(event.payload)))).catch(reject);
        });
      }
    } catch (error) {
      logger.error("modalWindows", "Failed to open " + label, error);
      if (plugins) throw error;
    } finally {
      windowsRef.current.delete(label);
    }
  }, []);

  const openPluginsWindow = useCallback(() => openToolWindow("plugins"), [openToolWindow]);
  const openBreakdownsWindow = useCallback(() => openToolWindow("breakdowns"), [openToolWindow]);

  const openTutorialsWindow = useCallback(async () => {
    if (windowsRef.current.get("tutorials")) return;
    windowsRef.current.set("tutorials", true);
    const ok = await createTauriWindow("tutorials", "/?modal=tutorials", "ActOne – Tutorials", 500, 400, false, () => windowsRef.current.delete("tutorials"));
    if (!ok) {
      windowsRef.current.delete("tutorials");
    }
  }, []);

  const closeAllWindows = useCallback(async () => {
    const labels = ["settings", "plugins", "theme-manager", "xray", "breakdowns", "tutorials", "export", "about"];
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    for (const label of labels) {
      windowsRef.current.delete(label);
      try {
        const win = await WebviewWindow.getByLabel(label);
        if (win) {
          win.close().catch((e: unknown) => {
            logger.warn("modalWindows", `Failed to close ${label}:`, e);
          });
        }
      } catch (e) {
        logger.warn("modalWindows", `Failed to get window ${label}:`, e);
      }
    }
  }, []);

  return { openSettingsWindow, openPluginsWindow, openThemeManagerWindow, openXrayWindow, openBreakdownsWindow, openTutorialsWindow, closeAllWindows };
}

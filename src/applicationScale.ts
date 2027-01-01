import { getThemeState, initThemeEngine, onThemeChanged, setThemeState } from "./theme/ThemeEngine";
import { logger } from "./utils/logger";

import { interfaceSizes } from "./constants/interfaceSizes";

const scaleOptions = interfaceSizes.map(size => size.scale);

// Native window sizes are independent of the space available for CSS layout.
const fixedSizes: Record<string, [number, number]> = {
  welcome: [800, 620], settings: [740, 640], about: [500, 470],
  tutorials: [500, 400], crash: [480, 380], "revision-options": [432, 638],
  "export-script": [500, 600],
  "document-translation": [560, 680],
};
export function scaleShortcut(event: KeyboardEvent, current: number) {
  if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.getModifierState("AltGraph")) return;
  if (event.key === "0") return 100;
  if (event.key === "=" || event.key === "+") return scaleOptions.find(value => value > current) ?? scaleOptions[scaleOptions.length - 1];
  if (event.key === "-") return scaleOptions.filter(value => value < current).pop() ?? scaleOptions[0];
}

export function fitWindow([width, height]: [number, number], factor: number,
  area: { width: number; height: number }, dpi: number) {
  return [
    Math.min(Math.round(width * factor), Math.floor(area.width / dpi)),
    Math.min(Math.round(height * factor), Math.floor(area.height / dpi)),
  ] as const;
}

async function applyScale(factor: number, fixed?: [number, number]) {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    const { getCurrentWebview } = await import("@tauri-apps/api/webview");
    await getCurrentWebview().setZoom(factor);
    if (fixed) {
      const { currentMonitor, getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
      const monitor = await currentMonitor();
      if (!monitor) return;
      const size = fitWindow(fixed, Math.max(1, factor), monitor.workArea.size, monitor.scaleFactor);
      const win = getCurrentWindow();
      await win.setSize(new LogicalSize(...size));
      await win.center();
    }
  } else {
    document.documentElement.style.zoom = String(factor);
    document.body.style.width = 100 / factor + "vw";
    document.body.style.height = 100 / factor + "vh";
  }
}

export function installApplicationScale(surface: string) {
  const fixed = Object.hasOwn(fixedSizes, surface) ? fixedSizes[surface] : undefined;
  let previous = 100;
  let pending = Promise.resolve();
  onThemeChanged(({ appScale }) => {
    if (previous === appScale) return;
    previous = appScale;
    pending = pending.then(() => applyScale(appScale / 100, fixed))
      .catch(error => logger.warn("application-scale", "Unable to scale window", error));
  });
  void initThemeEngine();
  window.addEventListener("keydown", event => {
    const appScale = scaleShortcut(event, getThemeState().appScale);
    if (appScale === undefined) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (appScale !== getThemeState().appScale) void setThemeState({ appScale });
  }, true);
}

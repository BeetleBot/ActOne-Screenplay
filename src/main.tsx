import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
const WelcomeApp = lazy(() => import("./WelcomeApp"));
const App = lazy(() => import("./App"));
const NativeExportScriptWindow = lazy(() => import("./components/NativeExportScriptWindow").then(module => ({ default: module.NativeExportScriptWindow })));
const TranslationWindow = lazy(() => import("./components/translation/TranslationWindow").then(module => ({ default: module.TranslationWindow })));
const RevisionWindow = lazy(() => import("./components/editor/RevisionWindow").then(module => ({ default: module.RevisionWindow })));
const AboutWindow = lazy(() => import("./components/AboutWindow").then(module => ({ default: module.AboutWindow })));
const PluginWindow=lazy(()=>import("./plugins/Surfaces").then(m=>({default:m.PluginWindow})));
const PluginManagerWindow = lazy(() => import("./plugins/PluginManagerWindow").then(module => ({ default: module.PluginManagerWindow })));
const SettingsWindow = lazy(() => import("./components/SettingsWindow").then(module => ({ default: module.SettingsWindow })));
const ProjectSettingsWindow = lazy(() => import("./components/ProjectSettingsDialog").then(module => ({ default: module.ProjectSettingsWindow })));
const ThemeManagerWindow = lazy(() => import("./components/ThemeManagerWindow").then(module => ({ default: module.ThemeManagerWindow })));
const BreakdownsWindow = lazy(() => import("./components/BreakdownsWindow").then(module => ({ default: module.BreakdownsWindow })));
const XrayWindow = lazy(() => import("./components/XrayWindow").then(module => ({ default: module.XrayWindow })));
const TutorialsWindow = lazy(() => import("./components/TutorialsWindow").then(module => ({ default: module.TutorialsWindow })));
import "./index.css";
import { installApplicationScale } from "./applicationScale";
import { WindowLoading } from "./components/WindowLoading";
import { logger } from "./utils/logger";
import { captureError, flushErrorReports, setSystemDiagnostics, wasJustCaughtByBoundary, isTransientTauriTeardownError } from "./utils/errorReport";
import { showCrashScreen, readCrashWindowReport, CrashScreen } from "./components/CrashScreen";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ThemeProvider } from "./context/ThemeContext";
import { UIProvider } from "./context/UIContext";


(window as Window & { __actoneErrorModuleLoaded?: boolean }).__actoneErrorModuleLoaded = true;

window.onerror = (message, source, line, col, error) => {
  try {
    // Some WebViews supply just a script name and coordinates for worker errors.
    // Restrict synthesized frames to packaged assets, excluding paths and queries.
    const asset = source?.match(/^(?:tauri:\/\/localhost|https?:\/\/tauri\.localhost)\/assets\/[\w.-]+\.m?js(?=$|[?#])/i)?.[0];
    const stack = !error?.stack && asset && line ? `    at ${asset}:${line}:${col || 1}` : undefined;
    const report = captureError({ type: "uncaught", error: error ?? message, stack, filename: source || undefined, message: error ? undefined : String(message), severity: "window" });
    if (typeof wasJustCaughtByBoundary === "function" && !wasJustCaughtByBoundary() && typeof isTransientTauriTeardownError === "function" && !isTransientTauriTeardownError(report.message)) {
      showCrashScreen(report);
    }
  } catch (err) {
    logger.warn("error-report", "Window onerror handling failed", err);
  }
  return true;
};

window.addEventListener("unhandledrejection", (event) => {
  try {
    const report = captureError({ type: "unhandled-rejection", error: event.reason, severity: "window" });
    if (typeof wasJustCaughtByBoundary === "function" && !wasJustCaughtByBoundary() && typeof isTransientTauriTeardownError === "function" && !isTransientTauriTeardownError(report.message)) {
      showCrashScreen(report);
    }
  } catch (err) {
    logger.warn("error-report", "Unhandled rejection handling failed", err);
  }
});

const params = new URLSearchParams(window.location.search);
const modalParam = params.get("modal");

const diagnosticsReady = (async () => {
  // Keep error capture installed immediately. Collect diagnostics after paint.
  if (typeof requestAnimationFrame === "function") {
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const info = await invoke<{ os: string; os_version: string; architecture: string; cpu_model: string; cpu_count: number; total_memory_mb: number; available_memory_mb: number }>("get_system_info");
      setSystemDiagnostics({ os: info.os, osVersion: info.os_version, architecture: info.architecture, cpuModel: info.cpu_model, cpuCount: info.cpu_count, totalMemoryMb: info.total_memory_mb, availableMemoryMb: info.available_memory_mb });
      if (!modalParam) {
        const pendingPanic = await invoke<string>("flush_pending_panics");
        if (pendingPanic && !isTransientTauriTeardownError(pendingPanic)) {
          captureError({ type: "rust-panic", message: pendingPanic.slice(0, 5000), severity: "app" });
        }
      }
    } catch (error) { logger.warn("error-report", "Unable to collect system diagnostics", error); }
  }
  if (!modalParam) {
    await flushErrorReports();
  }
})();

const modalWrapper = (children: React.ReactNode) => (
  <UIProvider>
    <ThemeProvider followTheme={modalParam==="document-translation" || modalParam==="plugin-ui" || modalParam === "plugins" || modalParam === "about" || modalParam === "revision-options" || modalParam === "diff-viewer" || modalParam === "breakdowns"}>
      {children}
    </ThemeProvider>
  </UIProvider>
);

const welcome = "__TAURI_INTERNALS__" in window && !modalParam && !params.has("action");
installApplicationScale(modalParam || (welcome ? "welcome" : "main"));

let rootElement: React.ReactNode;
if (modalParam === "crash") {
  const report = readCrashWindowReport();
  rootElement = report
    ? modalWrapper(<ErrorBoundary name="crash-window"><CrashScreen report={report} /></ErrorBoundary>)
    : modalWrapper(<div style={{ fontFamily: "sans-serif", padding: 24 }}>No crash report found.</div>);
} else if (modalParam === "export-script") {
  rootElement = <NativeExportScriptWindow />;
} else if (modalParam === "document-translation") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="document-translation"><TranslationWindow /></ErrorBoundary>);
} else if (modalParam === "revision-options" || modalParam === "diff-viewer") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name={modalParam}><RevisionWindow /></ErrorBoundary>);
} else if (modalParam === "about") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="about-window"><AboutWindow diagnosticsReady={diagnosticsReady} /></ErrorBoundary>);
}else if(modalParam==="plugin-ui"){rootElement=modalWrapper(<PluginWindow/>);
} else if (modalParam === "plugins") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="plugin-manager"><PluginManagerWindow /></ErrorBoundary>);
} else if (modalParam === "settings") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="settings-window"><SettingsWindow /></ErrorBoundary>);
} else if (modalParam === "project-settings") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="project-settings-window"><ProjectSettingsWindow /></ErrorBoundary>);
} else if (modalParam === "theme-manager") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="theme-manager-window"><ThemeManagerWindow /></ErrorBoundary>);
} else if (modalParam === "breakdowns") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="breakdowns-window"><BreakdownsWindow /></ErrorBoundary>);
} else if (modalParam === "xray") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="xray-window"><XrayWindow /></ErrorBoundary>);
} else if (modalParam === "tutorials") {
  rootElement = modalWrapper(<ErrorBoundary fullScreen name="tutorials-window"><TutorialsWindow /></ErrorBoundary>);
} else if (welcome) {
  rootElement = <WelcomeApp />;
} else {
  rootElement = <App />;
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary fullScreen name="window-loader">
      <Suspense fallback={modalWrapper(<WindowLoading />)}>
        {rootElement}
      </Suspense>
    </ErrorBoundary>
  </React.StrictMode>,
);

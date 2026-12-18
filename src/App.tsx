import { createBreakdownWindowData } from "./document/breakdownWindowBridge";
import { isCanvasScript } from "./utils/scriptMode";
import { getImportNotice } from "./utils/importNotice";
import { acceptXrayWindowReport, createXrayWindowData } from "./document/documentWindowBridge";

import { lazy, Suspense, useState, useCallback, useEffect, useRef } from "react";
import { Dialog } from "@mui/material";
import { AppProviders, useFileActions, useWorkspaceMetadata, useParsedScreenplay, useUI, useEditor, useScriptEditor, SprintProvider, useCustomModal } from "./context";
import { useKeyboardShortcuts, useNativeAppBehavior, useModals, useModalWindows } from "./hooks";
import { WelcomeScreenWindow } from "./components/WelcomeScreen";
import { WindowLoading } from "./components/WindowLoading";
import { WindowResizeHandles } from "./components/WindowResizeHandles";
import { ErrorBoundary } from "./components/ErrorBoundary";

// Keep editor-only screens out of the welcome window's initial module graph.
const MainLayout = lazy(() => import("./components/layout/MainLayout").then(module => ({ default: module.MainLayout })));
const ModalManager = lazy(() => import("./components/ModalManager").then(module => ({ default: module.ModalManager })));
const OnboardingTour = lazy(() => import("./components/OnboardingTour").then(module => ({ default: module.OnboardingTour })));
const TutorialsWindow = lazy(() => import("./components/TutorialsWindow").then(module => ({ default: module.TutorialsWindow })));
const AiModelPalette = lazy(() => import("./components/AiModelPalette").then(module => ({ default: module.AiModelPalette })));
import { logger } from "./utils/logger";
import { flushPendingEditorEdits } from "./editor/pendingEdits";
import { FolderOpenIcon, DescriptionIcon } from "./components/Icons";
import { STORAGE_KEYS } from "./constants";
import { clearResetSettings, DEFAULTS } from "./constants/defaults";
import { setPrefs } from "./theme/AppPrefsEngine";
import { getPerScriptSettingObject, updatePerScriptSetting } from "./utils/perScriptSettings";


const params = new URLSearchParams(window.location.search);
const action = params.get("action");
const isEditorWindow = action === "new" || action === "open" || action === "import" || action === "template" || action === "tutorial";
const modalParam = params.get("modal");
const isModalWindow = modalParam === "settings" || modalParam === "theme-manager" || modalParam === "xray" || modalParam === "tutorials";

function AppInner() {
  const { newFile, openFile, saveFile, saveFileAs, closeFile, selectFile, openFilePath, importAsActoneProject, importScriptFromPath, updateSettings } = useFileActions();
  const {
    activeFileId, files, scriptFileName, isBundle, hasNoScripts, activeScriptName,
    activeScriptIndex, filePath, isProse, isDocumentLoading, scripts,
  } = useWorkspaceMetadata();
  const breakdownAvailable = Boolean(activeFileId && !hasNoScripts && !isProse
    && !isDocumentLoading && !isCanvasScript(scripts[activeScriptIndex], filePath));
  const parsedDoc = useParsedScreenplay();
  const breakdownConnected = useRef(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showTutorialsModal, setShowTutorialsModal] = useState(false);
  const { confirm } = useCustomModal();
  const [activeTour, setActiveTourState] = useState<"ui" | "fountain" | "advanced" | null>(() => {
    return (localStorage.getItem("actone-active-tour") as "ui" | "fountain" | "advanced" | null) || null;
  });

  const setActiveTour = useCallback((tour: "ui" | "fountain" | "advanced" | null) => {
    setActiveTourState(tour);
    if (tour) {
      localStorage.setItem("actone-active-tour", tour);
    } else {
      localStorage.removeItem("actone-active-tour");
    }
  }, []);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "actone-active-tour") {
        setActiveTourState((e.newValue as "ui" | "fountain" | "advanced" | null) || null);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const handleTutorialStart = useCallback(async (type: "ui" | "fountain" | "advanced") => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().maximize();
    } catch { /* not in Tauri */ }

    if (type === "fountain" || type === "advanced") {
      newFile("=== TUTORIAL SANDBOX ===\n\n");
      setActiveTour(type);

    } else if (type === "ui") {
      newFile();
      setActiveTour(type);
    } else {
      setActiveTour(type);
    }
  }, [newFile, activeFileId, setActiveTour]);

  useEffect(() => {
    const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (!isTauri) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    const setup = async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const fn = await listen<{ type: "ui" | "fountain" | "advanced" }>("tutorial:start", (event) => {
          if (!active) return;
          handleTutorialStart(event.payload.type);
        });
        if (!active) {
          try { if (typeof fn === "function") fn(); } catch {}
        } else {
          unlisten = fn;
        }
      } catch { /* not in Tauri */ }
    };
    setup();
    return () => {
      active = false;
      if (unlisten) {
        try { if (typeof unlisten === "function") unlisten(); } catch {}
      }
    };
  }, [handleTutorialStart]);

  // Polling fallback to guarantee communication between Tauri windows for tutorial launch
  useEffect(() => {
    const timer = setInterval(() => {
      const pendingAction = localStorage.getItem("pending-action");
      if (pendingAction === "tutorial") {
        const type = localStorage.getItem("pending-tutorial-type") as "ui" | "fountain" | "advanced" | null;
        if (type) {
          localStorage.removeItem("pending-action");
          localStorage.removeItem("pending-tutorial-type");
          handleTutorialStart(type);
        }
      }
    }, 200);
    return () => clearInterval(timer);
  }, [handleTutorialStart]);

  const isStandalone = !isEditorWindow;
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewExportOptionsOpen, setPreviewExportOptionsOpen] = useState(false);
  const [dragTarget, setDragTarget] = useState<"scripts" | "editor" | null>(null);

  const {
    zoomLevel,
    setZoomLevel,
    isZenMode,
    setIsZenMode,
    activeRightPane,
    setActiveRightPane,
    activeTab,
    setActiveTab,
    showTimeline,
    setShowTimeline,
  } = useUI();

  const handleDragStateChange = useCallback((isDragging: boolean, position?: { clientX: number; clientY: number } | null) => {
    setIsDraggingOver(isDragging);
    if (!isDragging) {
      setDragTarget(null);
      window.dispatchEvent(new CustomEvent("actone-drag-pane", { detail: { target: null } }));
      return;
    }

    let isOverScripts = false;
    if (position) {
      const scriptsPanel = document.getElementById("scripts-view-panel") || document.querySelector("[data-testid='scripts-view']");
      if (scriptsPanel) {
        const rect = scriptsPanel.getBoundingClientRect();
        if (
          position.clientX >= rect.left - 10 &&
          position.clientX <= rect.right + 10 &&
          position.clientY >= rect.top &&
          position.clientY <= rect.bottom
        ) {
          isOverScripts = true;
        }
      }

      if (!isOverScripts) {
        const sidebarContainer = document.getElementById("sidebar-container");
        if (sidebarContainer && activeTab === "scripts") {
          const rect = sidebarContainer.getBoundingClientRect();
          if (
            position.clientX >= rect.left &&
            position.clientX <= rect.right &&
            position.clientY >= rect.top &&
            position.clientY <= rect.bottom
          ) {
            isOverScripts = true;
          }
        }
      }

      if (!isOverScripts) {
        const activityScriptsTab = document.getElementById("activity-tab-scripts") || document.querySelector('[data-tab="scripts"]');
        if (activityScriptsTab) {
          const rect = activityScriptsTab.getBoundingClientRect();
          if (
            position.clientX >= rect.left - 6 &&
            position.clientX <= rect.right + 6 &&
            position.clientY >= rect.top - 6 &&
            position.clientY <= rect.bottom + 6
          ) {
            isOverScripts = true;
          }
        }
      }
    }

    const newTarget = isOverScripts ? "scripts" : "editor";
    setDragTarget(newTarget);
    window.dispatchEvent(new CustomEvent("actone-drag-pane", { detail: { target: newTarget } }));
  }, [activeTab]);

  const handleDropFiles = useCallback((paths: string[], position?: { clientX: number; clientY: number }) => {
    if (isStandalone) {
      const path = paths[0];
      if (!path) return;
      localStorage.setItem("pending-open-path", path);
      localStorage.setItem("pending-action", "open");
      (async () => {
        try {
          const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
          const { getCurrentWindow } = await import("@tauri-apps/api/window");
          const webview = new WebviewWindow("main", {
            url: "/?action=open",
            title: "ActOne",
            width: 1000,
            height: 700,
            decorations: false,
            visible: false,
          });
          await Promise.race([
            new Promise<void>((resolve) => webview.once("tauri://created", () => resolve())),
            new Promise<void>((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000)),
          ]);
          await getCurrentWindow().close();
        } catch { void 0; }
      })();
    } else {
      let isProjectPane = false;
      const scriptsPanel = document.getElementById("scripts-view-panel") || document.querySelector("[data-testid='scripts-view']");
      const sidebarContainer = document.getElementById("sidebar-container");
      const activityScriptsTab = document.getElementById("activity-tab-scripts") || document.querySelector('[data-tab="scripts"]');

      if (position) {
        if (scriptsPanel) {
          const rect = scriptsPanel.getBoundingClientRect();
          if (
            position.clientX >= rect.left - 10 &&
            position.clientX <= rect.right + 10 &&
            position.clientY >= rect.top &&
            position.clientY <= rect.bottom
          ) {
            isProjectPane = true;
          }
        }

        if (!isProjectPane && sidebarContainer && activeTab === "scripts") {
          const rect = sidebarContainer.getBoundingClientRect();
          if (
            position.clientX >= rect.left &&
            position.clientX <= rect.right &&
            position.clientY >= rect.top &&
            position.clientY <= rect.bottom
          ) {
            isProjectPane = true;
          }
        }

        if (!isProjectPane && activityScriptsTab) {
          const rect = activityScriptsTab.getBoundingClientRect();
          if (
            position.clientX >= rect.left - 6 &&
            position.clientX <= rect.right + 6 &&
            position.clientY >= rect.top - 6 &&
            position.clientY <= rect.bottom + 6
          ) {
            isProjectPane = true;
          }
        }

        if (!isProjectPane) {
          const target = document.elementFromPoint(position.clientX, position.clientY);
          if (target && target.closest("#scripts-view-panel, [data-testid='scripts-view'], #sidebar-container, #activity-tab-scripts")) {
            isProjectPane = true;
          }
        }
      }

      // If on the Landing Pad (project has 0 scripts), dropping ANYWHERE into the window adds it to the current project!
      if (hasNoScripts) {
        isProjectPane = true;
      }

      if (isProjectPane && isBundle) {
        paths.forEach((p) => importScriptFromPath(p));
        setActiveTab("scripts");
        setIsSidebarOpen(true);
      } else {
        paths.forEach((p) => openFilePath(p));
      }
    }
  }, [isStandalone, isBundle, hasNoScripts, files, activeFileId, activeTab, importScriptFromPath, openFilePath, setActiveTab, setIsSidebarOpen]);

  useNativeAppBehavior(handleDropFiles, handleDragStateChange);

  const {
    isModalActive, isPaletteOpen, showExportScriptWindow, showStructureModal,
    showTitlePageModal, showShortcutsModal,
    setIsPaletteOpen, setShowExportScriptWindow, setShowStructureModal,
    setShowTitlePageModal, setShowShortcutsModal,
    togglePalette
  } = useModals();
  const [isModelPaletteOpen, setIsModelPaletteOpen] = useState(false);

  const { editorView } = useEditor();
  const { scrollToScene } = useScriptEditor();

  const modalWindows = useModalWindows();
  const closeAllWindowsRef = useRef(modalWindows.closeAllWindows);
  closeAllWindowsRef.current = modalWindows.closeAllWindows;



  const openPreview = useCallback(() => {
    if (hasNoScripts || /\.excalidraw$/i.test(scriptFileName)) return;
    flushPendingEditorEdits();
    setPreviewExportOptionsOpen(false);
    setPreviewOpen(true);
  }, [hasNoScripts, scriptFileName]);

  const openExportPdf = useCallback(() => {
    if (/\.excalidraw$/i.test(scriptFileName)) {
      window.dispatchEvent(new Event("actone:canvas-export-image"));
      return;
    }
    if (hasNoScripts) return;
    flushPendingEditorEdits();
    setPreviewExportOptionsOpen(true);
    setPreviewOpen(true);
  }, [hasNoScripts, scriptFileName]);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
    setPreviewExportOptionsOpen(false);
  }, []);

  useKeyboardShortcuts({
    newFile,
    openFile,
    saveFile,
    saveFileAs,
    closeFile: useCallback(() => closeFile(activeFileId), [closeFile, activeFileId]),
    togglePalette,
    openModelPalette: useCallback(() => setIsModelPaletteOpen(true), []),
    openExportPdf,
    exportScript: useCallback(() => {
      setShowExportScriptWindow(true);
    }, [setShowExportScriptWindow]),
    togglePreview: useCallback(() => {
      if (previewOpen) closePreview();
      else openPreview();
    }, [previewOpen, closePreview, openPreview]),
    toggleSidebar: useCallback(() => {
      if (activeRightPane) {
        setActiveRightPane(null);
        setActiveTab("outline");
        setIsSidebarOpen(true);
      } else {
        setIsSidebarOpen(prev => {
          if (!prev) {
            setActiveTab("outline");
            return true;
          }
          return false;
        });
      }
    }, [activeRightPane, setActiveRightPane, setActiveTab, setIsSidebarOpen]),

    toggleZenMode: useCallback(() => setIsZenMode(!isZenMode), [isZenMode, setIsZenMode]),
    getEditorView: useCallback(() => editorView, [editorView]),
    zoomIn: useCallback(() => setZoomLevel(zoomLevel + 10), [zoomLevel, setZoomLevel]),
    zoomOut: useCallback(() => setZoomLevel(zoomLevel - 10), [zoomLevel, setZoomLevel]),
    resetZoom: useCallback(() => setZoomLevel(Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL])), [setZoomLevel]),
    openSettings: useCallback(() => { modalWindows.openSettingsWindow(); }, [modalWindows]),
    openShortcuts: useCallback(() => setShowShortcutsModal(true), [setShowShortcutsModal]),
    toggleSearch: useCallback(() => {
      if (activeRightPane === "search") {
        setActiveRightPane(null);
      } else {
        setIsSidebarOpen(false);
        setActiveRightPane("search");
      }
    }, [activeRightPane, setActiveRightPane, setIsSidebarOpen]),
    openUrAIPane: useCallback(() => {
      if (activeRightPane === "prompt") {
        setActiveRightPane(null);
      } else {
        setIsSidebarOpen(false);
        setActiveRightPane("prompt");
      }
    }, [activeRightPane, setActiveRightPane, setIsSidebarOpen]),
    prevScene: useCallback(() => scrollToScene("prev"), [scrollToScene]),
    nextScene: useCallback(() => scrollToScene("next"), [scrollToScene]),
    toggleSnapshotsPanel: useCallback(() => {
      if (isSidebarOpen && activeTab === "snapshots") {
        setIsSidebarOpen(false);
      } else {
        setActiveRightPane(null);
        setActiveTab("snapshots");
        setIsSidebarOpen(true);
      }
    }, [isSidebarOpen, activeTab, setActiveTab, setIsSidebarOpen, setActiveRightPane]),
    toggleTimeline: useCallback(() => setShowTimeline(!showTimeline), [showTimeline, setShowTimeline]),

    isDisabled: isModalActive,
  });

  // Mutual exclusivity: only one pane (left or right) can be open at a time
  useEffect(() => {
    if (activeRightPane && isSidebarOpen) {
      setIsSidebarOpen(false);
    }
  }, [activeRightPane, isSidebarOpen]);

  useEffect(() => {
    if (isSidebarOpen && activeRightPane) {
      setActiveRightPane(null);
    }
  }, [isSidebarOpen, activeRightPane, setActiveRightPane]);


  // Microsoft Store license verification check
  useEffect(() => {
    async function verifyLicense() {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const isLicenseActive = await invoke<boolean>("check_microsoft_store_license");
        if (!isLicenseActive) {
          await confirm({
            title: "License Verification Failed",
            message: "This copy of ActOne did not pass Microsoft Store license validation. Please uninstall this application and download it again from the official Microsoft Store.",
            buttons: [{ value: "exit", label: "Close Application", variant: "contained", color: "error" }]
          });
          try {
            const { getCurrentWindow } = await import("@tauri-apps/api/window");
            await getCurrentWindow().close();
          } catch {
            window.close();
          }
        }
      } catch (error) {
        logger.error("app", "Failed to query Microsoft Store license:", error);
      }
    }
    
    const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (isTauri) {
      verifyLicense();
    }
  }, [confirm]);

  useEffect(() => {
    clearResetSettings();
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      import("@tauri-apps/api/core").then(({ invoke }) => {
        const lang = localStorage.getItem(STORAGE_KEYS.SPELLCHECK_LANGUAGE) || "en";
        invoke("spellcheck_init", { lang }).catch((e) => {
          logger.warn("app", "Failed to initialize spellcheck:", e);
        });
      });
    }
  }, []);

  useEffect(() => {
    const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (!isTauri) return;

    let unlisteners: (() => void)[] = [];

    const setup = async () => {
      try {
        const { listen, emit } = await import("@tauri-apps/api/event");
        const { EditorView } = await import("@codemirror/view");

        const u1 = await listen("modal:settings:ready", () => {
          const readLS = (key: string) => localStorage.getItem(key);
          const readBool = (key: string) => {
            const v = localStorage.getItem(key);
            return v !== null ? v === "true" : Boolean(DEFAULTS[key]);
          };
          emit("modal:settings:init", {
            themeId: readLS(STORAGE_KEYS.THEME_ID) ?? DEFAULTS[STORAGE_KEYS.THEME_ID] as string,
            fontFamily: readLS(STORAGE_KEYS.FONT_FAMILY) ?? DEFAULTS[STORAGE_KEYS.FONT_FAMILY] as string,
            paperSize: readLS(STORAGE_KEYS.PAPER_SIZE) ?? DEFAULTS[STORAGE_KEYS.PAPER_SIZE] as string,
            typewriterMode: readBool(STORAGE_KEYS.TYPEWRITER_MODE),
            zoomLevel: parseInt(readLS(STORAGE_KEYS.ZOOM_LEVEL) ?? String(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]), 10),
            appScale: parseInt(readLS(STORAGE_KEYS.APP_SCALE) ?? String(DEFAULTS[STORAGE_KEYS.APP_SCALE]), 10),
            autocompleteEnabled: readBool(STORAGE_KEYS.AUTOCOMPLETE_ENABLED),
            smartQuotesEnabled: readBool(STORAGE_KEYS.SMART_QUOTES_ENABLED),
            matchParenthesesEnabled: readBool(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED),
            spellcheckEnabled: readBool(STORAGE_KEYS.SPELLCHECK_ENABLED),
            spellcheckLanguage: readLS(STORAGE_KEYS.SPELLCHECK_LANGUAGE) ?? DEFAULTS[STORAGE_KEYS.SPELLCHECK_LANGUAGE] as string,
            autoSaveEnabled: readBool(STORAGE_KEYS.AUTO_SAVE_ENABLED),
            autoSaveInterval: parseInt(readLS(STORAGE_KEYS.AUTO_SAVE_INTERVAL) ?? String(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_INTERVAL]), 10),
            hideSyntaxEnabled: readBool(STORAGE_KEYS.HIDE_SYNTAX_ENABLED),
            lineFocusEnabled: readBool(STORAGE_KEYS.LINE_FOCUS_ENABLED),
            snapshotsEnabled: readBool(STORAGE_KEYS.SNAPSHOTS_ENABLED),
            snapshotLocation: readLS(STORAGE_KEYS.SNAPSHOT_LOCATION) ?? DEFAULTS[STORAGE_KEYS.SNAPSHOT_LOCATION] as string,
            snapshotCustomPath: readLS(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH) ?? DEFAULTS[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH] as string,
            snapshotAutoEnabled: readBool(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED),
            snapshotAutoIntervalMinutes: parseInt(readLS(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL) ?? String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL]), 10),
            snapshotOnSave: readBool(STORAGE_KEYS.SNAPSHOT_ON_SAVE),
            fountainColorsEnabled: readBool(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED),
            iconStyle: readLS(STORAGE_KEYS.ICON_STYLE) ?? DEFAULTS[STORAGE_KEYS.ICON_STYLE] as string,
            activeFilePath: activeFileIdRef.current || "",
          }).catch(() => { });
        });

        const u2 = await listen<{ key: string; value: string | boolean | number }>("modal:settings:update", (event) => {
          const { key, value } = event.payload;
          localStorage.setItem(key, String(value));
          window.dispatchEvent(new CustomEvent("settings-changed", { detail: { key, value } }));
          setPrefs({ [key]: String(value) });
        });

        const u7 = await listen("modal:xray:ready", () => {
          emit("modal:xray:init", createXrayWindowData(parsedDocRef.current, scriptFileNameRef.current)).catch(() => { });
        });

        const u8 = await listen<{ characterName: string; profile: { gender?: string; [key: string]: unknown } }>("modal:xray:save-profile", (event) => {
          const { characterName, profile } = event.payload;
          const sf = scriptFileNameRef.current;
          updateSettingsRef.current((prev) => {
            const prevProfiles = getPerScriptSettingObject("characterProfiles", prev, sf, {});
            const updatedProfiles = {
              ...prevProfiles,
              [characterName]: profile,
            };

            const prevGenders = getPerScriptSettingObject("genders", prev, sf, {});
            const updatedGenders = {
              ...prevGenders,
              [characterName]: profile.gender || "unknown",
            };

            const updatedSettings = {
              ...prev,
              ...updatePerScriptSetting(prev, "characterProfiles", sf, updatedProfiles),
              ...updatePerScriptSetting(prev, "genders", sf, updatedGenders),
            };

            emit("modal:xray:init", createXrayWindowData(
              parsedDocRef.current ? { ...parsedDocRef.current, settings: updatedSettings } : null,
              sf, updatedSettings,
            )).catch(() => { });

            return updatedSettings;
          });
        });

        const u9 = await listen<{ lineIndex: number }>("modal:xray:scroll-to-line", (event) => {
          if (editorViewRef.current) {
            const ev = editorViewRef.current;
            try {
              const line = ev.state.doc.line(event.payload.lineIndex + 1);
              ev.dispatch({
                selection: { anchor: line.from },
                effects: EditorView.scrollIntoView(line.from, { y: "center" }),
              });
              ev.focus();
            } catch (err) {
              console.error("Failed to scroll to scene line:", err);
            }
          }
        });

        const u10 = await listen<unknown>("modal:xray:analysis-result", event => {
          acceptXrayWindowReport(parsedDocRef.current, event.payload);
        });

        unlisteners = [u1, u2, u7, u8, u9, u10].filter(Boolean) as (() => void)[];
      } catch (e) {
        logger.error("app", "Failed to set up modal event listeners:", e);
      }
    };

    setup();
    return () => { unlisteners.forEach(fn => fn()); };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window) || isModalWindow) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen, emitTo }) => {
      const stop = await listen("breakdowns:ready", () => {
        if (disposed) return;
        breakdownConnected.current = true;
        void emitTo("breakdowns", "breakdowns:document",
          createBreakdownWindowData(
            breakdownSourceRef.current.available ? parsedDocRef.current : null,
            scriptFileNameRef.current,
            breakdownSourceRef.current.title,
          )).catch(() => {});
      });
      if (disposed) stop();
      else unlisten = stop;
    }).catch(error => logger.error("app", "Failed to connect Breakdowns", error));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window) || isModalWindow || !breakdownConnected.current) return;
    let disposed = false;
    void import("@tauri-apps/api/webviewWindow").then(async ({ WebviewWindow }) => {
      const target = await WebviewWindow.getByLabel("breakdowns");
      if (disposed) return;
      if (target) {
        await target.emit("breakdowns:document",
          createBreakdownWindowData(breakdownAvailable ? parsedDoc : null, scriptFileName, activeScriptName));
      } else {
        breakdownConnected.current = false;
      }
    }).catch(() => { /* Breakdowns may have closed. */ });
    return () => { disposed = true; };
  }, [breakdownAvailable, parsedDoc, scriptFileName, activeScriptName]);

  // Serialize analysis data only for a visible statistics window.
  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    let cancelled = false;
    void (async () => {
      try {
        const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
        const target = await WebviewWindow.getByLabel("xray");
        if (!target || !(await target.isVisible()) || cancelled) return;
        await target.emit("modal:xray:init", createXrayWindowData(parsedDoc, scriptFileName));
      } catch { /* The statistics window may have closed during the check. */ }
    })();
    return () => { cancelled = true; };
  }, [parsedDoc, scriptFileName]);


  useEffect(() => {
    const handleOpenXray = () => {
      modalWindows.openXrayWindow();
    };
    window.addEventListener("actone:open-xray", handleOpenXray);
    return () => window.removeEventListener("actone:open-xray", handleOpenXray);
  }, [modalWindows]);

  // Editor window: handle the action param on mount (once only)
  const initialActionHandled = useRef(false);
  useEffect(() => {
    if (!isEditorWindow || initialActionHandled.current) return;
    initialActionHandled.current = true;

    if (action === "new") {
      newFile();
      localStorage.removeItem("pending-action");
    } else if (action === "open") {
      const path = localStorage.getItem("pending-open-path");
      localStorage.removeItem("pending-open-path");
      localStorage.removeItem("pending-action");
      if (path) openFilePath(path);
    } else if (action === "import") {
      const content = localStorage.getItem("pending-import-content") || "";
      const name = localStorage.getItem("pending-import-name") || "Untitled";
      const format = localStorage.getItem("pending-import-format");
      localStorage.removeItem("pending-import-content");
      localStorage.removeItem("pending-import-name");
      localStorage.removeItem("pending-import-format");
      localStorage.removeItem("pending-action");
      importAsActoneProject(content, name, false);
      const notice = getImportNotice(format);
      if (notice) void confirm(notice);
    } else if (action === "template") {
      newFile();
      setShowStructureModal(true);
      localStorage.removeItem("pending-action");
    } else if (action === "tutorial") {
      const rawType = params.get("type") || localStorage.getItem("pending-tutorial-type");
      const type = (rawType === "fountain" ? "fountain" : rawType === "advanced" ? "advanced" : "ui") as "ui" | "fountain" | "advanced";
      localStorage.removeItem("pending-tutorial-type");
      localStorage.removeItem("pending-action");
      if (type === "ui") {
        newFile();
      } else {
        newFile("=== TUTORIAL SANDBOX ===\n\n");
      }

      (async () => {
        try {
          const { getCurrentWindow } = await import("@tauri-apps/api/window");
          await getCurrentWindow().maximize();
        } catch { /* not in Tauri */ }
      })();

      setActiveTour(type);
    }

    setTimeout(async () => {
      try {
        const { emit } = await import("@tauri-apps/api/event");
        emit("editor:ready", { action }).catch(() => { });
      } catch { void 0; }
    }, 100);
  }, []);

  const openFilePathRef = useRef(openFilePath);
  const filesRef = useRef(files);
  const saveFileRef = useRef(saveFile);
  const selectFileRef = useRef(selectFile);
  const confirmRef = useRef(confirm);
  const editorViewRef = useRef(editorView);
  const breakdownSourceRef = useRef({ available: breakdownAvailable, title: activeScriptName });
  breakdownSourceRef.current = { available: breakdownAvailable, title: activeScriptName };
  const parsedDocRef = useRef(parsedDoc);
  const updateSettingsRef = useRef(updateSettings);
  const activeFileIdRef = useRef(activeFileId);
  const scriptFileNameRef = useRef(scriptFileName);

  useEffect(() => {
    openFilePathRef.current = openFilePath;
    filesRef.current = files;
    saveFileRef.current = saveFile;
    selectFileRef.current = selectFile;
    confirmRef.current = confirm;
    editorViewRef.current = editorView;
    parsedDocRef.current = parsedDoc;
    updateSettingsRef.current = updateSettings;
    activeFileIdRef.current = activeFileId;
    scriptFileNameRef.current = scriptFileName;
  }, [openFilePath, files, saveFile, selectFile, confirm, editorView, parsedDoc, updateSettings, activeFileId, scriptFileName]);

  // Listen for OS file open events (from Rust backend)
  useEffect(() => {
    const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (!isTauri) return;

    let active = true;
    let unlisten: (() => void) | undefined;
    const setup = async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const fn = await listen<string[]>("file-opened", (event) => {
          if (!active) return;
          const paths = event.payload;
          if (!paths || paths.length === 0) return;
          for (const p of paths) {
            openFilePathRef.current(p);
          }
        });
        if (!active) {
          try { if (typeof fn === "function") fn(); } catch {}
        } else {
          unlisten = fn;
        }
      } catch (e) { logger.error("app", "Failed to listen for file-opened events", e); }
    };
    setup();
    return () => {
      active = false;
      if (unlisten) {
        try { if (typeof unlisten === "function") unlisten(); } catch { /* Safe discard */ }
      }
    };
  }, []);

  const isExitingRef = useRef(false);

  // Listen for window close requests to prevent closing if there are dirty files
  useEffect(() => {
    if (!isEditorWindow) return;
    let unlisten: (() => void) | undefined;
    
    const handleCloseRequest = async () => {
      try {
        flushPendingEditorEdits();
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        const dirtyFiles = filesRef.current.filter(f => f.isDirty);
        if (dirtyFiles.length > 0) {
          // Ask for confirmation
          const confirmClose = await confirmRef.current({
            title: "Unsaved Changes",
            message: `You have unsaved changes in ${dirtyFiles.length} file(s). Do you want to save your changes before exiting?`,
            buttons: [
              { value: "save", label: "Save & Exit", variant: "contained", color: "primary" },
              { value: "discard", label: "Close Anyway", variant: "outlined", color: "error" },
              { value: "cancel", label: "Cancel", variant: "text", color: "inherit" }
            ]
          });
          
          if (confirmClose === "save") {
            let aborted = false;
            for (const f of dirtyFiles) {
              selectFileRef.current(f.id);
              await saveFileRef.current();
              const check = filesRef.current.find(file => file.id === f.id);
              if (check?.isDirty) {
                aborted = true;
                break;
              }
            }
            if (!aborted) {
              isExitingRef.current = true;
              await closeAllWindowsRef.current();
              await win.close();
            }
          } else if (confirmClose === "discard") {
            isExitingRef.current = true;
            await closeAllWindowsRef.current();
            await win.close();
          }
        } else {
          // No dirty files, close immediately
          isExitingRef.current = true;
          await closeAllWindowsRef.current();
          await win.close();
        }
      } catch (e) {
        logger.error("app", "Error in close handler:", e);
      }
    };

    let active = true;
    const setupCloseListener = async () => {
      try {
        const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
        if (!isTauri) return;
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        const fn = await win.onCloseRequested((event) => {
          if (!active) return;
          if (isExitingRef.current) return;
          // Always prevent default close synchronously to prevent the window event loop from crashing
          event.preventDefault();
          handleCloseRequest();
        });
        if (!active) {
          try { if (typeof fn === "function") fn(); } catch {}
        } else {
          unlisten = fn;
        }
      } catch (e) {
        logger.error("app", "Failed to setup close handler:", e);
      }
    };
    setupCloseListener();
    return () => {
      active = false;
      if (unlisten) {
        try { if (typeof unlisten === "function") unlisten(); } catch { /* Safe discard */ }
      }
    };
  }, []);

  // Editor window: detect transition from >0 files to 0 files → reopen welcome
  const prevFilesLength = useRef(0);
  useEffect(() => {
    if (!isEditorWindow) return;
    const prev = prevFilesLength.current;
    prevFilesLength.current = files.length;
    if (prev > 0 && files.length === 0) {
      reopenWelcomeWindow();
    }
  }, [files.length]);

  const reopenWelcomeWindow = async () => {
    try {
      const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      
      const webview = new WebviewWindow("welcome", {
        url: "/",
        width: 800,
        height: 620,
        center: true,
        decorations: false,
        resizable: false,
      });
      
      await Promise.race([
        new Promise<void>((resolve) => webview.once("tauri://created", () => resolve())),
        new Promise<void>((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000)),
      ]);

      await closeAllWindowsRef.current();

      const win = getCurrentWindow();
      await win.destroy();
    } catch (e) {
      logger.error("app", "Failed to reopen welcome window:", e);
    }
  };



  // Standalone welcome window (skip for modal windows)
  if (!isModalWindow && !isEditorWindow && files.length === 0) {
    return (
      <>
        <ErrorBoundary name="welcome">
          <WelcomeScreenWindow standalone onOpenTutorials={() => setShowTutorialsModal(true)} />
        </ErrorBoundary>
        {isDraggingOver && <DropOverlay target={dragTarget} />}
        {showTutorialsModal && (
          <Dialog
            open={showTutorialsModal}
            onClose={() => setShowTutorialsModal(false)}
            maxWidth="md"
            fullWidth
            slotProps={{
              paper: {
                sx: {
                  height: 600,
                  bgcolor: "background.paper",
                  color: "text.primary",
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundImage: "none",
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                  borderRadius: '12px',
                }
              }
            }}
          >
            <Suspense fallback={<WindowLoading />}>
              <TutorialsWindow isModal onClose={() => setShowTutorialsModal(false)} />
            </Suspense>
          </Dialog>
        )}
      </>
    );
  }

  // Editor window — will close and reopen welcome via useEffect when files hit 0
  if (!isModalWindow && files.length === 0) {
    return <WindowLoading />;
  }

  return (
    <>
      <WindowResizeHandles />
      <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        {!isModalWindow && (
          <ErrorBoundary name="main-layout">
            <MainLayout
              isSidebarOpen={isSidebarOpen}
              setIsSidebarOpen={setIsSidebarOpen}
              onOpenSettingsModal={() => modalWindows.openSettingsWindow()}
              onOpenPalette={() => setIsPaletteOpen(true)}
              previewOpen={previewOpen}
              onClosePreview={closePreview}
              previewExportOptionsOpen={previewExportOptionsOpen}
              onCloseExportOptions={() => setPreviewExportOptionsOpen(false)}
              onTogglePreview={() => {
                if (previewOpen) closePreview();
                else openPreview();
              }}
              onOpenThemeManagerModal={() => modalWindows.openThemeManagerWindow()}
            />
          </ErrorBoundary>
        )}
      <AiModelPalette isOpen={isModelPaletteOpen} onClose={() => setIsModelPaletteOpen(false)} />
      <ModalManager
        isPaletteOpen={isPaletteOpen}
        setIsPaletteOpen={setIsPaletteOpen}
        onOpenPreview={openPreview}
        onOpenExportPdf={openExportPdf}
        showExportScriptWindow={showExportScriptWindow}
        setShowExportScriptWindow={setShowExportScriptWindow}
        showStructureModal={showStructureModal}
        setShowStructureModal={setShowStructureModal}
        showTitlePageModal={showTitlePageModal}
        setShowTitlePageModal={setShowTitlePageModal}
        showShortcutsModal={showShortcutsModal}
        setShowShortcutsModal={setShowShortcutsModal}
        isSidebarOpen={isSidebarOpen}
        toggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        toggleSnapshotsPanel={() => {
          if (isSidebarOpen && activeTab === "snapshots") {
            setIsSidebarOpen(false);
          } else {
            setActiveTab("snapshots");
            setIsSidebarOpen(true);
          }
        }}
        openSettingsWindow={isModalWindow ? undefined : modalWindows.openSettingsWindow}
        openThemeManagerWindow={isModalWindow ? undefined : modalWindows.openThemeManagerWindow}
        openBreakdownsWindow={breakdownAvailable && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && !isModalWindow
          ? () => {
            flushPendingEditorEdits();
            modalWindows.openBreakdownsWindow();
          }
          : undefined}
        openXrayWindow={isModalWindow ? undefined : modalWindows.openXrayWindow}
        openTutorialsWindow={isModalWindow ? undefined : () => setShowTutorialsModal(true)}
      />
    </div>
    {activeTour && (
    <OnboardingTour
      activeTour={activeTour}
      onCloseTour={() => setActiveTour(null)}
    />
    )}

    {showTutorialsModal && (
      <Dialog
        open={showTutorialsModal}
        onClose={() => setShowTutorialsModal(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              height: 600,
              bgcolor: "background.paper",
              color: "text.primary",
              border: "1px solid",
              borderColor: "divider",
              backgroundImage: "none",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              borderRadius: '12px',
            }
          }
        }}
      >
        <Suspense fallback={<WindowLoading />}>
              <TutorialsWindow isModal onClose={() => setShowTutorialsModal(false)} />
            </Suspense>
      </Dialog>
    )}

    {isDraggingOver && <DropOverlay target={dragTarget} />}
    </>
  );
}

function App() {
  return (
    <ErrorBoundary fullScreen name="app-root">
      <AppProviders>
        <SprintProvider>
          <Suspense fallback={<WindowLoading />}><AppInner /></Suspense>
        </SprintProvider>
      </AppProviders>
    </ErrorBoundary>
  );
}

function DropOverlay({ target }: { target?: "scripts" | "editor" | null }) {
  // If dragging directly over the scripts pane, let ScriptsView show its targeted drop zone
  if (target === "scripts") {
    return null;
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        background: "rgba(0,0,0,0.4)",
        backdropFilter: "blur(2px)",
        color: "white",
        transition: "all 0.15s ease",
      }}
    >
      <FolderOpenIcon sx={{ fontSize: 44 }} />
      <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: "0.02em" }}>
        Drop to open as new project
      </span>
      <div style={{ display: "flex", gap: 8, opacity: 0.8, fontSize: 12, fontWeight: 500 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .pdf
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .fdx
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .fadein
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .scrite
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .docx
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .fountain
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .md
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .actone
        </span>
      </div>
      <span style={{ fontSize: 11, opacity: 0.65, marginTop: 4 }}>
        (Drag over the Project pane on the left to add to current project)
      </span>
    </div>
  );
}

export default App;

import { desktopMetrics } from "../theme/desktopMetrics";
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { STORAGE_KEYS } from "../constants";
import { DEFAULTS } from "../constants/defaults";
import { logger } from "../utils/logger";
import { setPrefs } from "../theme/AppPrefsEngine";
import { getTauriWindow } from "../utils/window";

export interface TranslationJob {
  statusDismissed?: boolean;
  nativeJobId?: string;
  projectPath?: string;
  modelId?: string;
  fileId: string;
  scriptIndex: number;
  scriptName: string;
  sourceScriptName: string;
  lang: string;
  langCode: string;
  langNative: string;

  // Scene-level progress
  totalScenes: number;
  completedScenes: number;
  currentSceneHeading: string;
  currentSceneIndex: number;
  currentPart?: number;
  currentTotalParts?: number;
  statusMessage: string;

  // Counts
  totalLines?: number;
  translatedLines?: number;
  failedScenes?: number;
  failedSceneIndices?: number[];

  // Meta
  latestPreview?: string;
  latestSource?: string;
  keptLines?: number[];
  failures?: { line: number; scene: number; text: string }[];
  initialCount?: number;
  pauseTime?: number;
  pausedAt?: number;
  startTime?: number;
  endTime?: number;
  model: string;
  provider: string;
  state: 'preflight' | 'running' | 'paused' | 'waiting' | 'cancelled' | 'completed' | 'error';
  error?: string;
  waitingSeconds?: number;
}

export type TimelineFilter = { type: 'default' | 'character' | 'location' | 'time' | 'setting' | 'marker'; values: string[] };
export interface CharacterRenameRequest { name: string; fileId: string; scriptFileName: string; id: number }

export interface UIContextProps {
  fontFamily: 'courier-prime' | 'courier-prime-sans';
  paperSize: 'letter' | 'a4';
  setFontFamily: (font: 'courier-prime' | 'courier-prime-sans') => void;
  setPaperSize: (size: 'letter' | 'a4') => void;
  isZenMode: boolean;
  setIsZenMode: (enabled: boolean) => void;
  typewriterMode: boolean;
  setTypewriterMode: (enabled: boolean) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  showTimeline: boolean;
  setShowTimeline: (show: boolean) => void;
  timelineFilter: TimelineFilter;
  setTimelineFilter: React.Dispatch<React.SetStateAction<TimelineFilter>>;
  timelineShowSections: boolean;
  setTimelineShowSections: (show: boolean) => void;
  timelineShowSceneNumbers: boolean;
  setTimelineShowSceneNumbers: (show: boolean) => void;
  timelineShowSceneColors: boolean;
  setTimelineShowSceneColors: (show: boolean) => void;
  zoomLevel: number;
  setZoomLevel: (zoom: number) => void;
  autocompleteEnabled: boolean;
  setAutocompleteEnabled: (enabled: boolean) => void;
  smartQuotesEnabled: boolean;
  setSmartQuotesEnabled: (enabled: boolean) => void;
  matchParenthesesEnabled: boolean;
  setMatchParenthesesEnabled: (enabled: boolean) => void;
  spellcheckEnabled: boolean;
  setSpellcheckEnabled: (enabled: boolean) => void;
  spellcheckLanguage: string;
  setSpellcheckLanguage: (lang: string) => void;

  activeRightPane: string | null;
  setActiveRightPane: (pane: string | null) => void;
  characterRenameRequest: CharacterRenameRequest | null;
  openCharacterRename: (name: string, fileId: string, scriptFileName: string) => void;
  rightPaneWidth: number;
  setRightPaneWidth: (w: number) => void;
  sidebarWidth: number;
  setSidebarWidth: (w: number) => void;

  autoSaveEnabled: boolean;
  setAutoSaveEnabled: (enabled: boolean) => void;
  autoSaveInterval: number;
  setAutoSaveInterval: (interval: number) => void;
  hideSyntaxEnabled: boolean;
  setHideSyntaxEnabled: (enabled: boolean) => void;
  lineFocusEnabled: boolean;
  lineNumbersEnabled: boolean;
  setLineFocusEnabled: (enabled: boolean) => void;
  setLineNumbersEnabled: (enabled: boolean) => void;
  structureLinesEnabled: boolean;
  setStructureLinesEnabled: (enabled: boolean) => void;
  autoContdEnabled: boolean;
  setAutoContdEnabled: (enabled: boolean) => void;
  fountainColorsEnabled: boolean;
  setFountainColorsEnabled: (enabled: boolean) => void;
  iconStyle: string;
  setIconStyle: (style: string) => void;
  aiStatus: string | null;
  setAiStatus: (status: string | null) => void;
  translationState: 'idle' | 'running' | 'paused' | 'cancelled';
  setTranslationState: (state: 'idle' | 'running' | 'paused' | 'cancelled') => void;
  translatingTarget: { fileId: string; scriptIndex: number } | null;
  setTranslatingTarget: (target: { fileId: string; scriptIndex: number } | null) => void;
  translationJob: TranslationJob | null;
  setTranslationJob: (job: TranslationJob | null | ((prev: TranslationJob | null) => TranslationJob | null)) => void;
  registerTranslationAbort: (controller: AbortController | null) => void;
  cancelTranslation: () => void;
  pauseTranslation: () => void;
  resumeTranslation: () => void;
  isTranslationWindowOpen: boolean;
  setIsTranslationWindowOpen: (open: boolean) => void;
  translationSetupTarget: { fileId: string; scriptIndex: number } | null;
  setTranslationSetupTarget: (target: { fileId: string; scriptIndex: number } | null) => void;
  getTranslationState: () => 'idle' | 'running' | 'paused' | 'cancelled';
}

const UIContext = createContext<UIContextProps | undefined>(undefined);

export const useUI = () => {
  const context = useContext(UIContext);
  if (!context) throw new Error("useUI must be used within a UIProvider");
  return context;
};

export const UIProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    const handler = (e: Event) => {
      const { key, value } = (e as CustomEvent).detail as { key: string; value: string };
      const strVal = String(value);
      switch (key) {
        case STORAGE_KEYS.FONT_FAMILY:
          setFontFamilyState(strVal as "courier-prime" | "courier-prime-sans");
          break;
        case STORAGE_KEYS.PAPER_SIZE:
          setPaperSizeState(strVal as "letter" | "a4");
          break;
        case STORAGE_KEYS.TYPEWRITER_MODE:
          setTypewriterModeState(strVal === "true");
          break;
        case STORAGE_KEYS.ZOOM_LEVEL:
          setZoomLevelState(parseInt(strVal, 10) || 100);
          break;
        case STORAGE_KEYS.AUTOCOMPLETE_ENABLED:
          setAutocompleteEnabledState(strVal !== "false");
          break;
        case STORAGE_KEYS.SMART_QUOTES_ENABLED:
          setSmartQuotesEnabledState(strVal !== "false");
          break;
        case STORAGE_KEYS.MATCH_PARENTHESES_ENABLED:
          setMatchParenthesesEnabledState(strVal !== "false");
          break;
        case STORAGE_KEYS.SPELLCHECK_ENABLED:
          setSpellcheckEnabledState(strVal === "true");
          break;
        case STORAGE_KEYS.SPELLCHECK_LANGUAGE:
          setSpellcheckLanguageState(strVal || "en");
          break;
        case STORAGE_KEYS.AUTO_SAVE_ENABLED:
          setAutoSaveEnabledState(strVal !== "false");
          break;
        case STORAGE_KEYS.AUTO_SAVE_INTERVAL:
          setAutoSaveIntervalState(parseInt(strVal, 10) || 60000);
          break;
        case STORAGE_KEYS.HIDE_SYNTAX_ENABLED:
          setHideSyntaxEnabledState(strVal === "true");
          break;

        case STORAGE_KEYS.LINE_FOCUS_ENABLED:
          setLineFocusEnabledState(strVal === "true");
          break;
        case STORAGE_KEYS.LINE_NUMBERS_ENABLED:
          setLineNumbersEnabledState(strVal === "true");
          break;
        case STORAGE_KEYS.STRUCTURE_LINES_ENABLED:
          setStructureLinesEnabledState(strVal === "true");
          break;
        case STORAGE_KEYS.AUTO_CONTD_ENABLED:
          setAutoContdEnabledState(strVal !== "false");
          break;
        case STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED:
          setFountainColorsEnabledState(strVal === "true");
          break;
        case STORAGE_KEYS.SHOW_TIMELINE:
          setShowTimelineState(strVal !== "false");
          break;
        case STORAGE_KEYS.TIMELINE_SHOW_SECTIONS:
          setTimelineShowSectionsState(strVal === "true");
          break;
        case STORAGE_KEYS.TIMELINE_SHOW_SCENE_NUMBERS:
          setTimelineShowSceneNumbersState(strVal !== "false");
          break;
        case STORAGE_KEYS.TIMELINE_SHOW_SCENE_COLORS:
          setTimelineShowSceneColorsState(strVal !== "false");
          break;

        case STORAGE_KEYS.ICON_STYLE:
          setIconStyleState(strVal || "fill");
          break;
        case STORAGE_KEYS.THEME_ID:
          forceUpdate(n => n + 1);
          break;
      }
    };
    window.addEventListener("settings-changed", handler);
    return () => window.removeEventListener("settings-changed", handler);
  }, []);
  const [fontFamily, setFontFamilyState] = useState<'courier-prime' | 'courier-prime-sans'>(() => {
    return (localStorage.getItem(STORAGE_KEYS.FONT_FAMILY) as 'courier-prime' | 'courier-prime-sans' | null) ?? String(DEFAULTS[STORAGE_KEYS.FONT_FAMILY]) as 'courier-prime' | 'courier-prime-sans';
  });
  const [typewriterMode, setTypewriterModeState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.TYPEWRITER_MODE);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.TYPEWRITER_MODE]);
  });
  const [paperSize, setPaperSizeState] = useState<'letter' | 'a4'>(() => {
    return (localStorage.getItem(STORAGE_KEYS.PAPER_SIZE) as 'letter' | 'a4' | null) ?? String(DEFAULTS[STORAGE_KEYS.PAPER_SIZE]) as 'letter' | 'a4';
  });
  const [activeTab, setActiveTabState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SIDEBAR_TAB);
      if (saved && ["outline", "scripts", "notepad", "markers", "todo", "snapshots", "sprint", "parking"].includes(saved)) return saved;
    } catch { /* Storage may be disabled. */ }
    return "outline";
  });
  const setActiveTab = useCallback((tab: string) => {
    setActiveTabState(tab);
    try { localStorage.setItem(STORAGE_KEYS.SIDEBAR_TAB, tab); } catch { /* Session only. */ }
  }, []);
  const [zoomLevel, setZoomLevelState] = useState<number>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.ZOOM_LEVEL);
    const parsed = saved ? parseInt(saved, 10) : Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]);
    return isNaN(parsed) ? Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]) : parsed;
  });

  const [autocompleteEnabled, setAutocompleteEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.AUTOCOMPLETE_ENABLED);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.AUTOCOMPLETE_ENABLED]);
  });
  const [smartQuotesEnabled, setSmartQuotesEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.SMART_QUOTES_ENABLED);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.SMART_QUOTES_ENABLED]);
  });
  const [matchParenthesesEnabled, setMatchParenthesesEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED]);
  });
  const [spellcheckEnabled, setSpellcheckEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.SPELLCHECK_ENABLED);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.SPELLCHECK_ENABLED]);
  });
  const [spellcheckLanguage, setSpellcheckLanguageState] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.SPELLCHECK_LANGUAGE) ?? String(DEFAULTS[STORAGE_KEYS.SPELLCHECK_LANGUAGE]);
  });
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  useEffect(() => {
    const report = (e: Event) => setAiStatus((e as CustomEvent<string>).detail);
    window.addEventListener("urai-credential-error", report);
    return () => window.removeEventListener("urai-credential-error", report);
  }, []);
  const [translationState, setTranslationStateState] = useState<'idle' | 'running' | 'paused' | 'cancelled'>('idle');
  const translationStateRef = useRef<'idle' | 'running' | 'paused' | 'cancelled'>('idle');
  const setTranslationState = useCallback((s: 'idle' | 'running' | 'paused' | 'cancelled') => {
    translationStateRef.current = s;
    setTranslationStateState(s);
  }, []);
  const getTranslationState = useCallback(() => translationStateRef.current, []);
  
  const [translatingTarget, setTranslatingTarget] = useState<{ fileId: string; scriptIndex: number } | null>(null);
  const [translationJob, setTranslationJobState] = useState<TranslationJob | null>(() => {
    try {
      const stored = localStorage.getItem("actone-active-translation-job");
      if (stored) {
        const parsed = JSON.parse(stored) as TranslationJob;
        if (parsed.nativeJobId && parsed.state === "completed") return parsed;
        if (parsed.nativeJobId) {
          return { ...parsed, state: "error", statusMessage: "Translation checkpoint available. Resume to continue." };
        }
      }
    } catch {}
    return null;
  });
  const [isTranslationWindowOpen, setIsTranslationWindowOpen] = useState(false);
  const [translationSetupTarget, setTranslationSetupTarget] = useState<{ fileId: string; scriptIndex: number } | null>(null);
  const translationAbortRef = useRef<AbortController | null>(null);

  const setTranslationJob = useCallback((jobOrUpdater: TranslationJob | null | ((prev: TranslationJob | null) => TranslationJob | null)) => {
    setTranslationJobState(prev => {
      const next = typeof jobOrUpdater === "function" ? jobOrUpdater(prev) : jobOrUpdater;
      try {
        if (next) {
          localStorage.setItem("actone-active-translation-job", JSON.stringify(next));
        } else {
          localStorage.removeItem("actone-active-translation-job");
        }
        window.dispatchEvent(new CustomEvent("translation-job-updated", { detail: next }));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "actone-active-translation-job") {
        try {
          const next = e.newValue ? JSON.parse(e.newValue) : null;
          setTranslationJobState(next);
        } catch {}
      }
    };
    const handleCustom = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setTranslationJobState(detail);
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("translation-job-updated", handleCustom);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("translation-job-updated", handleCustom);
    };
  }, []);

  const registerTranslationAbort = useCallback((controller: AbortController | null) => {
    translationAbortRef.current = controller;
  }, []);

  const cancelTranslation = useCallback(() => {
    setTranslationState("cancelled");
    setTranslationJob((prev) => (prev ? { ...prev, state: "cancelled" } : null));
    translationAbortRef.current?.abort();
  }, [setTranslationJob]);

  const pauseTranslation = useCallback(() => {
    setTranslationState("paused");
    setTranslationJob((prev) => (prev ? { ...prev, statusMessage: "Pausing after this request…" } : null));
  }, [setTranslationJob]);

  const resumeTranslation = useCallback(() => {
    setTranslationState("running");
    setTranslationJob((prev) => (prev ? { ...prev, state: "running" } : null));
  }, [setTranslationJob]);



  const [autoSaveEnabled, setAutoSaveEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.AUTO_SAVE_ENABLED);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_ENABLED]);
  });
  const [autoSaveInterval, setAutoSaveIntervalState] = useState<number>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.AUTO_SAVE_INTERVAL);
    return saved ? parseInt(saved, 10) : Number(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_INTERVAL]);
  });
  const [hideSyntaxEnabled, setHideSyntaxEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.HIDE_SYNTAX_ENABLED);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.HIDE_SYNTAX_ENABLED]);
  });

  const [sidebarWidth, setSidebarWidthState] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.SIDEBAR_WIDTH);
      if (stored) {
        const n = parseInt(stored, 10);
        if (!isNaN(n) && n >= 180 && n <= 800) return n;
      }
    } catch { void 0; }
    return desktopMetrics.left.initial;
  });

  const [activeRightPane, setActiveRightPaneState] = useState<string | null>(null);
  const [characterRenameRequest, setCharacterRenameRequest] = useState<CharacterRenameRequest | null>(null);
  const openCharacterRename = useCallback((name: string, fileId: string, scriptFileName: string) => {
    setCharacterRenameRequest(previous => ({ name, fileId, scriptFileName, id: (previous?.id ?? 0) + 1 }));
    setActiveRightPaneState("rename-character");
  }, []);
  const [rightPaneWidth, setRightPaneWidthState] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.RIGHT_PANE_WIDTH);
      if (stored) {
        const n = parseInt(stored, 10);
        if (!isNaN(n) && n >= 240 && n <= 700) return n;
      }
    } catch { void 0; }
    return desktopMetrics.right.initial;
  });

  const [isZenMode, setIsZenModeState] = useState(false);

  const [lineFocusEnabled, setLineFocusEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.LINE_FOCUS_ENABLED);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.LINE_FOCUS_ENABLED]);
  });
  const [lineNumbersEnabled, setLineNumbersEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.LINE_NUMBERS_ENABLED);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.LINE_NUMBERS_ENABLED]);
  });
  const [structureLinesEnabled, setStructureLinesEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.STRUCTURE_LINES_ENABLED);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.STRUCTURE_LINES_ENABLED]);
  });
  const [autoContdEnabled, setAutoContdEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.AUTO_CONTD_ENABLED);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.AUTO_CONTD_ENABLED]);
  });

  const [fountainColorsEnabled, setFountainColorsEnabledState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED]);
  });

  const [showTimeline, setShowTimelineState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.SHOW_TIMELINE);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.SHOW_TIMELINE]);
  });
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>({ type: 'default', values: [] });
  const [timelineShowSections, setTimelineShowSectionsState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.TIMELINE_SHOW_SECTIONS);
    return stored !== null ? stored === "true" : Boolean(DEFAULTS[STORAGE_KEYS.TIMELINE_SHOW_SECTIONS]);
  });
  const [timelineShowSceneNumbers, setTimelineShowSceneNumbersState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.TIMELINE_SHOW_SCENE_NUMBERS);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.TIMELINE_SHOW_SCENE_NUMBERS]);
  });
  const [timelineShowSceneColors, setTimelineShowSceneColorsState] = useState<boolean>(() => {
    const stored = localStorage.getItem(STORAGE_KEYS.TIMELINE_SHOW_SCENE_COLORS);
    return stored !== null ? stored !== "false" : Boolean(DEFAULTS[STORAGE_KEYS.TIMELINE_SHOW_SCENE_COLORS]);
  });

  const [iconStyle, setIconStyleState] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.ICON_STYLE) || String(DEFAULTS[STORAGE_KEYS.ICON_STYLE]);
  });

  const wasMaximizedBeforeZenRef = React.useRef(false);

  useEffect(() => {
    const applyZenMode = async () => {
      let tauriSuccess = false;
      const win = getTauriWindow();
      if (win) {
        try {
          if (isZenMode) {
            const maximized = await win.isMaximized();
            wasMaximizedBeforeZenRef.current = maximized;
            if (maximized) {
              await win.unmaximize();
            }
            await win.setFullscreen(true);
          } else {
            await win.setFullscreen(false);
            if (wasMaximizedBeforeZenRef.current) {
              await win.maximize();
            }
          }
          tauriSuccess = true;
        } catch (e) {
          logger.warn("ui", "Failed to set Tauri fullscreen:", e);
        }
      }

      if (!tauriSuccess) {
        try {
          if (isZenMode) {
            if (!document.fullscreenElement) {
              await document.documentElement.requestFullscreen().catch(() => {});
            }
          } else {
            if (document.fullscreenElement) {
              await document.exitFullscreen().catch(() => {});
            }
          }
        } catch (err) {
          logger.error("ui", "HTML5 fullscreen toggle failed:", err);
        }
      }
    };
    applyZenMode();
  }, [isZenMode]);

  function broadcastSetting(key: string, value: string) {
    setPrefs({ [key]: value });
  }

  const setZoomLevel = (zoom: number) => {
    const newZoom = Math.min(Math.max(zoom, 50), 400);
    setZoomLevelState(newZoom);
    localStorage.setItem(STORAGE_KEYS.ZOOM_LEVEL, String(newZoom));
    broadcastSetting(STORAGE_KEYS.ZOOM_LEVEL, String(newZoom));
  };

  const setIsZenMode = (enabled: boolean) => {
    setIsZenModeState(enabled);
  };

  const setFontFamily = (font: 'courier-prime' | 'courier-prime-sans') => {
    setFontFamilyState(font);
    localStorage.setItem(STORAGE_KEYS.FONT_FAMILY, font);
    broadcastSetting(STORAGE_KEYS.FONT_FAMILY, font);
  };

  const setTypewriterMode = (enabled: boolean) => {
    setTypewriterModeState(enabled);
    localStorage.setItem(STORAGE_KEYS.TYPEWRITER_MODE, String(enabled));
    broadcastSetting(STORAGE_KEYS.TYPEWRITER_MODE, String(enabled));
  };

  const setPaperSize = (size: 'letter' | 'a4') => {
    setPaperSizeState(size);
    localStorage.setItem(STORAGE_KEYS.PAPER_SIZE, size);
    broadcastSetting(STORAGE_KEYS.PAPER_SIZE, size);
  };

  const setAutocompleteEnabled = (enabled: boolean) => {
    setAutocompleteEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, String(enabled));
    broadcastSetting(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, String(enabled));
  };

  const setSmartQuotesEnabled = (enabled: boolean) => {
    setSmartQuotesEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.SMART_QUOTES_ENABLED, String(enabled));
    broadcastSetting(STORAGE_KEYS.SMART_QUOTES_ENABLED, String(enabled));
  };

  const setMatchParenthesesEnabled = (enabled: boolean) => {
    setMatchParenthesesEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, String(enabled));
    broadcastSetting(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, String(enabled));
  };

  const setSpellcheckEnabled = (enabled: boolean) => {
    setSpellcheckEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.SPELLCHECK_ENABLED, String(enabled));
    broadcastSetting(STORAGE_KEYS.SPELLCHECK_ENABLED, String(enabled));
  };

  const setSpellcheckLanguage = (lang: string) => {
    setSpellcheckLanguageState(lang);
    localStorage.setItem(STORAGE_KEYS.SPELLCHECK_LANGUAGE, lang);
    broadcastSetting(STORAGE_KEYS.SPELLCHECK_LANGUAGE, lang);
  };

  const setAutoSaveEnabled = (enabled: boolean) => {
    setAutoSaveEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.AUTO_SAVE_ENABLED, String(enabled));
    broadcastSetting(STORAGE_KEYS.AUTO_SAVE_ENABLED, String(enabled));
  };

  const setAutoSaveInterval = (interval: number) => {
    setAutoSaveIntervalState(interval);
    localStorage.setItem(STORAGE_KEYS.AUTO_SAVE_INTERVAL, String(interval));
    broadcastSetting(STORAGE_KEYS.AUTO_SAVE_INTERVAL, String(interval));
  };

  const setHideSyntaxEnabled = (enabled: boolean) => {
    setHideSyntaxEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.HIDE_SYNTAX_ENABLED, String(enabled));
    broadcastSetting(STORAGE_KEYS.HIDE_SYNTAX_ENABLED, String(enabled));
  };

  const setLineFocusEnabled = (enabled: boolean) => {
    setLineFocusEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.LINE_FOCUS_ENABLED, enabled ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.LINE_FOCUS_ENABLED, enabled ? "true" : "false");
  };
  const setLineNumbersEnabled = (enabled: boolean) => {
    setLineNumbersEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.LINE_NUMBERS_ENABLED, enabled ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.LINE_NUMBERS_ENABLED, enabled ? "true" : "false");
  };
  const setStructureLinesEnabled = (enabled: boolean) => {
    setStructureLinesEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.STRUCTURE_LINES_ENABLED, enabled ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.STRUCTURE_LINES_ENABLED, enabled ? "true" : "false");
  };

  const setAutoContdEnabled = (enabled: boolean) => {
    setAutoContdEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.AUTO_CONTD_ENABLED, enabled ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.AUTO_CONTD_ENABLED, enabled ? "true" : "false");
  };

  const setFountainColorsEnabled = (enabled: boolean) => {
    setFountainColorsEnabledState(enabled);
    localStorage.setItem(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED, enabled ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED, enabled ? "true" : "false");
  };

  const setShowTimeline = (enabled: boolean) => {
    setShowTimelineState(enabled);
    localStorage.setItem(STORAGE_KEYS.SHOW_TIMELINE, enabled ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.SHOW_TIMELINE, enabled ? "true" : "false");
  };

  const setTimelineShowSections = (show: boolean) => {
    setTimelineShowSectionsState(show);
    localStorage.setItem(STORAGE_KEYS.TIMELINE_SHOW_SECTIONS, show ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.TIMELINE_SHOW_SECTIONS, show ? "true" : "false");
  };

  const setTimelineShowSceneNumbers = (show: boolean) => {
    setTimelineShowSceneNumbersState(show);
    localStorage.setItem(STORAGE_KEYS.TIMELINE_SHOW_SCENE_NUMBERS, show ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.TIMELINE_SHOW_SCENE_NUMBERS, show ? "true" : "false");
  };

  const setTimelineShowSceneColors = (show: boolean) => {
    setTimelineShowSceneColorsState(show);
    localStorage.setItem(STORAGE_KEYS.TIMELINE_SHOW_SCENE_COLORS, show ? "true" : "false");
    broadcastSetting(STORAGE_KEYS.TIMELINE_SHOW_SCENE_COLORS, show ? "true" : "false");
  };

  const setIconStyle = (style: string) => {
    setIconStyleState(style);
    localStorage.setItem(STORAGE_KEYS.ICON_STYLE, style);
    broadcastSetting(STORAGE_KEYS.ICON_STYLE, style);
  };

  const setRightPaneWidth = (w: number) => {
    const clamped = Math.max(desktopMetrics.right.min, Math.min(desktopMetrics.right.max, w));
    setRightPaneWidthState(clamped);
    try { localStorage.setItem(STORAGE_KEYS.RIGHT_PANE_WIDTH, String(clamped)); } catch { void 0; }
  };

  const setSidebarWidth = (w: number) => {
    const clamped = Math.max(desktopMetrics.left.min, Math.min(desktopMetrics.left.max, w));
    setSidebarWidthState(clamped);
    try { localStorage.setItem(STORAGE_KEYS.SIDEBAR_WIDTH, String(clamped)); } catch { void 0; }
  };

  return (
    <UIContext.Provider
      value={{
        fontFamily,
        paperSize,
        setFontFamily,
        setPaperSize,
        isZenMode,
        setIsZenMode,
        typewriterMode,
        setTypewriterMode,
        activeTab,
        setActiveTab,
        zoomLevel,
        setZoomLevel,
        autocompleteEnabled,
        setAutocompleteEnabled,
        smartQuotesEnabled,
        setSmartQuotesEnabled,
        matchParenthesesEnabled,
        setMatchParenthesesEnabled,
        spellcheckEnabled,
        setSpellcheckEnabled,
        spellcheckLanguage,
        setSpellcheckLanguage,

        activeRightPane,
        setActiveRightPane: setActiveRightPaneState,
        characterRenameRequest,
        openCharacterRename,
        rightPaneWidth,
        setRightPaneWidth,
        sidebarWidth,
        setSidebarWidth,

        autoSaveEnabled,
        setAutoSaveEnabled,
        autoSaveInterval,
        setAutoSaveInterval,
        hideSyntaxEnabled,
        setHideSyntaxEnabled,
        lineFocusEnabled,
        lineNumbersEnabled,
        setLineFocusEnabled,
        setLineNumbersEnabled,
        structureLinesEnabled,
        setStructureLinesEnabled,
        autoContdEnabled,
        setAutoContdEnabled,
        fountainColorsEnabled,
        setFountainColorsEnabled,
        showTimeline,
        setShowTimeline,
        timelineFilter,
        setTimelineFilter,
        timelineShowSections,
        setTimelineShowSections,
        timelineShowSceneNumbers,
        setTimelineShowSceneNumbers,
        timelineShowSceneColors,
        setTimelineShowSceneColors,
        iconStyle,
        setIconStyle,
        aiStatus,
        setAiStatus,
        translationState,
        setTranslationState,
        translatingTarget,
        setTranslatingTarget,
        translationJob,
        setTranslationJob,
        registerTranslationAbort,
        cancelTranslation,
        pauseTranslation,
        resumeTranslation,
        isTranslationWindowOpen,
        setIsTranslationWindowOpen,
        translationSetupTarget,
        setTranslationSetupTarget,
        getTranslationState,
      }}
    >
      {children}
    </UIContext.Provider>
  );
};


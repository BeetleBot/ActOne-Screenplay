import { activateConfiguredApi, reportCredentialError } from "../hooks/usePromptConfig";
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Box,
  Typography,
  Switch,
  FormControlLabel,
  Select,
  MenuItem,
  Slider,
  ToggleButtonGroup,
  ToggleButton,
  TextField,
  Button,
  IconButton,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Tooltip,
  Chip,
} from "@mui/material";
import { ThemeProvider as MuiThemeProvider, alpha } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { TitleBar } from "./TitleBar";
import { RestartAltIcon, AddIcon, DeleteIcon, EditIcon, CheckIcon, ContentCopyIcon, SupportHeartIcon } from "./Icons";
import { createActOneTheme } from "../theme";
import { resolveThemeConfig, type CustomTheme } from "../theme/themeUtils";
import { initThemeEngine, setThemeState as engineSetTheme, onThemeChanged } from "../theme/ThemeEngine";
import { initPrefsEngine, setPrefs, onPrefsChanged } from "../theme/AppPrefsEngine";
import { STORAGE_KEYS, FOUNTAIN_SYNTAX_RULES } from "../constants";
import type { ApiEntry } from "../constants";
import { DEFAULTS } from "../constants/defaults";
import { logger } from "../utils/logger";
import { invoke } from "@tauri-apps/api/core";
import { fetchModels, checkProviderAvailability, notifyConfigChange } from "../hooks/usePromptConfig";
import { notifyApiListChange } from "../hooks/useApiList";
import { encryptApiList, decryptApiList } from "../utils/cryptoStorage";

function readLocal(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function readLocalBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v !== null ? v === "true" : fallback;
  } catch {
    return fallback;
  }
}
function readLocalNum(key: string, fallback: number): number {
  try {
    const v = localStorage.getItem(key);
    return v !== null ? parseInt(v, 10) || fallback : fallback;
  } catch {
    return fallback;
  }
}

export const SettingsWindow: React.FC = () => {
  const [themeId, setThemeId] = useState(() =>
    readLocal(STORAGE_KEYS.THEME_ID, String(DEFAULTS[STORAGE_KEYS.THEME_ID])),
  );
  const [fontFamily, setFontFamily] = useState(
    () => readLocal(STORAGE_KEYS.FONT_FAMILY, String(DEFAULTS[STORAGE_KEYS.FONT_FAMILY])) as string,
  );
  const [paperSize, setPaperSize] = useState(
    () => readLocal(STORAGE_KEYS.PAPER_SIZE, String(DEFAULTS[STORAGE_KEYS.PAPER_SIZE])) as string,
  );
  const [typewriterMode, setTypewriterMode] = useState(() =>
    readLocalBool(STORAGE_KEYS.TYPEWRITER_MODE, Boolean(DEFAULTS[STORAGE_KEYS.TYPEWRITER_MODE])),
  );
  const [zoomLevel, setZoomLevel] = useState(() =>
    readLocalNum(STORAGE_KEYS.ZOOM_LEVEL, Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL])),
  );
  const [appScale, setAppScale] = useState(() =>
    readLocalNum(STORAGE_KEYS.APP_SCALE, Number(DEFAULTS[STORAGE_KEYS.APP_SCALE])),
  );
  const [autocompleteEnabled, setAutocompleteEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTOCOMPLETE_ENABLED])),
  );
  const [smartQuotesEnabled, setSmartQuotesEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.SMART_QUOTES_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SMART_QUOTES_ENABLED])),
  );
  const [matchParenthesesEnabled, setMatchParenthesesEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED])),
  );
  const [spellcheckEnabled, setSpellcheckEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.SPELLCHECK_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SPELLCHECK_ENABLED])),
  );
  const [spellcheckLanguage, setSpellcheckLanguage] = useState(() =>
    readLocal(STORAGE_KEYS.SPELLCHECK_LANGUAGE, String(DEFAULTS[STORAGE_KEYS.SPELLCHECK_LANGUAGE])),
  );
  const [installedLanguages, setInstalledLanguages] = useState<
    { code: string; name: string; native_name: string; bundled: boolean; installed: boolean; size_approx: string }[]
  >([]);
  const [availableLanguages, setAvailableLanguages] = useState<
    { code: string; name: string; native_name: string; bundled: boolean; installed: boolean; size_approx: string }[]
  >([]);
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  const [downloadSearch, setDownloadSearch] = useState("");
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null);
  const [customWordsCount, setCustomWordsCount] = useState<number>(0);
  const [clearWordsDialogOpen, setClearWordsDialogOpen] = useState(false);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.AUTO_SAVE_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_ENABLED])),
  );
  const [autoSaveInterval, setAutoSaveInterval] = useState(() =>
    readLocalNum(STORAGE_KEYS.AUTO_SAVE_INTERVAL, Number(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_INTERVAL])),
  );
  const [hideSyntaxEnabled, setHideSyntaxEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.HIDE_SYNTAX_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.HIDE_SYNTAX_ENABLED])),
  );
  const [lineFocusEnabled, setLineFocusEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.LINE_FOCUS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.LINE_FOCUS_ENABLED])),
  );
  const [lineNumbersEnabled, setLineNumbersEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.LINE_NUMBERS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.LINE_NUMBERS_ENABLED])),
  );
  const [autoContdEnabled, setAutoContdEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.AUTO_CONTD_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTO_CONTD_ENABLED])),
  );
  const [snapshotsEnabled, setSnapshotsEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.SNAPSHOTS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOTS_ENABLED])),
  );
  const [snapshotLocation, setSnapshotLocation] = useState(
    () =>
      readLocal(STORAGE_KEYS.SNAPSHOT_LOCATION, String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_LOCATION])) as
        | "project"
        | "app_data"
        | "custom",
  );
  const [snapshotCustomPath, setSnapshotCustomPath] = useState(() =>
    readLocal(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH] as string)),
  );
  const [snapshotAutoEnabled, setSnapshotAutoEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED])),
  );
  const [snapshotAutoIntervalMinutes, setSnapshotAutoIntervalMinutes] = useState(() =>
    readLocalNum(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL, Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL])),
  );
  const [snapshotOnSave, setSnapshotOnSave] = useState(() =>
    readLocalBool(STORAGE_KEYS.SNAPSHOT_ON_SAVE, Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_ON_SAVE])),
  );
  const [snapshotMaxRetention, setSnapshotMaxRetention] = useState(() =>
    readLocalNum(STORAGE_KEYS.SNAPSHOT_MAX_RETENTION, Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION])),
  );
  const [fountainColorsEnabled, setFountainColorsEnabled] = useState(() =>
    readLocalBool(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED])),
  );
  const [showTimeline, setShowTimeline] = useState(() =>
    readLocalBool(STORAGE_KEYS.SHOW_TIMELINE, Boolean(DEFAULTS[STORAGE_KEYS.SHOW_TIMELINE])),
  );
  const [iconStyle, setIconStyle] = useState(
    () => readLocal(STORAGE_KEYS.ICON_STYLE, String(DEFAULTS[STORAGE_KEYS.ICON_STYLE])) as string,
  );
  const [promptModel, setPromptModel] = useState(() =>
    readLocal(STORAGE_KEYS.PROMPT_MODEL, String(DEFAULTS[STORAGE_KEYS.PROMPT_MODEL])),
  );
  const [promptProvider, setPromptProvider] = useState(() =>
    readLocal(STORAGE_KEYS.PROMPT_PROVIDER, String(DEFAULTS[STORAGE_KEYS.PROMPT_PROVIDER])),
  );
  const [promptSystemPrompt, setPromptSystemPrompt] = useState(() =>
    readLocal(STORAGE_KEYS.PROMPT_SYSTEM_PROMPT, String(DEFAULTS[STORAGE_KEYS.PROMPT_SYSTEM_PROMPT])),
  );
  const [promptRephrasePresets, setPromptRephrasePresets] = useState<{ name: string; prompt: string }[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROMPT_REPHRASE_PRESETS);
      const parsed: { name: string; prompt: string }[] = raw
        ? JSON.parse(raw)
        : JSON.parse(String(DEFAULTS[STORAGE_KEYS.PROMPT_REPHRASE_PRESETS]));
      return parsed.filter((p) => p.name !== "Standard");
    } catch {
      return [];
    }
  });
  const [promptChatTemp, setPromptChatTemp] = useState(() => {
    const raw = readLocal(STORAGE_KEYS.PROMPT_CHAT_TEMP, String(DEFAULTS[STORAGE_KEYS.PROMPT_CHAT_TEMP]));
    return parseFloat(raw) || 0.7;
  });
  const [promptRephraseTemp, setPromptRephraseTemp] = useState(() => {
    const raw = readLocal(STORAGE_KEYS.PROMPT_REPHRASE_TEMP, String(DEFAULTS[STORAGE_KEYS.PROMPT_REPHRASE_TEMP]));
    return parseFloat(raw) || 0.1;
  });
  const [promptTranslateLangs, setPromptTranslateLangs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROMPT_TRANSLATE_LANGUAGES);
      return raw ? JSON.parse(raw) : [...(DEFAULTS[STORAGE_KEYS.PROMPT_TRANSLATE_LANGUAGES] as unknown as string[])];
    } catch {
      return [...(DEFAULTS[STORAGE_KEYS.PROMPT_TRANSLATE_LANGUAGES] as unknown as string[])];
    }
  });
  const [promptTranslatePrompt, setPromptTranslatePrompt] = useState(() =>
    readLocal(STORAGE_KEYS.PROMPT_TRANSLATE_PROMPT, String(DEFAULTS[STORAGE_KEYS.PROMPT_TRANSLATE_PROMPT])),
  );
  const [promptTranslateTemp, setPromptTranslateTemp] = useState(() => {
    const raw = readLocal(STORAGE_KEYS.PROMPT_TRANSLATE_TEMP, String(DEFAULTS[STORAGE_KEYS.PROMPT_TRANSLATE_TEMP]));
    return parseFloat(raw) || 0.1;
  });
  const [showModelsPanel, setShowModelsPanel] = useState(false);
  const [apiList, setApiList] = useState<ApiEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROMPT_API_LIST);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROMPT_API_LIST);
      if (raw) {
        const parsed: ApiEntry[] = JSON.parse(raw);
        decryptApiList(parsed).then((dec) => {
          setApiList(dec);
        });
      }
    } catch {}
  }, []);

  const [selectedApiId, setSelectedApiId] = useState<string | null>(() => {
    try {
      const currentModel = localStorage.getItem(STORAGE_KEYS.PROMPT_API_MODEL) || "";
      const currentEndpoint = localStorage.getItem(STORAGE_KEYS.PROMPT_API_ENDPOINT) || "";
      const raw = localStorage.getItem(STORAGE_KEYS.PROMPT_API_LIST);
      const list: ApiEntry[] = raw ? JSON.parse(raw) : [];
      const match = list.find((e) => e.model === currentModel && e.endpoint === currentEndpoint) || list[0];
      return match ? match.id : null;
    } catch {
      return null;
    }
  });
  const [editingApiId, setEditingApiId] = useState<string | null>(null);

  const saveApiList = (entries: ApiEntry[]) => {
    setApiList(entries);
    encryptApiList(entries)
      .then((encryptedEntries) => {
        localStorage.setItem(STORAGE_KEYS.PROMPT_API_LIST, JSON.stringify(encryptedEntries));
        notifyApiListChange();
      })
      .catch(reportCredentialError);
  };

  const syncActiveApiEntry = (entry: ApiEntry) => {
    void activateConfiguredApi(entry).catch(reportCredentialError);
  };

  const addApi = () => {
    const id = crypto.randomUUID();
    const entry: ApiEntry = { id, name: `API ${apiList.length + 1}`, endpoint: "", apiKey: "", model: "" };
    saveApiList([...apiList, entry]);
    setEditingApiId(id);
    syncActiveApiEntry(entry);
    setSelectedApiId(id);
  };
  const duplicateApi = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const source = apiList.find((item) => item.id === id);
    if (!source) return;
    const newId = crypto.randomUUID();
    const copy: ApiEntry = {
      ...source,
      id: newId,
      name: `${source.name || "API"} (Copy)`,
    };
    saveApiList([...apiList, copy]);
    setEditingApiId(newId);
    notifyConfigChange();
  };
  const removeApi = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const updated = apiList.filter((e) => e.id !== id);
    saveApiList(updated);
    if (selectedApiId === id) {
      if (updated.length > 0) {
        const entry = updated[0];
        syncActiveApiEntry(entry);
        setSelectedApiId(updated[0].id);
      } else {
        setSelectedApiId(null);
      }
    }
    if (editingApiId === id) setEditingApiId(null);
  };
  const updateApi = (id: string, field: keyof ApiEntry, value: string) => {
    const updated = apiList.map((e) => (e.id === id ? { ...e, [field]: value } : e));
    saveApiList(updated);
    const entry = updated.find((e) => e.id === id);
    if (entry && selectedApiId === id) {
      syncActiveApiEntry(entry);
    }
  };
  const selectApi = (id: string) => {
    setSelectedApiId(id);
    const entry = apiList.find((e) => e.id === id);
    if (entry) {
      syncActiveApiEntry(entry);
    }
  };
  const [ollamaUrl, setOllamaUrl] = useState(() =>
    readLocal(STORAGE_KEYS.PROMPT_OLLAMA_URL, String(DEFAULTS[STORAGE_KEYS.PROMPT_OLLAMA_URL])),
  );

  const [customInstructionsOpen, setCustomInstructionsOpen] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);

  useEffect(() => {
    if (promptProvider === "none" || promptProvider === "openai-compatible") {
      setAvailableModels([]);
      setModelsLoading(false);
      return;
    }
    let cancelled = false;
    setModelsLoading(true);
    fetchModels(promptProvider as "ollama").then((models) => {
      if (cancelled) return;
      setAvailableModels(models);
      setModelsLoading(false);
      if (models.length > 0 && (!promptModel || !models.includes(promptModel))) {
        setPromptModel(models[0]);
        localStorage.setItem(STORAGE_KEYS.PROMPT_MODEL, models[0]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [promptProvider]);

  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const activeFilePathRef = useRef<string>("");

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "spellcheck") return 2;
      if (tabParam === "snapshots") return 3;
      if (tabParam === "urai" || tabParam === "prompt") return 4;
    } catch {
      void 0;
    }
    return 0;
  });

  interface LanguageInfoItem {
    code: string;
    name: string;
    native_name: string;
    bundled: boolean;
    installed: boolean;
    size_approx: string;
  }

  const loadSpellcheckData = useCallback(async () => {
    try {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        const [installed, available, customWords] = await Promise.all([
          invoke<LanguageInfoItem[]>("spellcheck_get_installed"),
          invoke<LanguageInfoItem[]>("spellcheck_get_available"),
          invoke<string[]>("spellcheck_get_custom_words"),
        ]);
        setInstalledLanguages(installed);
        setAvailableLanguages(available);
        setCustomWordsCount(customWords.length);
      }
    } catch {
      void 0;
    }
  }, []);

  useEffect(() => {
    if (activeTab === 2) {
      loadSpellcheckData();
    }
  }, [activeTab, loadSpellcheckData]);

  const handleDownloadLanguage = async (code: string) => {
    setDownloadingCode(code);
    try {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        await invoke("spellcheck_download_dict", { lang: code });
        await loadSpellcheckData();
      }
    } catch (err) {
      logger.error("settingsWindow", "Failed to download dictionary", err);
    } finally {
      setDownloadingCode(null);
    }
  };

  const handleDeleteLanguage = async (code: string) => {
    try {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        await invoke("spellcheck_delete_dict", { lang: code });
        if (spellcheckLanguage === code) {
          setSpellcheckLanguage("en");
          localStorage.setItem(STORAGE_KEYS.SPELLCHECK_LANGUAGE, "en");
          emitUpdate(STORAGE_KEYS.SPELLCHECK_LANGUAGE, "en");
          await invoke("spellcheck_set_language", { lang: "en" });
          window.dispatchEvent(new CustomEvent("dictionary-changed"));
        }
        await loadSpellcheckData();
      }
    } catch (err) {
      logger.error("settingsWindow", "Failed to delete dictionary", err);
    }
  };

  const handleClearCustomWords = async () => {
    try {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        await invoke("spellcheck_clear_custom_words");
        setCustomWordsCount(0);
        setClearWordsDialogOpen(false);
        window.dispatchEvent(new CustomEvent("dictionary-changed"));
      }
    } catch (err) {
      logger.error("settingsWindow", "Failed to clear custom words", err);
    }
  };

  const [credentialError, setCredentialError] = useState<string | null>(null);
  useEffect(() => {
    const report = (e: Event) => setCredentialError((e as CustomEvent<string>).detail);
    window.addEventListener("urai-credential-error", report);
    return () => window.removeEventListener("urai-credential-error", report);
  }, []);
  const [providerStatus, setProviderStatus] = useState<boolean | null>(null);

  useEffect(() => {
    if (activeTab !== 4) return;
    let isActive = true;
    const check = async () => {
      const status = await checkProviderAvailability();
      if (isActive) {
        setProviderStatus(status);
      }
    };
    check();
    const int = setInterval(check, 3000);
    return () => {
      isActive = false;
      clearInterval(int);
    };
  }, [activeTab]);
  const handleResetSettings = () => {
    const settingKeys = Object.keys(DEFAULTS);
    settingKeys.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    });
    const extras = [STORAGE_KEYS.OUTLINE_FONT_SIZE, STORAGE_KEYS.RIGHT_PANE_WIDTH];
    extras.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    });

    setThemeId(String(DEFAULTS[STORAGE_KEYS.THEME_ID]));
    setFontFamily(String(DEFAULTS[STORAGE_KEYS.FONT_FAMILY]));
    setPaperSize(String(DEFAULTS[STORAGE_KEYS.PAPER_SIZE]));
    setTypewriterMode(Boolean(DEFAULTS[STORAGE_KEYS.TYPEWRITER_MODE]));
    setZoomLevel(Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]));
    setAppScale(Number(DEFAULTS[STORAGE_KEYS.APP_SCALE]));
    setAutocompleteEnabled(Boolean(DEFAULTS[STORAGE_KEYS.AUTOCOMPLETE_ENABLED]));
    setSmartQuotesEnabled(Boolean(DEFAULTS[STORAGE_KEYS.SMART_QUOTES_ENABLED]));
    setMatchParenthesesEnabled(Boolean(DEFAULTS[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED]));
    setSpellcheckEnabled(Boolean(DEFAULTS[STORAGE_KEYS.SPELLCHECK_ENABLED]));
    setSpellcheckLanguage(String(DEFAULTS[STORAGE_KEYS.SPELLCHECK_LANGUAGE]));
    setAutoSaveEnabled(Boolean(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_ENABLED]));
    setAutoSaveInterval(Number(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_INTERVAL]));
    setHideSyntaxEnabled(Boolean(DEFAULTS[STORAGE_KEYS.HIDE_SYNTAX_ENABLED]));
    setLineFocusEnabled(Boolean(DEFAULTS[STORAGE_KEYS.LINE_FOCUS_ENABLED]));
    setLineNumbersEnabled(Boolean(DEFAULTS[STORAGE_KEYS.LINE_NUMBERS_ENABLED]));
    setAutoContdEnabled(Boolean(DEFAULTS[STORAGE_KEYS.AUTO_CONTD_ENABLED]));
    setSnapshotsEnabled(Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOTS_ENABLED]));
    setSnapshotLocation(String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_LOCATION]) as "project" | "app_data" | "custom");
    setSnapshotCustomPath(String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH]));
    setSnapshotAutoEnabled(Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED]));
    setSnapshotAutoIntervalMinutes(Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL]));
    setSnapshotOnSave(Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_ON_SAVE]));
    setSnapshotMaxRetention(Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION]));
    setFountainColorsEnabled(Boolean(DEFAULTS[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED]));
    setIconStyle(String(DEFAULTS[STORAGE_KEYS.ICON_STYLE]));

    emitUpdate(STORAGE_KEYS.THEME_ID, String(DEFAULTS[STORAGE_KEYS.THEME_ID]));
    emitUpdate(STORAGE_KEYS.FONT_FAMILY, String(DEFAULTS[STORAGE_KEYS.FONT_FAMILY]));
    emitUpdate(STORAGE_KEYS.PAPER_SIZE, String(DEFAULTS[STORAGE_KEYS.PAPER_SIZE]));
    emitUpdate(STORAGE_KEYS.TYPEWRITER_MODE, Boolean(DEFAULTS[STORAGE_KEYS.TYPEWRITER_MODE]));
    emitUpdate(STORAGE_KEYS.ZOOM_LEVEL, Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]));
    emitUpdate(STORAGE_KEYS.APP_SCALE, Number(DEFAULTS[STORAGE_KEYS.APP_SCALE]));
    emitUpdate(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTOCOMPLETE_ENABLED]));
    emitUpdate(STORAGE_KEYS.SMART_QUOTES_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SMART_QUOTES_ENABLED]));
    emitUpdate(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED]));
    emitUpdate(STORAGE_KEYS.SPELLCHECK_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SPELLCHECK_ENABLED]));
    emitUpdate(STORAGE_KEYS.SPELLCHECK_LANGUAGE, String(DEFAULTS[STORAGE_KEYS.SPELLCHECK_LANGUAGE]));
    emitUpdate(STORAGE_KEYS.AUTO_SAVE_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_ENABLED]));
    setAutoSaveInterval(Number(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_INTERVAL]));
    setHideSyntaxEnabled(Boolean(DEFAULTS[STORAGE_KEYS.HIDE_SYNTAX_ENABLED]));
    setLineFocusEnabled(Boolean(DEFAULTS[STORAGE_KEYS.LINE_FOCUS_ENABLED]));
    setLineNumbersEnabled(Boolean(DEFAULTS[STORAGE_KEYS.LINE_NUMBERS_ENABLED]));
    setAutoContdEnabled(Boolean(DEFAULTS[STORAGE_KEYS.AUTO_CONTD_ENABLED]));
    setSnapshotsEnabled(Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOTS_ENABLED]));
    setSnapshotLocation(String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_LOCATION]) as "project" | "app_data" | "custom");
    setSnapshotCustomPath(String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH]));
    setSnapshotAutoEnabled(Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED]));
    setSnapshotAutoIntervalMinutes(Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL]));
    setSnapshotOnSave(Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_ON_SAVE]));
    setSnapshotMaxRetention(Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION]));
    setFountainColorsEnabled(Boolean(DEFAULTS[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED]));
    setShowTimeline(Boolean(DEFAULTS[STORAGE_KEYS.SHOW_TIMELINE]));
    setIconStyle(String(DEFAULTS[STORAGE_KEYS.ICON_STYLE]));

    emitUpdate(STORAGE_KEYS.THEME_ID, String(DEFAULTS[STORAGE_KEYS.THEME_ID]));
    emitUpdate(STORAGE_KEYS.FONT_FAMILY, String(DEFAULTS[STORAGE_KEYS.FONT_FAMILY]));
    emitUpdate(STORAGE_KEYS.PAPER_SIZE, String(DEFAULTS[STORAGE_KEYS.PAPER_SIZE]));
    emitUpdate(STORAGE_KEYS.TYPEWRITER_MODE, Boolean(DEFAULTS[STORAGE_KEYS.TYPEWRITER_MODE]));
    emitUpdate(STORAGE_KEYS.ZOOM_LEVEL, Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]));
    emitUpdate(STORAGE_KEYS.APP_SCALE, Number(DEFAULTS[STORAGE_KEYS.APP_SCALE]));
    emitUpdate(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTOCOMPLETE_ENABLED]));
    emitUpdate(STORAGE_KEYS.SMART_QUOTES_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SMART_QUOTES_ENABLED]));
    emitUpdate(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED]));
    emitUpdate(STORAGE_KEYS.AUTO_SAVE_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_ENABLED]));
    emitUpdate(STORAGE_KEYS.AUTO_SAVE_INTERVAL, Number(DEFAULTS[STORAGE_KEYS.AUTO_SAVE_INTERVAL]));
    emitUpdate(STORAGE_KEYS.HIDE_SYNTAX_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.HIDE_SYNTAX_ENABLED]));
    emitUpdate(STORAGE_KEYS.LINE_FOCUS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.LINE_FOCUS_ENABLED]));
    emitUpdate(STORAGE_KEYS.LINE_NUMBERS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.LINE_NUMBERS_ENABLED]));
    emitUpdate(STORAGE_KEYS.SNAPSHOTS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOTS_ENABLED]));
    emitUpdate(STORAGE_KEYS.SNAPSHOT_LOCATION, String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_LOCATION]));
    emitUpdate(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH]));
    emitUpdate(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED]));
    emitUpdate(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL, Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL]));
    emitUpdate(STORAGE_KEYS.SNAPSHOT_ON_SAVE, Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_ON_SAVE]));
    emitUpdate(STORAGE_KEYS.SNAPSHOT_MAX_RETENTION, Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION]));
    emitUpdate(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED, Boolean(DEFAULTS[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED]));
    emitUpdate(STORAGE_KEYS.ICON_STYLE, String(DEFAULTS[STORAGE_KEYS.ICON_STYLE]));
    engineSetTheme({
      themeId: String(DEFAULTS[STORAGE_KEYS.THEME_ID]),
      appScale: Number(DEFAULTS[STORAGE_KEYS.APP_SCALE]),
    });

    setResetDialogOpen(false);
  };

  const [customThemes, setCustomThemes] = useState<CustomTheme[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.CUSTOM_THEMES) ?? "[]");
    } catch {
      return [];
    }
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const prefsApplied = useRef(false);

  const initialLoadDone = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const setup = async () => {
      try {
        const { listen, emit } = await import("@tauri-apps/api/event");
        emit("modal:settings:ready").catch(() => {});
        const unlisten = await listen<SettingsInitData>("modal:settings:init", (event) => {
          if (initialLoadDone.current) return;
          initialLoadDone.current = true;
          const d = event.payload;
          setThemeId(d.themeId);
          setFontFamily(d.fontFamily);
          setPaperSize(d.paperSize);
          setTypewriterMode(d.typewriterMode);
          setZoomLevel(d.zoomLevel);
          setAppScale(d.appScale);
          setAutocompleteEnabled(d.autocompleteEnabled);
          setSmartQuotesEnabled(d.smartQuotesEnabled);
          setMatchParenthesesEnabled(d.matchParenthesesEnabled);
          if (d.spellcheckEnabled !== undefined) setSpellcheckEnabled(d.spellcheckEnabled);
          if (d.spellcheckLanguage !== undefined) setSpellcheckLanguage(d.spellcheckLanguage);
          setAutoSaveEnabled(d.autoSaveEnabled);
          setAutoSaveInterval(d.autoSaveInterval);
          setHideSyntaxEnabled(d.hideSyntaxEnabled);
          setLineFocusEnabled(d.lineFocusEnabled);
          setLineNumbersEnabled(d.lineNumbersEnabled);
          if (d.autoContdEnabled !== undefined) setAutoContdEnabled(d.autoContdEnabled);
          setSnapshotsEnabled(d.snapshotsEnabled);
          setSnapshotLocation(d.snapshotLocation);
          setSnapshotCustomPath(d.snapshotCustomPath);
          setSnapshotAutoEnabled(d.snapshotAutoEnabled);
          setSnapshotAutoIntervalMinutes(d.snapshotAutoIntervalMinutes);
          setSnapshotOnSave(d.snapshotOnSave);
          setSnapshotMaxRetention(d.snapshotMaxRetention || 20);
          setFountainColorsEnabled(d.fountainColorsEnabled !== false);
          if (d.showTimeline !== undefined) setShowTimeline(d.showTimeline);
          setIconStyle(d.iconStyle ?? "fill");
          activeFilePathRef.current = d.activeFilePath || "";
        });
        return unlisten;
      } catch (e) {
        logger.error("settingsWindow", "Failed to set up event listeners:", e);
      }
    };
    let cleanup: (() => void) | undefined;
    setup().then((fn) => {
      cleanup = fn;
    });

    initThemeEngine();
    const unsub = onThemeChanged((state) => {
      setThemeId(state.themeId);
      setAppScale(state.appScale);
      try {
        const parsed = JSON.parse(state.customThemes);
        setCustomThemes(parsed);
        localStorage.setItem(STORAGE_KEYS.CUSTOM_THEMES, state.customThemes);
      } catch {
        void 0;
      }
    });
    return () => {
      if (cleanup) cleanup();
      unsub();
    };
  }, []);

  const applyPrefsRef = useRef(applyPrefs);
  applyPrefsRef.current = applyPrefs;

  useEffect(() => {
    initPrefsEngine().then((prefs) => {
      if (prefsApplied.current) return;
      prefsApplied.current = true;
      applyPrefsRef.current(prefs);
    });
    return onPrefsChanged((prefs) => {
      applyPrefsRef.current(prefs);
    });
  }, []);

  function applyPrefs(prefs: Record<string, string>) {
    if (prefs[STORAGE_KEYS.THEME_ID] !== undefined && prefs[STORAGE_KEYS.THEME_ID] !== themeId) {
      setThemeId(prefs[STORAGE_KEYS.THEME_ID]);
    }
    if (prefs[STORAGE_KEYS.FONT_FAMILY] !== undefined && prefs[STORAGE_KEYS.FONT_FAMILY] !== fontFamily) {
      setFontFamily(prefs[STORAGE_KEYS.FONT_FAMILY] as "courier-prime" | "courier-prime-sans");
    }
    if (prefs[STORAGE_KEYS.PAPER_SIZE] !== undefined && prefs[STORAGE_KEYS.PAPER_SIZE] !== paperSize) {
      setPaperSize(prefs[STORAGE_KEYS.PAPER_SIZE]);
    }
    if (
      prefs[STORAGE_KEYS.TYPEWRITER_MODE] !== undefined &&
      prefs[STORAGE_KEYS.TYPEWRITER_MODE] !== String(typewriterMode)
    ) {
      setTypewriterMode(prefs[STORAGE_KEYS.TYPEWRITER_MODE] === "true");
    }
    if (prefs[STORAGE_KEYS.ZOOM_LEVEL] !== undefined && prefs[STORAGE_KEYS.ZOOM_LEVEL] !== String(zoomLevel)) {
      setZoomLevel(parseInt(prefs[STORAGE_KEYS.ZOOM_LEVEL], 10));
    }
    if (prefs[STORAGE_KEYS.APP_SCALE] !== undefined && prefs[STORAGE_KEYS.APP_SCALE] !== String(appScale)) {
      setAppScale(parseInt(prefs[STORAGE_KEYS.APP_SCALE], 10));
    }
    if (
      prefs[STORAGE_KEYS.AUTOCOMPLETE_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.AUTOCOMPLETE_ENABLED] !== String(autocompleteEnabled)
    ) {
      setAutocompleteEnabled(prefs[STORAGE_KEYS.AUTOCOMPLETE_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.SMART_QUOTES_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.SMART_QUOTES_ENABLED] !== String(smartQuotesEnabled)
    ) {
      setSmartQuotesEnabled(prefs[STORAGE_KEYS.SMART_QUOTES_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED] !== String(matchParenthesesEnabled)
    ) {
      setMatchParenthesesEnabled(prefs[STORAGE_KEYS.MATCH_PARENTHESES_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.SPELLCHECK_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.SPELLCHECK_ENABLED] !== String(spellcheckEnabled)
    ) {
      setSpellcheckEnabled(prefs[STORAGE_KEYS.SPELLCHECK_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.SPELLCHECK_LANGUAGE] !== undefined &&
      prefs[STORAGE_KEYS.SPELLCHECK_LANGUAGE] !== spellcheckLanguage
    ) {
      setSpellcheckLanguage(prefs[STORAGE_KEYS.SPELLCHECK_LANGUAGE]);
    }
    if (
      prefs[STORAGE_KEYS.AUTO_SAVE_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.AUTO_SAVE_ENABLED] !== String(autoSaveEnabled)
    ) {
      setAutoSaveEnabled(prefs[STORAGE_KEYS.AUTO_SAVE_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.AUTO_SAVE_INTERVAL] !== undefined &&
      prefs[STORAGE_KEYS.AUTO_SAVE_INTERVAL] !== String(autoSaveInterval)
    ) {
      setAutoSaveInterval(parseInt(prefs[STORAGE_KEYS.AUTO_SAVE_INTERVAL], 10));
    }
    if (
      prefs[STORAGE_KEYS.HIDE_SYNTAX_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.HIDE_SYNTAX_ENABLED] !== String(hideSyntaxEnabled)
    ) {
      setHideSyntaxEnabled(prefs[STORAGE_KEYS.HIDE_SYNTAX_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.LINE_FOCUS_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.LINE_FOCUS_ENABLED] !== String(lineFocusEnabled)
    ) {
      setLineFocusEnabled(prefs[STORAGE_KEYS.LINE_FOCUS_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.LINE_NUMBERS_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.LINE_NUMBERS_ENABLED] !== String(lineNumbersEnabled)
    ) {
      setLineNumbersEnabled(prefs[STORAGE_KEYS.LINE_NUMBERS_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.AUTO_CONTD_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.AUTO_CONTD_ENABLED] !== String(autoContdEnabled)
    ) {
      setAutoContdEnabled(prefs[STORAGE_KEYS.AUTO_CONTD_ENABLED] !== "false");
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOTS_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOTS_ENABLED] !== String(snapshotsEnabled)
    ) {
      setSnapshotsEnabled(prefs[STORAGE_KEYS.SNAPSHOTS_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOT_LOCATION] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOT_LOCATION] !== snapshotLocation
    ) {
      setSnapshotLocation(prefs[STORAGE_KEYS.SNAPSHOT_LOCATION] as "project" | "app_data" | "custom");
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH] !== snapshotCustomPath
    ) {
      setSnapshotCustomPath(prefs[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH]);
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED] !== String(snapshotAutoEnabled)
    ) {
      setSnapshotAutoEnabled(prefs[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED] === "true");
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL] !== String(snapshotAutoIntervalMinutes)
    ) {
      setSnapshotAutoIntervalMinutes(parseInt(prefs[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL], 10));
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOT_ON_SAVE] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOT_ON_SAVE] !== String(snapshotOnSave)
    ) {
      setSnapshotOnSave(prefs[STORAGE_KEYS.SNAPSHOT_ON_SAVE] === "true");
    }
    if (
      prefs[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION] !== undefined &&
      prefs[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION] !== String(snapshotMaxRetention)
    ) {
      setSnapshotMaxRetention(parseInt(prefs[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION], 10));
    }
    if (
      prefs[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED] !== undefined &&
      prefs[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED] !== String(fountainColorsEnabled)
    ) {
      setFountainColorsEnabled(prefs[STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED] === "true");
    }
    if (prefs[STORAGE_KEYS.SHOW_TIMELINE] !== undefined && prefs[STORAGE_KEYS.SHOW_TIMELINE] !== String(showTimeline)) {
      setShowTimeline(prefs[STORAGE_KEYS.SHOW_TIMELINE] !== "false");
    }
    if (prefs[STORAGE_KEYS.ICON_STYLE] !== undefined && prefs[STORAGE_KEYS.ICON_STYLE] !== iconStyle) {
      setIconStyle(prefs[STORAGE_KEYS.ICON_STYLE]);
    }
  }

  const emitUpdate = (storageKey: string, value: string | number | boolean) => {
    (async () => {
      try {
        const { emit } = await import("@tauri-apps/api/event");
        emit("modal:settings:update", { key: storageKey, value });
      } catch {
        void 0;
      }
    })();
    setPrefs({ [storageKey]: String(value) });
  };

  const handleClose = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } catch {
      window.close();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const hasOpenDialog = document.querySelector(".MuiDialog-root:not([aria-hidden='true'])");
        if (hasOpenDialog) return;
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const currentThemeConfig = resolveThemeConfig(themeId, customThemes, systemDark);
  const muiTheme = createActOneTheme(currentThemeConfig, appScale, fountainColorsEnabled);

  return (
    <MuiThemeProvider theme={muiTheme}>
      <CssBaseline />
      <Box sx={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
        <TitleBar title="Settings" onClose={handleClose} />
        <Box sx={{ px: 2, py: 1.25 }}>
          <ToggleButtonGroup
            value={activeTab}
            exclusive
            onChange={(_, val) => val !== null && setActiveTab(val as number)}
            fullWidth
            size="small"
            sx={{
              p: "3px",
              gap: "4px",
              borderRadius: "8px",
              bgcolor: (t) => alpha(t.palette.text.primary, 0.05),
              border: "1px solid",
              borderColor: "divider",
              "& .MuiToggleButtonGroup-grouped": {
                border: "none !important",
                borderRadius: "6px !important",
                mx: 0,
              },
            }}
          >
            {["General", "Editor", "Spellcheck", "Snapshots", "UrAI"].map((tab, idx) => {
              const isSelected = activeTab === idx;
              return (
                <ToggleButton
                  key={tab}
                  value={idx}
                  sx={{
                    fontSize: 12,
                    py: 0.4,
                    textTransform: "none",
                    fontWeight: isSelected ? 600 : 500,
                    color: isSelected ? "text.primary" : "text.secondary",
                    bgcolor: isSelected ? "background.paper !important" : "transparent",
                    boxShadow: isSelected ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
                    transition: "var(--motion-interactive)",
                    "&:hover": {
                      bgcolor: isSelected ? "background.paper !important" : (t) => alpha(t.palette.text.primary, 0.05),
                    },
                  }}
                >
                  {tab}
                </ToggleButton>
              );
            })}
          </ToggleButtonGroup>
        </Box>
        <Box sx={{ flex: 1, overflow: "auto", px: 2, py: 1.5 }}>
          {activeTab === 0 && (
            <Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1.25,
                    display: "block",
                  }}
                >
                  LAYOUT & SCALE
                </Typography>
                <Box sx={{ display: "flex", gap: 1.5 }}>
                  <Select
                    fullWidth
                    size="small"
                    value={paperSize}
                    onChange={(e) => {
                      const v = e.target.value as string;
                      setPaperSize(v);
                      localStorage.setItem(STORAGE_KEYS.PAPER_SIZE, v);
                      emitUpdate(STORAGE_KEYS.PAPER_SIZE, v);
                    }}
                  >
                    <MenuItem value="letter">Letter</MenuItem>
                    <MenuItem value="a4">A4</MenuItem>
                  </Select>
                </Box>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  ICON STYLE
                </Typography>
                <Select
                  fullWidth
                  size="small"
                  value={iconStyle}
                  onChange={(e) => {
                    const v = e.target.value as string;
                    setIconStyle(v);
                    localStorage.setItem(STORAGE_KEYS.ICON_STYLE, v);
                    emitUpdate(STORAGE_KEYS.ICON_STYLE, v);
                  }}
                >
                  <MenuItem value="duotone">Dual Tone</MenuItem>
                  <MenuItem value="fill">Solid (Filled)</MenuItem>
                  <MenuItem value="regular">Stroke (Regular)</MenuItem>
                </Select>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  SAVING
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={autoSaveEnabled}
                      onChange={(e) => {
                        const v = e.target.checked;
                        setAutoSaveEnabled(v);
                        localStorage.setItem(STORAGE_KEYS.AUTO_SAVE_ENABLED, String(v));
                        emitUpdate(STORAGE_KEYS.AUTO_SAVE_ENABLED, v);
                      }}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                      Auto-save
                    </Typography>
                  }
                  sx={{ mx: 0 }}
                />
                {autoSaveEnabled && (
                  <Select
                    fullWidth
                    size="small"
                    value={String(autoSaveInterval)}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      setAutoSaveInterval(v);
                      localStorage.setItem(STORAGE_KEYS.AUTO_SAVE_INTERVAL, String(v));
                      emitUpdate(STORAGE_KEYS.AUTO_SAVE_INTERVAL, v);
                    }}
                    sx={{ mt: 0.75 }}
                  >
                    <MenuItem value="30000">30 seconds</MenuItem>
                    <MenuItem value="60000">1 minute</MenuItem>
                    <MenuItem value="120000">2 minutes</MenuItem>
                    <MenuItem value="300000">5 minutes</MenuItem>
                  </Select>
                )}
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mt: 1.5 }}>
                <Button
                  variant="contained"
                  fullWidth
                  size="small"
                  startIcon={<SupportHeartIcon sx={{ fontSize: 14 }} />}
                  onClick={() => {
                    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
                      void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl("https://www.iyal.ink/support"));
                    } else {
                      window.open("https://www.iyal.ink/support", "_blank", "noopener,noreferrer");
                    }
                  }}
                  sx={{
                    fontSize: "11px",
                    fontWeight: 600,
                    textTransform: "none",
                    borderRadius: "8px",
                    mb: 1,
                    background: "linear-gradient(135deg, var(--accent-color), color-mix(in srgb, var(--accent-color) 72%, #ff4d6d))",
                    boxShadow: "0 4px 14px color-mix(in srgb, var(--accent-color) 28%, transparent)",
                    transition: "transform var(--duration-fast) var(--ease-glide), box-shadow var(--duration-fast) var(--ease-glide)",
                    "&:hover": {
                      transform: "translateY(-1px)",
                      boxShadow: "0 6px 18px color-mix(in srgb, var(--accent-color) 38%, transparent)",
                    },
                  }}
                >
                  Support Us
                </Button>
                <Button
                  variant="outlined"
                  color="error"
                  fullWidth
                  size="small"
                  onClick={() => setResetDialogOpen(true)}
                  sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
                >
                  Reset All Settings to Default
                </Button>
              </Box>
            </Box>
          )}
          {activeTab === 1 && (
            <Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  TYPOGRAPHY
                </Typography>
                <Select
                  fullWidth
                  size="small"
                  value={fontFamily}
                  onChange={(e) => {
                    const v = e.target.value as string;
                    setFontFamily(v);
                    localStorage.setItem(STORAGE_KEYS.FONT_FAMILY, v);
                    emitUpdate(STORAGE_KEYS.FONT_FAMILY, v);
                  }}
                >
                  <MenuItem value="courier-prime">Courier Prime</MenuItem>
                  <MenuItem value="courier-prime-sans">Courier Prime Sans</MenuItem>
                </Select>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  VIEW
                </Typography>
                <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.25 }}>
                  <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                    Editor Zoom
                  </Typography>
                  <Typography variant="body2" color="primary" sx={{ fontWeight: 600, fontSize: 12 }}>
                    {zoomLevel}%
                  </Typography>
                </Box>
                <Slider
                  size="small"
                  min={50}
                  max={400}
                  step={10}
                  value={zoomLevel}
                  onChange={(_, val) => {
                    const v = val as number;
                    setZoomLevel(v);
                    localStorage.setItem(STORAGE_KEYS.ZOOM_LEVEL, String(v));
                    emitUpdate(STORAGE_KEYS.ZOOM_LEVEL, v);
                  }}
                  aria-label="Editor Zoom"
                />
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  EDITING
                </Typography>
                <Box sx={{ display: "flex", gap: 1.5, mb: 0.5 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={typewriterMode}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setTypewriterMode(v);
                          localStorage.setItem(STORAGE_KEYS.TYPEWRITER_MODE, String(v));
                          emitUpdate(STORAGE_KEYS.TYPEWRITER_MODE, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Typewriter Mode
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={autocompleteEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setAutocompleteEnabled(v);
                          localStorage.setItem(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, String(v));
                          emitUpdate(STORAGE_KEYS.AUTOCOMPLETE_ENABLED, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Autocomplete
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                </Box>
                <Box sx={{ display: "flex", gap: 1.5 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={smartQuotesEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setSmartQuotesEnabled(v);
                          localStorage.setItem(STORAGE_KEYS.SMART_QUOTES_ENABLED, String(v));
                          emitUpdate(STORAGE_KEYS.SMART_QUOTES_ENABLED, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Smart Quotes
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={matchParenthesesEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setMatchParenthesesEnabled(v);
                          localStorage.setItem(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, String(v));
                          emitUpdate(STORAGE_KEYS.MATCH_PARENTHESES_ENABLED, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Auto-match ( )
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                </Box>
                <Box sx={{ display: "flex", gap: 1.5, mt: 0.5 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={autoContdEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setAutoContdEnabled(v);
                          localStorage.setItem(STORAGE_KEYS.AUTO_CONTD_ENABLED, String(v));
                          emitUpdate(STORAGE_KEYS.AUTO_CONTD_ENABLED, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Auto (CONT'D)
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                  <Box sx={{ flex: 1 }} />
                </Box>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  DISPLAY
                </Typography>
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: 1.5, rowGap: 0.5 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={hideSyntaxEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setHideSyntaxEnabled(v);
                          localStorage.setItem(STORAGE_KEYS.HIDE_SYNTAX_ENABLED, String(v));
                          emitUpdate(STORAGE_KEYS.HIDE_SYNTAX_ENABLED, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Hide Markup
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                  <FormControlLabel control={<Switch size="small" checked={lineFocusEnabled} onChange={e => { const v=e.target.checked; setLineFocusEnabled(v); localStorage.setItem(STORAGE_KEYS.LINE_FOCUS_ENABLED,String(v)); emitUpdate(STORAGE_KEYS.LINE_FOCUS_ENABLED,v); }} />} label={<Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>Line Focus</Typography>} sx={{ mx: 0, flex: 1 }} />

                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={fountainColorsEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setFountainColorsEnabled(v);
                          localStorage.setItem(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED, String(v));
                          emitUpdate(STORAGE_KEYS.FOUNTAIN_COLORS_ENABLED, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Syntax Colors
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={showTimeline}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setShowTimeline(v);
                          localStorage.setItem(STORAGE_KEYS.SHOW_TIMELINE, String(v));
                          emitUpdate(STORAGE_KEYS.SHOW_TIMELINE, v);
                        }}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                        Timeline View
                      </Typography>
                    }
                    sx={{ mx: 0, flex: 1 }}
                  />
                  <FormControlLabel control={<Switch size="small" checked={lineNumbersEnabled} onChange={e => { const v=e.target.checked; setLineNumbersEnabled(v); localStorage.setItem(STORAGE_KEYS.LINE_NUMBERS_ENABLED,String(v)); emitUpdate(STORAGE_KEYS.LINE_NUMBERS_ENABLED,v); }} />} label={<Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>Line Numbers</Typography>} sx={{ mx: 0, flex: 1 }} />
                </Box>
              </Box>
            </Box>
          )}
          {activeTab === 2 && (
            <Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  GENERAL
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={spellcheckEnabled}
                      onChange={(e) => {
                        const v = e.target.checked;
                        setSpellcheckEnabled(v);
                        localStorage.setItem(STORAGE_KEYS.SPELLCHECK_ENABLED, String(v));
                        emitUpdate(STORAGE_KEYS.SPELLCHECK_ENABLED, v);
                      }}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                      Enable Spellcheck
                    </Typography>
                  }
                  sx={{ mx: 0 }}
                />
              </Box>

              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  ACTIVE LANGUAGE
                </Typography>
                <Select
                  fullWidth
                  size="small"
                  value={spellcheckLanguage}
                  onChange={async (e) => {
                    const v = e.target.value as string;
                    setSpellcheckLanguage(v);
                    localStorage.setItem(STORAGE_KEYS.SPELLCHECK_LANGUAGE, v);
                    emitUpdate(STORAGE_KEYS.SPELLCHECK_LANGUAGE, v);
                    try {
                      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
                        await invoke("spellcheck_set_language", { lang: v });
                        window.dispatchEvent(new CustomEvent("dictionary-changed"));
                      }
                    } catch {
                      void 0;
                    }
                  }}
                  disabled={!spellcheckEnabled}
                >
                  {(installedLanguages.length > 0
                    ? installedLanguages
                    : [{ code: "en", name: "English (US)", native_name: "English (US)" }]
                  ).map((lang) => (
                    <MenuItem key={lang.code} value={lang.code}>
                      {lang.name} {lang.native_name !== lang.name ? `(${lang.native_name})` : ""}
                    </MenuItem>
                  ))}
                </Select>
                <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => setDownloadDialogOpen(true)}
                    disabled={!spellcheckEnabled}
                    sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px", py: 0.3 }}
                  >
                    Download More Languages
                  </Button>
                </Box>
              </Box>

              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", letterSpacing: 0.5 }}
                  >
                    INSTALLED LANGUAGES
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
                  {installedLanguages.map((lang) => (
                    <Box
                      key={lang.code}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        p: 1,
                        bgcolor: "action.hover",
                        borderRadius: "6px",
                      }}
                    >
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 12 }}>
                          {lang.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary", fontSize: 10 }}>
                          {lang.native_name} ({lang.code})
                        </Typography>
                      </Box>
                      {lang.bundled ? (
                        <Chip label="Bundled" size="small" sx={{ fontSize: 10, height: 20 }} />
                      ) : (
                        <Button
                          size="small"
                          color="error"
                          onClick={() => handleDeleteLanguage(lang.code)}
                          sx={{ fontSize: "10px", minWidth: "auto", p: "2px 8px" }}
                        >
                          Remove
                        </Button>
                      )}
                    </Box>
                  ))}
                </Box>
              </Box>

              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.5 }}>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", letterSpacing: 0.5 }}
                  >
                    PERSONAL DICTIONARY
                  </Typography>
                  <Chip label={`${customWordsCount} word(s)`} size="small" sx={{ fontSize: 10, height: 18 }} />
                </Box>
                <Typography variant="body2" sx={{ color: "text.secondary", fontSize: 11, mb: 1 }}>
                  Words you've added to your dictionary will not be marked as misspelled.
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  onClick={() => setClearWordsDialogOpen(true)}
                  disabled={customWordsCount === 0}
                  sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
                >
                  Clear Custom Words
                </Button>
              </Box>
            </Box>
          )}
          {activeTab === 3 && (
            <Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  GENERAL
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={snapshotsEnabled}
                      onChange={(e) => {
                        const v = e.target.checked;
                        setSnapshotsEnabled(v);
                        localStorage.setItem(STORAGE_KEYS.SNAPSHOTS_ENABLED, String(v));
                        emitUpdate(STORAGE_KEYS.SNAPSHOTS_ENABLED, v);
                      }}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                      Enable Automated Snapshots
                    </Typography>
                  }
                  sx={{ mx: 0 }}
                />
              </Box>

              {snapshotsEnabled && (
                <>
                  <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        fontSize: 10,
                        color: "text.secondary",
                        letterSpacing: 0.5,
                        mb: 1,
                        display: "block",
                      }}
                    >
                      SAVE LOCATION
                    </Typography>
                    <Box sx={{ display: "flex", gap: 1 }}>
                      <TextField
                        fullWidth
                        size="small"
                        value={snapshotCustomPath}
                        placeholder="Default application data directory"
                        onChange={(e) => {
                          const v = e.target.value;
                          setSnapshotCustomPath(v);
                          localStorage.setItem(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, v);
                          emitUpdate(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, v);
                        }}
                        slotProps={{ input: { sx: { fontSize: 11 } } }}
                      />
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={async () => {
                          try {
                            const { open } = await import("@tauri-apps/plugin-dialog");
                            const selected = await open({ directory: true });
                            if (selected) {
                              setSnapshotCustomPath(selected as string);
                              localStorage.setItem(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, selected as string);
                              emitUpdate(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, selected as string);
                            }
                          } catch (err) {
                            logger.error("settingsWindow", "Failed to select snapshot directory", err);
                          }
                        }}
                        sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px", whiteSpace: "nowrap" }}
                      >
                        Browse...
                      </Button>
                    </Box>
                    {snapshotCustomPath && (
                      <Button
                        size="small"
                        onClick={() => {
                          setSnapshotCustomPath("");
                          localStorage.removeItem(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH);
                          emitUpdate(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, "");
                        }}
                        sx={{ mt: 0.5, fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
                      >
                        Reset to Default
                      </Button>
                    )}
                  </Box>

                  <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5 }}>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ fontSize: 11, fontStyle: "italic", mb: 1 }}
                    >
                      Snapshots are stored in the project's `.snapshots/` folder.
                    </Typography>
                    <Button
                      variant="outlined"
                      size="small"
                      onClick={async () => {
                        try {
                          if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
                            const path = await invoke<string>("get_snapshot_folder_path", {
                              filePath: activeFilePathRef.current,
                            });
                            await invoke("open_folder", { path });
                          }
                        } catch (e) {
                          logger.error("settingsWindow", "Failed to open snapshots folder", e);
                        }
                      }}
                      sx={{ mt: 0.5, fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
                    >
                      Open Snapshots Folder
                    </Button>
                  </Box>

                  <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        fontSize: 10,
                        color: "text.secondary",
                        letterSpacing: 0.5,
                        mb: 1,
                        display: "block",
                      }}
                    >
                      AUTO-SNAPSHOT
                    </Typography>
                    <FormControlLabel
                      control={
                        <Switch
                          size="small"
                          checked={snapshotAutoEnabled}
                          onChange={(e) => {
                            const v = e.target.checked;
                            setSnapshotAutoEnabled(v);
                            localStorage.setItem(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED, String(v));
                            emitUpdate(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED, v);
                          }}
                        />
                      }
                      label={
                        <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                          Auto-snapshot
                        </Typography>
                      }
                      sx={{ mx: 0 }}
                    />
                    {snapshotAutoEnabled && (
                      <Select
                        fullWidth
                        size="small"
                        value={String(snapshotAutoIntervalMinutes)}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          setSnapshotAutoIntervalMinutes(v);
                          localStorage.setItem(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL, String(v));
                          emitUpdate(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL, v);
                        }}
                        sx={{ mt: 0.75 }}
                      >
                        <MenuItem value="1">Every 1 minute</MenuItem>
                        <MenuItem value="5">Every 5 minutes</MenuItem>
                        <MenuItem value="10">Every 10 minutes</MenuItem>
                        <MenuItem value="15">Every 15 minutes</MenuItem>
                        <MenuItem value="30">Every 30 minutes</MenuItem>
                        <MenuItem value="60">Every 60 minutes</MenuItem>
                      </Select>
                    )}
                    <FormControlLabel
                      control={
                        <Switch
                          size="small"
                          checked={snapshotOnSave}
                          onChange={(e) => {
                            const v = e.target.checked;
                            setSnapshotOnSave(v);
                            localStorage.setItem(STORAGE_KEYS.SNAPSHOT_ON_SAVE, String(v));
                            emitUpdate(STORAGE_KEYS.SNAPSHOT_ON_SAVE, v);
                          }}
                        />
                      }
                      label={
                        <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                          Snapshot on every save
                        </Typography>
                      }
                      sx={{ mx: 0, mt: 0.5 }}
                    />
                    <Box sx={{ mt: 1.5 }}>
                      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                        <Typography variant="body2" sx={{ fontWeight: 500, fontSize: 12 }}>
                          Max auto-snapshots to keep
                        </Typography>
                        <Typography variant="body2" color="primary" sx={{ fontWeight: 600, fontSize: 12 }}>
                          {snapshotMaxRetention}
                        </Typography>
                      </Box>
                      <Slider
                        size="small"
                        min={5}
                        max={100}
                        step={5}
                        value={snapshotMaxRetention}
                        onChange={(_, val) => {
                          const v = val as number;
                          setSnapshotMaxRetention(v);
                          localStorage.setItem(STORAGE_KEYS.SNAPSHOT_MAX_RETENTION, String(v));
                          emitUpdate(STORAGE_KEYS.SNAPSHOT_MAX_RETENTION, v);
                        }}
                      />
                    </Box>
                  </Box>
                </>
              )}
            </Box>
          )}
          {activeTab === 4 && (
            <Box>
              <Box sx={{ display: "flex", alignItems: "center", mb: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                  UrAI (AI Assistant)
                </Typography>
                {credentialError && (
                  <Typography role="alert" color="error">
                    {credentialError}
                  </Typography>
                )}
                <Tooltip
                  title="UrAI AI features are currently in Beta. Responses and capabilities are constantly improving with each update."
                  arrow
                  placement="top"
                >
                  <Chip
                    label="Beta"
                    size="small"
                    color="primary"
                    variant="outlined"
                    sx={{
                      height: 16,
                      fontSize: "0.6rem",
                      ml: 1,
                      borderColor: (t) => alpha(t.palette.primary.main, 0.5),
                      color: "primary.main",
                      cursor: "help",
                    }}
                  />
                </Tooltip>
              </Box>

              {promptProvider !== "none" &&
              providerStatus !== null &&
              !providerStatus &&
              promptProvider !== "openai-compatible" ? (
                <Box
                  sx={{
                    border: "1px solid",
                    borderColor: "error.main",
                    borderRadius: "8px",
                    p: 2,
                    mb: 1.5,
                    bgcolor: "error.dark",
                    color: "error.contrastText",
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                    No AI Providers Detected
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 12, opacity: 0.9 }}>
                    Ollama is not currently running on your computer. Please install and start Ollama to configure UrAI.
                  </Typography>
                </Box>
              ) : null}
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  PROVIDER
                </Typography>
                <ToggleButtonGroup
                  value={promptProvider}
                  exclusive
                  fullWidth
                  size="small"
                  onChange={(_, val) => {
                    if (val) {
                      setPromptProvider(val);
                      localStorage.setItem(STORAGE_KEYS.PROMPT_PROVIDER, val);
                    }
                  }}
                >
                  <ToggleButton value="none" sx={{ fontSize: 12, py: 0.3 }}>
                    None
                  </ToggleButton>
                  <ToggleButton value="ollama" sx={{ fontSize: 12, py: 0.3 }}>
                    Ollama
                  </ToggleButton>
                  <ToggleButton value="openai-compatible" sx={{ fontSize: 12, py: 0.3 }}>
                    OpenAI API
                  </ToggleButton>
                </ToggleButtonGroup>
                {promptProvider !== "none" && (
                  <Box sx={{ mt: 1, display: "flex", justifyContent: "flex-end" }}>
                    <Button
                      size="small"
                      variant="outlined"
                      sx={{ fontSize: 10, borderRadius: "6px" }}
                      onClick={() => setShowModelsPanel(true)}
                    >
                      Configure Providers
                    </Button>
                  </Box>
                )}
                <Box
                  sx={{
                    mt: 1.25,
                    p: 1.25,
                    borderRadius: "8px",
                    bgcolor: "action.hover",
                    border: "1px solid",
                    borderColor: "divider",
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 700, fontSize: 10, display: "block", mb: 0.5, color: "text.primary" }}
                  >
                    Privacy & Data Handling Notice
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ fontSize: 10, color: "text.secondary", lineHeight: 1.45, display: "block", mb: 0.5 }}
                  >
                    • <strong>Local Models (Ollama):</strong> All screenplay text, scene context, and queries stay
                    strictly on your local device. No data ever leaves your computer.
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ fontSize: 10, color: "text.secondary", lineHeight: 1.45, display: "block" }}
                  >
                    • <strong>External APIs (OpenAI-compatible):</strong> Screenplay excerpts and questions are
                    transmitted directly to your configured third-party API provider. ActOne does not proxy or store
                    your text. Sending data to external providers is your direct choice and responsibility.
                  </Typography>
                </Box>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    display: "block",
                    mb: 1.5,
                  }}
                >
                  CHAT CREATIVITY (TEMPERATURE: {promptChatTemp.toFixed(1)})
                </Typography>
                <Box sx={{ px: 1, display: "flex", alignItems: "center", gap: 2 }}>
                  <Typography variant="caption" sx={{ fontSize: 9, color: "text.secondary" }}>
                    More Precise
                  </Typography>
                  <Slider
                    size="small"
                    value={promptChatTemp}
                    min={0.0}
                    max={1.0}
                    step={0.1}
                    onChange={(_, val) => {
                      const num = val as number;
                      setPromptChatTemp(num);
                      localStorage.setItem(STORAGE_KEYS.PROMPT_CHAT_TEMP, String(num));
                    }}
                    valueLabelDisplay="auto"
                    sx={{ flexGrow: 1 }}
                  />
                  <Typography variant="caption" sx={{ fontSize: 9, color: "text.secondary" }}>
                    More Creative
                  </Typography>
                </Box>
                <Typography
                  variant="caption"
                  sx={{ fontWeight: 700, fontSize: 9, color: "text.secondary", display: "block", mt: 1.5, mb: 1 }}
                >
                  REPHRASE CREATIVITY (TEMPERATURE: {promptRephraseTemp.toFixed(1)})
                </Typography>
                <Box sx={{ px: 1, display: "flex", alignItems: "center", gap: 2, mb: 1 }}>
                  <Typography variant="caption" sx={{ fontSize: 9, color: "text.secondary" }}>
                    More Precise
                  </Typography>
                  <Slider
                    size="small"
                    value={promptRephraseTemp}
                    min={0.0}
                    max={1.0}
                    step={0.1}
                    onChange={(_, val) => {
                      const num = val as number;
                      setPromptRephraseTemp(num);
                      localStorage.setItem(STORAGE_KEYS.PROMPT_REPHRASE_TEMP, String(num));
                    }}
                    valueLabelDisplay="auto"
                    sx={{ flexGrow: 1 }}
                  />
                  <Typography variant="caption" sx={{ fontSize: 9, color: "text.secondary" }}>
                    More Creative
                  </Typography>
                </Box>
                <Typography
                  variant="caption"
                  sx={{ fontWeight: 700, fontSize: 9, color: "text.secondary", display: "block", mb: 1 }}
                >
                  TRANSLATE CREATIVITY (TEMPERATURE: {promptTranslateTemp.toFixed(1)})
                </Typography>
                <Box sx={{ px: 1, display: "flex", alignItems: "center", gap: 2 }}>
                  <Typography variant="caption" sx={{ fontSize: 9, color: "text.secondary" }}>
                    More Precise
                  </Typography>
                  <Slider
                    size="small"
                    value={promptTranslateTemp}
                    min={0.0}
                    max={1.0}
                    step={0.1}
                    onChange={(_, val) => {
                      const num = val as number;
                      setPromptTranslateTemp(num);
                      localStorage.setItem(STORAGE_KEYS.PROMPT_TRANSLATE_TEMP, String(num));
                    }}
                    valueLabelDisplay="auto"
                    sx={{ flexGrow: 1 }}
                  />
                  <Typography variant="caption" sx={{ fontSize: 9, color: "text.secondary" }}>
                    More Creative
                  </Typography>
                </Box>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  TRANSLATE LANGUAGES
                </Typography>
                <Typography variant="caption" sx={{ fontSize: 10, color: "text.secondary", display: "block", mb: 1 }}>
                  Languages shown in the Translate context menu
                </Typography>
                <Select
                  multiple
                  fullWidth
                  size="small"
                  value={promptTranslateLangs}
                  onChange={(e) => {
                    const val = e.target.value;
                    const next = typeof val === "string" ? val.split(",") : val;
                    setPromptTranslateLangs(next);
                    localStorage.setItem(STORAGE_KEYS.PROMPT_TRANSLATE_LANGUAGES, JSON.stringify(next));
                  }}
                  renderValue={(selected) => (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.3 }}>
                      {(selected as string[]).map((v) => (
                        <Chip key={v} label={v} size="small" sx={{ borderRadius: "4px", fontSize: 10, height: 20 }} />
                      ))}
                    </Box>
                  )}
                >
                  {[
                    "Arabic",
                    "Chinese",
                    "Dutch",
                    "English",
                    "French",
                    "German",
                    "Greek",
                    "Hebrew",
                    "Hindi",
                    "Italian",
                    "Japanese",
                    "Korean",
                    "Norwegian",
                    "Polish",
                    "Portuguese",
                    "Russian",
                    "Spanish",
                    "Swedish",
                    "Tamil",
                    "Telugu",
                    "Thai",
                    "Turkish",
                    "Ukrainian",
                    "Vietnamese",
                  ].map((lang) => (
                    <MenuItem key={lang} value={lang} sx={{ fontSize: 12 }}>
                      {lang}
                    </MenuItem>
                  ))}
                </Select>
              </Box>
              <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "8px", p: 1.5, mb: 1.5 }}>
                <Button
                  variant="outlined"
                  fullWidth
                  size="small"
                  onClick={() => setCustomInstructionsOpen(true)}
                  sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
                >
                  Custom Instructions
                </Button>
              </Box>
              <Box
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: "8px",
                  p: 1.5,
                  mt: 1.5,
                  bgcolor: "action.hover",
                  maxHeight: 200,
                  overflow: "auto",
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    fontSize: 10,
                    color: "text.secondary",
                    letterSpacing: 0.5,
                    mb: 1,
                    display: "block",
                  }}
                >
                  FOUNTAIN RULES (AUTOMATICALLY ENFORCED)
                </Typography>
                <Typography
                  sx={{
                    m: 0,
                    fontSize: 11,
                    color: "text.secondary",
                    lineHeight: 1.5,
                    whiteSpace: "pre-wrap",
                    fontFamily: "monospace",
                  }}
                >
                  {FOUNTAIN_SYNTAX_RULES}
                </Typography>
              </Box>

              {/* Custom Instructions Dialog */}
              <Dialog
                open={customInstructionsOpen}
                onClose={() => setCustomInstructionsOpen(false)}
                fullWidth
                maxWidth="sm"
                disableScrollLock
                sx={{ "& .MuiDialog-paper": { borderRadius: "12px" } }}
              >
                <DialogTitle sx={{ m: 0, p: 0 }}>
                  <TitleBar title="Custom Instructions" isModal onClose={() => setCustomInstructionsOpen(false)} />
                </DialogTitle>
                <DialogContent dividers sx={{ px: 2, py: 1.5, overflow: "auto" }}>
                  <Box sx={{ mb: 1.5 }}>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", display: "block", mb: 0.5 }}
                    >
                      GENERAL INSTRUCTIONS (PROMPT PANE)
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      minRows={2}
                      maxRows={4}
                      value={promptSystemPrompt}
                      onChange={(e) => {
                        const v = e.target.value;
                        setPromptSystemPrompt(v);
                        localStorage.setItem(STORAGE_KEYS.PROMPT_SYSTEM_PROMPT, v);
                      }}
                      placeholder="Enter writing style, persona, or behavioral rules for the chat assistant..."
                      sx={{ "& textarea": { fontSize: 12 } }}
                    />
                  </Box>
                  <Box sx={{ mb: 1.5 }}>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", display: "block", mb: 0.5 }}
                    >
                      REPHRASE PRESETS
                    </Typography>
                    {promptRephrasePresets.map((preset, i) => (
                      <Box key={i} sx={{ mb: 1.5, p: 1, borderRadius: "8px", bgcolor: "action.hover" }}>
                        <Box sx={{ display: "flex", gap: 1, alignItems: "center", mb: 1 }}>
                          <TextField
                            size="small"
                            value={preset.name}
                            onChange={(e) => {
                              const next = [...promptRephrasePresets];
                              next[i] = { ...next[i], name: e.target.value };
                              setPromptRephrasePresets(next);
                              localStorage.setItem(STORAGE_KEYS.PROMPT_REPHRASE_PRESETS, JSON.stringify(next));
                            }}
                            placeholder="Preset name"
                            sx={{ flex: 1, "& input": { fontSize: 12, fontWeight: 600 } }}
                          />
                          <IconButton
                            size="small"
                            onClick={() => {
                              const next = promptRephrasePresets.filter((_, idx) => idx !== i);
                              setPromptRephrasePresets(next);
                              localStorage.setItem(STORAGE_KEYS.PROMPT_REPHRASE_PRESETS, JSON.stringify(next));
                            }}
                            disabled={preset.name === "Standard"}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Box>
                        <TextField
                          fullWidth
                          size="small"
                          multiline
                          minRows={1}
                          maxRows={3}
                          value={preset.prompt}
                          onChange={(e) => {
                            const next = [...promptRephrasePresets];
                            next[i] = { ...next[i], prompt: e.target.value };
                            setPromptRephrasePresets(next);
                            localStorage.setItem(STORAGE_KEYS.PROMPT_REPHRASE_PRESETS, JSON.stringify(next));
                          }}
                          placeholder="Enter instructions on how the AI should rewrite your text..."
                          sx={{ "& textarea": { fontSize: 12 } }}
                        />
                      </Box>
                    ))}
                    <Button
                      size="small"
                      startIcon={<AddIcon />}
                      onClick={() => {
                        const next = [...promptRephrasePresets, { name: "New Preset", prompt: "" }];
                        setPromptRephrasePresets(next);
                        localStorage.setItem(STORAGE_KEYS.PROMPT_REPHRASE_PRESETS, JSON.stringify(next));
                      }}
                      sx={{ fontSize: 11, borderRadius: "6px" }}
                    >
                      Add Preset
                    </Button>
                  </Box>
                  <Box>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", display: "block", mb: 0.5 }}
                    >
                      TRANSLATE INSTRUCTIONS
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ fontSize: 10, color: "text.secondary", display: "block", mb: 1, fontStyle: "italic" }}
                    >
                      (Note: This configures in-editor selection translations. "Translate Whole Document" uses its own
                      dynamic prompts configured in its dedicated window.)
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      multiline
                      minRows={2}
                      maxRows={4}
                      value={promptTranslatePrompt}
                      onChange={(e) => {
                        const v = e.target.value;
                        setPromptTranslatePrompt(v);
                        localStorage.setItem(STORAGE_KEYS.PROMPT_TRANSLATE_PROMPT, v);
                      }}
                      placeholder="Enter translation instructions..."
                      sx={{ "& textarea": { fontSize: 12 } }}
                    />
                  </Box>
                </DialogContent>
                <DialogActions sx={{ px: 2, py: 1 }}>
                  <Button
                    onClick={() => setCustomInstructionsOpen(false)}
                    size="small"
                    sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
                  >
                    Done
                  </Button>
                </DialogActions>
              </Dialog>

              {/* Nested Configure Providers Dialog */}
              <Dialog
                open={showModelsPanel}
                onClose={() => setShowModelsPanel(false)}
                fullWidth
                maxWidth="sm"
                disableScrollLock
                sx={{ "& .MuiDialog-paper": { borderRadius: "12px" } }}
              >
                <DialogTitle sx={{ m: 0, p: 0 }}>
                  <TitleBar title="Configure Providers" isModal onClose={() => setShowModelsPanel(false)} />
                </DialogTitle>
                <DialogContent dividers sx={{ px: 2, py: 1.5, overflow: "auto" }}>
                  {promptProvider === "none" && (
                    <Typography
                      variant="body2"
                      sx={{ fontSize: 12, color: "text.secondary", py: 2, textAlign: "center" }}
                    >
                      Select a provider from the UrAI tab to configure it.
                    </Typography>
                  )}

                  {promptProvider === "ollama" && (
                    <Box>
                      <Box sx={{ mb: 1.5 }}>
                        <Typography
                          variant="caption"
                          sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", display: "block", mb: 0.5 }}
                        >
                          OLLAMA URL
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ fontSize: 9, color: "text.secondary", display: "block", mb: 0.5 }}
                        >
                          The base URL of your Ollama server
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          value={ollamaUrl}
                          onChange={(e) => {
                            const v = e.target.value;
                            setOllamaUrl(v);
                            localStorage.setItem(STORAGE_KEYS.PROMPT_OLLAMA_URL, v);
                          }}
                          placeholder="http://localhost:11434"
                          sx={{ "& input": { fontSize: 12 }, mb: 0.5 }}
                        />
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              bgcolor: providerStatus ? "success.main" : "error.main",
                              flexShrink: 0,
                            }}
                          />
                          <Typography
                            variant="caption"
                            sx={{ fontSize: 10, color: providerStatus ? "success.main" : "error.main" }}
                          >
                            {providerStatus ? "Running" : "Not detected"}
                          </Typography>
                        </Box>
                      </Box>
                      <Box>
                        <Typography
                          variant="caption"
                          sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", display: "block", mb: 0.5 }}
                        >
                          MODEL
                        </Typography>
                        <Box sx={{ display: "flex", gap: 0.5, alignItems: "flex-start" }}>
                          <Select
                            fullWidth
                            size="small"
                            value={promptModel}
                            onChange={(e) => {
                              const v = e.target.value as string;
                              setPromptModel(v);
                              localStorage.setItem(STORAGE_KEYS.PROMPT_MODEL, v);
                            }}
                            sx={{ "& .MuiSelect-select": { fontSize: 12, py: 1, minHeight: 0 } }}
                          >
                            {availableModels.length > 0 ? (
                              availableModels.map((m) => (
                                <MenuItem key={m} value={m} sx={{ fontSize: 12 }}>
                                  {m}
                                </MenuItem>
                              ))
                            ) : (
                              <MenuItem value={promptModel} sx={{ fontSize: 12 }}>
                                {promptModel || "Loading models..."}
                              </MenuItem>
                            )}
                            {availableModels.length > 0 && !availableModels.includes(promptModel) && promptModel && (
                              <MenuItem value={promptModel} sx={{ fontSize: 12 }}>
                                {promptModel}
                              </MenuItem>
                            )}
                          </Select>
                          <IconButton
                            size="small"
                            onClick={() => {
                              setModelsLoading(true);
                              fetchModels("ollama").then((models) => {
                                setAvailableModels(models);
                                setModelsLoading(false);
                              });
                            }}
                            sx={{ mt: 0.3 }}
                          >
                            <RestartAltIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Box>
                        {modelsLoading && <CircularProgress size={14} sx={{ mt: 0.5 }} />}
                        {!modelsLoading && availableModels.length > 0 && (
                          <Typography
                            variant="caption"
                            sx={{ fontSize: 9, color: "success.main", display: "block", mt: 0.5 }}
                          >
                            {availableModels.length} model(s) available
                          </Typography>
                        )}
                      </Box>
                    </Box>
                  )}

                  {promptProvider === "openai-compatible" && (
                    <Box>
                      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
                        <Typography
                          variant="caption"
                          sx={{ fontWeight: 700, fontSize: 11, color: "text.primary", letterSpacing: 0.5 }}
                        >
                          API CONFIGURATIONS
                        </Typography>
                        <Typography variant="caption" sx={{ fontSize: 10, color: "text.secondary" }}>
                          Click a card to set as active
                        </Typography>
                      </Box>
                      {apiList.length === 0 ? (
                        <Typography
                          variant="body2"
                          sx={{ fontSize: 12, color: "text.secondary", py: 3, textAlign: "center" }}
                        >
                          No APIs configured. Click "Add API" to get started.
                        </Typography>
                      ) : (
                        apiList.map((entry) => {
                          const isActive = selectedApiId === entry.id;
                          const isEditing = editingApiId === entry.id;
                          return (
                            <Box
                              key={entry.id}
                              onClick={() => !isEditing && selectApi(entry.id)}
                              sx={{
                                border: "1.5px solid",
                                borderColor: isActive ? "primary.main" : "divider",
                                borderRadius: "8px",
                                p: 1.5,
                                mb: 1.5,
                                bgcolor: isActive ? (t) => alpha(t.palette.primary.main, 0.08) : "background.paper",
                                transition: "var(--motion-interactive)",
                                cursor: isEditing ? "default" : "pointer",
                                "&:hover": isEditing
                                  ? {}
                                  : {
                                      borderColor: isActive ? "primary.main" : "text.secondary",
                                      bgcolor: (t) => alpha(t.palette.action.hover, 0.06),
                                    },
                              }}
                            >
                              <Box
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  mb: isEditing ? 1.25 : 0.75,
                                }}
                              >
                                <Box
                                  sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, flex: 1, mr: 1 }}
                                >
                                  {isActive && (
                                    <Chip
                                      label="Active"
                                      size="small"
                                      color="primary"
                                      sx={{
                                        height: 18,
                                        fontSize: 9,
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        letterSpacing: 0.5,
                                        borderRadius: "4px",
                                        flexShrink: 0,
                                      }}
                                    />
                                  )}
                                  {isEditing ? (
                                    <TextField
                                      size="small"
                                      autoFocus
                                      value={entry.name}
                                      onChange={(e) => updateApi(entry.id, "name", e.target.value)}
                                      onClick={(e) => e.stopPropagation()}
                                      placeholder="API Profile Name"
                                      sx={{
                                        flex: 1,
                                        maxWidth: 220,
                                        "& input": { fontSize: 12, fontWeight: 700, py: 0.4, color: "text.primary" },
                                      }}
                                    />
                                  ) : (
                                    <Typography
                                      variant="subtitle2"
                                      sx={{
                                        fontSize: 13,
                                        fontWeight: 700,
                                        color: isActive ? "primary.main" : "text.primary",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {entry.name || "Untitled API"}
                                    </Typography>
                                  )}
                                </Box>
                                <Box
                                  sx={{ display: "flex", gap: 0.25, flexShrink: 0 }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {isEditing ? (
                                    <IconButton
                                      size="small"
                                      title="Save"
                                      onClick={() => setEditingApiId(null)}
                                      sx={{
                                        p: 0.4,
                                        color: "primary.main",
                                        bgcolor: (t) => alpha(t.palette.primary.main, 0.12),
                                      }}
                                    >
                                      <CheckIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                  ) : (
                                    <IconButton
                                      size="small"
                                      title="Edit"
                                      onClick={() => setEditingApiId(entry.id)}
                                      sx={{ p: 0.4, color: "text.secondary", "&:hover": { color: "text.primary" } }}
                                    >
                                      <EditIcon sx={{ fontSize: 15 }} />
                                    </IconButton>
                                  )}
                                  <IconButton
                                    size="small"
                                    title="Duplicate"
                                    onClick={(e) => duplicateApi(entry.id, e)}
                                    sx={{ p: 0.4, color: "text.secondary", "&:hover": { color: "text.primary" } }}
                                  >
                                    <ContentCopyIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                  <IconButton
                                    size="small"
                                    title="Delete"
                                    onClick={(e) => removeApi(entry.id, e)}
                                    sx={{
                                      p: 0.4,
                                      color: "error.main",
                                      "&:hover": { bgcolor: (t) => alpha(t.palette.error.main, 0.1) },
                                    }}
                                  >
                                    <DeleteIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                </Box>
                              </Box>

                              {isEditing ? (
                                <Box
                                  sx={{ display: "flex", flexDirection: "column", gap: 1 }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <TextField
                                    fullWidth
                                    size="small"
                                    label="Endpoint URL"
                                    value={entry.endpoint}
                                    onChange={(e) => updateApi(entry.id, "endpoint", e.target.value)}
                                    placeholder="https://api.openai.com/v1/chat/completions"
                                    sx={{ "& input": { fontSize: 12, color: "text.primary" } }}
                                  />
                                  <TextField
                                    fullWidth
                                    size="small"
                                    label="API Key"
                                    type="password"
                                    value={entry.apiKey}
                                    onChange={(e) => updateApi(entry.id, "apiKey", e.target.value)}
                                    placeholder="sk-..."
                                    sx={{ "& input": { fontSize: 12, color: "text.primary" } }}
                                  />
                                  <TextField
                                    fullWidth
                                    size="small"
                                    label="Model"
                                    value={entry.model}
                                    onChange={(e) => updateApi(entry.id, "model", e.target.value)}
                                    placeholder="e.g. gpt-4o-mini, openrouter/free"
                                    sx={{ "& input": { fontSize: 12, color: "text.primary" } }}
                                  />
                                </Box>
                              ) : (
                                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.3, pl: 0.2 }}>
                                  <Typography
                                    variant="body2"
                                    sx={{
                                      fontSize: 11,
                                      color: "text.secondary",
                                      wordBreak: "break-all",
                                      fontFamily: "monospace",
                                    }}
                                  >
                                    {entry.endpoint || "(no endpoint set)"}
                                  </Typography>
                                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                    <Typography
                                      variant="caption"
                                      sx={{
                                        fontSize: 11,
                                        fontWeight: 600,
                                        color: "text.primary",
                                        bgcolor: (t) => alpha(t.palette.text.primary, 0.06),
                                        px: 0.8,
                                        py: 0.15,
                                        borderRadius: "4px",
                                        display: "inline-block",
                                      }}
                                    >
                                      {entry.model || "(no model set)"}
                                    </Typography>
                                    {entry.apiKey && (
                                      <Typography variant="caption" sx={{ fontSize: 10, color: "text.secondary" }}>
                                        Key: ••••••••
                                      </Typography>
                                    )}
                                  </Box>
                                </Box>
                              )}
                            </Box>
                          );
                        })
                      )}
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={addApi}
                        sx={{ fontSize: 11, fontWeight: 600, borderRadius: "6px", mt: 1, textTransform: "none" }}
                      >
                        Add API
                      </Button>
                    </Box>
                  )}
                </DialogContent>
              </Dialog>
            </Box>
          )}
        </Box>
      </Box>
      {/* Download Language Dialog */}
      <Dialog
        open={downloadDialogOpen}
        onClose={() => setDownloadDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        sx={{ "& .MuiDialog-paper": { borderRadius: "12px" } }}
      >
        <DialogTitle sx={{ m: 0, p: 0 }}>
          <TitleBar title="Download Dictionaries" isModal onClose={() => setDownloadDialogOpen(false)} />
        </DialogTitle>
        <DialogContent dividers sx={{ px: 2, py: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Search languages..."
            value={downloadSearch}
            onChange={(e) => setDownloadSearch(e.target.value)}
            sx={{ mb: 1.5, "& input": { fontSize: 12 } }}
          />
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75, maxHeight: 360, overflowY: "auto" }}>
            {availableLanguages
              .filter((lang) => {
                if (!downloadSearch.trim()) return true;
                const q = downloadSearch.toLowerCase();
                return (
                  lang.name.toLowerCase().includes(q) ||
                  lang.native_name.toLowerCase().includes(q) ||
                  lang.code.toLowerCase().includes(q)
                );
              })
              .map((lang) => {
                const isInstalled = installedLanguages.some((i) => i.code === lang.code);
                const isDownloading = downloadingCode === lang.code;

                return (
                  <Box
                    key={lang.code}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      p: 1,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: "6px",
                    }}
                  >
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 12 }}>
                        {lang.name}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary", fontSize: 10 }}>
                        {lang.native_name} • {lang.size_approx}
                      </Typography>
                    </Box>
                    <Box>
                      {isInstalled ? (
                        <Chip label="Installed" size="small" color="success" sx={{ fontSize: 10, height: 22 }} />
                      ) : (
                        <Button
                          size="small"
                          variant="contained"
                          disabled={isDownloading}
                          onClick={() => handleDownloadLanguage(lang.code)}
                          sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px", py: 0.3 }}
                        >
                          {isDownloading ? <CircularProgress size={14} sx={{ color: "inherit" }} /> : "Download"}
                        </Button>
                      )}
                    </Box>
                  </Box>
                );
              })}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1 }}>
          <Button
            onClick={() => setDownloadDialogOpen(false)}
            size="small"
            sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
          >
            Done
          </Button>
        </DialogActions>
      </Dialog>

      {/* Clear Custom Dictionary Dialog */}
      <Dialog
        open={clearWordsDialogOpen}
        onClose={() => setClearWordsDialogOpen(false)}
        maxWidth="xs"
        sx={{ "& .MuiDialog-paper": { borderRadius: "12px" } }}
      >
        <DialogTitle sx={{ fontSize: 14, fontWeight: 600 }}>Clear Custom Dictionary</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: 12 }}>
            Are you sure you want to remove all {customWordsCount} custom word(s) from your personal dictionary? This
            cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5 }}>
          <Button
            onClick={() => setClearWordsDialogOpen(false)}
            size="small"
            sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleClearCustomWords}
            variant="contained"
            color="error"
            size="small"
            sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
          >
            Clear All
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        maxWidth="xs"
        sx={{ "& .MuiDialog-paper": { borderRadius: "12px" } }}
      >
        <DialogTitle sx={{ fontSize: 14, fontWeight: 600 }}>Reset Settings</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: 12 }}>
            This will reset all settings to their default values. This action cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5 }}>
          <Button
            onClick={() => setResetDialogOpen(false)}
            size="small"
            sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleResetSettings}
            variant="contained"
            color="error"
            size="small"
            sx={{ fontSize: "11px", textTransform: "none", borderRadius: "6px" }}
          >
            Reset
          </Button>
        </DialogActions>
      </Dialog>
    </MuiThemeProvider>
  );
};

interface SettingsInitData {
  themeId: string;
  fontFamily: string;
  paperSize: string;
  typewriterMode: boolean;
  zoomLevel: number;
  appScale: number;
  autocompleteEnabled: boolean;
  smartQuotesEnabled: boolean;
  matchParenthesesEnabled: boolean;
  spellcheckEnabled?: boolean;
  spellcheckLanguage?: string;
  autoSaveEnabled: boolean;
  autoSaveInterval: number;
  hideSyntaxEnabled: boolean;
  hideTagsEnabled: boolean;
  lineFocusEnabled: boolean;
  lineNumbersEnabled: boolean;
  autoContdEnabled?: boolean;
  snapshotsEnabled: boolean;
  snapshotLocation: "project" | "app_data" | "custom";
  snapshotCustomPath: string;
  snapshotAutoEnabled: boolean;
  snapshotAutoIntervalMinutes: number;
  snapshotOnSave: boolean;
  snapshotMaxRetention: number;
  fountainColorsEnabled: boolean;
  showTimeline?: boolean;
  iconStyle?: string;
  activeFilePath?: string;
}

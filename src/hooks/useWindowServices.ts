import { useEffect, useRef } from "react";
import { useCustomModal } from "../context/CustomModalContext";
import { logger } from "../utils/logger";
import { STORAGE_KEYS } from "../constants";
import { clearResetSettings, DEFAULTS } from "../constants/defaults";
import { setPrefs } from "../theme/AppPrefsEngine";

export function useWindowServices(activeFileId = "") {
  const { confirm } = useCustomModal();
  const verificationStarted = useRef(false);
  const activeFileIdRef = useRef(activeFileId);
  useEffect(() => { activeFileIdRef.current = activeFileId; }, [activeFileId]);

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
    if (isTauri && !verificationStarted.current) {
      verificationStarted.current = true;
      void verifyLicense();
    }
  }, [confirm]);

  useEffect(() => {
    clearResetSettings();
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    let disposed = false;
    const stops: (() => void)[] = [];
    const register = (stop: () => void) => {
      if (disposed) stop();
      else stops.push(stop);
    };
    async function setup() {
      const { listen, emit } = await import("@tauri-apps/api/event");
      register(await listen("modal:settings:ready", () => {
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
      }));

      register(await listen<{ key: string; value: string | boolean | number }>("modal:settings:update", (event) => {
        const { key, value } = event.payload;
        localStorage.setItem(key, String(value));
        window.dispatchEvent(new CustomEvent("settings-changed", { detail: { key, value } }));
        setPrefs({ [key]: String(value) });
      }));

    }
    void setup().catch(error => logger.error("app", "Settings listener setup failed", error));
    return () => {
      disposed = true;
      stops.forEach(stop => stop());
    };
  }, []);
}

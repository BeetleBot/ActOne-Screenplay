import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useFile } from "./FileContext";
import { STORAGE_KEYS } from "../constants";
import { DEFAULTS } from "../constants/defaults";
import { logger } from "../utils/logger";

export interface SnapshotInfo {
  id: string;
  filename: string;
  snapshot_path: string;
  created_at: string;
  snapshot_type: string;
  comment: string;
  file_size: number;
  custom_tag: string;
}

export interface SnapshotSettings {
  enabled: boolean;
  location: "project" | "app_data" | "custom";
  custom_path: string;
  auto_enabled: boolean;
  auto_interval_minutes: number;
  on_save: boolean;
  max_retention: number;
}

function loadSettings(): SnapshotSettings {
  return {
    enabled: (() => {
      const v = localStorage.getItem(STORAGE_KEYS.SNAPSHOTS_ENABLED);
      return v !== null ? v === "true" : Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOTS_ENABLED]);
    })(),
    location: (localStorage.getItem(STORAGE_KEYS.SNAPSHOT_LOCATION) as SnapshotSettings["location"]) || String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_LOCATION]),
    custom_path: localStorage.getItem(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH) || String(DEFAULTS[STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH]),
    auto_enabled: (() => {
      const v = localStorage.getItem(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED);
      return v !== null ? v === "true" : Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED]);
    })(),
    auto_interval_minutes: (() => {
      const v = localStorage.getItem(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL);
      return v !== null ? parseInt(v, 10) : Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL]);
    })(),
    on_save: (() => {
      const v = localStorage.getItem(STORAGE_KEYS.SNAPSHOT_ON_SAVE);
      return v !== null ? v === "true" : Boolean(DEFAULTS[STORAGE_KEYS.SNAPSHOT_ON_SAVE]);
    })(),
    max_retention: (() => {
      const v = localStorage.getItem(STORAGE_KEYS.SNAPSHOT_MAX_RETENTION);
      return v !== null ? parseInt(v, 10) : Number(DEFAULTS[STORAGE_KEYS.SNAPSHOT_MAX_RETENTION]);
    })(),
  };
}

function saveSettings(settings: SnapshotSettings) {
  localStorage.setItem(STORAGE_KEYS.SNAPSHOTS_ENABLED, String(settings.enabled));
  localStorage.setItem(STORAGE_KEYS.SNAPSHOT_LOCATION, settings.location);
  localStorage.setItem(STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH, settings.custom_path);
  localStorage.setItem(STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED, String(settings.auto_enabled));
  localStorage.setItem(STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL, String(settings.auto_interval_minutes));
  localStorage.setItem(STORAGE_KEYS.SNAPSHOT_ON_SAVE, String(settings.on_save));
  localStorage.setItem(STORAGE_KEYS.SNAPSHOT_MAX_RETENTION, String(settings.max_retention));

  const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (isTauri) {
    invoke("set_app_prefs", {
      prefs: {
        [STORAGE_KEYS.SNAPSHOTS_ENABLED]: String(settings.enabled),
        [STORAGE_KEYS.SNAPSHOT_LOCATION]: settings.location,
        [STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH]: settings.custom_path,
        [STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED]: String(settings.auto_enabled),
        [STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL]: String(settings.auto_interval_minutes),
        [STORAGE_KEYS.SNAPSHOT_ON_SAVE]: String(settings.on_save),
        [STORAGE_KEYS.SNAPSHOT_MAX_RETENTION]: String(settings.max_retention),
      },
    }).catch((e) => logger.warn("snapshots", "Failed to sync settings", e));
  }
}

export interface SnapshotContextProps {
  snapshots: SnapshotInfo[];
  isPanelOpen: boolean;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settings: SnapshotSettings;
  updateSettings: (partial: Partial<SnapshotSettings>) => void;
  creationError: string | null;
  createSnapshot: (comment?: string, type?: "manual" | "auto" | "on_save", customTag?: string) => Promise<boolean>;
  refreshSnapshots: () => Promise<void>;
  deleteSnapshot: (info: SnapshotInfo) => Promise<void>;
  openSnapshotAsFile: (info: SnapshotInfo) => Promise<void>;
}

const SnapshotContext = createContext<SnapshotContextProps | undefined>(undefined);

export const useSnapshots = () => {
  const context = useContext(SnapshotContext);
  if (!context) throw new Error("useSnapshots must be used within a SnapshotProvider");
  return context;
};

export const SnapshotProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { filePath, saveStatus, openSnapshotAsNewProject, getSnapshotPayload } = useFile();
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [creationError, setCreationError] = useState<string | null>(null);
  const currentPath = useRef(filePath);
  currentPath.current = filePath;
  const [isPanelOpen, setPanelOpen] = useState(false);
  const panelOpenRef = useRef(isPanelOpen);
  panelOpenRef.current = isPanelOpen;
  const [settings, setSettings] = useState<SnapshotSettings>(loadSettings);
  useEffect(() => { setCreationError(null); }, [filePath, settings.enabled]);
  const prevSaveStatusRef = useRef<"idle" | "saving" | "saved">("idle");

  const refreshSnapshots = useCallback(async () => {
    if (!isPanelOpen || !settings.enabled || !filePath || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      setSnapshots([]);
      return;
    }
    try {
      const list = await invoke<SnapshotInfo[]>("get_snapshots", { filePath });
      if (panelOpenRef.current && currentPath.current === filePath) setSnapshots(list.reverse());
    } catch (e) {
      logger.warn("snapshots", "Failed to load snapshots", e);
    }
  }, [settings.enabled, filePath, isPanelOpen]);

  useEffect(() => {
    refreshSnapshots();
  }, [filePath, refreshSnapshots]);

  useEffect(() => {
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent<{ key: string; value: string | boolean | number }>;
      const { key, value } = customEvent.detail;
      setSettings((prev) => {
        let updated = false;
        const next = { ...prev };
        if (key === STORAGE_KEYS.SNAPSHOTS_ENABLED) {
          next.enabled = value === "true" || value === true;
          updated = true;
        } else if (key === STORAGE_KEYS.SNAPSHOT_LOCATION) {
          next.location = value as SnapshotSettings["location"];
          updated = true;
        } else if (key === STORAGE_KEYS.SNAPSHOT_CUSTOM_PATH) {
          next.custom_path = value as string;
          updated = true;
        } else if (key === STORAGE_KEYS.SNAPSHOT_AUTO_ENABLED) {
          next.auto_enabled = value === "true" || value === true;
          updated = true;
        } else if (key === STORAGE_KEYS.SNAPSHOT_AUTO_INTERVAL) {
          next.auto_interval_minutes = typeof value === "number" ? value : parseInt(value as string, 10) || 15;
          updated = true;
        } else if (key === STORAGE_KEYS.SNAPSHOT_ON_SAVE) {
          next.on_save = value === "true" || value === true;
          updated = true;
        } else if (key === STORAGE_KEYS.SNAPSHOT_MAX_RETENTION) {
          next.max_retention = typeof value === "number" ? value : parseInt(value as string, 10) || 20;
          updated = true;
        }
        if (updated) {
          saveSettings(next);
          return next;
        }
        return prev;
      });
    };
    window.addEventListener("settings-changed", handler as EventListener);
    return () => window.removeEventListener("settings-changed", handler as EventListener);
  }, []);

  const createSnapshot = useCallback(async (comment?: string, type?: "manual" | "auto" | "on_save", customTag?: string) => {
    if (!filePath || !settings.enabled || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return false;

    // Optimistic update: instantly add temporary item to list
    const tempId = `temp-${Date.now()}`;
    const tempItem: SnapshotInfo = {
      id: tempId,
      filename: "",
      snapshot_path: "",
      created_at: new Date().toISOString(),
      snapshot_type: type || "manual",
      comment: comment || "",
      file_size: 0,
      custom_tag: customTag || "",
    };
    if (isPanelOpen) setSnapshots((prev) => [tempItem, ...prev]);

    try {
      const payload = await getSnapshotPayload();
      if (currentPath.current !== filePath) return false;
      await invoke("create_snapshot", {
        filePath,
        comment: comment || null,
        snapshotType: type || "manual",
        customTag: customTag || null,
        content: payload?.content ?? null,
        bytes: payload?.bytes ?? null,
        project: payload?.project ?? null,
      });
      if (currentPath.current === filePath) {
        setCreationError(null);
        await refreshSnapshots();
      }
      return true;
    } catch (e) {
      const reason = /snapshots are disabled/i.test(String(e)) ? "Snapshots are disabled in Settings."
        : /permission denied|access is denied|read-only|os error (5|13|30)\b/i.test(String(e)) ? "Check write access to the project folder."
        : /no space|disk full|os error (28|112)\b/i.test(String(e)) ? "Free up disk space and try again."
        : "Check the project folder and available disk space.";
      logger.warn("snapshots", `Failed to create ${type || "manual"} snapshot. ${reason}`, e);
      if (currentPath.current === filePath) {
        setCreationError(`Could not save a snapshot. ${reason}`);
        setSnapshots(prev => prev.filter(item => item.id !== tempId));
        await refreshSnapshots();
      }
      return false;
    }
  }, [filePath, settings.enabled, getSnapshotPayload, refreshSnapshots, isPanelOpen]);

  // On-save trigger: watch saveStatus transition "saving" -> "saved"
  useEffect(() => {
    if (prevSaveStatusRef.current === "saving" && saveStatus === "saved" && settings.enabled && settings.on_save && filePath) {
      void createSnapshot(undefined, "on_save");
    }
    prevSaveStatusRef.current = saveStatus;
  }, [saveStatus, settings.enabled, settings.on_save, filePath, createSnapshot]);

  const deleteSnapshot = useCallback(async (info: SnapshotInfo) => {
    if (!filePath || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;

    // Optimistic update: instantly remove item from list
    setSnapshots((prev) => prev.filter((s) => s.id !== info.id));

    try {
      await invoke("delete_snapshot", { filePath, snapshotId: info.id });
      await refreshSnapshots();
    } catch (e) {
      logger.warn("snapshots", "Failed to delete snapshot", e);
      await refreshSnapshots(); // Revert to backend state on error
    }
  }, [filePath, refreshSnapshots]);

  const openSnapshotAsFile = useCallback(async (info: SnapshotInfo) => {
    try {
      await openSnapshotAsNewProject(info.snapshot_path);
    } catch (e) {
      logger.warn("snapshots", "Failed to open snapshot as file", e);
    }
  }, [openSnapshotAsNewProject]);

  // Editing changes the payload callback. Keep the interval running while the
  // writer types and always read the latest live content at the deadline.
  const createRef = useRef(createSnapshot);
  createRef.current = createSnapshot;
  useEffect(() => {
    if (!filePath || !settings.enabled || !settings.auto_enabled || !(settings.auto_interval_minutes > 0)) return;
    const timer = setInterval(() => {
      void createRef.current(undefined, "auto");
    }, settings.auto_interval_minutes * 60_000);
    return () => clearInterval(timer);
  }, [filePath, settings.enabled, settings.auto_enabled, settings.auto_interval_minutes]);

  const updateSettings = useCallback((partial: Partial<SnapshotSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      return next;
    });
  }, []);

  return (
    <SnapshotContext.Provider
      value={{
        snapshots,
        isPanelOpen,
        setPanelOpen,
        settings,
        updateSettings,
        creationError,
        createSnapshot,
        refreshSnapshots,
        deleteSnapshot,
        openSnapshotAsFile,
      }}
    >
      {children}
    </SnapshotContext.Provider>
  );
};

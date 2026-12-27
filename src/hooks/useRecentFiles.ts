import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { STORAGE_KEYS, MAX_RECENT_FILES } from "../constants";
import { readProjectDetails, readProjectThumbnail } from "../utils/projectThumbnail";
import { logger } from "../utils/logger";

export interface RecentFile {
  path: string;
  name: string;
  lastOpened: number;
  /** URL of a cached project thumbnail, when available. */
  thumbnailSrc?: string;
  genre?: string;
  logline?: string;
}

export function useRecentFiles() {
  const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  const [recentFiles, setRecentFiles] = useState<RecentFile[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.RECENT_FILES);
    return saved ? JSON.parse(saved) : [];
  });

  const addToRecent = (path: string, settings?: Record<string, unknown>) => {
    setRecentFiles(prev => {
      const name = path.split(/[/\\]/).pop() || "Untitled";
      const filtered = prev.filter(f => f.path !== path);
      const thumbnailSrc = settings && "projectThumbnail" in settings ? readProjectThumbnail(settings) : prev.find(f => f.path === path)?.thumbnailSrc;
      const previous = prev.find(f => f.path === path);
      const details = settings && readProjectDetails(settings);
      const genre = details ? details.projectGenre : previous?.genre;
      const logline = details ? details.projectLogline : previous?.logline;
      const updated = [{ path, name, lastOpened: Date.now(), thumbnailSrc, genre, logline }, ...filtered].slice(0, MAX_RECENT_FILES);
      localStorage.setItem(STORAGE_KEYS.RECENT_FILES, JSON.stringify(updated));
      return updated;
    });
  };

  const removeFromRecent = (path: string) => {
    setRecentFiles(prev => {
      const updated = prev.filter(f => f.path !== path);
      localStorage.setItem(STORAGE_KEYS.RECENT_FILES, JSON.stringify(updated));
      return updated;
    });
  };

  // Keep recent names available while checking slow or disconnected drives.
  useEffect(() => {
    if (!isTauri || !recentFiles.length) return;
    let disposed = false;
    const paths = recentFiles.map(file => file.path);
    const timer = setTimeout(() => {
      void invoke<string[]>("missing_recent_files", { paths }).then(missing => {
        if (disposed || !missing.length) return;
        const stale = new Set(recentFiles.filter(file => missing.includes(file.path)));
        setRecentFiles(current => {
          const updated = current.filter(file => !stale.has(file));
          if (updated.length !== current.length) {
            localStorage.setItem(STORAGE_KEYS.RECENT_FILES, JSON.stringify(updated));
          }
          return updated;
        });
      }).catch(error => logger.warn("file", "Recent file check failed", error));
    }, 500);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, []); // Validate only the records loaded at mount.

  return { recentFiles, addToRecent, removeFromRecent };
}

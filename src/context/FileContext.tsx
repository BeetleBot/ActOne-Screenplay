import { activationTimestamp, newerProject, newerProjectMessage } from "../utils/bundleMetadata";
import { BROWSER_SCREENPLAY_ACCEPT, getImportFileAccept, type ScriptImportFormat } from "../utils/importFormats";
import { getImportNotice } from "../utils/importNotice";
import { readProjectDetails, readProjectThumbnail, type ProjectDetails } from "../utils/projectThumbnail";
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { parseScreenplay, FountainDocument, LineType } from "../parser";
import { parseScreenplayAsync } from "../utils/asyncParser";


import { invoke } from "@tauri-apps/api/core";
import { useUI } from "./UIContext";
import { unpackActoneBundle, packActoneBundleAsync } from "../utils";
import { readProject, saveProject } from "../utils/fileCore";
import type { ScriptInfo } from "../utils";
import { parseScriptFileToFountain } from "../utils/text";
import { isNonScreenplay, isProseScript, isCanvasScript, isActonePath } from "../utils/scriptMode";
import { migrateSettingsKey, removeSettingsKey } from "../utils/perScriptSettings";
import { logger } from "../utils/logger";
import { setScriptReportContext } from "../utils/errorReport";
import { useCustomModal } from "./CustomModalContext";
import { STORAGE_KEYS, MAX_RECENT_FILES } from "../constants";
import { FileSubscriptions } from "./FileSubscriptions";
import { useDocumentPagination } from "../hooks/useDocumentPagination";
import { acknowledgeSavedFile } from "../utils/savedFile";
import { rememberActiveDocument, rememberedDocumentIndex } from "../utils/editorPosition";
import { sameFilePath } from "../utils/filePath";
import { flushPendingEditorEdits, rewriteOpenScreenplay } from "../editor/pendingEdits";
import { rewriteRecord } from "../editor/revisions/rewrites";


export type SettingsUpdater = (prev: Record<string, unknown>) => Record<string, unknown>;

export interface SnapshotPayload {
  content?: string;
  bytes?: number[];
  project?: { scripts: ScriptInfo[]; settings: Record<string, unknown> };
}

export interface DocumentTarget {
  fileId: string;
  scriptIndex: number;
  scriptFileName?: string;
  scriptId?: string;
  /** CodeMirror can publish mapped marks and text together in a single update. */
  revisionEdit?: { previousContent: string; revisions: ScriptInfo["revisions"] };
}

export interface ScreenplayFile {
  protectedSourcePath?: string;
  id: string;
  filePath: string | null;
  rawText: string;
  parsedDoc: FountainDocument;
  isSaving: boolean;
  isDirty: boolean;
  savedText: string;
  hasUnsavedDeletion?: boolean;
  scripts?: ScriptInfo[];
  activeScriptIndex?: number;
}

function projectScriptsForSave(file: ScreenplayFile): ScriptInfo[] {
  return (file.scripts ?? []).map((script, index) => {
    const content = index === (file.activeScriptIndex ?? 0) ? file.rawText : script.content;
    return { ...script, content, savedContent: content, savedRevisions: script.revisions };
  });
}

export interface RecentFile {
  path: string;
  name: string;
  lastOpened: number;
  /** URL of a cached project thumbnail, when available. */
  thumbnailSrc?: string;
  genre?: string;
  logline?: string;
}

export interface FileContextProps {
  files: ScreenplayFile[];
  activeFileId: string;
  filePath: string | null;
  isSaving: boolean;
  rawText: string;
  parsedDoc: FountainDocument;
  prepareDocument: () => void;
  isDocumentLoading: boolean;
  documentLoadError: string | null;
  setRawText: (text: string, target?: DocumentTarget) => void;
  openFile: () => Promise<void>;
  saveFile: () => Promise<void>;
  persistScriptRevisions: (fileId: string, scriptId: string, expectedContent: string, revisions: ScriptInfo["revisions"]) => Promise<boolean>;
  saveFileAs: (targetFileId?: string, suggestedName?: string) => Promise<string | null>;
  selectFile: (id: string) => void;
  newFile: (initialContent?: string) => void;
  importAsActoneProject: (initialContent: string, scriptName?: string, promptSaveImmediate?: boolean) => Promise<void>;
  closeFile: (id: string, force?: boolean) => Promise<void>;
  closeOthers: (id: string) => Promise<void>;
  closeAll: () => Promise<void>;
  recentFiles: RecentFile[];
  saveProjectDetails: (id: string, path: string, details: ProjectDetails) => Promise<void>;
  openFilePath: (path: string) => Promise<void>;
  removeFromRecent: (path: string) => void;
  updateSettings: (updater: SettingsUpdater) => void;
  updateFileScriptContent: (fileId: string, scriptIndex: number | undefined, text: string, expectedScriptName?: string) => void;
  scripts: ScriptInfo[];
  activeScriptIndex: number;
  activeScriptName: string;
  scriptFileName: string;
  isBundle: boolean;
  setActiveScript: (index: number) => void;
  addScript: (name?: string, forceType?: "fountain" | "markdown" | "canvas", initialContent?: string, revisions?: ScriptInfo["revisions"]) => Promise<string | null>;
  importScript: (type?: ScriptImportFormat) => Promise<string | null>;
  importScriptFromPath: (path: string) => Promise<string | null>;
  renameScript: (index: number, newName: string) => Promise<boolean>;
  duplicateScript: (index: number, name?: string, activateNew?: boolean) => Promise<string | null>;
  deleteScript: (index: number) => Promise<boolean>;
  moveScript: (fromIndex: number, toIndex: number) => Promise<void>;
  openSnapshotAsNewProject: (snapshotPath: string) => Promise<void>;
  saveStatus: "idle" | "saving" | "saved";
  importingScriptName: string | null;
  getSnapshotPayload: () => Promise<SnapshotPayload | null>;
}

const FileContext = createContext<FileContextProps | undefined>(undefined);

export const useFile = () => {
  const context = useContext(FileContext);
  if (!context) throw new Error("useFile must be used within a FileProvider");
  return context;
};

function saveFailure(reason: unknown) {
  const detail = reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "";
  return detail.trim() || "ActOne could not finish the save. Your edits are still open.";
}

const sanitizeFileName = (name: string): string => {
  const ctrl = new RegExp("[" + String.fromCharCode(0) + "-" + String.fromCharCode(31) + "]", "g");
  return name.replace(/[<>:"/\\|?*]/g, "").replace(ctrl, "").trim() || "Untitled";
};

const getUniqueName = (base: string, existing: ScriptInfo[]): string => {
  let name = base;
  let counter = 1;
  while (existing.some((s) => s.name === name)) {
    counter++;
    name = `${base} (${counter})`;
  }
  return name;
};

export const FileProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { paperSize, fontFamily, autoContdEnabled } = useUI();
  const { confirm, prompt } = useCustomModal();

  const showImportNotice = useCallback((path: string) => {
    const notice = getImportNotice(path.toLowerCase().split(".").pop() ?? null);
    if (notice) void confirm(notice);
  }, [confirm]);

  const generateUUID = () => "file-" + Math.random().toString(36).substring(2, 15);

  const defaultText = "";

  const [files, setFiles] = useState<ScreenplayFile[]>([]);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const saveStatusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerSaveStatusSaved = () => {
    setSaveStatus("saved");
    if (saveStatusTimeoutRef.current) clearTimeout(saveStatusTimeoutRef.current);
    saveStatusTimeoutRef.current = setTimeout(() => {
      setSaveStatus("idle");
    }, 2000);
  };

  const [activeFileId, setActiveFileIdState] = useState<string>("");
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


  const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

  const [rawText, setRawTextState] = useState<string>(defaultText);
  const [documentLoadError, setDocumentLoadError] = useState<string | null>(null);
  const [parsedDoc, setParsedDoc] = useState<FountainDocument>(() => {
    const doc = parseScreenplay(defaultText, paperSize);
    return doc;
  });
  const [filePath, setFilePath] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [scriptsState, setScriptsState] = useState<ScriptInfo[]>([]);
  const [activeScriptIndex, setActiveScriptIndexState] = useState<number>(0);
  const [importingScriptName, setImportingScriptName] = useState<string | null>(null);
  const parseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileUpdateSeqRef = useRef<Record<string, number>>({});
  const activeScriptIndexRef = useRef(activeScriptIndex);
  useEffect(() => {
    activeScriptIndexRef.current = activeScriptIndex;
  }, [activeScriptIndex]);

  const filesRef = useRef(files);
  const activeFileIdRef = useRef(activeFileId);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    activeFileIdRef.current = activeFileId;
  }, [activeFileId]);

  const isBundleDirty = useCallback((scripts: ScriptInfo[]): boolean => {
    return scripts.some(s => s.content !== s.savedContent || s.revisions !== s.savedRevisions);
  }, []);

  const activeFile = files.find(f => f.id === activeFileId);
  const isBundle = !!activeFile?.scripts;
  const pendingPreparationRef = useRef<(() => void) | null>(null);
  const prepareDocument = useCallback(() => {
    const work = pendingPreparationRef.current;
    pendingPreparationRef.current = null;
    work?.();
  }, []);
  const pendingLinesRef = useRef(new WeakSet<FountainDocument["lines"]>());

  useEffect(() => {
    const updateAll = () => {
      const parsedTexts = new Map<string, FountainDocument>();
      const parseOnce = (text: string) => {
        let doc = parsedTexts.get(text);
        if (!doc) { doc = parseScreenplay(text, paperSize); parsedTexts.set(text, doc); }
        return doc;
      };
      // Invalidate outstanding switch parses made with the previous paper size.
      for (const key of Object.keys(fileUpdateSeqRef.current)) fileUpdateSeqRef.current[key]++;
      setFiles(prev => prev.map(f => {
        const activeScr = f.scripts && f.activeScriptIndex !== undefined ? f.scripts[f.activeScriptIndex] : undefined;
        const isProse = isNonScreenplay(activeScr, f.filePath);
        const doc = isProse
          ? createProseDocument(f.rawText, f.parsedDoc.settings)
          : parseOnce(f.rawText);
        const mergedSettings = { ...(f.parsedDoc.settings || {}), ...(doc.settings || {}) };
        const pageBreaks = doc.pageBreaks;
        return { ...f, parsedDoc: { ...doc, settings: mergedSettings, pageBreaks: isProse ? undefined : pageBreaks } };
      }));
      setParsedDoc(prevDoc => {
        const currentActive = filesRef.current.find(f => f.id === activeFileIdRef.current);
        const activeScr = currentActive?.scripts && currentActive.activeScriptIndex !== undefined ? currentActive.scripts[currentActive.activeScriptIndex] : undefined;
        const isProse = isNonScreenplay(activeScr, currentActive?.filePath);
        const doc = isProse
          ? createProseDocument(rawText, prevDoc.settings)
          : parseOnce(rawText);
        const mergedSettings = { ...(prevDoc.settings || {}), ...(doc.settings || {}) };
        const pageBreaks = doc.pageBreaks;
        return { ...doc, settings: mergedSettings, pageBreaks: isProse ? undefined : pageBreaks };
      });
    };
    updateAll();
  }, [paperSize, isTauri]);

  useEffect(() => {
    const activeScr = activeFile?.scripts && activeFile.activeScriptIndex !== undefined ? activeFile.scripts[activeFile.activeScriptIndex] : undefined;
    const isProse = isNonScreenplay(activeScr, activeFile?.filePath);
    setScriptReportContext({
      mode: isProse ? "Prose" : "Screenplay",
      scenesCount: parsedDoc?.lines?.filter(l => l.type === LineType.heading).length || 0,

      linesCount: parsedDoc?.lines?.length || 0,
      estimatedPages: parsedDoc?.pageBreaks?.length || Math.max(1, Math.ceil((parsedDoc?.lines?.length || 0) / 55)),
    });
  }, [parsedDoc, activeFile]);


  const selectFile = (id: string) => {
    flushPendingEditorEdits();
    pendingPreparationRef.current = null;
    const file = filesRef.current.find(f => f.id === id);
    if (!file) return;
    setDocumentLoadError(null);
    if (parseTimeoutRef.current !== null) {
      clearTimeout(parseTimeoutRef.current);
      parseTimeoutRef.current = null;
    }
    setActiveFileIdState(id);
    activeFileIdRef.current = id;
    setRawTextState(file.rawText);
    setFilePath(file.filePath);
    setParsedDoc(file.parsedDoc);
    setIsSaving(file.isSaving);
    setScriptsState(file.scripts || []);
    const scrIdx = file.activeScriptIndex ?? 0;
    setActiveScriptIndexState(scrIdx);
    activeScriptIndexRef.current = scrIdx;
    if (file.parsedDoc.screenplayText !== file.rawText || pendingLinesRef.current.has(file.parsedDoc.lines)) {
      const seqKey = `${file.id}:${scrIdx}`;
      const seq = (fileUpdateSeqRef.current[seqKey] ?? 0) + 1;
      fileUpdateSeqRef.current[seqKey] = seq;
      void parseScreenplayAsync(file.rawText, paperSize, seqKey).then(doc => {
        if (!doc || fileUpdateSeqRef.current[seqKey] !== seq) return;
        setFiles(prev => prev.map(current => current.id === file.id && current.rawText === file.rawText
          ? { ...current, parsedDoc: { ...doc, settings: current.parsedDoc.settings } }
          : current));
        if (activeFileIdRef.current === file.id && activeScriptIndexRef.current === scrIdx) {
          setParsedDoc(prev => prev.screenplayText === file.rawText && !pendingLinesRef.current.has(prev.lines) ? prev : { ...doc, settings: prev.settings });
        }
      }).catch(error => {
        logger.error("file", "Document selection parsing failed", error);
        if (activeFileIdRef.current === file.id && activeScriptIndexRef.current === scrIdx &&
            fileUpdateSeqRef.current[seqKey] === seq) {
          setDocumentLoadError("This document could not be prepared. Select it again to retry.");
        }
      });
    }
  };

  const newFile = (initialContent: string = "") => {
    flushPendingEditorEdits();
    const newId = generateUUID();
    const scriptName = "Untitled";
    const scripts: ScriptInfo[] = initialContent ? [{
      id: crypto.randomUUID(),
      name: scriptName,
      fileName: `files/${sanitizeFileName(scriptName)}.fountain`,
      content: initialContent,
      savedContent: initialContent,
    }] : [];
    const newFileObj: ScreenplayFile = {
      id: newId,
      filePath: null,
      rawText: initialContent,
      parsedDoc: parseScreenplay(initialContent, paperSize),
      isSaving: false,
      isDirty: initialContent !== "",
      savedText: "",
      scripts,
      activeScriptIndex: initialContent ? 0 : undefined,
    };
    setFiles(prev => [...prev, newFileObj]);
    filesRef.current = [...filesRef.current, newFileObj];
    setActiveFileIdState(newId);
    activeFileIdRef.current = newId;
    setRawTextState(initialContent);
    setFilePath(null);
    setParsedDoc(newFileObj.parsedDoc);
    setScriptsState(scripts);
    setActiveScriptIndexState(0);
    activeScriptIndexRef.current = 0;
  };

  const closeFile = async (id: string, force?: boolean) => {
    flushPendingEditorEdits();
    const fileToClose = filesRef.current.find(f => f.id === id);
    if (!fileToClose) return;

    if (fileToClose.isDirty && !force) {
      const confirmClose = await confirm({
        title: "Unsaved Changes",
        message: `"${fileToClose.filePath ? fileToClose.filePath.split(/[/\\]/).pop() : 'Untitled'}" has unsaved changes. Do you want to save your changes before closing?`,
        buttons: [
          { value: "save", label: "Save & Close", variant: "contained", color: "primary" },
          { value: "discard", label: "Discard", variant: "outlined", color: "error" },
          { value: "cancel", label: "Cancel", variant: "text", color: "inherit" }
        ]
      });
      if (confirmClose === "cancel") return;
      if (confirmClose === "save") {
        await saveFile(id);
        flushPendingEditorEdits();
        if (filesRef.current.find(f => f.id === id)?.isDirty) return;
      }
    }

    const index = files.findIndex(f => f.id === id);
    const newFiles = filesRef.current.filter(f => f.id !== id);

    if (newFiles.length === 0) {
      setFiles([]);
      setActiveFileIdState("");
      setRawTextState("");
      setFilePath(null);
      setParsedDoc(parseScreenplay("", paperSize));
      setScriptsState([]);
      setActiveScriptIndexState(0);
    } else {
      setFiles(newFiles);
      if (activeFileId === id) {
        const nextActiveIndex = index >= newFiles.length ? newFiles.length - 1 : index;
        const nextFile = newFiles[nextActiveIndex];
        selectFile(nextFile.id);
      }
    }
  };

  const closeOthers = async (id: string) => {
    flushPendingEditorEdits();
    const dirtyOthers = filesRef.current.filter(f => f.id !== id && f.isDirty);
    for (const f of dirtyOthers) {
      const confirmClose = await confirm({
        title: "Unsaved Changes",
        message: `"${f.filePath ? f.filePath.split(/[/\\]/).pop() : 'Untitled'}" has unsaved changes. Do you want to save your changes before closing?`,
        buttons: [
          { value: "save", label: "Save & Close", variant: "contained", color: "primary" },
          { value: "discard", label: "Discard", variant: "outlined", color: "error" },
          { value: "cancel", label: "Cancel", variant: "text", color: "inherit" }
        ]
      });
      if (confirmClose === "cancel") return;
      if (confirmClose === "save") {
        await saveFile(f.id);
        flushPendingEditorEdits();
        if (filesRef.current.find(current => current.id === f.id)?.isDirty) return;
      }
    }
    const fileToKeep = filesRef.current.find(f => f.id === id);
    if (fileToKeep) {
      setFiles([fileToKeep]);
      selectFile(id);
    }
  };

  const closeAll = async () => {
    flushPendingEditorEdits();
    const dirtyFiles = filesRef.current.filter(f => f.isDirty);
    for (const f of dirtyFiles) {
      const confirmClose = await confirm({
        title: "Unsaved Changes",
        message: `"${f.filePath ? f.filePath.split(/[/\\]/).pop() : 'Untitled'}" has unsaved changes. Do you want to save your changes before closing?`,
        buttons: [
          { value: "save", label: "Save & Close", variant: "contained", color: "primary" },
          { value: "discard", label: "Discard", variant: "outlined", color: "error" },
          { value: "cancel", label: "Cancel", variant: "text", color: "inherit" }
        ]
      });
      if (confirmClose === "cancel") return;
      if (confirmClose === "save") {
        await saveFile(f.id);
        flushPendingEditorEdits();
        if (filesRef.current.find(current => current.id === f.id)?.isDirty) return;
      }
    }
    setFiles([]);
    setActiveFileIdState("");
    setRawTextState("");
    setFilePath(null);
    setParsedDoc(parseScreenplay("", paperSize));
    setScriptsState([]);
    setActiveScriptIndexState(0);
  };

  const createProseDocument = (text: string, existingSettings?: Record<string, unknown>): FountainDocument => {
    return {
      lines: [],
      settings: existingSettings || {},
      screenplayText: text,
      pageBreaks: undefined,
      lineToSceneMap: undefined,
    };
  };

  const setRawText = (text: string, target?: DocumentTarget) => {
    const normalized = text.replace(/\r\n/g, "\n");
    const targetFileId = target?.fileId ?? activeFileIdRef.current;
    const activeF = filesRef.current.find(f => f.id === targetFileId);
    if (!activeF) return;
    const targetScriptIndex = target?.scriptId
      ? (activeF.scripts?.findIndex(script => script.id === target.scriptId) ?? -1)
      : target?.scriptFileName
        ? (activeF.scripts?.findIndex(script => script.fileName === target.scriptFileName) ?? -1)
        : target?.scriptIndex ?? activeScriptIndexRef.current;
    if (targetScriptIndex < 0 || (activeF.scripts?.length && !activeF.scripts[targetScriptIndex])) return;
    const revisionEdit = target?.revisionEdit;
    const script = activeF.scripts?.[targetScriptIndex];
    if (!target && script?.id && rewriteOpenScreenplay(targetFileId, script.id, normalized)) return;
    if (revisionEdit && (!target?.scriptId || activeF.scripts?.[targetScriptIndex]?.content !== revisionEdit.previousContent)) return;
    const change = revisionEdit ? { content: normalized, revisions: structuredClone(revisionEdit.revisions) } :
      script?.revisions ? { content: normalized, revisions: rewriteRecord(script.revisions, script.content, normalized) } :
        { content: normalized };
    const isActive = targetFileId === activeFileIdRef.current && targetScriptIndex === activeScriptIndexRef.current;
    if (isActive) setRawTextState(normalized);
    const activeScr = activeF.scripts?.[targetScriptIndex];
    const isProse = isNonScreenplay(activeScr, activeF?.filePath);

    const seqKey = `${targetFileId}:${targetScriptIndex}`;
    const seq = (fileUpdateSeqRef.current[seqKey] ?? 0) + 1;
    fileUpdateSeqRef.current[seqKey] = seq;

    setFiles(prev => prev.map(f => {
      if (f.id === targetFileId) {
        let updatedScripts = f.scripts;
        if (updatedScripts && updatedScripts.length > 0) {
          updatedScripts = updatedScripts.map((s, i) =>
            i === targetScriptIndex ? { ...s, ...change } : s
          );
        }
        const isDirty = updatedScripts && updatedScripts.length > 0
          ? !!f.hasUnsavedDeletion || isBundleDirty(updatedScripts)
          : normalized !== f.savedText;

        return {
          ...f,
          rawText: (f.activeScriptIndex ?? 0) === targetScriptIndex ? normalized : f.rawText,
          isDirty,
          scripts: updatedScripts,
        };
      }
      return f;
    }));
    filesRef.current = filesRef.current.map(f => {
      if (f.id === targetFileId) {
        let updatedScripts = f.scripts;
        if (updatedScripts && updatedScripts.length > 0) {
          updatedScripts = updatedScripts.map((s, i) =>
            i === targetScriptIndex ? { ...s, ...change } : s
          );
        }
        const isDirty = updatedScripts && updatedScripts.length > 0
          ? !!f.hasUnsavedDeletion || isBundleDirty(updatedScripts)
          : normalized !== f.savedText;

        return {
          ...f,
          rawText: (f.activeScriptIndex ?? 0) === targetScriptIndex ? normalized : f.rawText,
          isDirty,
          scripts: updatedScripts,
        };
      }
      return f;
    });

    if (parseTimeoutRef.current !== null) {
      clearTimeout(parseTimeoutRef.current);
    }
    parseTimeoutRef.current = setTimeout(async () => {
      parseTimeoutRef.current = null;
      const doc = isProse 
        ? createProseDocument(normalized, activeF?.parsedDoc.settings)
        : await parseScreenplayAsync(normalized, paperSize, seqKey);

      if (!doc || fileUpdateSeqRef.current[seqKey] !== seq) return;

      setFiles(prev => prev.map(f => {
        if (f.id === targetFileId && (f.activeScriptIndex ?? 0) === targetScriptIndex) {
          const isStale = (f.scripts && f.scripts.length > 0)
            ? f.scripts[targetScriptIndex]?.content !== normalized
            : f.rawText !== normalized;
          if (isStale) return f;
          const mergedSettings = { ...(f.parsedDoc.settings || {}), ...(doc.settings || {}) };
          const existingBreaks = doc.pageBreaks;
          return {
            ...f,
            parsedDoc: { ...doc, settings: mergedSettings, pageBreaks: isProse ? undefined : existingBreaks },
          };
        }
        return f;
      }));

      const activeFile = filesRef.current.find(f => f.id === targetFileId);
      const isStaleDoc = activeFile ? ((activeFile.scripts && activeFile.scripts.length > 0)
        ? activeFile.scripts[targetScriptIndex]?.content !== normalized
        : activeFile.rawText !== normalized) : false;

      if (!isStaleDoc && activeFileIdRef.current === targetFileId && (activeScriptIndexRef.current ?? 0) === targetScriptIndex) {
        setParsedDoc(prevDoc => {
          const mergedSettings = { ...(prevDoc.settings || {}), ...(doc.settings || {}) };
          const existingBreaks = doc.pageBreaks;
          return { ...doc, settings: mergedSettings, pageBreaks: isProse ? undefined : existingBreaks };
        });
      }
    }, 100);
  };

  const updateFileScriptContent = useCallback(async (fileId: string, scriptIndex: number | undefined, text: string, expectedScriptName?: string) => {
    const normalized = text.replace(/\r\n/g, "\n");
    const targetFile = filesRef.current.find(f => f.id === fileId);
    let targetIdx = expectedScriptName ? (targetFile?.scripts?.findIndex(s => s.name === expectedScriptName) ?? -1) : (scriptIndex ?? targetFile?.activeScriptIndex ?? 0);
    if (targetIdx < 0) return;
    const targetScr = targetFile?.scripts && targetFile.scripts[targetIdx];
    if (targetScr?.id && rewriteOpenScreenplay(fileId, targetScr.id, normalized)) return;
    const isProse = isNonScreenplay(targetScr, targetFile?.filePath);

    const seqKey = `${fileId}:${targetIdx}`;
    const seq = (fileUpdateSeqRef.current[seqKey] ?? 0) + 1;
    fileUpdateSeqRef.current[seqKey] = seq;

    const doc = isProse
      ? createProseDocument(normalized, targetFile?.parsedDoc.settings)
      : await parseScreenplayAsync(normalized, paperSize, seqKey);

    if (!doc || fileUpdateSeqRef.current[seqKey] !== seq) return;

    setFiles(prev => prev.map(f => {
      if (f.id === fileId) {
        if (expectedScriptName) {
          targetIdx = f.scripts?.findIndex(s => s.name === expectedScriptName) ?? -1;
          if (targetIdx < 0) return f;
        }
        const mergedSettings = { ...(f.parsedDoc.settings || {}), ...(doc.settings || {}) };

        let updatedScripts = f.scripts;
        if (updatedScripts && updatedScripts.length > 0) {
          updatedScripts = updatedScripts.map((s, i) =>
            i === targetIdx ? {
              ...s, content: normalized,
              revisions: s.revisions && rewriteRecord(s.revisions, s.content, normalized),
            } : s
          );
        }

        const isDirty = updatedScripts && updatedScripts.length > 0
          ? !!f.hasUnsavedDeletion || isBundleDirty(updatedScripts)
          : normalized !== f.savedText;

        const isCurrentlyActive = (f.id === activeFileIdRef.current) &&
          (!updatedScripts || targetIdx === activeScriptIndexRef.current);

        const existingBreaks = doc.pageBreaks;

        if (isCurrentlyActive) {
          setRawTextState(normalized);
          setParsedDoc(() => {
            const activeExistingBreaks = doc.pageBreaks;
            return { ...doc, settings: mergedSettings, pageBreaks: isProse ? undefined : activeExistingBreaks };
          });
        }

        if (f.id === activeFileIdRef.current && updatedScripts) {
          setScriptsState(updatedScripts);
        }

        return {
          ...f,
          rawText: isCurrentlyActive ? normalized : f.rawText,
          isDirty,
          parsedDoc: isCurrentlyActive ? { ...doc, settings: mergedSettings, pageBreaks: isProse ? undefined : existingBreaks } : f.parsedDoc,
          scripts: updatedScripts,
        };
      }
      return f;
    }));

    filesRef.current = filesRef.current.map(f => {
      if (f.id === fileId) {
        if (expectedScriptName) {
          targetIdx = f.scripts?.findIndex(s => s.name === expectedScriptName) ?? -1;
          if (targetIdx < 0) return f;
        }
        let updatedScripts = f.scripts;
        if (updatedScripts && updatedScripts.length > 0) {
          updatedScripts = updatedScripts.map((s, i) =>
            i === targetIdx ? { ...s, content: normalized } : s
          );
        }
        const isCurrentlyActive = (f.id === activeFileIdRef.current) &&
          (!updatedScripts || targetIdx === activeScriptIndexRef.current);
        return {
          ...f,
          rawText: isCurrentlyActive ? normalized : f.rawText,
          scripts: updatedScripts,
        };
      }
      return f;
    });
  }, [paperSize, isBundleDirty, isTauri]);

  const updateSettings = (updater: SettingsUpdater) => {
    setFiles(prev => prev.map(f => {
      if (f.id === activeFileId) {
        const nextSettings = updater(f.parsedDoc.settings || {});
        return {
          ...f,
          isDirty: true,
          parsedDoc: {
            ...f.parsedDoc,
            settings: nextSettings
          }
        };
      }
      return f;
    }));
    setParsedDoc(prevDoc => {
      const nextSettings = updater(prevDoc.settings || {});
      return {
        ...prevDoc,
        settings: nextSettings
      };
    });
  };

  // Validate recent files on startup in non-blocking parallel background tasks
  useEffect(() => {
    if (!isTauri || recentFiles.length === 0) return;
    Promise.allSettled(
      recentFiles.map(async (f) => {
        try {
          const exists = await invoke<boolean>("file_exists", { path: f.path });
          if (!exists) removeFromRecent(f.path);
        } catch (e) {
          logger.warn("file", "Failed to check file existence", e);
        }
      })
    );
  }, []); // run once on mount

  const inspectProject = async (bundle: import("../utils/actone").ActoneBundle) => {
    const newer = newerProject(bundle.appVersion);
    if (newer || bundle.compatibilityIssue) {
      await confirm({
        title: newer ? "Newer version of ActOne" : "Project compatibility",
        message: [
          newer ? newerProjectMessage : "",
          bundle.compatibilityIssue ? bundle.compatibilityIssue + ". Opened as a copy. Please use Save As to keep the original project intact." : "",
        ].filter(Boolean).join("\n\n"),
        buttons: [{ value: "ok", label: "OK", variant: "contained" }],
      });
    }
    return bundle.scripts.map(script => script.revisions ? { ...script, savedRevisions: script.revisions } : script);
  };

  const openFilePath = async (path: string) => {
    flushPendingEditorEdits();
    if (isTauri && isActonePath(path)) {
      try {
        path = await invoke<string | null>("prepare_project_path", { path }) ?? path;
      } catch (error) {
        await confirm({ title: "Project Folder Access", message: String(error), buttons: [{ value: "ok", label: "OK", variant: "contained" }] });
        return;
      }
    }
    const isActone = isActonePath(path);
    const normalizedPath = path;
    const existing = files.find(f => sameFilePath(f.filePath, normalizedPath));
    if (existing) {
      selectFile(existing.id);
      return;
    }

    if (!isActone) {
      const lower = path.toLowerCase();
      const isPdf = lower.endsWith(".pdf");
      const isFadeIn = lower.endsWith(".fadein") || lower.endsWith(".scrite");
      const isCanvas = lower.endsWith(".excalidraw");
      const isMarkdown = lower.endsWith(".md") || lower.endsWith(".markdown");

      const scriptName = path.split(/[/\\]/).pop()?.replace(/\.(fountain|txt|fdx|fadein|scrite|docx|pdf|md|markdown|excalidraw)$/i, "") || "Untitled";

      try {
        let content = "";
        if (isTauri) {
          if (isPdf) {
            content = await invoke<string>("parse_pdf_to_fountain", { path });
          } else if (isFadeIn) {
            content = await invoke<string>("import_script_content", { path });
          } else {
            content = await invoke<string>((isMarkdown || isCanvas) ? "read_file_content" : "import_script_content", { path });
          }
        } else {
          throw new Error("Cannot open direct path in web mode");
        }

        if (isMarkdown || isCanvas) {
          const newId = generateUUID();
          const cleanName = scriptName.trim() || "Untitled";
          const scripts: ScriptInfo[] = [{
            id: crypto.randomUUID(),
            name: cleanName,
            fileName: `files/${sanitizeFileName(cleanName)}.${isCanvas ? "excalidraw" : "md"}`,
            content,
            savedContent: "",
            type: isCanvas ? "canvas" : "markdown",
          }];
          const doc = createProseDocument(content, {});
          const newFileObj: ScreenplayFile = {
            id: newId,
            filePath: null,
            rawText: content,
            parsedDoc: doc,
            isSaving: false,
            isDirty: true,
            savedText: "",
            scripts,
            activeScriptIndex: 0,
          };

          setFiles(prev => {
            const currentActive = prev.find(f => f.id === activeFileIdRef.current);
            if (currentActive && !currentActive.filePath && (!currentActive.rawText || !currentActive.isDirty)) {
              return prev.map(f => f.id === currentActive.id ? newFileObj : f);
            }
            return [...prev, newFileObj];
          });

          filesRef.current = [...filesRef.current.filter(f => f.id !== activeFileIdRef.current || f.filePath || f.rawText), newFileObj];
          setActiveFileIdState(newId);
          activeFileIdRef.current = newId;
          setRawTextState(content);
          setFilePath(null);
          setParsedDoc(doc);
          setScriptsState(scripts);
          setActiveScriptIndexState(0);
          activeScriptIndexRef.current = 0;
        } else {
          await importAsActoneProject(content, scriptName, false);
        }

        showImportNotice(path);
        return;
      } catch (e) {
        logger.error("file", "Failed to import external file path", e);
        await confirm({
          title: "Error Opening File",
          message: "Could not open file: " + path,
          buttons: [{ value: "ok", label: "OK", variant: "contained" }]
        });
        return;
      }
    }

    let compatibilityIssue: string | undefined;
    let settings: Record<string, unknown>;
    let scripts: ScriptInfo[];
    const bundleName = path.split(/[/\\]/).pop()?.replace(/\.(actone|zip|actone\.zip)$/i, "") || "Untitled";

    try {
      if (!isTauri) throw new Error("Cannot open direct path in web mode");
      const bundle = await readProject(path, bundleName);
      scripts = await inspectProject(bundle);
      settings = bundle.settings;
      compatibilityIssue = bundle.compatibilityIssue;
    } catch (e) {
      logger.error("file", "Failed to open file path", e);
      removeFromRecent(path);
      await confirm({
        title: "Error Opening File",
        message: "Could not open file: " + path,
        buttons: [{ value: "ok", label: "OK", variant: "contained" }]
      });
      return;
    }

    const restoredScriptIndex = rememberedDocumentIndex(normalizedPath, scripts);
    const activeScript = scripts[restoredScriptIndex] || { name: "Untitled", fileName: "Untitled.fountain", content: "", savedContent: "" };
    const content = activeScript.content;
    const isProse = isNonScreenplay(activeScript, normalizedPath);
    const parsed = isProse
      ? createProseDocument(content, settings)
      : parseScreenplay(content, paperSize);
    if (isActone) {
      parsed.settings = settings;
    }
    const cleanText = isProse ? content : parsed.screenplayText;

    const currentActive = files.find(f => f.id === activeFileId);
    const isDefault = currentActive && !currentActive.filePath &&
                      (currentActive.rawText === "" || !currentActive.isDirty);

    if (isDefault && currentActive) {
      const updatedFile: ScreenplayFile = {
        ...currentActive,
        filePath: compatibilityIssue ? null : normalizedPath,
        rawText: cleanText,
        savedText: cleanText,
        isDirty: !!compatibilityIssue,
        protectedSourcePath: compatibilityIssue ? normalizedPath : undefined,
        parsedDoc: parsed,
        scripts,
        activeScriptIndex: restoredScriptIndex,
      };
      setFiles(prev => prev.map(f => f.id === activeFileId ? updatedFile : f));
      filesRef.current = filesRef.current.map(f => f.id === activeFileId ? updatedFile : f);
      setFilePath(compatibilityIssue ? null : normalizedPath);
      setRawTextState(cleanText);
      setParsedDoc(parsed);
      setScriptsState(scripts);
      setActiveScriptIndexState(restoredScriptIndex);
      activeScriptIndexRef.current = restoredScriptIndex;
      addToRecent(normalizedPath, settings);
    } else {
      const newId = generateUUID();
      const newFileObj: ScreenplayFile = {
        id: newId,
        filePath: compatibilityIssue ? null : normalizedPath,
        rawText: cleanText,
        savedText: cleanText,
        isDirty: !!compatibilityIssue,
        protectedSourcePath: compatibilityIssue ? normalizedPath : undefined,
        parsedDoc: parsed,
        isSaving: false,
        scripts: isActone ? scripts : undefined,
        activeScriptIndex: restoredScriptIndex,
      };
      setFiles(prev => [...prev, newFileObj]);
      filesRef.current = [...filesRef.current, newFileObj];
      setActiveFileIdState(newId);
      activeFileIdRef.current = newId;
      setFilePath(compatibilityIssue ? null : normalizedPath);
      setRawTextState(cleanText);
      setParsedDoc(parsed);
      setScriptsState(isActone ? scripts : []);
      setActiveScriptIndexState(restoredScriptIndex);
      activeScriptIndexRef.current = restoredScriptIndex;
      addToRecent(normalizedPath, settings);
    }
  };

  const openFile = async () => {
    let res: { path: string; content: string; settings?: Record<string, unknown>; compatibilityIssue?: string; scripts?: ScriptInfo[] } | null = null;
    if (isTauri) {
      try {
        res = await invoke<{ path: string; content: string } | null>("open_file_dialog");
      } catch (e) {
        logger.error("file", "Open file dialog failed", e);
      }
    } else {
      res = await new Promise<{ path: string; content: string; settings?: Record<string, unknown>; compatibilityIssue?: string; scripts?: ScriptInfo[] } | null>((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".actone,.zip";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) {
            resolve(null);
            return;
          }
          if (isActonePath(file.name)) {
            const arrayBuffer = await file.arrayBuffer();
            const bundleName = file.name.replace(/\.(actone|zip|actone\.zip)$/i, "");
            const bundle = unpackActoneBundle(new Uint8Array(arrayBuffer), bundleName);
            const scripts = await inspectProject(bundle);
            resolve({ path: file.name, content: scripts[0]?.content || "", settings: bundle.settings, scripts, compatibilityIssue: bundle.compatibilityIssue });
          } else {
            const content = await file.text();
            resolve({ path: file.name, content });
          }
        };
        input.click();
      });
    }

    if (res) {
      if (isTauri && isActonePath(res.path)) {
        try {
          res.path = await invoke<string | null>("prepare_project_path", { path: res.path }) ?? res.path;
        } catch (error) {
          await confirm({ title: "Project Folder Access", message: String(error), buttons: [{ value: "ok", label: "OK", variant: "contained" }] });
          return;
        }
      }
      const isActone = isActonePath(res.path);
      const normalizedPath = res.path;
      const existing = files.find(f => sameFilePath(f.filePath, normalizedPath));
      if (existing) {
        selectFile(existing.id);
        return;
      }

      const currentActive = files.find(f => f.id === activeFileId);
      const isDefault = currentActive && !currentActive.filePath &&
                        (currentActive.rawText === "" || !currentActive.isDirty);

      let scripts: ScriptInfo[] = [];
      let settings = res.settings || {};
      let compatibilityIssue = res.compatibilityIssue;
      let content = res.content;
      const bundleName = res.path.split(/[/\\]/).pop()?.replace(/\.(actone|zip|actone\.zip)$/i, "") || "Untitled";

      if (isActone) {
        if (isTauri) {
          try {
            const bundle = await readProject(res.path, bundleName);
            scripts = await inspectProject(bundle);
            content = bundle.scripts[0]?.content || "";
            settings = bundle.settings;
            compatibilityIssue = bundle.compatibilityIssue;
          } catch (e) {
            logger.error("file", "Failed to read actone bundle", e);
            await confirm({
              title: "Error Reading Bundle",
              message: "Could not read actone bundle binary",
              buttons: [{ value: "ok", label: "OK", variant: "contained" }]
            });
            return;
          }
        } else {
          scripts = res.scripts ?? [];
        }
      } else {
        scripts = [{
          id: crypto.randomUUID(),
          name: bundleName,
          fileName: `files/${sanitizeFileName(bundleName)}.fountain`,
          content,
          savedContent: content,
        }];
      }

      if (isTauri) addToRecent(normalizedPath, settings);
      const restoredScriptIndex = rememberedDocumentIndex(normalizedPath, scripts);
      const activeScript = scripts[restoredScriptIndex] || { name: "Untitled", fileName: "files/Untitled.fountain", content: "", savedContent: "" };
      content = activeScript.content;
      const isProse = isNonScreenplay(activeScript, normalizedPath);
      const parsed = isProse
        ? createProseDocument(content, settings)
        : parseScreenplay(content, paperSize);
      if (isActone) {
        parsed.settings = settings;
      }
      const cleanText = isProse ? content.replace(/\r\n/g, "\n") : parsed.screenplayText.replace(/\r\n/g, "\n");

      if (isDefault && currentActive) {
        const updatedFiles = files.map(f => f.id === activeFileId ? {
          ...f,
          filePath: compatibilityIssue ? null : normalizedPath,
          rawText: cleanText,
          savedText: cleanText,
          isDirty: !!compatibilityIssue,
          protectedSourcePath: compatibilityIssue ? normalizedPath : undefined,
          parsedDoc: parsed,
          scripts: isActone ? scripts : undefined,
          activeScriptIndex: restoredScriptIndex,
        } : f);
        setFiles(updatedFiles);
        filesRef.current = updatedFiles;
        setFilePath(compatibilityIssue ? null : normalizedPath);
        setRawTextState(cleanText);
        setParsedDoc(parsed);
        setScriptsState(isActone ? scripts : []);
        setActiveScriptIndexState(restoredScriptIndex);
        activeScriptIndexRef.current = restoredScriptIndex;
      } else {
        const newId = generateUUID();
        const newFileObj: ScreenplayFile = {
          id: newId,
          filePath: compatibilityIssue ? null : normalizedPath,
          rawText: cleanText,
          savedText: cleanText,
          isDirty: !!compatibilityIssue,
          protectedSourcePath: compatibilityIssue ? normalizedPath : undefined,
          parsedDoc: parsed,
          isSaving: false,
          scripts: isActone ? scripts : undefined,
          activeScriptIndex: restoredScriptIndex,
        };
        setFiles(prev => [...prev, newFileObj]);
        filesRef.current = [...filesRef.current, newFileObj];
        setActiveFileIdState(newId);
        activeFileIdRef.current = newId;
        setFilePath(compatibilityIssue ? null : normalizedPath);
        setRawTextState(cleanText);
        setParsedDoc(parsed);
        setScriptsState(isActone ? scripts : []);
        setActiveScriptIndexState(restoredScriptIndex);
        activeScriptIndexRef.current = restoredScriptIndex;
      }
    }
  };

  const saveActoneFile = async (path: string, scripts: ScriptInfo[], settings: Record<string, unknown>) => {
    const normalizedPath = path;
    await saveProject(normalizedPath, scripts, settings);
  };

  const saveQueues = useRef(new Map<string, Promise<void>>());
  const saveFile = (targetFileId?: string, onWritten?: () => void): Promise<void> => {
    const id = targetFileId || activeFileIdRef.current;
    const previous = saveQueues.current.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() => performSave(id, onWritten));
    saveQueues.current.set(id, next);
    void next.finally(() => { if (saveQueues.current.get(id) === next) saveQueues.current.delete(id); }).catch(() => {});
    return next;
  };
  const saveProjectDetails = async (id: string, path: string, details: ProjectDetails) => {
    const file = filesRef.current.find(f => f.id === id && f.filePath === path);
    if (!file || !isActonePath(path)) throw new Error("The project is no longer open.");
    const update = (entry: ScreenplayFile): ScreenplayFile => entry.id !== id ? entry : {
      ...entry,
      isDirty: true,
      parsedDoc: { ...entry.parsedDoc, settings: { ...entry.parsedDoc.settings, ...details } },
    };
    filesRef.current = filesRef.current.map(update);
    setFiles(prev => prev.map(update));
    if (activeFileIdRef.current === id) {
      setParsedDoc(prev => ({ ...prev, settings: { ...prev.settings, ...details } }));
    }
    let written = false;
    await saveFile(id, () => { written = true; });
    if (!written) throw new Error("Project settings were not saved.");
  };

  const performSave = async (targetFileId?: string, onWritten?: () => void) => {
    flushPendingEditorEdits();
    const currentId = targetFileId || activeFileIdRef.current || activeFileId;
    const currentActive = filesRef.current.find(f => f.id === currentId) || files.find(f => f.id === currentId);
    if (!currentActive) return;
    if (currentActive.isSaving) return;
    if (!currentActive.filePath) {
      await saveFileAs(currentId);
      return;
    }

    const cleanTextToSave = currentActive.rawText;
    const isActone = isActonePath(currentActive.filePath);
    const normalizedPath = currentActive.filePath;
    const isCurrentActiveTab = currentId === (activeFileIdRef.current || activeFileId);

    setSaveStatus("saving");
    if (isActone) {
      const updatedScripts = projectScriptsForSave(currentActive);

      if (isTauri) {
        if (isCurrentActiveTab) setIsSaving(true);
        setFiles(prev => prev.map(f => f.id === currentId ? { ...f, isSaving: true } : f));
        try {
          await saveActoneFile(normalizedPath, updatedScripts, currentActive.parsedDoc.settings);
          if ("projectThumbnail" in currentActive.parsedDoc.settings) addToRecent(normalizedPath, currentActive.parsedDoc.settings);
          filesRef.current = filesRef.current.map(f => f.id === currentId ? acknowledgeSavedFile(f, currentActive, updatedScripts) : f);
          setFiles(prev => prev.map(f => f.id === currentId ? {
            ...acknowledgeSavedFile(f, currentActive, updatedScripts),
            filePath: normalizedPath,
          } : f));
          if (isCurrentActiveTab) {
            setFilePath(normalizedPath);
            triggerSaveStatusSaved();
          }
          onWritten?.();
        } catch (e) {
          logger.error("file", "Save actone file failed", e);
          setSaveStatus("idle");
          await confirm({
            title: "Save Failed",
            message: "Could not save " + normalizedPath + ". " + saveFailure(e),
            buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
          });
        } finally {
          if (isCurrentActiveTab) setIsSaving(false);
          filesRef.current = filesRef.current.map(f => f.id === currentId ? { ...f, isSaving: false } : f);
          setFiles(prev => prev.map(f => f.id === currentId ? { ...f, isSaving: false } : f));
        }
      } else {
        try {
          const zipped = await packActoneBundleAsync(updatedScripts, currentActive.parsedDoc.settings);
          const blob = new Blob([zipped], { type: "application/zip" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = normalizedPath;
          link.click();
          URL.revokeObjectURL(url);
          filesRef.current = filesRef.current.map(f => f.id === currentId ? acknowledgeSavedFile(f, currentActive, updatedScripts) : f);
          setFiles(prev => prev.map(f => f.id === currentId ? {
            ...acknowledgeSavedFile(f, currentActive, updatedScripts),
            filePath: normalizedPath,
          } : f));
          if (isCurrentActiveTab) triggerSaveStatusSaved();
          onWritten?.();
        } catch (e) {
          logger.error("file", "Save actone file failed (browser)", e);
          setSaveStatus("idle");
          await confirm({
            title: "Save Failed",
            message: "Could not generate or download ActOne bundle.",
            buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
          });
        }
      }
    } else {
      if (isTauri) {
        if (isCurrentActiveTab) setIsSaving(true);
        setFiles(prev => prev.map(f => f.id === currentId ? { ...f, isSaving: true } : f));
        try {
          await invoke("save_file_content", { path: currentActive.filePath, content: cleanTextToSave });
          filesRef.current = filesRef.current.map(f => f.id === currentId ? acknowledgeSavedFile(f, currentActive) : f);
          setFiles(prev => prev.map(f => f.id === currentId ? acknowledgeSavedFile(f, currentActive) : f));
          if (isCurrentActiveTab) triggerSaveStatusSaved();
        } catch (e) {
          logger.error("file", "Save file content failed", e);
          setSaveStatus("idle");
          await confirm({
            title: "Save Failed",
            message: `Could not save Fountain script to: ${currentActive.filePath}. Please verify permission and storage space.`,
            buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
          });
        } finally {
          if (isCurrentActiveTab) setIsSaving(false);
          filesRef.current = filesRef.current.map(f => f.id === currentId ? { ...f, isSaving: false } : f);
          setFiles(prev => prev.map(f => f.id === currentId ? { ...f, isSaving: false } : f));
        }
      } else {
        try {
          const blob = new Blob([cleanTextToSave], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          const normalizedPlainPath = currentActive.filePath.toLowerCase().endsWith(".fountain") ? currentActive.filePath.replace(/\.fountain$/i, ".fountain") : `${currentActive.filePath}.fountain`;
          link.download = normalizedPlainPath;
          link.click();
          URL.revokeObjectURL(url);
          filesRef.current = filesRef.current.map(f => f.id === currentId ? acknowledgeSavedFile(f, currentActive) : f);
          setFiles(prev => prev.map(f => f.id === currentId ? acknowledgeSavedFile(f, currentActive) : f));
          if (isCurrentActiveTab) triggerSaveStatusSaved();
        } catch (e) {
          logger.error("file", "Save file failed (browser)", e);
          setSaveStatus("idle");
          await confirm({
            title: "Save Failed",
            message: "Could not generate or download Fountain script.",
            buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
          });
        }
      }
    }
  };

  const saveFileAs = useCallback(async (targetFileId?: string, suggestedName?: string, projectOnly = false): Promise<string | null> => {
    flushPendingEditorEdits();
    const currentId = targetFileId || activeFileIdRef.current || activeFileId;
    const currentActive = filesRef.current.find(f => f.id === currentId) || files.find(f => f.id === currentId);
    if (!currentActive) {
      logger.warn("file", "saveFileAs: No file found for id:", currentId);
      return null;
    }
    const cleanTextToSave = currentActive.rawText;
    const defaultName = suggestedName || currentActive.scripts?.[currentActive.activeScriptIndex ?? 0]?.name || "Untitled";

    setSaveStatus("saving");
    if (isTauri) {
      try {
        const path = await invoke<string | null>("save_file_dialog", {
          content: cleanTextToSave,
          defaultName: defaultName,
          projectOnly: projectOnly || !!currentActive.protectedSourcePath,
        });
        if (path) {
          const isActone = path.toLowerCase().endsWith(".actone");
          const normalizedPath = await invoke<string | null>("prepare_project_path", { path }) ?? path;
          const finalScripts = isActone ? projectScriptsForSave(currentActive) : undefined;
          if (currentActive.protectedSourcePath && sameFilePath(normalizedPath, currentActive.protectedSourcePath)) {
            setSaveStatus("idle");
            await confirm({
              title: "Save a Copy",
              message: "Choose a different filename to preserve the original project.",
              buttons: [{ value: "ok", label: "OK", variant: "contained" }],
            });
            return null;
          }
          if (finalScripts) await saveActoneFile(normalizedPath, finalScripts, currentActive.parsedDoc.settings);
          filesRef.current = filesRef.current.map(f => f.id === currentId ? {
            ...acknowledgeSavedFile(f, currentActive, isActone ? finalScripts : undefined),
            filePath: normalizedPath,
            activeScriptIndex: finalScripts?.length ? (f.activeScriptIndex ?? 0) : undefined,
          } : f);
          setFiles(prev => prev.map(f => f.id === currentId ? {
            ...acknowledgeSavedFile(f, currentActive, isActone ? finalScripts : undefined),
            filePath: normalizedPath,
            activeScriptIndex: finalScripts?.length ? (f.activeScriptIndex ?? 0) : undefined,
          } : f));
          if (activeFileIdRef.current === currentId) {
            setFilePath(normalizedPath);
            const latest = filesRef.current.find(f => f.id === currentId) ?? currentActive;
            setScriptsState(isActone ? acknowledgeSavedFile(latest, currentActive, finalScripts).scripts ?? [] : []);
            setActiveScriptIndexState(isActone ? (latest.activeScriptIndex ?? 0) : 0);
          }
          addToRecent(normalizedPath, isActone ? currentActive.parsedDoc.settings : undefined);
          triggerSaveStatusSaved();
          return normalizedPath;
        } else {
          setSaveStatus("idle");
        }
      } catch (e) {
        logger.error("file", "Save file dialog failed", e);
        setSaveStatus("idle");
        await confirm({
          title: "Save Failed",
          message: saveFailure(e),
          buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
        });
      }
    } else {
      const filename = await prompt({
        title: "Save As",
        message: "Enter a name for your project:",
        defaultValue: defaultName.replace(/\.actone$/i, "")
      });
      if (filename) {
        let isActone = filename.toLowerCase().endsWith(".actone");
        let finalName = filename;
        if ((projectOnly && !isActone) || !filename.includes(".")) {
          finalName = filename + ".actone";
          isActone = true;
        } else {
          if (isActone) {
            finalName = filename.replace(/\.actone$/i, ".actone");
          } else {
            finalName = filename.toLowerCase().endsWith(".fountain") ? filename.replace(/\.fountain$/i, ".fountain") : `${filename}.fountain`;
          }
        }

        try {
          if (isActone) {
            const finalScripts = projectScriptsForSave(currentActive);
            const zipped = await packActoneBundleAsync(finalScripts, currentActive.parsedDoc.settings);
            const blob = new Blob([zipped], { type: "application/zip" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = finalName;
            link.click();
            URL.revokeObjectURL(url);
            setFiles(prev => prev.map(f => f.id === currentId ? {
              ...acknowledgeSavedFile(f, currentActive, finalScripts),
              filePath: finalName,
              activeScriptIndex: finalScripts.length ? (f.activeScriptIndex ?? 0) : undefined,
            } : f));
            setScriptsState(finalScripts);
            setActiveScriptIndexState(currentActive.activeScriptIndex ?? 0);
            triggerSaveStatusSaved();
          } else {
            const blob = new Blob([cleanTextToSave], { type: "text/plain;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = finalName;
            link.click();
            URL.revokeObjectURL(url);
            setFiles(prev => prev.map(f => f.id === currentId ? {
              ...acknowledgeSavedFile(f, currentActive),
              filePath: finalName,
              activeScriptIndex: undefined,
            } : f));
            setScriptsState([]);
            setActiveScriptIndexState(0);
            triggerSaveStatusSaved();
          }

          setFilePath(finalName);
          return finalName;
        } catch (e) {
          logger.error("file", "Save file as failed (browser)", e);
          setSaveStatus("idle");
          await confirm({
            title: "Save Failed",
            message: "Could not generate or download file.",
            buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
          });
        }
      } else {
        setSaveStatus("idle");
      }
    }
    return null;
  }, [confirm, prompt, isTauri, files, activeFileId]);

  // Target by identity across renames and moves. A save dialog can outlive the
  // document that requested it, so recheck the source before attaching marks.
  const persistScriptRevisions = useCallback(async (
    fileId: string, scriptId: string, expectedContent: string, revisions: ScriptInfo["revisions"],
  ) => {
    const getTarget = () => {
      flushPendingEditorEdits();
      const file = filesRef.current.find(f => f.id === fileId);
      const script = file?.scripts?.find(s => s.id === scriptId);
      if (!file || !script || isNonScreenplay(script, file.filePath) || script.content !== expectedContent) return;
      return { file, script };
    };
    const initial = getTarget();
    if (!initial) return false;
    if (!initial.file.filePath || !isActonePath(initial.file.filePath)) {
      const answer = await confirm({
        title: "Save as an ActOne Project",
        message: "Save this screenplay as an ActOne project to keep revision marks with your writing.",
        buttons: [{ value: "cancel", label: "Cancel" }, { value: "save", label: "Save As", variant: "contained" }],
      });
      if (answer !== "save") return false;
      const path = await saveFileAs(fileId, initial.script.name + ".actone", true);
      if (!path || !isActonePath(path)) return false;
    }
    const target = getTarget();
    if (!target || target.script.revisions !== initial.script.revisions) return false;
    const next = revisions && structuredClone(revisions);
    if (next) {
      const first = initial.script.revisions?.firstActivatedAt;
      if (first || next.tracking) next.firstActivatedAt = first ?? next.firstActivatedAt ?? activationTimestamp();
    }
    const scripts = target.file.scripts!.map(s => s.id === scriptId ? { ...s, revisions: next } : s);
    const updated = { ...target.file, scripts, isDirty: true };
    filesRef.current = filesRef.current.map(f => f.id === fileId ? updated : f);
    setFiles(filesRef.current);
    if (activeFileIdRef.current === fileId) setScriptsState(scripts);
    return true;
  }, [confirm, saveFileAs]);

  const importAsActoneProject = useCallback(async (
    initialContent: string,
    scriptName: string = "Untitled",
    promptSaveImmediate: boolean = false
  ): Promise<void> => {
    const newId = generateUUID();
    const cleanName = scriptName.trim() || "Untitled";
    const scripts: ScriptInfo[] = [{
      id: crypto.randomUUID(),
      name: cleanName,
      fileName: `files/${sanitizeFileName(cleanName)}.fountain`,
      content: initialContent,
      savedContent: "",
    }];
    const doc = parseScreenplay(initialContent, paperSize);
    const newFileObj: ScreenplayFile = {
      id: newId,
      filePath: null,
      rawText: initialContent,
      parsedDoc: doc,
      isSaving: false,
      isDirty: true,
      savedText: "",
      scripts,
      activeScriptIndex: 0,
    };

    setFiles(prev => {
      const currentActive = prev.find(f => f.id === activeFileIdRef.current);
      if (currentActive && !currentActive.filePath && (!currentActive.rawText || !currentActive.isDirty)) {
        return prev.map(f => f.id === currentActive.id ? newFileObj : f);
      }
      return [...prev, newFileObj];
    });

    filesRef.current = [...filesRef.current.filter(f => f.id !== activeFileIdRef.current || f.filePath || f.rawText), newFileObj];
    setActiveFileIdState(newId);
    activeFileIdRef.current = newId;
    setRawTextState(initialContent);
    setFilePath(null);
    setParsedDoc(doc);
    setScriptsState(scripts);
    setActiveScriptIndexState(0);
    activeScriptIndexRef.current = 0;

    if (promptSaveImmediate) {
      setTimeout(() => {
        saveFileAs(newId, cleanName);
      }, 350);
    }
  }, [paperSize, saveFileAs]);

  const setActiveScript = useCallback((index: number) => {
    flushPendingEditorEdits();
    const file = filesRef.current.find(f => f.id === activeFileIdRef.current);
    if (!file || !file.scripts || index < 0 || index >= file.scripts.length) return;
    if (index === (file.activeScriptIndex ?? 0) && !documentLoadError) return;
    setDocumentLoadError(null);
    pendingPreparationRef.current = null;
    if (parseTimeoutRef.current !== null) {
      clearTimeout(parseTimeoutRef.current);
      parseTimeoutRef.current = null;
    }

    const updatedScripts = file.scripts.map((s, i) =>
      i === (file.activeScriptIndex ?? 0) ? { ...s, content: file.rawText } : s
    );
    const newScript = updatedScripts[index];
    const isProse = isNonScreenplay(newScript, file.filePath);
    const doc = createProseDocument(newScript.content, file.parsedDoc.settings);
    if (!isProse) pendingLinesRef.current.add(doc.lines);
    const seqKey = `${file.id}:${index}`;
    const seq = (fileUpdateSeqRef.current[seqKey] ?? 0) + 1;
    fileUpdateSeqRef.current[seqKey] = seq;

    const nextFiles = filesRef.current.map(f => f.id === file.id ? {
      ...f,
      rawText: newScript.content,
      savedText: newScript.savedContent,
      parsedDoc: doc,
      isDirty: !!f.hasUnsavedDeletion || isBundleDirty(updatedScripts),
      scripts: updatedScripts,
      activeScriptIndex: index,
    } : f);
    filesRef.current = nextFiles;
    setFiles(nextFiles);

    setRawTextState(newScript.content);
    setParsedDoc(doc);
    setScriptsState(updatedScripts);
    setActiveScriptIndexState(index);
    activeScriptIndexRef.current = index;
    if (!isProse) {
      // Commit the selected document before starting even the no-Worker fallback.
      pendingPreparationRef.current = () => {
      if (activeFileIdRef.current !== file.id || activeScriptIndexRef.current !== index || fileUpdateSeqRef.current[seqKey] !== seq) return;
      parseTimeoutRef.current = setTimeout(() => {
        parseTimeoutRef.current = null;
        void parseScreenplayAsync(newScript.content, paperSize, seqKey).then(parsed => {
          if (!parsed || fileUpdateSeqRef.current[seqKey] !== seq) return;
          if (activeFileIdRef.current !== file.id || activeScriptIndexRef.current !== index) return;
          const target = filesRef.current.find(current => current.id === file.id)?.scripts?.[index];
          if (target?.fileName !== newScript.fileName || target.content !== newScript.content) return;
          setFiles(prev => prev.map(current => {
            if (current.id !== file.id || current.scripts?.[index]?.fileName !== newScript.fileName ||
                current.scripts[index].content !== newScript.content) return current;
            return { ...current, parsedDoc: { ...parsed, settings: current.parsedDoc.settings,
              pageBreaks: parsed.pageBreaks } };
          }));
          setParsedDoc(current => current.screenplayText !== newScript.content ? current : {
            ...parsed, settings: current.settings, pageBreaks: parsed.pageBreaks,
          });
        }).catch(error => {
          logger.error("file", "Document switch parsing failed", error);
          if (activeFileIdRef.current === file.id && activeScriptIndexRef.current === index &&
              fileUpdateSeqRef.current[seqKey] === seq) {
            setDocumentLoadError("This document could not be prepared. Select it again to retry.");
          }
        });
      }, 0);
      };
      if (documentLoadError) prepareDocument();
    }
  }, [activeFileId, paperSize, isTauri, documentLoadError, prepareDocument]);

  const addScript = useCallback(async (name?: string, forceType?: "fountain" | "markdown" | "canvas", initialContent: string = "", revisions?: ScriptInfo["revisions"]): Promise<string | null> => {
    flushPendingEditorEdits();
    const file = filesRef.current.find(f => f.id === activeFileIdRef.current);
    if (!file || !file.scripts) return null;

    const isCanvas = forceType === "canvas";
    if (isCanvas && !initialContent) initialContent = '{"type":"excalidraw","version":2,"source":"ActOne","elements":[],"appState":{},"files":{}}';
    const isMarkdown = forceType === "markdown" || (forceType !== "fountain" && (name?.trim().toLowerCase().endsWith(".md") ?? false));
    const title = isCanvas ? "New Canvas" : isMarkdown ? "New Prose" : "New Script";
    const message = isCanvas ? "Enter a name for the canvas:" : isMarkdown ? "Enter a name for the prose file:" : "Enter a name for the script:";

    const baseName = name || (await prompt({
      title,
      message,
      defaultValue: "Untitled"
    }));
    if (!baseName) return null;

    const latestFile = filesRef.current.find(f => f.id === file.id);
    if (!latestFile?.scripts || activeFileIdRef.current !== file.id) return null;

    const rawName = baseName.trim().toLowerCase().endsWith(".md") ? baseName.trim().slice(0, -3) : baseName.trim();
    const uniqueName = getUniqueName(rawName, latestFile.scripts);
    const fileName = isCanvas ? `files/${sanitizeFileName(uniqueName)}.excalidraw` : isMarkdown ? `files/${sanitizeFileName(uniqueName)}.md` : `files/${sanitizeFileName(uniqueName)}.fountain`;
    
    const parsed = (isMarkdown || isCanvas)
      ? createProseDocument(initialContent, latestFile.parsedDoc.settings)
      : parseScreenplay(initialContent, paperSize);

    const newScript: ScriptInfo = {
      id: crypto.randomUUID(),
      name: uniqueName,
      fileName,
      type: isCanvas ? "canvas" : isMarkdown ? "markdown" : "fountain",
      content: initialContent,
      revisions: revisions && !isCanvas && !isMarkdown ? { ...structuredClone(revisions), tracking: false } : undefined,
      savedContent: "",
    };

    const updatedScripts = [...latestFile.scripts, newScript];
    setFiles(prev => prev.map(f => f.id === file.id ? {
      ...f,
      scripts: updatedScripts,
      activeScriptIndex: updatedScripts.length - 1,
      rawText: initialContent,
      savedText: "",
      isDirty: true,
      parsedDoc: { ...parsed, settings: f.parsedDoc.settings },
    } : f));

    filesRef.current = filesRef.current.map(f => f.id === file.id ? {
      ...f,
      scripts: updatedScripts,
      activeScriptIndex: updatedScripts.length - 1,
      rawText: initialContent,
      savedText: "",
      isDirty: true,
      parsedDoc: { ...parsed, settings: f.parsedDoc.settings },
    } : f);

    setScriptsState(updatedScripts);
    setActiveScriptIndexState(updatedScripts.length - 1);
    activeScriptIndexRef.current = updatedScripts.length - 1;
    setRawTextState(initialContent);
    setParsedDoc(prev => ({ ...parsed, settings: prev.settings }));

    return uniqueName;
  }, [prompt, paperSize]);

  const renameScript = useCallback(async (index: number, newName: string): Promise<boolean> => {
    flushPendingEditorEdits();
    const file = filesRef.current.find(f => f.id === activeFileIdRef.current);
    if (!file || !file.scripts || index < 0 || index >= file.scripts.length) return false;

    const trimmed = newName.trim();
    if (!trimmed) return false;

    const duplicate = file.scripts.some((s, i) => i !== index && s.name.toLowerCase() === trimmed.toLowerCase());
    if (duplicate) {
      await confirm({
        title: "Duplicate Name",
        message: `A script named "${trimmed}" already exists.`,
        buttons: [{ value: "ok", label: "OK", variant: "contained" }]
      });
      return false;
    }

    const oldFileName = file.scripts[index].fileName;
    const updatedScripts = file.scripts.map((s, i) =>
      i === index ? { ...s, name: trimmed, fileName: isCanvasScript(s) ? `files/${sanitizeFileName(trimmed)}.excalidraw` : isProseScript(s) ? `files/${sanitizeFileName(trimmed)}.md` : `files/${sanitizeFileName(trimmed)}.fountain` } : s
    );
    const newFileName = updatedScripts[index].fileName;
    const migratedSettings = migrateSettingsKey(file.parsedDoc.settings, oldFileName, newFileName);

    setFiles(prev => prev.map(f => f.id === activeFileId ? {
      ...f,
      scripts: updatedScripts,
      isDirty: true,
      parsedDoc: { ...f.parsedDoc, settings: migratedSettings },
    } : f));
    setParsedDoc(prev => ({ ...prev, settings: migratedSettings }));
    setScriptsState(updatedScripts);
    return true;
  }, [files, activeFileId, confirm]);

  const duplicateScript = useCallback(async (index: number, name?: string, activateNew = true): Promise<string | null> => {
    flushPendingEditorEdits();
    const file = filesRef.current.find(f => f.id === activeFileIdRef.current);
    if (!file || !file.scripts || index < 0 || index >= file.scripts.length) return null;

    const source = file.scripts[index];
    const newName = getUniqueName(name?.trim() || source.name, file.scripts);
    const isCanvas = isCanvasScript(source);
    const isMarkdown = isProseScript(source);
    const newFileName = isCanvas ? `files/${sanitizeFileName(newName)}.excalidraw` : isMarkdown ? `files/${sanitizeFileName(newName)}.md` : `files/${sanitizeFileName(newName)}.fountain`;
    const newScript: ScriptInfo = {
      id: crypto.randomUUID(),
      name: newName,
      fileName: newFileName,
      type: source.type,
      revisions: source.revisions ? { ...structuredClone(source.revisions), tracking: false } : undefined,
      content: source.content,
      savedContent: source.savedContent,
    };

    const insertAt = index + 1;
    const updatedScripts = [...file.scripts.slice(0, insertAt), newScript, ...file.scripts.slice(insertAt)];
    
    if (activateNew) {
      const newActiveIndex = insertAt;
      const parsed = (isMarkdown || isCanvas)
        ? createProseDocument(newScript.content, file.parsedDoc.settings)
        : parseScreenplay(newScript.content, paperSize);
      parsed.settings = file.parsedDoc.settings;

      setFiles(prev => prev.map(f => f.id === activeFileId ? {
        ...f,
        scripts: updatedScripts,
        activeScriptIndex: newActiveIndex,
        rawText: newScript.content,
        savedText: newScript.savedContent,
        isDirty: true,
        parsedDoc: parsed,
      } : f));

      filesRef.current = filesRef.current.map(f => f.id === activeFileId ? {
        ...f,
        scripts: updatedScripts,
        activeScriptIndex: newActiveIndex,
        rawText: newScript.content,
        savedText: newScript.savedContent,
        isDirty: true,
        parsedDoc: parsed,
      } : f);

      setScriptsState(updatedScripts);
      setActiveScriptIndexState(newActiveIndex);
      activeScriptIndexRef.current = newActiveIndex;
      setRawTextState(newScript.content);
      setParsedDoc(parsed);
    } else {
      // Keep current active script unchanged
      const currentActiveIndex = file.activeScriptIndex ?? 0;
      const preservedActiveIndex = currentActiveIndex > index ? currentActiveIndex + 1 : currentActiveIndex;

      setFiles(prev => prev.map(f => f.id === activeFileId ? {
        ...f,
        scripts: updatedScripts,
        activeScriptIndex: preservedActiveIndex,
        isDirty: true,
      } : f));

      filesRef.current = filesRef.current.map(f => f.id === activeFileId ? {
        ...f,
        scripts: updatedScripts,
        activeScriptIndex: preservedActiveIndex,
        isDirty: true,
      } : f);

      setScriptsState(updatedScripts);
      setActiveScriptIndexState(preservedActiveIndex);
      activeScriptIndexRef.current = preservedActiveIndex;
    }

    return newName;
  }, [files, activeFileId, paperSize]);

  const deleteScript = useCallback(async (index: number): Promise<boolean> => {
    flushPendingEditorEdits();
    const original = filesRef.current.find(f => f.id === activeFileIdRef.current);
    const requested = original?.scripts?.[index];
    if (!original || !requested) return false;

    const result = await confirm({
      title: "Delete Document",
      message: `Delete "${requested.name}"? This action cannot be undone. You can recover this document only if it exists in an earlier version of the project file or in a snapshot.`,
      buttons: [
        { value: "delete", label: "Delete", variant: "contained", color: "error" },
        { value: "cancel", label: "Cancel", variant: "text", color: "inherit" }
      ]
    });
    if (result !== "delete") return false;

    flushPendingEditorEdits();
    const file = filesRef.current.find(f => f.id === original.id);
    if (!file?.scripts) return false;
    index = file.scripts.findIndex(script => requested.id ? script.id === requested.id : script.fileName === requested.fileName);
    if (index < 0) return false;

    const settings = removeSettingsKey(file.parsedDoc.settings, requested.fileName);
    const scripts = file.scripts.filter((_, i) => i !== index);
    const currentIndex = file.activeScriptIndex ?? 0;
    const nextIndex = Math.min(currentIndex > index ? currentIndex - 1 : currentIndex, scripts.length - 1);
    const nextScript = scripts[nextIndex];
    const content = nextScript?.content ?? "";
    const doc = isNonScreenplay(nextScript, file.filePath)
      ? createProseDocument(content, settings)
      : parseScreenplay(content, paperSize);
    if (settings) doc.settings = settings;

    const updatedFile: ScreenplayFile = {
      ...file,
      scripts,
      activeScriptIndex: nextScript ? nextIndex : undefined,
      rawText: content,
      savedText: nextScript?.savedContent ?? "",
      isDirty: true,
      hasUnsavedDeletion: true,
      parsedDoc: doc,
    };
    filesRef.current = filesRef.current.map(f => f.id === file.id ? updatedFile : f);
    setFiles(prev => prev.map(f => f.id === file.id ? updatedFile : f));

    if (activeFileIdRef.current === file.id) {
      setScriptsState(scripts);
      setActiveScriptIndexState(Math.max(0, nextIndex));
      activeScriptIndexRef.current = Math.max(0, nextIndex);
      setRawTextState(content);
      setParsedDoc(doc);
    }
    return true;
  }, [confirm, paperSize]);

  const importScriptFromPath = useCallback(async (path: string): Promise<string | null> => {
    const file = files.find(f => f.id === activeFileId);
    if (!file || !file.scripts) return null;

    const baseName = path.split(/[/\\]/).pop()?.replace(/\.(fountain|txt|fdx|fadein|scrite|docx|pdf|md|markdown|excalidraw)$/i, "") || "Imported";
    setImportingScriptName(baseName);

    try {
      const lower = path.toLowerCase();
      const isPdf = lower.endsWith(".pdf");
      const isFadeIn = lower.endsWith(".fadein") || lower.endsWith(".scrite");
      const isCanvas = lower.endsWith(".excalidraw");
      const isMarkdown = lower.endsWith(".md") || lower.endsWith(".markdown");

      let content = "";
      try {
        if (isPdf) {
          content = await invoke<string>("parse_pdf_to_fountain", { path });
        } else if (isFadeIn) {
          content = await invoke<string>("import_script_content", { path });
        } else {
          content = await invoke<string>((isMarkdown || isCanvas) ? "read_file_content" : "import_script_content", { path });
        }
      } catch (e) {
        logger.error("file", "Failed to import script from path", e);
        setImportingScriptName(null);
        await confirm({
          title: "Import Failed",
          message: "This file could not be read. It may be damaged or use an unsupported format. Your project has not been changed.",
          buttons: [{ value: "ok", label: "OK", variant: "contained" }],
        });
        return null;
      }

      const uniqueName = getUniqueName(baseName.trim() || "Imported", file.scripts);
      const ext = isCanvas ? "excalidraw" : isMarkdown ? "md" : "fountain";
      const safeFileName = `files/${sanitizeFileName(uniqueName)}.${ext}`;
      const newScript: ScriptInfo = {
        id: crypto.randomUUID(),
        name: uniqueName,
        fileName: safeFileName,
        content,
        savedContent: "",
        type: isCanvas ? "canvas" : isMarkdown ? "markdown" : "fountain",
      };

      const updatedScripts = [...file.scripts, newScript];
      const parsed = (isMarkdown || isCanvas)
        ? createProseDocument(content, file.parsedDoc.settings)
        : parseScreenplay(content, paperSize);
      parsed.settings = file.parsedDoc.settings;

      setFiles(prev => prev.map(f => f.id === activeFileId ? {
        ...f,
        scripts: updatedScripts,
        activeScriptIndex: updatedScripts.length - 1,
        rawText: content,
        savedText: content,
        isDirty: true,
        parsedDoc: parsed,
      } : f));

      setScriptsState(updatedScripts);
      setActiveScriptIndexState(updatedScripts.length - 1);
      activeScriptIndexRef.current = updatedScripts.length - 1;
      setRawTextState(content);
      setParsedDoc(parsed);

      showImportNotice(path);

      return uniqueName;
    } finally {
      setImportingScriptName(null);
    }
  }, [files, activeFileId, paperSize, showImportNotice, confirm]);

  const importScript = useCallback(async (type?: ScriptImportFormat): Promise<string | null> => {
    const file = files.find(f => f.id === activeFileId);
    if (!file || !file.scripts) return null;

    let fileName = "";
    let content: string | null = "";
    let importedPath = "";
    let documentType = type;

    if (isTauri) {
      try {
        const result = await invoke<{ path: string; name?: string; extension?: string } | null>("import_script_dialog", type ? { format: type } : undefined);
        if (!result || !result.path) return null;
        fileName = result.name || result.path.split(/[/\\]/).pop()?.replace(/\.(fountain|txt|fdx|fadein|scrite|docx|pdf|md|markdown|excalidraw)$/i, "") || "Imported";
        importedPath = result.path;
        if (/\.m(?:d|arkdown)$/i.test(importedPath)) documentType = "markdown";
        
        setImportingScriptName(fileName);

        if (importedPath.toLowerCase().endsWith(".pdf")) {
          content = await invoke<string>("parse_pdf_to_fountain", { path: result.path });
        } else if (result.path.toLowerCase().endsWith(".fadein") || result.path.toLowerCase().endsWith(".scrite") || result.path.toLowerCase().endsWith(".docx")) {
          content = await invoke<string>("import_script_content", { path: result.path });
        } else {
          content = await invoke<string>((documentType === "markdown" || documentType === "canvas") ? "read_file_content" : "import_script_content", { path: result.path });
        }
      } catch (e) {
        logger.error("file", "Import script dialog failed", e);
        setImportingScriptName(null);
        await confirm({
          title: "Import Failed",
          message: "This file could not be read. It may be damaged or use an unsupported format. Your project has not been changed.",
          buttons: [{ value: "ok", label: "OK", variant: "contained" }],
        });
        return null;
      }
    } else {
      content = await new Promise<string | null>((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = type ? getImportFileAccept(type) : `${BROWSER_SCREENPLAY_ACCEPT},.md,.markdown`;
        input.oncancel = () => resolve(null);
        input.onchange = async () => {
          const f = input.files?.[0];
          if (!f) { resolve(null); return; }
          if (/\.m(?:d|arkdown)$/i.test(f.name)) documentType = "markdown";
          importedPath = f.name;
          fileName = f.name.replace(/\.(fountain|txt|fdx|fadein|scrite|docx|pdf|md|markdown|excalidraw)$/i, "");
          setImportingScriptName(fileName);
          if (f.name.toLowerCase().endsWith(".pdf")) {
            resolve(null);
          } else if (f.name.toLowerCase().endsWith(".fadein") || f.name.toLowerCase().endsWith(".scrite")) {
            const buf = await f.arrayBuffer();
            resolve(parseScriptFileToFountain(f.name, new Uint8Array(buf)));
          } else {
            const text = await f.text();
            resolve((documentType === "markdown" || documentType === "canvas") ? text : parseScriptFileToFountain(f.name, text));
          }
        };
        input.click();
      });
      if (content === null) {
        setImportingScriptName(null);
        return null;
      }
    }

    try {
      const uniqueName = getUniqueName(fileName.trim() || "Imported", file.scripts);
      const isCanvas = documentType === "canvas";
      const ext = isCanvas ? "excalidraw" : documentType === "markdown" ? "md" : "fountain";
      const safeFileName = `files/${sanitizeFileName(uniqueName)}.${ext}`;
      const isMarkdown = documentType === "markdown";
      const newScript: ScriptInfo = {
        id: crypto.randomUUID(),
        name: uniqueName,
        fileName: safeFileName,
        content: content || "",
        savedContent: content,
        type: isCanvas ? "canvas" : isMarkdown ? "markdown" : "fountain",
      };

      const updatedScripts = [...file.scripts, newScript];
      const parsed = (isMarkdown || isCanvas)
        ? createProseDocument(content, file.parsedDoc.settings)
        : parseScreenplay(content, paperSize);
      parsed.settings = file.parsedDoc.settings;

      setFiles(prev => prev.map(f => f.id === activeFileId ? {
        ...f,
        scripts: updatedScripts,
        activeScriptIndex: updatedScripts.length - 1,
        rawText: content,
        savedText: content,
        isDirty: true,
        parsedDoc: parsed,
      } : f));

      setScriptsState(updatedScripts);
      setActiveScriptIndexState(updatedScripts.length - 1);
      activeScriptIndexRef.current = updatedScripts.length - 1;
      setRawTextState(content);
      setParsedDoc(parsed);

      showImportNotice(importedPath);

      return uniqueName;
    } finally {
      setImportingScriptName(null);
    }
  }, [files, activeFileId, isTauri, paperSize, showImportNotice, confirm]);

  const moveScript = useCallback(async (fromIndex: number, toIndex: number) => {
    flushPendingEditorEdits();
    const file = filesRef.current.find(f => f.id === activeFileIdRef.current);
    if (!file || !file.scripts) return;
    if (fromIndex < 0 || fromIndex >= file.scripts.length) return;
    if (toIndex < 0 || toIndex >= file.scripts.length) return;
    if (fromIndex === toIndex) return;

    const currentActive = file.activeScriptIndex ?? 0;
    const syncedScripts = file.scripts.map((s, i) =>
      i === currentActive ? { ...s, content: file.rawText } : s
    );

    const updatedScripts = [...syncedScripts];
    const [moved] = updatedScripts.splice(fromIndex, 1);
    updatedScripts.splice(toIndex, 0, moved);

    let newActiveIndex = currentActive;
    if (currentActive === fromIndex) {
      newActiveIndex = toIndex;
    } else if (currentActive > fromIndex && currentActive <= toIndex) {
      newActiveIndex = currentActive - 1;
    } else if (currentActive < fromIndex && currentActive >= toIndex) {
      newActiveIndex = currentActive + 1;
    }

    const targetScript = updatedScripts[newActiveIndex];
    const isProse = isNonScreenplay(targetScript, file.filePath);
    const doc = isProse
      ? createProseDocument(targetScript.content, file.parsedDoc.settings)
      : parseScreenplay(targetScript.content, paperSize);
    if (file.parsedDoc.settings) {
      doc.settings = file.parsedDoc.settings;
    }

    filesRef.current = filesRef.current.map(f => f.id === activeFileIdRef.current ? {
      ...f,
      scripts: updatedScripts,
      activeScriptIndex: newActiveIndex,
      rawText: targetScript.content,
      savedText: targetScript.savedContent,
      isDirty: !!f.hasUnsavedDeletion || isBundleDirty(updatedScripts),
      parsedDoc: doc,
    } : f);
    setFiles(filesRef.current);

    setScriptsState(updatedScripts);
    setActiveScriptIndexState(newActiveIndex);
    activeScriptIndexRef.current = newActiveIndex;
    setRawTextState(targetScript.content);
    setParsedDoc(doc);
  }, [files, activeFileId, rawText, paperSize, isBundleDirty]);

  const openSnapshotAsNewProject = useCallback(async (snapshotPath: string) => {
    if (!isTauri) return;
    try {
      const isActone = isActonePath(snapshotPath);
      const bundleName = snapshotPath.split(/[/\\]/).pop()?.replace(/\.(actone|zip|actone\.zip|fountain|txt)$/i, "") || "Untitled";
      const cleanBundleName = `${bundleName.replace(/_\d{8}_\d{6}$/i, "")} (Snapshot)`;
      let scripts: ScriptInfo[] = [];
      let settings: Record<string, unknown> = {};
      let rawTextContent = "";

      if (isActone) {
        const bundle = await readProject(snapshotPath, cleanBundleName);
        scripts = await inspectProject(bundle);
        rawTextContent = bundle.scripts[0]?.content || "";
        settings = bundle.settings;
      } else {
        rawTextContent = await invoke<string>("read_file_content", { path: snapshotPath });
        scripts = [{
          id: crypto.randomUUID(),
          name: cleanBundleName,
          fileName: `${cleanBundleName}.fountain`,
          content: rawTextContent,
          savedContent: "",
        }];
      }

      const activeScr = scripts.length > 0 ? scripts[0] : undefined;
      const isProse = isNonScreenplay(activeScr);
      const parsed = isProse
        ? createProseDocument(rawTextContent, settings)
        : parseScreenplay(rawTextContent, paperSize);
      if (settings) {
        parsed.settings = settings;
      }

      const newId = generateUUID();
      const newFileObj: ScreenplayFile = {
        id: newId,
        filePath: null,
        rawText: rawTextContent,
        parsedDoc: parsed,
        isSaving: false,
        isDirty: true,
        savedText: "",
        scripts,
        activeScriptIndex: scripts.length > 0 ? 0 : undefined,
      };

      setFiles(prev => [...prev, newFileObj]);
      filesRef.current = [...filesRef.current, newFileObj];
      setActiveFileIdState(newId);
      activeFileIdRef.current = newId;
      setRawTextState(rawTextContent);
      setFilePath(null);
      setParsedDoc(parsed);
      setScriptsState(scripts);
      setActiveScriptIndexState(0);
      activeScriptIndexRef.current = 0;
    } catch (e) {
      logger.error("file", "Failed to open snapshot as new project", e);
      await confirm({
        title: "Error Opening Snapshot",
        message: "Could not open snapshot archive.",
        buttons: [{ value: "ok", label: "OK", variant: "contained", color: "error" }]
      });
    }
  }, [isTauri, paperSize, confirm]);

  const selectFileRef = useRef(selectFile);
  const saveFileRef = useRef(saveFile);

  useEffect(() => {
    selectFileRef.current = selectFile;
  }, [selectFile]);

  useEffect(() => {
    saveFileRef.current = saveFile;
  });

  const { autoSaveEnabled, autoSaveInterval } = useUI();
  const lastTypingTimeRef = useRef(0);

  useEffect(() => {
    const handleTypingActivity = () => {
      lastTypingTimeRef.current = Date.now();
    };
    window.addEventListener("keydown", handleTypingActivity, { passive: true });
    return () => window.removeEventListener("keydown", handleTypingActivity);
  }, []);

  useEffect(() => {
    if (!autoSaveEnabled) return;
    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const timer = setInterval(() => {
      const currentFiles = filesRef.current;
      const currentId = activeFileIdRef.current;
      const file = currentFiles.find(f => f.id === currentId);
      if (file && file.isDirty && file.filePath) {
        const idleDuration = Date.now() - lastTypingTimeRef.current;
        if (idleDuration >= 1500) {
          if (typeof window !== "undefined" && "requestIdleCallback" in window) {
            idleId = (window as unknown as { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(() => {
              idleId = null;
              saveFileRef.current();
            });
          } else {
            timeoutId = setTimeout(() => {
              timeoutId = null;
              saveFileRef.current();
            }, 0);
          }
        }
      }
    }, Math.min(autoSaveInterval, 3000));
    return () => {
      clearInterval(timer);
      if (idleId !== null && typeof window !== "undefined" && "cancelIdleCallback" in window) {
        (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [autoSaveEnabled, autoSaveInterval]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "Tab" && (e.ctrlKey || e.metaKey)) || (e.key === "PageDown" && e.ctrlKey) || (e.key === "PageUp" && e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const currentFiles = filesRef.current;
        const currentActiveId = activeFileIdRef.current;
        if (currentFiles.length <= 1) return;

        const currentIndex = currentFiles.findIndex(f => f.id === currentActiveId);
        let nextIndex;
        if (e.shiftKey || e.key === "PageUp") {
          nextIndex = (currentIndex - 1 + currentFiles.length) % currentFiles.length;
        } else {
          nextIndex = (currentIndex + 1) % currentFiles.length;
        }

        const nextFile = currentFiles[nextIndex];
        selectFileRef.current(nextFile.id);
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (parseTimeoutRef.current !== null) {
        clearTimeout(parseTimeoutRef.current);
      }
    };
  }, []);

  const currentScripts = activeFile?.scripts ?? scriptsState;
  const activeScriptName = currentScripts[activeScriptIndex]?.name || "";
  const scriptFileName = currentScripts[activeScriptIndex]?.fileName || "";
  useEffect(() => {
    rememberActiveDocument(filePath, scriptFileName);
  }, [filePath, scriptFileName]);

  const getSnapshotPayload = useCallback(async (): Promise<SnapshotPayload | null> => {
    flushPendingEditorEdits();
    const currentId = activeFileIdRef.current || activeFileId;
    const currentActive = filesRef.current.find(f => f.id === currentId) || files.find(f => f.id === currentId);
    if (!currentActive || !currentActive.filePath) return null;

    const isActone = isActonePath(currentActive.filePath);
    const cleanText = currentActive.rawText;

    if (isActone) {
      const scripts = projectScriptsForSave(currentActive);
      return { project: { scripts, settings: currentActive.parsedDoc.settings } };
    }

    return { content: cleanText };
  }, [activeFileId, files]);

  // Overlay layout on the parsed document instead of writing it into parser state:
  // a later worker parse must not replace native pagination for the same revision.
  const nativeBreaks = useDocumentPagination({
    fileId: activeFileId,
    scriptIndex: activeScriptIndex,
    scriptFileName,
    text: rawText,
    enabled: !!activeFile && (!activeFile.scripts || currentScripts.length > 0)
      && !isNonScreenplay(currentScripts[activeScriptIndex], filePath)
      && !pendingLinesRef.current.has(parsedDoc.lines) && parsedDoc.screenplayText === rawText,
    paperSize,
    fontFamily,
    autoContd: autoContdEnabled,
    elementFormats: JSON.stringify(parsedDoc.settings?.elementFormats ?? {}),
    scriptFonts: JSON.stringify(parsedDoc.settings?.scriptFonts ?? {}),
  });
  const paginatedDoc = useMemo(() => nativeBreaks === null ? parsedDoc : { ...parsedDoc, pageBreaks: nativeBreaks },
    [parsedDoc, nativeBreaks]);

  const value: FileContextProps = {
        files,
        activeFileId,
        filePath,
        isSaving,
        rawText,
        parsedDoc: paginatedDoc,
        prepareDocument,
        isDocumentLoading: !documentLoadError && pendingLinesRef.current.has(parsedDoc.lines),
        documentLoadError: pendingLinesRef.current.has(parsedDoc.lines) ? documentLoadError : null,
        setRawText,
        updateFileScriptContent,
        openFile,
        saveFile,
        saveFileAs,
        persistScriptRevisions,
        selectFile,
        newFile,
        importAsActoneProject,
        closeFile,
        closeOthers,
        closeAll,
        recentFiles,
        saveProjectDetails,
        openFilePath,
        removeFromRecent,
        updateSettings,
        scripts: currentScripts,
        activeScriptIndex,
        activeScriptName,
        scriptFileName,
        isBundle,
        setActiveScript,
        addScript,
        importScript,
        importScriptFromPath,
        renameScript,
        duplicateScript,
        deleteScript,
        moveScript,
        openSnapshotAsNewProject,
        saveStatus,
        importingScriptName,
        getSnapshotPayload,
  };
  return (
    <FileContext.Provider value={value}>
      <FileSubscriptions value={value}>{children}</FileSubscriptions>
    </FileContext.Provider>
  );
};

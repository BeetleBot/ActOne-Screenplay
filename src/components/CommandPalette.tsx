import type { PalettePlugins } from "../plugins/PluginManager";
import { removalTarget } from "../editor/revisions/selection";
import { openRevisions, type RevisionPanel } from "../editor/revisions/management";
import { BROWSER_SCREENPLAY_ACCEPT } from "../utils/importFormats";
import { getImportNotice } from "../utils/importNotice";
import { STORAGE_KEYS } from "../constants";
import { DEFAULTS } from "../constants/defaults";
import { readProjectDetails } from "../utils/projectThumbnail";
import { openProjectSettingsWindow } from "./ProjectSettingsDialog";
import { openWiki } from "../utils/openWiki";
import React, { useState, useEffect, useRef } from "react";
import { copyToClipboard, readFromClipboard } from "../utils";
import { useFile, useEditor, useScriptEditor, useUI, useCustomModal, usePageBreaks, useTheme as useAppTheme } from "../context";
import {
  type QuickActionType,
  detectQuickActionPrefix,
  fuzzyQuickActionScore,
  buildSceneQuickActionItems,
  buildRecentQuickActionItems,
  buildCharacterQuickActionItems,
  buildThemeQuickActionItems,
  buildMarkerQuickActionItems,
  QUICK_ACTION_PREFIXES,
} from "./QuickActionsModule";

import {
  NoteAddIcon, FolderOpenIcon, SaveIcon, FileDownloadIcon, DeleteIcon, AutoAwesomeIcon,
  SettingsIcon, ContentCutIcon, ContentCopyIcon, AssignmentIcon, SearchIcon, FullscreenIcon,
  ZoomInIcon, ZoomOutIcon, RestartAltIcon, HelpOutlinedIcon, MenuBookIcon, BugReportIcon,
  ColorLensIcon, BarChartIcon, BreakdownsIcon, CameraIcon, DescriptionIcon, UrAIIcon, ViewAgendaIcon,
  HistoryIcon, ArrowBackIcon, BeenhereIcon, PersonIcon, BookmarkIcon, EyeIcon, RevisionIcon, DiffViewerIcon
} from "./Icons";
import { invoke } from "@tauri-apps/api/core";
import { logger } from "../utils/logger";
import { parseScriptFileToFountain } from "../utils/text";
import { fixFormatting, type FixFormattingReport } from "../utils/fixFormatting";
import { toggleInlineMarker } from "../editor/formatUtils";
import { getSceneBlockAtLine } from "../editor/sceneBlock";
import { useModalWindows } from "../hooks/useModalWindows";
import { usePromptConfig } from "../hooks/usePromptConfig";
import { isCanvasScript, isProseScript } from "../utils/scriptMode";

import {
  Dialog,
  DialogContent,
  TextField,
  List,
  ListSubheader,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Chip,
  Box,
  Typography,
  Divider,
  useTheme,
  IconButton,
} from "@mui/material";


const fuzzyScore = (query: string, target: string): number => {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  if (t.includes(q)) return 70;

  let score = 0;
  let qIdx = 0;
  let prevMatchIdx = -1;
  for (let i = 0; i < t.length && qIdx < q.length; i++) {
    if (t[i] === q[qIdx]) {
      score += 10;
      if (prevMatchIdx === i - 1) score += 5;
      prevMatchIdx = i;
      qIdx++;
    }
  }
  if (qIdx < q.length) return 0;
  return score;
};

interface CommandItem {
  id: string;
  name: string;
  category: string;
  icon: React.ReactNode;
  shortcut?: string;
  prefix?: string;
  subtitle?: string;
  badge?: string;
  tags?: string[];
  action: () => void;
}

interface CommandPaletteProps {
  plugins?: PalettePlugins;
  isOpen: boolean;
  onClose: () => void;
  onOpenPreview: () => void;
  onOpenExportPdf: () => void;
  onExportScript?: () => void;
  toggleSidebar?: () => void;
  isSidebarOpen?: boolean;
  onOpenStructureModal: () => void;
  onOpenSettingsModal: () => void;
  onOpenTitlePageModal: () => void;
  onOpenThemeManagerModal: () => void;
  onOpenXrayModal?: () => void;
  onOpenBreakdowns?: () => void;
  onToggleSnapshotsPanel?: () => void;
  onOpenUrAISettings?: () => void;
  openTutorialsWindow?: () => void;
  onOpenAboutWindow?: () => void;
  onOpenBugReportModal?: () => void;
  onFixFormattingResult?: (report: FixFormattingReport) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = React.memo(({
  isOpen,
  onClose,
  onOpenPreview,
  onOpenExportPdf,
  onExportScript,
  toggleSidebar,
  isSidebarOpen,
  onOpenStructureModal,
  onOpenSettingsModal,
  onOpenTitlePageModal,
  onOpenThemeManagerModal,
  onOpenXrayModal,
  onOpenBreakdowns,
  onToggleSnapshotsPanel,
  openTutorialsWindow,
  onOpenAboutWindow,
  onOpenBugReportModal,
  plugins,
  onFixFormattingResult,
}) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [search, setSearch] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [viewMode, setViewMode] = useState<"commands" | QuickActionType>("commands");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    newFile,
    openFile,
    openFilePath,
    recentFiles,
    saveProjectDetails,
    saveFile,
    saveFileAs,
    closeFile,
    activeFileId,
    files,
    importAsActoneProject,
  } = useFile();
  const { confirm } = useCustomModal();
  const { theme: activeThemeId, setTheme: setAppTheme, customThemes } = useAppTheme();

  const activeFile = files?.find(f => f.id === activeFileId);
  const activeScript = activeFile?.scripts?.[activeFile.activeScriptIndex ?? 0];
  const isProse = isProseScript(activeScript, activeFile?.filePath);
  const isCanvas = isCanvasScript(activeScript, activeFile?.filePath);

  const { editorView, scrollToLine } = useEditor();
  const pageBreaks = usePageBreaks();
  const { parsedDoc, rawText, scriptFileName } = useFile();
  const { autoAddSceneNumbers, clearSceneNumbers } = useScriptEditor();

  const {
    typewriterMode,
    setTypewriterMode,
    setFontFamily,
    setPaperSize,
    isZenMode,
    setIsZenMode,
    zoomLevel,
    setZoomLevel,
    hideSyntaxEnabled,
    setHideSyntaxEnabled,
    lineNumbersEnabled, setLineNumbersEnabled,
    structureLinesEnabled,
    setStructureLinesEnabled,
    lineFocusEnabled,
    setLineFocusEnabled,
    spellcheckEnabled,
    setSpellcheckEnabled,
    activeRightPane,
    setActiveRightPane,
    openCharacterRename,
    showTimeline,
    setShowTimeline,
  } = useUI();

  const { provider } = usePromptConfig();
  const { openSettingsWindow } = useModalWindows();

  const openUrl = (url: string) => {
    try {
      import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl(url));
    } catch (e) {
      logger.warn("palette", "Failed to open URL via Tauri opener, falling back to window.open", e);
      window.open(url, "_blank");
    }
  };

  const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

  const handleImport = async () => {
    onClose();
    if (isDesktop) {
      try {
        const result = await invoke<{ path: string; name: string; extension: string } | null>("import_script_dialog");
        if (result && result.path) {
          let fountainText = "";
          const isPdf = result.path.toLowerCase().endsWith(".pdf");
          if (isPdf) {
            fountainText = await invoke<string>("parse_pdf_to_fountain", { path: result.path });
          } else if (result.path.toLowerCase().endsWith(".docx")) {
            fountainText = await invoke<string>("import_script_content", { path: result.path });
          } else if (result.path.toLowerCase().endsWith(".fadein") || result.path.toLowerCase().endsWith(".scrite")) {
            const bytes = await invoke<number[]>("read_file_binary", { path: result.path });
            fountainText = parseScriptFileToFountain(result.path, new Uint8Array(bytes));
          } else {
            const raw = await invoke<string>("read_file_content", { path: result.path });
            fountainText = parseScriptFileToFountain(result.path, raw);
          }
          const scriptName = result.name || result.path.split(/[/\\]/).pop()?.replace(/\.(fountain|txt|fdx|fadein|scrite|docx|pdf)$/i, "") || "Untitled";
          await importAsActoneProject(fountainText, scriptName, false);
          const notice = getImportNotice(result.path.toLowerCase().split(".").pop() ?? null);
          if (notice) await confirm(notice);
        }
      } catch (e) {
        logger.error("palette", "Import script dialog failed", e);
      }
    } else {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = BROWSER_SCREENPLAY_ACCEPT;
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        const name = f.name.replace(/\.(fountain|txt|fdx|fadein|scrite)$/i, "");
        let fountainText: string;
        if (f.name.toLowerCase().endsWith(".fadein") || f.name.toLowerCase().endsWith(".scrite")) {
          const buf = await f.arrayBuffer();
          fountainText = parseScriptFileToFountain(f.name, new Uint8Array(buf));
        } else {
          const text = await f.text();
          fountainText = parseScriptFileToFountain(f.name, text);
        }
        await importAsActoneProject(fountainText, name, false);
        const notice = getImportNotice(f.name.toLowerCase().split(".").pop() ?? null);
        if (notice) await confirm(notice);
      };
      input.click();
    }
  };

  const prevOpen = useRef(isOpen);

  useEffect(() => {
    if (isOpen) {
      setSearch("");
      setSelectedIndex(0);
      setViewMode("commands");
      const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(frame);
    }
  }, [isOpen]);

  useEffect(() => {
    if (prevOpen.current && !isOpen) {
      if (editorView) {
        const frame = requestAnimationFrame(() => {
          // Leave focus alone if the command opened another input or window.
          if (!document.activeElement || document.activeElement === document.body) {
            editorView.contentDOM.focus({ preventScroll: true });
          }
        });
        prevOpen.current = isOpen;
        return () => cancelAnimationFrame(frame);
      }
    }
    prevOpen.current = isOpen;
  }, [isOpen, editorView]);

  const handleEditorAction = async (cmd: string) => {
    if (!editorView) return;
    editorView.dom.focus({ preventScroll: true });
    if (cmd === "paste") {
      try {
        const text = await readFromClipboard();
        const sel = editorView.state.selection.main;
        editorView.dispatch({
          changes: { from: sel.from, to: sel.to, insert: text },
          selection: { anchor: sel.from + text.length },
          userEvent: "input.paste",
        });
      } catch {
        void 0;
      }
    } else {
      document.execCommand(cmd);
    }
    onClose();
  };

  const handleUndo = () => {
    if (!editorView) return;
    try {
      const undoBtn = document.querySelector(".cm-content") as HTMLElement;
      if (undoBtn) {
        undoBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
      }
    } catch (e) { logger.warn("palette", "Undo failed", e); }
    onClose();
  };

  const handleRedo = () => {
    if (!editorView) return;
    try {
      const redoBtn = document.querySelector(".cm-content") as HTMLElement;
      if (redoBtn) {
        redoBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "y", code: "KeyY", ctrlKey: true, bubbles: true }));
      }
    } catch (e) { logger.warn("palette", "Redo failed", e); }
    onClose();
  };

  const revisionCommands: [RevisionPanel, string][] = [
    ["quick", "Revision Options"], ["compare", "Open Diff Viewer"], ["tracking", "Toggle Revision Tracking"],
    ["start", "Start Revision Pass"], ["previous", "Previous Revision"], ["next", "Next Revision"],
    ["commit", "Commit Revisions"],
  ];
  const target = removalTarget(editorView?.state);
  if (target && target.projectId === activeFileId && target.documentId === activeScript?.id) {
    revisionCommands.push(["remove", "Mark for Removal"]);
  }
  if (editorView?.state.selection?.main && !editorView.state.selection.main.empty) {
    revisionCommands.push(["clear", "Clear Selected Revisions"]);
  }
  const commands: CommandItem[] = [
    // File
    { id: "file-new", name: "New Project", category: "File", icon: <NoteAddIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+N", action: () => { newFile(); onClose(); } },
    { id: "file-open", name: "Open Project...", category: "File", icon: <FolderOpenIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+O", action: () => { openFile(); onClose(); } },
    {
      id: "file-recent",
      name: "Open Recent Projects...",
      category: "File",
      icon: <HistoryIcon sx={{ fontSize: 16 }} />,
      prefix: "rf.",
      action: () => {
        setViewMode("recent");
        setSearch("");
        setSelectedIndex(0);
      },
    },
    ...(!isProse && !isCanvas ? [{ id: "file-import", name: "Import Screenplay...", category: "File", icon: <DescriptionIcon sx={{ fontSize: 16 }} />, action: handleImport }] : []),
    ...(activeFile?.filePath?.toLowerCase().endsWith(".actone") ? [{
      id: "project-settings", name: "Project Settings", category: "File",
      icon: <SettingsIcon sx={{ fontSize: 16 }} />,
      action: () => {
        const path = activeFile.filePath!;
        onClose();
        void openProjectSettingsWindow({
          name: path.split(/[/\\]/).pop() || path,
          initial: readProjectDetails(activeFile.parsedDoc?.settings ?? {}, recentFiles?.find(item => item.path === path)?.thumbnailSrc),
        }, details => saveProjectDetails(activeFile.id, path, details))
          .catch(error => logger.error("project-settings", "Could not open Project Settings", error));
      },
    }] : []),
    { id: "file-save", name: "Save Project", category: "File", icon: <SaveIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+S", action: () => { saveFile(); onClose(); } },
    { id: "file-save-as", name: "Save Project As...", category: "File", icon: <FileDownloadIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+Shift+S", action: () => { saveFileAs(); onClose(); } },
    { id: "file-close", name: "Close Active Project", category: "File", icon: <DeleteIcon sx={{ fontSize: 16 }} />, shortcut: "Alt+Q", action: () => { closeFile(activeFileId); onClose(); } },
    ...(!isProse && !isCanvas && activeScript?.id && editorView && !editorView.state.readOnly
      ? revisionCommands.map(([panel, name]) => ({
        id: "revision-" + panel,
        name,
        category: "Revisions",
        icon: panel === "compare" ? <DiffViewerIcon sx={{ fontSize: 16 }} /> : <RevisionIcon sx={{ fontSize: 16 }} />,
        action: () => {
          onClose();
          if (panel === "remove" && removalTarget(editorView.state) !== target) return;
          openRevisions(activeFileId, activeScript.id!, panel);
        },
      })) : []),
    ...(isCanvas ? [
      {
        id: "canvas-export-image",
        name: "Export image...",
        category: "File",
        icon: <FileDownloadIcon sx={{ fontSize: 16 }} />,
        shortcut: "Ctrl+Shift+E",
        action: () => {
          window.dispatchEvent(new Event("actone:canvas-export-image"));
          onClose();
        },
      },
      {
        id: "canvas-reset",
        name: "Reset the canvas",
        category: "Canvas",
        icon: <DeleteIcon sx={{ fontSize: 16 }} />,
        action: async () => {
          onClose();
          const result = await confirm({
            title: "Reset the canvas",
            message: "This will clear the entire canvas. Are you sure you want to continue?",
            buttons: [
              { value: "cancel", label: "Cancel" },
              { value: "reset", label: "Reset", variant: "contained", color: "error" },
            ],
          });
          if (result === "reset") {
            window.dispatchEvent(new Event("actone:canvas-reset"));
          }
        },
      },
    ] : [
      { id: "file-preview", name: isProse ? "Preview Prose" : "Preview Script", category: "View", icon: <EyeIcon sx={{ fontSize: 16 }} />, action: () => { onOpenPreview(); onClose(); } },
      { id: "file-export-pdf", name: "Export PDF", category: "File", icon: <FileDownloadIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+P", action: () => { onOpenExportPdf(); onClose(); } },
      { id: "file-export-script", name: isProse ? "Export Prose..." : "Export Script...", category: "File", icon: <FileDownloadIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+Shift+P", action: () => { onExportScript?.(); onClose(); } },
    ]),

    // Edit
    ...(!isCanvas ? [
      { id: "edit-undo", name: "Undo", category: "Edit", icon: <ContentCutIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+Z", action: handleUndo },
      { id: "edit-redo", name: "Redo", category: "Edit", icon: <ContentCutIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+Y", action: handleRedo },
      { id: "edit-cut", name: "Cut Selected", category: "Edit", icon: <ContentCutIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+X", action: () => handleEditorAction("cut") },
      { id: "edit-copy", name: "Copy Selected", category: "Edit", icon: <ContentCopyIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+C", action: () => handleEditorAction("copy") },
      ...(!isProse && editorView ? [{
        id: "edit-copy-current-scene",
        name: "Copy Current Scene",
        category: "Edit",
        icon: <ContentCopyIcon sx={{ fontSize: 16 }} />,
        action: () => {
          const lineNumber = editorView.state.doc.lineAt(editorView.state.selection.main.head).number;
          const scene = getSceneBlockAtLine(editorView.state, lineNumber);
          if (scene) void copyToClipboard(scene.text);
          onClose();
        },
      }] : []),
      { id: "edit-paste", name: "Paste Clipboard", category: "Edit", icon: <AssignmentIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+V", action: () => handleEditorAction("paste") },
      { id: "edit-find", name: isProse ? "Find in Document" : "Find in Screenplay", category: "Edit", icon: <SearchIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+F", action: () => handleEditorAction("find") },
      ...(!isProse && editorView && activeFileId && !editorView.state.readOnly ? [{
        id: "edit-rename-character", name: "Rename Character…", category: "Edit", icon: <PersonIcon sx={{ fontSize: 16 }} />,
        action: () => {
          onClose();
          openCharacterRename("", activeFileId, scriptFileName);
        },
      }] : []),
      { id: "edit-spellcheck", name: spellcheckEnabled ? "Disable Spellcheck" : "Enable Spellcheck", category: "Edit", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setSpellcheckEnabled(!spellcheckEnabled); onClose(); } },
    ] : []),

    // View
    ...(!isCanvas ? [{
      id: "view-scenes-menu",
      name: isProse ? "Go to Heading / Chapter..." : "Go to Scene...",
      category: "Navigation",
      icon: isProse ? <BeenhereIcon sx={{ fontSize: 16 }} /> : <ViewAgendaIcon sx={{ fontSize: 16 }} />,
      prefix: "sc.",
      action: () => {
        setViewMode("scenes");
        setSearch("");
        setSelectedIndex(0);
      },
    }] : []),
    ...(!isProse && !isCanvas ? [{
      id: "view-characters-menu",
      name: "Characters & Dialogue Pass...",
      category: "Navigation",
      icon: <PersonIcon sx={{ fontSize: 16 }} />,
      prefix: "ch.",
      action: () => {
        setViewMode("characters");
        setSearch("");
        setSelectedIndex(0);
      },
    }] : []),
    ...(!isCanvas ? [{
      id: "view-markers-menu",
      name: "Markers & Notes...",
      category: "Navigation",
      icon: <BookmarkIcon sx={{ fontSize: 16 }} />,
      prefix: "mk.",
      action: () => {
        setViewMode("markers");
        setSearch("");
        setSelectedIndex(0);
      },
    }] : []),
    {
      id: "view-themes-menu",
      name: "Theme Switcher...",
      category: "Settings",
      icon: <ColorLensIcon sx={{ fontSize: 16 }} />,
      prefix: "th.",
      action: () => {
        setViewMode("themes");
        setSearch("");
        setSelectedIndex(0);
      },
    },
    ...(toggleSidebar ? [{ id: "view-toggle-sidebar", name: isSidebarOpen ? "Hide Sidebar" : "Show Sidebar", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+\\", action: () => { toggleSidebar(); onClose(); } }] : []),
    ...(!isCanvas ? [
      { id: "view-typewriter", name: typewriterMode ? "Disable Typewriter Mode" : "Enable Typewriter Mode", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setTypewriterMode(!typewriterMode); onClose(); } },
    ] : []),
    { id: "view-zen-mode", name: isZenMode ? "Disable Zen Mode" : "Enable Zen Mode", category: "View", icon: <FullscreenIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+Alt+Enter", action: () => { setIsZenMode(!isZenMode); onClose(); } },
    ...(!isCanvas ? [
      { id: "view-line-numbers", name: lineNumbersEnabled ? "Hide Line Numbers" : "Show Line Numbers", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setLineNumbersEnabled(!lineNumbersEnabled); onClose(); } },
      { id: "view-focus-mode", name: lineFocusEnabled ? "Disable Focus Mode" : "Enable Focus Mode", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setLineFocusEnabled(!lineFocusEnabled); onClose(); } },
      { id: "view-zoom-in", name: "Zoom In", category: "View", icon: <ZoomInIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+=", action: () => { setZoomLevel(zoomLevel + 10); onClose(); } },
      { id: "view-zoom-out", name: "Zoom Out", category: "View", icon: <ZoomOutIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+-", action: () => { setZoomLevel(zoomLevel - 10); onClose(); } },
      { id: "view-zoom-reset", name: `Reset Editor Scale (${zoomLevel}%)`, category: "View", icon: <RestartAltIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+0", action: () => { setZoomLevel(Number(DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL])); onClose(); } },
    ] : []),
    ...(!isProse && !isCanvas ? [
      { id: "view-structure-lines", name: structureLinesEnabled ? "Hide Structure Lines" : "Show Structure Lines", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setStructureLinesEnabled(!structureLinesEnabled); onClose(); } },
      { id: "view-hide-syntax", name: hideSyntaxEnabled ? "Show Fountain Markup" : "Hide Fountain Markup", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setHideSyntaxEnabled(!hideSyntaxEnabled); onClose(); } },
      { id: "view-timeline", name: showTimeline ? "Hide Timeline View" : "Show Timeline View", category: "View", icon: <SettingsIcon sx={{ fontSize: 16 }} />, shortcut: "Alt+T", action: () => { setShowTimeline(!showTimeline); onClose(); } },
      ...(onOpenBreakdowns ? [{ id: "view-breakdowns", name: "Open Breakdowns...", category: "View", icon: <BreakdownsIcon sx={{ fontSize: 16 }} />, action: () => { onOpenBreakdowns(); onClose(); } }] : []),
      { id: "view-xray", name: "Open X-Ray Analysis...", category: "View", icon: <BarChartIcon sx={{ fontSize: 16 }} />, action: () => { onOpenXrayModal?.(); onClose(); } },
    ] : []),
    { id: "view-snapshots", name: "Show Snapshots", category: "View", icon: <CameraIcon sx={{ fontSize: 16 }} />, shortcut: "Alt+S", action: () => { onToggleSnapshotsPanel?.(); onClose(); } },
    ...(provider !== "none" ? [
      {
        id: "view-urai-go",
        name: activeRightPane === "prompt" ? "Hide UrAI" : "Show UrAI",
        category: "View",
        icon: <UrAIIcon sx={{ fontSize: 16 }} />,
        shortcut: "Alt+M",
        action: () => {
          setActiveRightPane(activeRightPane === "prompt" ? null : "prompt");
          onClose();
        },
      }
    ] : []),

    // Format - inline formatting is universal (both prose & script)
    ...(!isCanvas ? [
      { id: "format-bold", name: "Bold Text (**)", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+B", action: () => { if (editorView) toggleInlineMarker(editorView, "**"); onClose(); } },
      { id: "format-italic", name: "Italic Text (*)", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+I", action: () => { if (editorView) toggleInlineMarker(editorView, "*"); onClose(); } },
      { id: "format-underline", name: "Underline Text (_)", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+U", action: () => { if (editorView) toggleInlineMarker(editorView, "_"); onClose(); } },
      { id: "format-highlight", name: "Highlight Text (==)", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+Shift+H", action: () => { if (editorView) toggleInlineMarker(editorView, "=="); onClose(); } },
      ...(!isProse ? [
        { id: "format-fix-formatting", name: "Fix Formatting", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, action: () => {
          if (editorView) {
            const fullText = editorView.state.doc.toString();
            const report = fixFormatting(fullText);
            if (report.formattedText !== fullText) {
              editorView.dispatch({
                changes: { from: 0, to: fullText.length, insert: report.formattedText }
              });
            }
            onFixFormattingResult?.(report);
          }
          onClose();
        } },
        { id: "format-title-page", name: "Edit Title Page...", category: "Format", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { onOpenTitlePageModal(); onClose(); } },
        { id: "format-import-structure", name: "Import Structure Template...", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, action: () => { onOpenStructureModal(); onClose(); } },
        { id: "format-renumber", name: "Renumber Scene Headings", category: "Format", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, action: () => { autoAddSceneNumbers(); onClose(); } },
        { id: "format-clear", name: "Clear Scene Numbers", category: "Format", icon: <DeleteIcon sx={{ fontSize: 16 }} />, action: () => { clearSceneNumbers(); onClose(); } },
      ] : []),
    ] : []),

    // Settings
    { id: "settings-modal", name: "Open Settings...", category: "Settings", icon: <SettingsIcon sx={{ fontSize: 16 }} />, shortcut: "Ctrl+,", action: () => { onOpenSettingsModal(); onClose(); } },
    ...(!isCanvas ? [
      { id: "settings-spellcheck", name: "Open Spellcheck Settings...", category: "Settings", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { openSettingsWindow("spellcheck"); onClose(); } },
      { id: "settings-font-prime", name: "Set Font: Courier Prime", category: "Settings", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setFontFamily("courier-prime"); onClose(); } },
      { id: "settings-font-sans", name: "Set Font: Courier Prime Sans", category: "Settings", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setFontFamily("courier-prime-sans"); onClose(); } },
      { id: "settings-paper-letter", name: "Set Paper Size: US Letter", category: "Settings", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setPaperSize("letter"); onClose(); } },
      { id: "settings-paper-a4", name: "Set Paper Size: A4", category: "Settings", icon: <SettingsIcon sx={{ fontSize: 16 }} />, action: () => { setPaperSize("a4"); onClose(); } },
    ] : []),
    ...(plugins ? [{
      id: "settings-plugins", name: "Plugin Manager", category: "Settings",
      icon: <SettingsIcon sx={{ fontSize: 16 }} />,
      action: () => { onClose(); plugins.manage(); },
    }, ...plugins.commands.map(command => ({
      id: command.id, name: command.name, category: "Plugins", subtitle: command.subtitle,
      icon: <SettingsIcon sx={{ fontSize: 16 }} />,
      action: () => { onClose(); command.run(); },
    }))] : []),
    { id: "settings-theme-manager", name: "Open Theme Manager...", category: "Settings", icon: <ColorLensIcon sx={{ fontSize: 16 }} />, action: () => { onOpenThemeManagerModal(); onClose(); } },

    // Help
    { id: "help-about", name: "About ActOne", category: "Help", icon: <HelpOutlinedIcon sx={{ fontSize: 16 }} />, action: () => { onOpenAboutWindow?.(); onClose(); } },
    { id: "wiki", name: "Wiki", category: "Help", icon: <MenuBookIcon sx={{ fontSize: 16 }} />, action: () => { void openWiki(); onClose(); } },
    { id: "help-tutorial", name: "Interactive Tutorial...", category: "Help", icon: <AutoAwesomeIcon sx={{ fontSize: 16 }} />, action: () => { openTutorialsWindow?.(); onClose(); } },
    ...(isProse
      ? [{ id: "help-markdown", name: "Markdown Syntax Guide", category: "Help", icon: <MenuBookIcon sx={{ fontSize: 16 }} />, action: () => { openUrl("https://www.markdownguide.org/basic-syntax/"); onClose(); } }]
      : !isCanvas
        ? [{ id: "help-fountain", name: "Fountain Syntax Guide", category: "Help", icon: <MenuBookIcon sx={{ fontSize: 16 }} />, action: () => { openUrl("https://fountain.io"); onClose(); } }]
        : []),
    { id: "help-bug", name: "Report a Bug", category: "Help", icon: <BugReportIcon sx={{ fontSize: 16 }} />, action: () => { onOpenBugReportModal?.(); onClose(); } },
  ];

  const proseText = activeScript?.content ?? rawText ?? "";

  const sceneItems = React.useMemo(() => {
    if (!isOpen || viewMode !== "scenes") return [];
    return buildSceneQuickActionItems({
      isProse,
      proseText,
      parsedDoc,
      pageBreaks,
      onSelectLine: (lineNumber) => {
        onClose();
        scrollToLine(lineNumber);
      },
    });
  }, [isOpen, viewMode, isProse, proseText, parsedDoc, pageBreaks, scrollToLine, onClose]);

  const recentItems = React.useMemo(() => {
    if (!isOpen || viewMode !== "recent") return [];
    return buildRecentQuickActionItems({
      recentFiles: recentFiles || [],
      onOpenFile: (path) => {
        onClose();
        openFilePath(path);
      },
    });
  }, [isOpen, viewMode, recentFiles, openFilePath, onClose]);

  const characterItems = React.useMemo(() => {
    if (!isOpen || viewMode !== "characters") return [];
    return buildCharacterQuickActionItems({
      parsedDoc,
      onSelectLine: (lineNumber) => {
        onClose();
        scrollToLine(lineNumber);
      },
    });
  }, [isOpen, viewMode, parsedDoc, scrollToLine, onClose]);

  const themeItems = React.useMemo(() => {
    if (!isOpen || viewMode !== "themes") return [];
    return buildThemeQuickActionItems({
      activeThemeId,
      customThemes,
      onSelectTheme: (newThemeId) => {
        setAppTheme(newThemeId);
        onClose();
      },
    });
  }, [isOpen, viewMode, activeThemeId, customThemes, setAppTheme, onClose]);

  const markerItems = React.useMemo(() => {
    if (!isOpen || viewMode !== "markers") return [];
    return buildMarkerQuickActionItems({
      parsedDoc,
      onSelectLine: (lineNumber) => {
        onClose();
        scrollToLine(lineNumber);
      },
    });
  }, [isOpen, viewMode, parsedDoc, scrollToLine, onClose]);

  const activeItems = React.useMemo(() => {
    switch (viewMode) {
      case "scenes":
        return sceneItems;
      case "recent":
        return recentItems;
      case "characters":
        return characterItems;
      case "themes":
        return themeItems;
      case "markers":
        return markerItems;
      default:
        return commands;
    }
  }, [viewMode, sceneItems, recentItems, characterItems, themeItems, markerItems, commands]);


    const handleSearchChange = (val: string) => {
    if (viewMode === "commands") {
      const match = detectQuickActionPrefix(val);
      if (match && (!isCanvas || match.type === "recent" || match.type === "themes")) {
        setViewMode(match.type);
        setSearch(match.query);
        setSelectedIndex(0);
        return;
      }
    }
    setSearch(val);
    setSelectedIndex(0);
  };

  const filteredCommands = !isOpen ? [] : search.trim() === ""
    ? activeItems
    : activeItems
        .map((cmd) => {
          if (viewMode !== "commands") {
            let bestScore = fuzzyQuickActionScore(search, cmd.name);
            if (cmd.badge) {
              const cleanBadge = cmd.badge.replace(/^#/, "");
              if (cleanBadge.toLowerCase() === search.toLowerCase().trim()) bestScore = Math.max(bestScore, 2000);
              else if (cleanBadge.toLowerCase().startsWith(search.toLowerCase().trim())) bestScore = Math.max(bestScore, 1200);
            }
            if (cmd.category && viewMode === "scenes") {
              const catScore = fuzzyQuickActionScore(search, cmd.category);
              if (catScore > 0) bestScore = Math.max(bestScore, catScore + 10);
            }
            if (cmd.subtitle) {
              const synScore = fuzzyQuickActionScore(search, cmd.subtitle);
              if (synScore > 0) bestScore = Math.max(bestScore, synScore - 30);
            }
            if (cmd.tags) {
              for (const tag of cmd.tags) {
                const tScore = fuzzyQuickActionScore(search, tag);
                if (tScore > 0) bestScore = Math.max(bestScore, tScore + 40);
              }
            }
            return { cmd, score: bestScore };
          }
          return {
            cmd,
            score: fuzzyScore(search, cmd.name) + fuzzyScore(search, cmd.category) + (cmd.subtitle ? fuzzyScore(search, cmd.subtitle) * 0.5 : 0),
          };
        })
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score)
        .map(({ cmd }) => cmd);

  const groupedCommands: { [category: string]: CommandItem[] } = {};
  filteredCommands.forEach((cmd) => {
    if (!groupedCommands[cmd.category]) {
      groupedCommands[cmd.category] = [];
    }
    groupedCommands[cmd.category].push(cmd);
  });

  const flatGroupedList = Object.keys(groupedCommands).flatMap(
    (cat) => groupedCommands[cat]
  );

  useEffect(() => {
    if (selectedIndex >= flatGroupedList.length) {
      setSelectedIndex(Math.max(0, flatGroupedList.length - 1));
    }
  }, [flatGroupedList.length, selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, flatGroupedList.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + flatGroupedList.length) % Math.max(1, flatGroupedList.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (flatGroupedList[selectedIndex]) {
        flatGroupedList[selectedIndex].action();
      }
    } else if (e.key === "Backspace" && search === "" && viewMode !== "commands") {
      e.preventDefault();
      setViewMode("commands");
      setSelectedIndex(0);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const selectedElement = container.querySelector(
      `[data-index="${selectedIndex}"]`
    ) as HTMLElement | null;
    if (selectedElement) {
      const elemTop = selectedElement.offsetTop;
      const elemBottom = elemTop + selectedElement.offsetHeight;
      if (elemTop < container.scrollTop) {
        container.scrollTop = elemTop;
      } else if (elemBottom > container.scrollTop + container.clientHeight) {
        container.scrollTop = elemBottom - container.clientHeight;
      }
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  let currentFlatIndex = 0;

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      scroll="paper"
      disableScrollLock
      hideBackdrop
      sx={{ zIndex: 1000000 }}
      slotProps={{
        paper: {
          sx: {
            borderRadius: '0px',
            overflow: "hidden",
            backgroundColor: theme.palette.background.paper,
            border: "1px solid",
            borderColor: isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.1)",
            boxShadow: isDark
              ? "0 20px 48px -8px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.08)"
              : "0 20px 48px -8px rgba(0, 0, 0, 0.2), 0 0 0 1px rgba(0, 0, 0, 0.04)",
            backgroundImage: "none",
            color: theme.palette.text.primary,
            cursor: "none",
          },
        },
      }}
    >
      <Box data-tour-palette sx={{ p: 1.5, pb: 1 }}>
        <TextField
          inputRef={inputRef}
          placeholder={
            viewMode === "commands"
              ? isCanvas
                ? "Type a command or search... (rf. recent, th. themes)"
                : "Type a command or search... (sc. scenes, rf. recent, ch. characters, th. themes, mk. markers)"
              : (QUICK_ACTION_PREFIXES.find((p) => p.type === viewMode)?.placeholder || "Search...")
          }
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          onKeyDown={handleKeyDown}
          fullWidth
          size="small"
          slotProps={{
            input: {
              autoComplete: "off",
              sx: {
                fontSize: "0.88rem",
                "& fieldset": { border: "none" },
                "&:hover fieldset": { border: "none" },
                "&.Mui-focused fieldset": { border: "none" },
                bgcolor: isDark ? `${theme.palette.text.primary}12` : `${theme.palette.text.primary}08`,
                borderRadius: '0px',
                px: 1.5,
                py: 0.3,
                color: theme.palette.text.primary,
                "& input": { color: theme.palette.text.primary },
                "& input::placeholder": { color: theme.palette.text.secondary, opacity: 0.6 },
              },
              startAdornment: (
                <Box sx={{ display: "flex", alignItems: "center", mr: 1.2 }}>
                  {viewMode !== "commands" ? (
                    <IconButton
                      size="small"
                      onClick={() => { setViewMode("commands"); setSelectedIndex(0); }}
                      aria-label="Back to commands"
                      sx={{ p: 0.25, mr: 0.5, color: "var(--button-color, primary.main)" }}
                    >
                      <ArrowBackIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  ) : (
                    <Box sx={{ display: "flex", color: "var(--button-color, primary.main)" }}>
                      <SearchIcon sx={{ fontSize: 20 }} />
                    </Box>
                  )}
                </Box>
              ),
            },
          }}
        />
      </Box>

      <DialogContent dividers sx={{ p: 0, maxHeight: "50vh" }} ref={containerRef}>
        {flatGroupedList.length === 0 ? (
          <Typography color="text.secondary" sx={{ p: 3, textAlign: "center", fontSize: 13 }}>
            {(() => {
              if (viewMode === "commands") {
                return `No results found for "${search}"`;
              }
              const prefixMeta = QUICK_ACTION_PREFIXES.find((p) => p.type === viewMode);
              if (activeItems.length === 0) {
                return prefixMeta?.emptyText || "No items found";
              }
              return `No matching items for "${search}"`;
            })()}
          </Typography>
        ) : (
          <List disablePadding sx={{ px: 1, py: 0.5 }}>
            {Object.keys(groupedCommands).map((cat) => (
              <Box key={cat}>
                <ListSubheader
                  sx={{
                    position: "sticky",
                    top: 0,
                    bgcolor: theme.palette.background.paper,
                    color: "text.secondary",
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    py: 0.5,
                    px: 1.5,
                    lineHeight: "24px",
                    zIndex: 10,
                    borderBottom: "1px solid",
                    borderColor: isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.04)",
                  }}
                >
                  {cat}
                </ListSubheader>
                {groupedCommands[cat].map((cmd) => {
                  const index = currentFlatIndex++;
                  const isSelected = index === selectedIndex;
                  return (
                    <ListItemButton
                      key={cmd.id}
                      data-index={index}
                      selected={isSelected}
                      onClick={cmd.action}
                      onMouseEnter={() => setSelectedIndex(index)}
                      sx={{
                        py: 0.8,
                        px: 1.5,
                        my: 0.25,
                        gap: 1.2,
                        transition: "var(--motion-interactive)",
                        "&.Mui-selected": {
                          backgroundColor: `${theme.palette.primary.main}20`,
                        },
                        "&:hover": {
                          backgroundColor: `${theme.palette.primary.main}12`,
                        },
                      }}
                    >
                      <ListItemIcon sx={{ minWidth: "auto", color: isSelected ? "var(--button-color)" : "text.secondary" }}>
                        {cmd.icon}
                      </ListItemIcon>
                      <ListItemText
                        primary={
                          <Box sx={{ display: "flex", alignItems: "center", gap: 1, overflow: "hidden" }}>
                            {cmd.badge && (
                              <Typography
                                component="span"
                                sx={{
                                  bgcolor: isSelected
                                    ? "primary.main"
                                    : isDark
                                    ? "rgba(255, 255, 255, 0.08)"
                                    : "rgba(0, 0, 0, 0.06)",
                                  color: isSelected ? "#fff" : "text.secondary",
                                  px: 0.7,
                                  py: 0.1,
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  fontFamily: "monospace",
                                  flexShrink: 0,
                                }}
                              >
                                {cmd.badge}
                              </Typography>
                            )}
                            <Typography
                              variant="body2"
                              sx={{
                                fontWeight: isSelected ? 600 : 400,
                                fontSize: "0.84rem",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {cmd.name}
                            </Typography>
                          </Box>
                        }
                        secondary={cmd.subtitle ? (
                          <Typography variant="caption" sx={{ fontSize: "0.72rem", color: "text.secondary", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 260 }}>
                            {cmd.subtitle}
                          </Typography>
                        ) : undefined}
                      />
                      {cmd.tags && cmd.tags.length > 0 && (
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, flexShrink: 0 }}>
                          {cmd.tags.map((tag) => (
                            <Chip
                              key={tag}
                              label={tag}
                              size="small"
                              variant="outlined"
                              sx={{ fontSize: 9, height: 17, fontFamily: "monospace", opacity: 0.8, borderColor: "divider" }}
                            />
                          ))}
                        </Box>
                      )}
                      {(cmd.prefix || cmd.shortcut) && (
                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.6, flexShrink: 0 }}>
                          {cmd.prefix && (
                            <Chip
                              label={cmd.prefix}
                              size="small"
                              variant="outlined"
                              sx={{
                                fontSize: 9.5,
                                height: 18,
                                fontFamily: "monospace",
                                fontWeight: 700,
                                opacity: 0.9,
                                borderColor: "divider",
                                bgcolor: isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(0, 0, 0, 0.04)",
                                color: "text.secondary",
                              }}
                            />
                          )}
                          {cmd.shortcut && (
                            <Chip
                              label={cmd.shortcut}
                              size="small"
                              variant="outlined"
                              sx={{
                                fontSize: 9.5,
                                height: 18,
                                fontFamily: "monospace",
                                opacity: 0.85,
                                borderColor: "divider",
                              }}
                            />
                          )}
                        </Box>
                      )}
                    </ListItemButton>
                  );
                })}
              </Box>
            ))}
          </List>
        )}
      </DialogContent>

      <Divider />

      <Box sx={{ px: 2, py: 1, display: "flex", justifyContent: "space-between", alignItems: "center", bgcolor: isDark ? `${theme.palette.background.default}66` : "action.hover", color: theme.palette.text.secondary }}>
        <Box sx={{ display: "flex", gap: 1.5 }}>
          <Typography variant="caption" color="text.secondary">
            <Typography variant="caption" component="span" sx={{ fontFamily: "monospace", fontWeight: 700, bgcolor: isDark ? `${theme.palette.text.primary}1a` : "action.selected", color: theme.palette.text.primary, px: 0.6, py: 0.2}}>↑↓</Typography> navigate
          </Typography>
          <Typography variant="caption" color="text.secondary">
            <Typography variant="caption" component="span" sx={{ fontFamily: "monospace", fontWeight: 700, bgcolor: isDark ? `${theme.palette.text.primary}1a` : "action.selected", color: theme.palette.text.primary, px: 0.6, py: 0.2}}>Enter</Typography> run
          </Typography>
          <Typography variant="caption" color="text.secondary">
            <Typography variant="caption" component="span" sx={{ fontFamily: "monospace", fontWeight: 700, bgcolor: isDark ? `${theme.palette.text.primary}1a` : "action.selected", color: theme.palette.text.primary, px: 0.6, py: 0.2}}>Esc</Typography> {viewMode !== "commands" ? "back" : "close"}
          </Typography>
        </Box>
        <Typography variant="caption" sx={{ fontWeight: 600, opacity: 0.7 }}>
          {viewMode === "commands"
            ? "ActOne Palette"
            : QUICK_ACTION_PREFIXES.find((p) => p.type === viewMode)?.title || "Quick Action"}
        </Typography>
      </Box>
    </Dialog>
  );
});

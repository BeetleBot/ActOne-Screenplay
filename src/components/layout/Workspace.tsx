import { PanelHeader } from "../ui/PanelHeader";
import { Splitter } from "../ui/Splitter";
import { Panel } from "../ui/Panel";
import { motion } from "../../theme/motion";
import { useMotionPresence } from "../../hooks/useMotionPresence";
import { LandingPad } from "./LandingPad";
import { WindowLoading } from "../WindowLoading";
import { DocumentLoadingGate } from "../DocumentLoadingGate";
import React, { lazy, Suspense, useState, useEffect } from "react";
import { useUI, useEditor, useFileActions, useWorkspaceMetadata } from "../../context";
import Box from "@mui/material/Box";
import Alert from "@mui/material/Alert";

import { SidebarViews } from "../SidebarViews";
import { RightPane } from "../RightPane";
import { paneTransition, reducedPaneMotion } from "../paneMotion";
import { ScriptEditor } from "../ScriptEditor";
import type { RegisterPreviewExit } from "../PdfExportPreview";
import Typography from "@mui/material/Typography";

import { ErrorBoundary } from "../ErrorBoundary";

const PluginPane=lazy(()=>import("../../plugins/Surfaces").then(m=>({default:m.PluginPane})));
const SearchPanel = lazy(() => import("../SearchPanel").then(module => ({ default: module.SearchPanel })));
const CharacterRenamePane = lazy(() => import("../CharacterRenamePane").then(module => ({ default: module.CharacterRenamePane })));
const CanvasEditor = lazy(() => import("../CanvasEditor").then(module => ({ default: module.CanvasEditor })));
const EditorPdfPreview = lazy(() => import("../EditorPdfPreview").then(module => ({ default: module.EditorPdfPreview })));
const ProseEditor = lazy(() => import("../ProseEditor").then(module => ({ default: module.ProseEditor })));
const UrAIChatPane = lazy(() => import("../ai/UrAIChatPane").then(module => ({ default: module.UrAIChatPane })));
const StructureImportModal = lazy(() => import("../StructureImportModal").then(module => ({ default: module.StructureImportModal })));

interface WorkspaceProps {
  isSidebarOpen: boolean;
  previewOpen?: boolean;
  onClosePreview?: () => void;
  registerPreviewExit?: RegisterPreviewExit;
  exportOptionsOpen?: boolean;
  onCloseExportOptions?: () => void;
}

export const Workspace = React.memo<WorkspaceProps>(({
  isSidebarOpen, previewOpen, onClosePreview, registerPreviewExit,
  exportOptionsOpen = false, onCloseExportOptions,
}) => {
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [showStructureModal, setShowStructureModal] = useState(false);
  const [previewOptionsContainer, setPreviewOptionsContainer] = useState<HTMLDivElement | null>(null);
  const [previewSettingsContainer, setPreviewSettingsContainer] = useState<HTMLDivElement | null>(null);
  const { paperSize, activeTab, zoomLevel, isZenMode, typewriterMode, activeRightPane, setActiveRightPane, sidebarWidth, setSidebarWidth, characterRenameRequest } = useUI();

  const { editorView } = useEditor();
  const { addScript, importScript, prepareDocument } = useFileActions();
  const { hasNoScripts, isProse: isMarkdown, scripts, activeScriptIndex, activeFileId, scriptFileName, documentLoadError } = useWorkspaceMetadata();
  const isCanvas = scripts[activeScriptIndex]?.type === "canvas";
  const previewActive = !!previewOpen && !hasNoScripts && !isCanvas && !documentLoadError;
  const exportActive = !!exportOptionsOpen && !hasNoScripts && !isCanvas && !documentLoadError;
  const pdfViewActive = previewActive || exportActive;
  const showPreviewSettings = exportActive;
  const renameOpen = activeRightPane === "rename-character" && !!characterRenameRequest &&
    characterRenameRequest.fileId === activeFileId && characterRenameRequest.scriptFileName === scriptFileName && !isMarkdown && !isCanvas && !hasNoScripts && !documentLoadError;
  useEffect(() => {
    if (activeRightPane === "rename-character" && !renameOpen) setActiveRightPane(null);
  }, [activeRightPane, renameOpen, setActiveRightPane]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!previewOpen && e.key === "Escape") {
        const activeEl = document.activeElement;
        const isEditorFocused = activeEl && (activeEl.classList.contains("cm-content") || activeEl.closest(".cm-editor") !== null);
        if (!isEditorFocused) {
          const isModalOpen = document.querySelector(".MuiDialog-root") || document.querySelector(".cp-overlay");
          if (!isModalOpen) {
            e.preventDefault();
            if (activeEl instanceof HTMLElement) activeEl.blur();
            editorView?.focus();
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editorView, previewOpen]);



  useEffect(() => {
    const el = document.getElementById("editor-workspace") as HTMLElement | null;
    if (!el) return;
    const SCROLLBAR_W = 14;
    let dragging = false;
    let trackTop = 0;
    let trackHeight = 0;
    let thumbHeight = 0;
    let maxScroll = 0;

    const getThumbHeight = () => {
      if (el.scrollHeight <= el.clientHeight) return el.clientHeight;
      const ratio = el.clientHeight / el.scrollHeight;
      return Math.max(28, Math.min(el.clientHeight * ratio, el.clientHeight - 20));
    };

    const onDown = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const isOnScrollbar = e.clientX >= rect.right - SCROLLBAR_W && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (!isOnScrollbar || el.scrollHeight <= el.clientHeight) return;
      const thumbH = getThumbHeight();
      const scrollRatio = el.scrollTop / (el.scrollHeight - el.clientHeight);
      const thumbTop = rect.top + scrollRatio * (rect.height - thumbH);
      const thumbBottom = thumbTop + thumbH;
      const clickedOnThumb = e.clientY >= thumbTop && e.clientY <= thumbBottom;
      if (!clickedOnThumb) return;
      dragging = true;
      trackTop = rect.top;
      trackHeight = rect.height;
      thumbHeight = thumbH;
      maxScroll = el.scrollHeight - el.clientHeight;
      (e as unknown as { preventDefault: () => void }).preventDefault?.();
      document.body.style.userSelect = "none";
    };

    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      const thumbH = thumbHeight;
      const trackH = trackHeight;
      const maxThumbTop = trackH - thumbH;
      if (maxThumbTop <= 0) return;
      let thumbTopDesired = e.clientY - trackTop - thumbH / 2;
      thumbTopDesired = Math.max(0, Math.min(maxThumbTop, thumbTopDesired));
      const scrollRatio = thumbTopDesired / maxThumbTop;
      const nextTop = scrollRatio * maxScroll;
      el.scrollTop = nextTop;
      const thumbTopNow = trackTop + scrollRatio * maxThumbTop;
      const thumbMiddleNow = thumbTopNow + thumbH / 2;
      const beyondTop = e.clientY < trackTop;
      const beyondBottom = e.clientY > trackTop + trackH;
      if (beyondTop || beyondBottom) {
        const distToMiddle = Math.abs(e.clientY - thumbMiddleNow);
        if (distToMiddle > thumbH / 2) return;
      }
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      document.body.style.userSelect = "";
    };

    el.addEventListener("mousedown", onDown, true);
    window.addEventListener("mousemove", onMove, true);
    window.addEventListener("mouseup", onUp, true);
    return () => {
      el.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("mouseup", onUp, true);
    };
  }, []);

  const isSidebarVisible = isSidebarOpen && !isZenMode;
  // Keep the content beyond the width transition so paint and teardown cannot race.
  const sidebarPresent = useMotionPresence(isSidebarVisible, motion.duration.smooth);
  const effectiveSidebarWidth = isSidebarVisible ? sidebarWidth : 0;

  return (
    <Box
      className="app-workspace"
      sx={{
        display: 'flex',
        flex: 1,
        overflowX: 'auto', overflowY: 'hidden',
        '@media (max-width: 720px)': {
          flexDirection: 'column', overflowY: 'auto',
          '& > .sidebar-resizer, & > .right-pane-resizer': { display: 'none' },
          '& > .sidebar': { width: '100%', minWidth: 0, maxWidth: '100%', height: isSidebarVisible ? 'clamp(100px, 30%, 200px)' : 0 },
          '& .sidebar-content, & > .right-pane > div:last-child': { width: '100%', minWidth: 0, maxWidth: '100%' },
          '& > .editor-container': { minHeight: 'min(220px, 100%)' },
          '& > .right-pane[aria-hidden="false"]': { order: -1, width: '100%', minWidth: 0, maxWidth: '100%', height: '100%' },
        },
        bgcolor: 'background.paper',
        border: 'none',
        position: 'relative',
      }}
    >
      <Panel
        id="sidebar-container"
        className="sidebar"
        elevation={0}
        tabIndex={-1}
        inert={!isSidebarVisible}
        sx={{
          width: effectiveSidebarWidth,
          minWidth: effectiveSidebarWidth,
          maxWidth: effectiveSidebarWidth,
          flexShrink: 0,
          flexGrow: 0,
          outline: 'none',
          m: 0,
          borderRadius: 0,
          border: 'none',
          boxShadow: 'none',
          bgcolor: 'background.paper',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          pointerEvents: isSidebarVisible ? 'auto' : 'none',
          transition: isDragging ? "none" : paneTransition,
          ...reducedPaneMotion,
          "--pane-duration": isSidebarVisible ? "var(--duration-smooth)" : "var(--duration-normal)",
        }}
        onMouseDown={(e) => {
          const target = e.target as HTMLElement;
          if (target.tagName !== "INPUT" && target.tagName !== "TEXTAREA" && target.tagName !== "SELECT" &&
            target.tagName !== "BUTTON" && !target.closest("button") && !target.closest("input") &&
            !target.closest("textarea") && !target.closest("select") && target.contentEditable !== "true") {
            e.currentTarget.focus();
          }
        }}
      >
        <Box className="sidebar-content" sx={{ width: sidebarWidth, minWidth: sidebarWidth, maxWidth: sidebarWidth, flexShrink: 0, alignSelf: "flex-start", height: '100%', overflow: 'auto' }}>
          <ErrorBoundary name="sidebar">
            {sidebarPresent && <Box key={activeTab} sx={{ height: "100%" }}><SidebarViews activeTab={activeTab} /></Box>}
          </ErrorBoundary>
        </Box>
      </Panel>
      <Splitter side="left" open={isSidebarVisible} width={sidebarWidth} resize={setSidebarWidth} onDrag={setIsDragging} />

      <Box
        className="editor-container"
        sx={{
          flex: 1, minWidth: "min(320px, 100%)",
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          bgcolor: 'var(--bg-editor-wrapper)',
          borderRadius: 0,
        }}
      >



        {hasNoScripts ? (
          <>
            <LandingPad create={type => void addScript(undefined, type)}
              importFile={() => void importScript()} showTemplates={() => setShowStructureModal(true)} />
            {showStructureModal && (
              <Suspense fallback={<WindowLoading />}>
                <StructureImportModal onClose={() => setShowStructureModal(false)} />
              </Suspense>
            )}
          </>
        ) : (
          <Box
            id="editor-workspace"
            className={`editor-scroll-area ${typewriterMode ? 'typewriter-active' : ''}`}
            inert={pdfViewActive}
            sx={{ flex: 1, overflow: 'auto', visibility: pdfViewActive ? 'hidden' : 'visible', opacity: pdfViewActive ? 0 : 1, transition: pdfViewActive ? 'none' : "opacity var(--duration-normal) var(--ease-glide)" }}
            onMouseDown={(e) => {
              const target = e.target as HTMLElement;
              if (target.id === "editor-workspace" || target.classList.contains("editor-paper")) {
                e.preventDefault();
                editorView?.focus();
              }
            }}
          >
            <Box
              className={isCanvas ? "canvas-paper" : `editor-paper paper-${paperSize}`}
              style={{
                '--editor-zoom': zoomLevel / 100,
              } as React.CSSProperties}
            >
              <DocumentLoadingGate key={`${activeFileId}:${scripts[activeScriptIndex]?.fileName ?? activeScriptIndex}`} ready onPresented={prepareDocument}>
                {documentLoadError ? <Alert severity="error">{documentLoadError}</Alert> : isCanvas ? (
                  <ErrorBoundary name="canvas">
                    <Suspense fallback={<WindowLoading embedded spinning label="Loading canvas" />}>
                      <CanvasEditor key={`${activeFileId}:${scripts[activeScriptIndex]?.fileName}`} />
                    </Suspense>
                  </ErrorBoundary>
                ) : isMarkdown ? (
                  <ErrorBoundary name="prose-editor"><Suspense fallback={<WindowLoading />}><ProseEditor /></Suspense></ErrorBoundary>
                ) : (
                  <ErrorBoundary name="editor"><ScriptEditor /></ErrorBoundary>
                )}
              </DocumentLoadingGate>
            </Box>
          </Box>
        )}
        {pdfViewActive && (
          <Box sx={{ position: "absolute", inset: 0, display: "flex", animation: "actone-fade var(--duration-smooth) var(--ease-glide) both" }}>
            <ErrorBoundary name="page-preview">
              <Suspense fallback={<WindowLoading embedded />}>
                <EditorPdfPreview
                  key={`${activeFileId}:${scripts[activeScriptIndex]?.fileName ?? activeScriptIndex}`}
                  settingsContainer={showPreviewSettings ? previewSettingsContainer : null}
                  optionsContainer={showPreviewSettings ? null : previewOptionsContainer}
                  onClosePreview={showPreviewSettings ? onCloseExportOptions : onClosePreview}
                  registerPreviewExit={registerPreviewExit}
                />
              </Suspense>
            </ErrorBoundary>
          </Box>
        )}
      </Box>

      <RightPane
        type={showPreviewSettings ? "preview" : previewActive ? "preview-options" : activeRightPane ?? "closed"}
        isOpen={pdfViewActive || (!pdfViewActive && (!!activeRightPane?.startsWith("plugin:") || activeRightPane === "search" || activeRightPane === "prompt" || renameOpen))}
        onClose={pdfViewActive ? undefined : () => setActiveRightPane(null)}
        errorBoundaryName={showPreviewSettings ? "preview-settings" : activeRightPane === "prompt" ? "prompt-pane" : renameOpen ? "character-rename-pane" : "search-pane"}
        ariaLabel={activeRightPane?.startsWith("plugin:")?"Plugin panel":showPreviewSettings ? "Preview settings" : previewActive ? "Preview Options" : activeRightPane === "prompt" ? "UrAI Chat" : renameOpen ? "Rename Character" : "Find and Replace"}
      >
        {showPreviewSettings ? (
          <>
            <PanelHeader><Typography component="h2">Export PDF</Typography></PanelHeader>
            <Box ref={setPreviewSettingsContainer} sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }} />
          </>
        ) : previewActive ? (
          <>
            <PanelHeader><Typography component="h2">Preview Options</Typography></PanelHeader>
            <Box ref={setPreviewOptionsContainer} sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }} />
          </>
        ) : (
          <Suspense fallback={<WindowLoading embedded />}>
            {activeRightPane?.startsWith("plugin:")&&<PluginPane id={activeRightPane.slice(7)}/>}
            {activeRightPane === "search" && <SearchPanel />}
            {renameOpen && characterRenameRequest && <CharacterRenamePane key={characterRenameRequest.id} request={characterRenameRequest} />}
            {activeRightPane === "prompt" && <UrAIChatPane />}
          </Suspense>
        )}
      </RightPane>
    </Box>
  );
});


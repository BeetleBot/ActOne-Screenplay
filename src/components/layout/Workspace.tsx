import { motion } from "../../theme/motion";
import { useMotionPresence } from "../../hooks/useMotionPresence";
import Button from "@mui/material/Button";
import { WindowLoading } from "../WindowLoading";
import { DocumentLoadingGate } from "../DocumentLoadingGate";
import React, { lazy, Suspense, useState, useEffect } from "react";
import { useUI, useEditor, useFileActions, useWorkspaceMetadata } from "../../context";
import { alpha } from "@mui/material/styles";
import Box from "@mui/material/Box";
import Alert from "@mui/material/Alert";
import Paper from "@mui/material/Paper";
import { SidebarViews } from "../SidebarViews";
import { RightPane } from "../RightPane";
import { paneHandleTransition, paneTransition, reducedPaneMotion } from "../paneMotion";
import { ScriptEditor } from "../ScriptEditor";
import type { RegisterPreviewExit } from "../PdfExportPreview";
import Typography from "@mui/material/Typography";
import { DescriptionIcon, MenuBookIcon, UploadIcon } from "../Icons";
import { ThemeLogo } from "../ThemeLogo";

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
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const activityBarWidth = 48;
      const newWidth = Math.max(200, Math.min(e.clientX - activityBarWidth, 800));
      setSidebarWidth(newWidth);
    };
    const handleMouseUp = () => { setIsDragging(false); document.body.style.cursor = 'default'; };

    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = 'col-resize';
    }
    return () => { document.removeEventListener("mousemove", handleMouseMove); document.removeEventListener("mouseup", handleMouseUp); };
  }, [isDragging]);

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
      <Paper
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
            {sidebarPresent && <Box key={activeTab} sx={{ height: "100%", animation: "actone-fade var(--duration-normal) var(--ease-glide) both" }}><SidebarViews activeTab={activeTab} /></Box>}
          </ErrorBoundary>
        </Box>
      </Paper>
      <Box
        className="sidebar-resizer"
        onMouseDown={() => setIsDragging(true)}
        sx={{
          width: isSidebarVisible ? 4 : 0,
          opacity: isSidebarVisible ? 1 : 0,
          pointerEvents: isSidebarVisible ? "auto" : "none",
          cursor: 'col-resize',
          flexShrink: 0,
          my: 1,
          borderRadius: '0px',
          '&:hover': { bgcolor: 'primary.main', opacity: 0.5 },
          transition: isDragging ? "none" : paneHandleTransition,
          "--pane-duration": isSidebarVisible ? "var(--duration-smooth)" : "var(--duration-normal)",
          ...reducedPaneMotion,
        }}
      />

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
          <Box
            id="landing-pad"
            sx={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              minHeight: 0, overflowY: 'auto',
              flexDirection: 'column',
              userSelect: 'none',
              p: 3,
            }}
          >
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2.5,
                my: 'auto', flexShrink: 0, maxWidth: 480,
                width: '100%',
              }}
            >
              {/* Header */}
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                <Box
                  sx={{
                    width: 60,
                    height: 60,
                    color: 'text.primary',
                    mb: 0.25,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ThemeLogo variant="solid" />
                </Box>
                <Typography
                  sx={{
                    fontWeight: 700,
                    fontSize: '1.15rem',
                    color: 'text.primary',
                    letterSpacing: '-0.015em',
                  }}
                >
                  ActOne Screenplay
                </Typography>
                <Typography
                  sx={{
                    color: 'text.secondary',
                    fontSize: '0.815rem',
                    mt: 0.5,
                  }}
                >
                  Create or import documents for this project
                </Typography>
              </Box>

              {/* Native Action Panel */}
              <Box
                sx={{
                  width: '100%',
                  borderRadius: '0px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
                  p: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.75,
                }}
              >
                {/* Row 1: Screenplay */}
                <Box
                  component="button"
                  type="button"
                  onClick={() => addScript(undefined, "fountain")}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.5,
                    border: '1px solid',
                    borderColor: 'transparent',
                    borderRadius: '0px',
                    bgcolor: 'transparent',
                    color: 'text.primary',
                    cursor: 'pointer',
                    textAlign: 'left',
                    font: 'inherit',
                    transition: 'var(--motion-interactive)',
                    '&:hover': {
                      bgcolor: 'action.hover',
                      borderColor: 'divider',
                      transform: 'translateY(-1px)',
                    },
                    '&:active': {
                      transform: 'scale(0.99)',
                    },
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ color: 'primary.main', display: 'flex', alignItems: 'center', p: 1, borderRadius: '0px', bgcolor: (t) => alpha(t.palette.primary.main, 0.1) }}>
                      <DescriptionIcon sx={{ fontSize: 20 }} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontWeight: 600, fontSize: '0.88rem', color: 'text.primary', lineHeight: 1.3 }}>
                        New Screenplay
                      </Typography>
                      <Typography sx={{ color: 'text.secondary', fontSize: '0.76rem', lineHeight: 1.3, mt: 0.25 }}>
                        Fountain format with automatic screenplay pagination
                      </Typography>
                    </Box>
                  </Box>
                  <Box
                    sx={{
                      px: 1,
                      py: 0.35,
                      borderRadius: '0px',
                      fontSize: '0.72rem',
                      fontFamily: '"Courier Prime", monospace',
                      fontWeight: 600,
                      color: 'text.secondary',
                      bgcolor: 'action.hover',
                      border: '1px solid',
                      borderColor: 'divider',
                      lineHeight: 1.3,
                      letterSpacing: '0.02em',
                      flexShrink: 0,
                    }}
                  >
                    .fountain
                  </Box>
                </Box>

                {/* Row 2: Prose */}
                <Box
                  component="button"
                  type="button"
                  onClick={() => addScript(undefined, "markdown")}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.5,
                    border: '1px solid',
                    borderColor: 'transparent',
                    borderRadius: '0px',
                    bgcolor: 'transparent',
                    color: 'text.primary',
                    cursor: 'pointer',
                    textAlign: 'left',
                    font: 'inherit',
                    transition: 'var(--motion-interactive)',
                    '&:hover': {
                      bgcolor: 'action.hover',
                      borderColor: 'divider',
                      transform: 'translateY(-1px)',
                    },
                    '&:active': {
                      transform: 'scale(0.99)',
                    },
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ color: 'primary.main', display: 'flex', alignItems: 'center', p: 1, borderRadius: '0px', bgcolor: (t) => alpha(t.palette.primary.main, 0.1) }}>
                      <MenuBookIcon sx={{ fontSize: 20 }} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontWeight: 600, fontSize: '0.88rem', color: 'text.primary', lineHeight: 1.3 }}>
                        New Prose Document
                      </Typography>
                      <Typography sx={{ color: 'text.secondary', fontSize: '0.76rem', lineHeight: 1.3, mt: 0.25 }}>
                        Markdown format for treatments, chapters, and notes
                      </Typography>
                    </Box>
                  </Box>
                  <Box
                    sx={{
                      px: 1,
                      py: 0.35,
                      borderRadius: '0px',
                      fontSize: '0.72rem',
                      fontFamily: '"Courier Prime", monospace',
                      fontWeight: 600,
                      color: 'text.secondary',
                      bgcolor: 'action.hover',
                      border: '1px solid',
                      borderColor: 'divider',
                      lineHeight: 1.3,
                      letterSpacing: '0.02em',
                      flexShrink: 0,
                    }}
                  >
                    .md
                  </Box>
                </Box>

                <Box component="button" type="button" onClick={() => void addScript(undefined, "canvas")}
                  sx={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', p: 1.5,
                    border: '1px solid', borderColor: 'transparent', borderRadius: '0px', bgcolor: 'transparent',
                    color: 'text.primary', cursor: 'pointer', textAlign: 'left', font: 'inherit', transition: 'var(--motion-interactive)',
                    '&:hover': { bgcolor: 'action.hover', borderColor: 'divider', transform: 'translateY(-1px)' },
                    '&:active': { transform: 'scale(0.99)' } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ color: 'primary.main', display: 'flex', alignItems: 'center', p: 1, borderRadius: '0px', bgcolor: (t) => alpha(t.palette.primary.main, 0.1) }}>
                      <DescriptionIcon sx={{ fontSize: 20 }} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontWeight: 600, fontSize: '0.88rem', color: 'text.primary', lineHeight: 1.3 }}>New Canvas File</Typography>
                      <Typography sx={{ color: 'text.secondary', fontSize: '0.76rem', lineHeight: 1.3, mt: 0.25 }}>Plan your story with notes, shapes, and pictures</Typography>
                    </Box>
                  </Box>
                  <Box sx={{ px: 1, py: 0.35, borderRadius: '0px', fontSize: '0.72rem', fontWeight: 600, color: 'text.secondary', bgcolor: 'action.hover', border: '1px solid', borderColor: 'divider', flexShrink: 0 }}>Canvas</Box>
                </Box>
                {/* Import files */}
                <Box
                  component="button"
                  type="button"
                  onClick={() => void importScript()}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.5,
                    border: '1px solid',
                    borderColor: 'transparent',
                    borderRadius: '0px',
                    bgcolor: 'transparent',
                    color: 'text.primary',
                    cursor: 'pointer',
                    textAlign: 'left',
                    font: 'inherit',
                    transition: 'var(--motion-interactive)',
                    '&:hover': {
                      bgcolor: 'action.hover',
                      borderColor: 'divider',
                      transform: 'translateY(-1px)',
                    },
                    '&:active': {
                      transform: 'scale(0.99)',
                    },
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ color: 'primary.main', display: 'flex', alignItems: 'center', p: 1, borderRadius: '0px', bgcolor: (t) => alpha(t.palette.primary.main, 0.1) }}>
                      <UploadIcon sx={{ fontSize: 20 }} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontWeight: 600, fontSize: '0.88rem', color: 'text.primary', lineHeight: 1.3 }}>
                        Import File...
                      </Typography>
                      <Typography sx={{ color: 'text.secondary', fontSize: '0.76rem', lineHeight: 1.3, mt: 0.25 }}>
                        Import .fountain, .pdf, .fdx, .fadein, .scrite, .docx, or .md
                      </Typography>
                    </Box>
                  </Box>
                  <Box
                    sx={{
                      px: 1,
                      py: 0.35,
                      borderRadius: '0px',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      color: 'text.secondary',
                      bgcolor: 'action.hover',
                      border: '1px solid',
                      borderColor: 'divider',
                      lineHeight: 1.3,
                      letterSpacing: '0.02em',
                      flexShrink: 0,
                    }}
                  >
                    Import
                  </Box>
                </Box>
              </Box>

              <Button onClick={() => setShowStructureModal(true)}>Screenplay Structure Template...</Button>
            </Box>
            {showStructureModal && <Suspense fallback={<WindowLoading />}><StructureImportModal onClose={() => setShowStructureModal(false)} /></Suspense>}
          </Box>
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
            <Typography component="h2" sx={{ px: 2, py: 1.5, fontSize: 13, fontWeight: 700, borderBottom: "1px solid", borderColor: "divider" }}>Export PDF</Typography>
            <Box ref={setPreviewSettingsContainer} sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }} />
          </>
        ) : previewActive ? (
          <>
            <Typography component="h2" sx={{ px: 2, py: 1.5, fontSize: 13, fontWeight: 700, borderBottom: "1px solid", borderColor: "divider" }}>Preview Options</Typography>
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


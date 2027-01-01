import { navigateWorkspace } from "./desktopNavigation";
import { RevisionControls } from "../editor/RevisionControls";
import Collapse from "@mui/material/Collapse";
import { motion } from "../../theme/motion";
import React from "react";
import Box from "@mui/material/Box";
import { useEditor, useUI, useWorkspaceMetadata } from "../../context";
import { HeaderBar } from "./HeaderBar";
import { ActivityBar } from "./ActivityBar";
import { Workspace } from "./Workspace";
import { TimelineView } from "../TimelineView";
import { StatusBar } from "./StatusBar";
import { ErrorBoundary } from "../ErrorBoundary";

export interface MainLayoutProps {
  isSidebarOpen: boolean;
  previewOpen: boolean;
  onTogglePreview: () => void;
  onClosePreview?: () => void;
  previewExportOptionsOpen?: boolean;
  onCloseExportOptions?: () => void;
  onToggleExportPdf?: () => void;
  setIsSidebarOpen: (open: boolean) => void;
  onOpenSettingsModal: () => void;
  onOpenPalette: () => void;
  onOpenThemeManagerModal?: () => void;
}

export const MainLayout: React.FC<MainLayoutProps> = ({
  isSidebarOpen, setIsSidebarOpen, onOpenSettingsModal, onOpenPalette,
  onOpenThemeManagerModal, previewOpen, onTogglePreview, onClosePreview,
  previewExportOptionsOpen, onCloseExportOptions, onToggleExportPdf,
}) => {
  const { activeTab, setActiveTab, isZenMode, showTimeline, activeRightPane } = useUI();
  const { editorView } = useEditor();
  const { activeScriptId, hasNoScripts, isProse, scripts, activeScriptIndex } = useWorkspaceMetadata();
  const showPreview = previewOpen && !hasNoScripts && scripts[activeScriptIndex]?.type !== "canvas";
  const showExportPdf = !!previewExportOptionsOpen && !hasNoScripts && scripts[activeScriptIndex]?.type !== "canvas";
  const rightInset = isZenMode || showPreview || showExportPdf || activeRightPane ? 0 : 8;
  const previewExitRef = React.useRef<(() => void) | null>(null);
  const registerPreviewExit = React.useCallback((handler: () => void) => {
    previewExitRef.current = handler;
    return () => {
      if (previewExitRef.current === handler) previewExitRef.current = null;
    };
  }, []);
  const handleTogglePreview = () => {
    if (showPreview && previewExitRef.current) previewExitRef.current();
    else onTogglePreview();
  };
  const isTourActive = typeof window !== "undefined" && localStorage.getItem("actone-active-tour") === "ui";
  const isTimelineVisible = !showPreview && !showExportPdf && (showTimeline || isTourActive) && !isZenMode && !isProse && scripts[activeScriptIndex]?.type !== "canvas" && !hasNoScripts;

  React.useEffect(() => {
    if (hasNoScripts) {
      setActiveTab("scripts");
      setIsSidebarOpen(true);
    }
  }, [hasNoScripts, setActiveTab, setIsSidebarOpen]);

  return (
    <Box onKeyDown={navigateWorkspace} sx={{ display: 'flex', height: '100%', width: '100%', flex: 1, overflow: 'hidden', bgcolor: 'background.paper' }}>
      <ErrorBoundary name="activity">

        <ActivityBar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          onOpenSettingsModal={onOpenSettingsModal}
          onOpenThemeManagerModal={onOpenThemeManagerModal}
          onOpenPalette={onOpenPalette}
          previewOpen={showPreview}
          onTogglePreview={handleTogglePreview}
          exportPdfOpen={showExportPdf}
          onToggleExportPdf={onToggleExportPdf}
        />
      </ErrorBoundary>
      <Box data-testid="workspace-frame" sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, overflow: 'hidden' }}>
        {activeScriptId && !isProse && !hasNoScripts && <ErrorBoundary name="revisions"><RevisionControls view={editorView} /></ErrorBoundary>}
        <ErrorBoundary name="header"><HeaderBar /></ErrorBoundary>
        <Box sx={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          <Box sx={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
            <Workspace
              isSidebarOpen={isSidebarOpen}
              previewOpen={showPreview}
              onClosePreview={onClosePreview ?? onTogglePreview}
              registerPreviewExit={registerPreviewExit}
              exportOptionsOpen={previewExportOptionsOpen}
              onCloseExportOptions={onCloseExportOptions}
            />
          </Box>
          <Box
            aria-hidden
            sx={{
              width: rightInset,
              minWidth: rightInset,
              flexShrink: 0,
              pointerEvents: "none",
            }}
          />
        </Box>
        <Box component="footer" sx={{ display: 'flex', flexDirection: 'column', bgcolor: 'background.paper', flexShrink: 0 }}>
          <Collapse in={isTimelineVisible} mountOnEnter unmountOnExit timeout={{ enter: motion.duration.smooth, exit: motion.duration.normal }} inert={!isTimelineVisible}>
            <ErrorBoundary name="timeline"><TimelineView /></ErrorBoundary>
          </Collapse>
          <ErrorBoundary name="status"><StatusBar previewOpen={previewOpen} exportPdfOpen={showExportPdf} /></ErrorBoundary>
        </Box>
      </Box>
    </Box>
  );
};

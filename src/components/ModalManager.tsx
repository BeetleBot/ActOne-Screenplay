import React, { lazy, Suspense, useState, useEffect } from 'react';
const ExportScriptWindow = lazy(() => import('./ExportScriptWindow').then(module => ({ default: module.ExportScriptWindow })));
const StructureImportModal = lazy(() => import('./StructureImportModal').then(module => ({ default: module.StructureImportModal })));
import {PluginInterface} from "../plugins/PluginInterface";
import { PluginManager, usePlugins } from '../plugins/PluginManager';
import { CommandPalette } from './CommandPalette';
const TitlePageEditorModal = lazy(() => import('./TitlePageEditorModal').then(module => ({ default: module.TitlePageEditorModal })));
const BugReportModal = lazy(() => import('./BugReportModal').then(module => ({ default: module.BugReportModal })));
const QuickGuideModal = lazy(() => import('./QuickGuideModal').then(module => ({ default: module.QuickGuideModal })));
const FixFormattingModal = lazy(() => import('./FixFormattingModal').then(module => ({ default: module.FixFormattingModal })));
import { ErrorBoundary } from './ErrorBoundary';
import { TranslateDocumentModal } from './TranslateDocumentModal';
import { Alert } from '@mui/material';
import { useFile, useUI } from '../context';
import { openExportScriptWindow } from '../utils/exportWindow';
import { openAboutWindow } from '../utils/aboutWindow';
import type { FixFormattingReport } from '../utils/fixFormatting';

export interface ModalManagerProps {
  isPaletteOpen: boolean;
  setIsPaletteOpen: (open: boolean) => void;
  onOpenPreview: () => void;
  onOpenExportPdf: () => void;
  onOpenExportScript: () => void;
  showExportScriptWindow?: boolean;
  setShowExportScriptWindow?: (open: boolean) => void;
  showStructureModal: boolean;
  setShowStructureModal: (open: boolean) => void;
  showTitlePageModal: boolean;
  setShowTitlePageModal: (open: boolean) => void;
  isSidebarOpen: boolean;
  toggleSidebar: () => void;
  toggleSnapshotsPanel?: () => void;
  openSettingsWindow?: (tab?: string) => void;
  openThemeManagerWindow?: () => void;
  openXrayWindow?: () => void;
  openBreakdownsWindow?: () => void;
  openTutorialsWindow?: () => void;
  showBugReportModal?: boolean;
  setShowBugReportModal?: (open: boolean) => void;
  showShortcutsModal?: boolean;
  setShowShortcutsModal?: (open: boolean) => void;
}

export const ModalManager: React.FC<ModalManagerProps> = ({
  isPaletteOpen,
  setIsPaletteOpen,
  onOpenPreview,
  onOpenExportPdf,
  onOpenExportScript,
  showExportScriptWindow = false,
  setShowExportScriptWindow,
  showStructureModal,
  setShowStructureModal,
  showTitlePageModal,
  setShowTitlePageModal,
  isSidebarOpen,
  toggleSidebar,
  toggleSnapshotsPanel,
  openSettingsWindow,
  openThemeManagerWindow,
  openXrayWindow,
  openBreakdownsWindow,
  openTutorialsWindow,
  showBugReportModal: externalShowBugReport,
  setShowBugReportModal: externalSetShowBugReport,
  showShortcutsModal = false,
  setShowShortcutsModal,
}) => {
  const exportFile = useFile();
  const plugins = usePlugins();
  const exportUI = useUI();
  const [aboutWindowError, setAboutWindowError] = useState("");
  const [exportScriptWindowError, setExportScriptWindowError] = useState("");

  useEffect(() => {
    if (!showExportScriptWindow || !(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window)) return;
    setExportScriptWindowError("");
    void openExportScriptWindow({
      file: { rawText: exportFile.rawText, isBundle: exportFile.isBundle, activeScriptName: exportFile.activeScriptName, filePath: exportFile.filePath, parsedDoc: exportFile.parsedDoc, scripts: exportFile.scripts, activeScriptIndex: exportFile.activeScriptIndex },
      ui: { fontFamily: exportUI.fontFamily, paperSize: exportUI.paperSize },
    }).then(() => setShowExportScriptWindow?.(false)).catch(error => setExportScriptWindowError(String(error)));
  }, [showExportScriptWindow]);


  const [localShowBugReport, setLocalShowBugReport] = useState(false);
  const showBugReport = externalShowBugReport !== undefined ? externalShowBugReport : localShowBugReport;
  const setShowBugReport = externalSetShowBugReport || setLocalShowBugReport;

  const [fixFormattingReport, setFixFormattingReport] = useState<FixFormattingReport | null>(null);

  return (
    <>
      <ErrorBoundary name="plugins"><PluginManager host={plugins} /><PluginInterface/></ErrorBoundary>
      <ErrorBoundary name="command-palette">
        <CommandPalette
          plugins={plugins.palette}
          isOpen={isPaletteOpen}
          onClose={() => setIsPaletteOpen(false)}
          onOpenPreview={onOpenPreview}
          onOpenExportPdf={onOpenExportPdf}
          onExportScript={onOpenExportScript}
          toggleSidebar={toggleSidebar}
          isSidebarOpen={isSidebarOpen}
          onOpenStructureModal={() => setShowStructureModal(true)}
          onOpenSettingsModal={openSettingsWindow || (() => {})}
          onOpenTitlePageModal={() => setShowTitlePageModal(true)}
          onOpenThemeManagerModal={openThemeManagerWindow || (() => {})}
          onOpenBreakdowns={openBreakdownsWindow}
          onOpenXrayModal={openXrayWindow || (() => {})}
          openTutorialsWindow={openTutorialsWindow}
          onToggleSnapshotsPanel={toggleSnapshotsPanel}
          onOpenUrAISettings={() => openSettingsWindow?.("urai")}
          onOpenAboutWindow={() => {
            setAboutWindowError("");
            void openAboutWindow().catch(error => setAboutWindowError(String(error)));
          }}
          onOpenBugReportModal={() => setShowBugReport(true)}
          onFixFormattingResult={(report) => setFixFormattingReport(report)}
        />
      </ErrorBoundary>
      {aboutWindowError && <Alert severity="error" onClose={() => setAboutWindowError("")}>Could not open About ActOne. {aboutWindowError}</Alert>}
      {exportScriptWindowError && <Alert severity="error" onClose={() => { setExportScriptWindowError(""); setShowExportScriptWindow?.(false); }}>Could not open the script export window: {exportScriptWindowError}</Alert>}
      <ErrorBoundary name="export-script-window">{showExportScriptWindow && (!(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window)) && <Suspense fallback={null}><ExportScriptWindow onClose={() => setShowExportScriptWindow?.(false)} /></Suspense>}</ErrorBoundary>
      <ErrorBoundary name="structure-modal">{showStructureModal && <Suspense fallback={null}><StructureImportModal onClose={() => setShowStructureModal(false)} /></Suspense>}</ErrorBoundary>
      <ErrorBoundary name="titlepage-modal">{showTitlePageModal && <Suspense fallback={null}><TitlePageEditorModal onClose={() => setShowTitlePageModal(false)} /></Suspense>}</ErrorBoundary>
      <ErrorBoundary name="bug-report-modal">{showBugReport && <Suspense fallback={null}><BugReportModal isOpen={showBugReport} onClose={() => setShowBugReport(false)} /></Suspense>}</ErrorBoundary>
      <ErrorBoundary name="quickguide-modal">
        {showShortcutsModal && setShowShortcutsModal && (
          <Suspense fallback={null}><QuickGuideModal
            isOpen={showShortcutsModal}
            onClose={() => setShowShortcutsModal(false)}
          /></Suspense>
        )}
      </ErrorBoundary>
      <ErrorBoundary name="fix-formatting-modal">
        {fixFormattingReport && (
          <Suspense fallback={null}><FixFormattingModal
            isOpen={Boolean(fixFormattingReport)}
            onClose={() => setFixFormattingReport(null)}
            report={fixFormattingReport}
          /></Suspense>
        )}
      </ErrorBoundary>
      <ErrorBoundary name="translation-progress-modal">
        <TranslateDocumentModal />
      </ErrorBoundary>
    </>
  );
};

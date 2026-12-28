import { useCallback, useState } from "react";
import { flushPendingEditorEdits } from "../editor/pendingEdits";

export function usePdfPreview(hasNoScripts: boolean, scriptFileName: string, closeSidebar: () => void) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewExportOptionsOpen, setPreviewExportOptionsOpen] = useState(false);
  const isCanvas = /\.excalidraw$/i.test(scriptFileName);

  const openPreview = useCallback(() => {
    if (hasNoScripts || isCanvas) return;
    closeSidebar();
    flushPendingEditorEdits();
    setPreviewExportOptionsOpen(false);
    setPreviewOpen(true);
  }, [hasNoScripts, isCanvas, closeSidebar]);

  const openExportPdf = useCallback(() => {
    if (isCanvas) {
      closeSidebar();
      window.dispatchEvent(new Event("actone:canvas-export-image"));
      return;
    }
    if (hasNoScripts) return;
    closeSidebar();
    flushPendingEditorEdits();
    setPreviewOpen(false);
    setPreviewExportOptionsOpen(true);
  }, [hasNoScripts, isCanvas, closeSidebar]);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
  }, []);

  const closeExportOptions = useCallback(() => setPreviewExportOptionsOpen(false), []);

  return { previewOpen, previewExportOptionsOpen, openPreview, openExportPdf, closePreview, closeExportOptions };
}

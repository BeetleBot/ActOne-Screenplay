import { useCallback, useState } from "react";
import { flushPendingEditorEdits } from "../editor/pendingEdits";

export function usePdfPreview(hasNoScripts: boolean, scriptFileName: string, closeSidebar: () => void) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewExportOptionsOpen, setPreviewExportOptionsOpen] = useState(false);
  const isCanvas = /\.excalidraw$/i.test(scriptFileName);

  const enterPreview = useCallback((exportOptions: boolean) => {
    if (hasNoScripts || isCanvas) return;
    closeSidebar();
    flushPendingEditorEdits();
    setPreviewExportOptionsOpen(exportOptions);
    setPreviewOpen(true);
  }, [hasNoScripts, isCanvas, closeSidebar]);

  const openPreview = useCallback(() => enterPreview(false), [enterPreview]);

  const openExportPdf = useCallback(() => {
    if (isCanvas) {
      closeSidebar();
      window.dispatchEvent(new Event("actone:canvas-export-image"));
      return;
    }
    enterPreview(true);
  }, [isCanvas, closeSidebar, enterPreview]);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
    setPreviewExportOptionsOpen(false);
  }, []);

  const closeExportOptions = useCallback(() => setPreviewExportOptionsOpen(false), []);

  return { previewOpen, previewExportOptionsOpen, openPreview, openExportPdf, closePreview, closeExportOptions };
}

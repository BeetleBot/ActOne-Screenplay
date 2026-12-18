import { useCallback, useLayoutEffect, useState } from "react";
import { useEditor } from "../context";
import { PreviewContent } from "./PreviewContent";
import { EditorView } from "@codemirror/view";
import type { RegisterPreviewExit } from "./PdfExportPreview";

interface EditorPdfPreviewProps {
  settingsContainer: HTMLDivElement | null;
  onClosePreview?: () => void;
  registerPreviewExit?: RegisterPreviewExit;
  onOpenExportOptions?: () => void;
}

export function EditorPdfPreview({ settingsContainer, onClosePreview, registerPreviewExit, onOpenExportOptions }: EditorPdfPreviewProps) {
  const { editorView, subscribeToLineNavigation } = useEditor();
  const [navigation, setNavigation] = useState(() => ({
    lineNumber: editorView?.state.doc.lineAt(editorView.state.selection.main.head).number ?? 1,
  }));
  useLayoutEffect(() => {
    if (editorView) {
      setNavigation({ lineNumber: editorView.state.doc.lineAt(editorView.state.selection.main.head).number });
    }
    return subscribeToLineNavigation(lineIndex => setNavigation({ lineNumber: lineIndex + 1 }));
  }, [editorView, subscribeToLineNavigation]);
  const navigateToSource = useCallback((lineNumber: number | null) => {
    if (!onClosePreview) return;
    onClosePreview();
    if (!editorView) return;
    const document = editorView.state.doc;
    requestAnimationFrame(() => {
      if (!editorView.dom.isConnected || editorView.state.doc !== document) return;
      if (lineNumber !== null) {
        const line = editorView.state.doc.line(Math.min(editorView.state.doc.lines, Math.max(1, lineNumber)));
        editorView.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: "center" }),
        });
      }
      editorView.focus();
    });
  }, [editorView, onClosePreview]);
  return <PreviewContent
    navigation={navigation}
    settingsContainer={settingsContainer}
    onNavigateToSource={onClosePreview ? navigateToSource : undefined}
    registerPreviewExit={registerPreviewExit}
    onOpenExportOptions={onOpenExportOptions}
  />;
}

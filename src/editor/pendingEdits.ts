/** Each WebView owns its registrations; callbacks synchronously publish editor text. */
interface PendingEditor {
  fileId: string;
  flush: () => void;
  readText?: (scriptFileName: string) => string | undefined;
  replace?: (scriptId: string, text: string, translation?: boolean) => boolean;
}

const editors = new Set<PendingEditor>();

export function registerPendingEditor(fileId: string, flush: () => void, readText?: PendingEditor["readText"], replace?: PendingEditor["replace"]): () => void {
  const editor = { fileId, flush, readText, replace };
  editors.add(editor);
  return () => { editors.delete(editor); };
}

export function rewriteOpenScreenplay(fileId: string, scriptId: string, text: string, translation = false) {
  for (const editor of editors) {
    if (editor.fileId === fileId && editor.replace?.(scriptId, text, translation)) return true;
  }
  return false;
}

export function readLiveEditorText(fileId: string, scriptFileName: string): string | undefined {
  for (const editor of editors) {
    if (editor.fileId !== fileId) continue;
    const text = editor.readText?.(scriptFileName);
    if (text !== undefined) return text;
  }
}

export function flushPendingEditorEdits(fileId?: string): void {
  for (const editor of editors) {
    if (fileId === undefined || editor.fileId === fileId) editor.flush();
  }
}

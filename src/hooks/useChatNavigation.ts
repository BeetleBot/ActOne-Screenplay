import { useEffect, useState } from "react";
import { resolvePassage, type IndexedFile, type Passage } from "../lib/uraiIndex";
import type { UrAISceneRef } from "../lib/uraiSources";

export function useChatNavigation(
  project: string,
  files: IndexedFile[],
  activeId: string,
  open: (index: number) => void,
  reveal: (line: number) => void,
  current: (file: IndexedFile) => Passage[],
  editorText?: string,
) {
  const [pending, setPending] = useState<UrAISceneRef>();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!pending) return;
    const target = files.find((f) => f.id === pending.fileId);
    if (!files.length && project === pending.project) return;
    if (!target || project !== pending.project) {
      setPending(undefined);
      setNotice("Source unavailable. The document was removed or the project changed.");
      return;
    }
    if (activeId !== target.id || (editorText !== undefined && editorText !== target.content)) {
      const timeout = setTimeout(() => {
        setPending(undefined);
        setNotice("The document changed while opening. Check the source again.");
      }, 2500);
      return () => clearTimeout(timeout);
    }
    setPending(undefined);
    const match = resolvePassage(current(target), pending);
    if (!match) {
      setNotice("Source edited, deleted or ambiguous. Ask again to refresh the reference.");
      return;
    }
    if (["Scene", "Outline", "Notes"].includes(match.kind)) reveal(match.startLine - 1);
    else setNotice(match.heading + " · " + match.text.slice(0, 360));
  }, [activeId, editorText, project, files, reveal, current, pending]);
  function navigate(ref: UrAISceneRef) {
    setNotice("");
    const index = files.findIndex((f) => f.id === ref.fileId);
    if (index < 0 || ref.project !== project) {
      setNotice("This source is unavailable. Ask again in the original document.");
      return;
    }
    const file = files[index];
    if (!resolvePassage(current(file), ref)) {
      setNotice("Source edited, deleted or ambiguous. Ask again to refresh the reference.");
      return;
    }
    if (activeId !== ref.fileId) open(index);
    setPending(ref);
  }
  return { navigate, notice, setNotice };
}

import type { ScreenplayFile } from "../context/FileContext";
import type { ScriptInfo } from "./actone";

/** A completed write acknowledges its snapshot, never edits made during that write. */
export function acknowledgeSavedFile(current: ScreenplayFile, snapshot: ScreenplayFile, writtenScripts?: ScriptInfo[]): ScreenplayFile {
  const scripts = writtenScripts
    ? (current.scripts ?? writtenScripts).map(script => {
        const written = writtenScripts.find(saved => script.id ? saved.id === script.id : saved.fileName === script.fileName);
        return written ? { ...script, savedContent: written.content, savedRevisions: written.revisions } : script;
      })
    : undefined;
  const savedText = scripts?.[current.activeScriptIndex ?? 0]?.savedContent ?? snapshot.rawText;
  const structureChanged = scripts !== undefined && (
    scripts.length !== writtenScripts?.length || scripts.some((script, index) => {
      const written = writtenScripts?.[index];
      return !written || written.id !== script.id || written.fileName !== script.fileName || written.name !== script.name;
    })
  );
  const contentChanged = scripts ? scripts.some(script => script.content !== script.savedContent || script.revisions !== script.savedRevisions) : current.rawText !== snapshot.rawText;
  const settingsChanged = JSON.stringify(current.parsedDoc.settings) !== JSON.stringify(snapshot.parsedDoc.settings);
  return { ...current, scripts, savedText, hasUnsavedDeletion: current.hasUnsavedDeletion && structureChanged, isDirty: structureChanged || contentChanged || settingsChanged };
}

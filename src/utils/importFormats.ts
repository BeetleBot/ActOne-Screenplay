const screenplayFormats = [
  { id: "fountain", label: "Fountain (.fountain, .txt)", accept: ".fountain,.txt" },
  { id: "pdf", label: "PDF Screenplay (.pdf)", accept: ".pdf", desktopOnly: true },
  { id: "fdx", label: "Final Draft (.fdx)", accept: ".fdx" },
  { id: "fadein", label: "Fade In (.fadein)", accept: ".fadein" },
  { id: "docx", label: "Microsoft Word (.docx)", accept: ".docx", desktopOnly: true },
] as const;

export const proseImportFormat = {
  id: "markdown",
  label: "Prose (.md, .markdown, .txt)",
  accept: ".md,.markdown,.txt",
} as const;

export type ScreenplayImportFormat = (typeof screenplayFormats)[number]["id"];
export type ScriptImportFormat = ScreenplayImportFormat | "markdown" | "canvas";

export function getScreenplayImportFormats(isDesktop: boolean) {
  return screenplayFormats.filter((format) => isDesktop || !("desktopOnly" in format));
}

export function getImportFileAccept(format: ScriptImportFormat) {
  if (format === "markdown") return proseImportFormat.accept;
  if (format === "canvas") return ".excalidraw";
  return screenplayFormats.find((option) => option.id === format)?.accept ?? "";
}

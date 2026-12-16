import type { ConfirmOptions } from "../context/CustomModalContext";

export function getImportNotice(format: string | null): ConfirmOptions | undefined {
  const buttons = [{ value: "ok", label: "Got it", variant: "contained" }] as const;
  switch (format) {
    case "pdf":
      return {
        title: "PDF Import Note",
        message: "Due to varying export formats across different applications, PDF imports may not always be 100% accurate.",
        buttons: [...buttons],
      };
    case "docx":
      return {
        title: "Word Import Note",
        message: "Word screenplays can use different styles and spacing. After importing, review the title page, scene headings, character cues, and dialogue to make sure ActOne recognized them correctly.",
        buttons: [...buttons],
      };
    default:
      return undefined;
  }
}

import { breakdownCsv, type BreakdownReport } from "./breakdowns";

export async function exportBreakdown(report: BreakdownReport): Promise<boolean> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return false;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const { invoke } = await import("@tauri-apps/api/core");
  // A native file-type filter can append an extension on some platforms.
  const path = await save({ defaultPath: `breakdown-${report.id.replace(/[^a-z0-9-]+/gi, "-")}.csv` });
  if (path === null) return false;
  await invoke("save_file_content", { path, content: breakdownCsv(report) });
  return true;
}

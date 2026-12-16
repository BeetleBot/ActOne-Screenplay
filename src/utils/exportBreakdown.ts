import { breakdownCsv, type BreakdownReport } from "./breakdowns";

export async function exportBreakdown(report: BreakdownReport, scriptTitle: string): Promise<boolean> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  const scriptName = scriptTitle.trim().replace(/\.(actone|fountain)$/i, "")
    .replace(/[<>:"/\\|?*\p{Cc}]+/gu, "-").replace(/[. ]+$/g, "") || "Untitled";
  const breakdownName = report.label.toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "breakdown";
  const path = await invoke<string | null>("export_breakdown_csv", {
    defaultName: `${scriptName}_${breakdownName}.csv`,
    content: breakdownCsv(report),
  });
  return path !== null;
}

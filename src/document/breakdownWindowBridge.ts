import type { FountainDocument, ParsedLine } from "../parser";
import type { LegacyProductionTags } from "../utils/breakdowns";
import { getPerScriptSettingObject } from "../utils/perScriptSettings";
import { isNonScreenplay } from "../utils/scriptMode";

export interface BreakdownWindowData {
  lines: ParsedLine[];
  title: string;
  legacyTags?: LegacyProductionTags;
}

export function createBreakdownWindowData(
  document: FountainDocument | null,
  scriptFileName: string,
  title: string,
): BreakdownWindowData | null {
  if (!document || isNonScreenplay(null, scriptFileName)) return null;
  return {
    lines: document.lines,
    title: title || scriptFileName.split(/[\\/]/).pop()?.replace(/\.fountain$/i, "") || "",
    legacyTags: getPerScriptSettingObject("productionTags", document.settings, scriptFileName, {}),
  };
}

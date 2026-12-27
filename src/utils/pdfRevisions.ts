import type { ScriptInfo } from "./actone";
import type { ScriptRevisions } from "./bundleMetadata";
import { isNonScreenplay } from "./scriptMode";

export type RemovalMode = "strike" | "keep" | "omit";
export interface RevisionPrintSettings {
  include: boolean;
  highlight: "none" | "text" | "background";
  removal: RemovalMode;
  header: number | null;
  selected: number[];
}

export function usedPasses(record?: ScriptRevisions) {
  if (!record) return [];
  const ids = new Set([...record.ranges, ...record.removals, ...record.anchors].map(mark => mark.generation));
  return [...ids].sort((a, b) => a - b);
}

export function printSettings(record: ScriptRevisions): RevisionPrintSettings {
  const ids = usedPasses(record);
  const options = record.pdfOptions;
  const include = options?.include !== false;
  const selected = ids.filter(id => !record.pdfGenerations || record.pdfGenerations.includes(id));
  const header = Number(options?.header);
  return {
    include, selected,
    highlight: options?.highlight === "text" || options?.highlight === "background" ? options.highlight : "none",
    removal: options?.removal === "omit" ? "omit" : include && options?.removal !== "keep" ? "strike" : "keep",
    header: include && selected.includes(header) && record.dates?.[header] ? header : null,
  };
}

export function pdfRecord(record: ScriptRevisions, settings: RevisionPrintSettings): ScriptRevisions {
  const { selected, ...options } = settings;
  return { ...record, pdfGenerations: selected.length === usedPasses(record).length ? undefined : selected, pdfOptions: { ...record.pdfOptions, ...options } };
}

/** Each native job owns its source and PDF choices. Editor visibility never filters print marks. */
export function screenplaySource(script: ScriptInfo | undefined, fountainText: string) {
  const record = script?.revisions;
  const eligible = script && !isNonScreenplay(script) && record && usedPasses(record).length;
  if (!eligible || !record) return { fountainText, pdfRevisions: null };
  const { ranges, removals, anchors, dates } = record;
  return { fountainText, pdfRevisions: { ranges, removals, anchors, dates, ...printSettings(record) } };
}

import { strFromU8, strToU8 } from "fflate";
import { version as packageVersion } from "../../package.json";
import type { ActoneBundle, ScriptInfo } from "./actone";

export interface RevisionMark {
  generation: number;
  from: number;
}

export interface RevisionRange extends RevisionMark {
  to: number;
}

export interface ScriptRevisions {
  version: 1;
  tracking: boolean;
  activeGeneration: number;
  firstActivatedAt?: string;
  dates?: Record<string, string>;
  visibleGenerations?: number[];
  pdfGenerations?: number[];
  pdfOptions?: Record<string, unknown>;
  baseline?: string;
  baselines?: { id: string; name: string; text: string }[];
  ranges: RevisionRange[];
  removals: RevisionRange[];
  anchors: (RevisionMark & { affinity?: "before" | "after" })[];
}

/** Store the local wall clock and the offset in effect at activation. */
export function activationTimestamp(now = new Date()) {
  const minutes = -now.getTimezoneOffset();
  const pad = (value: number) => String(value).padStart(2, "0");
  const offset = pad(Math.floor(Math.abs(minutes) / 60)) + ":" + pad(Math.abs(minutes) % 60);
  const local = new Date(now.getTime() + minutes * 60_000).toISOString().slice(0, -1);
  return local + (minutes < 0 ? "-" : "+") + offset;
}

export const appVersion = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : packageVersion;

export function newerProject(version?: string, current = appVersion) {
  const parse = (s: string) => /^(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?(?:\+[\w.-]+)?$/.exec(s);
  const a = parse(version ?? "");
  const b = parse(current);
  if (!a || !b) return false;
  for (const i of [1, 2, 3]) {
    if (+a[i] !== +b[i]) return +a[i] > +b[i];
  }
  if (!a[4] || !b[4]) return !!b[4] && !a[4];
  const right = b[4].split(".");
  for (const [i, part] of a[4].split(".").entries()) {
    if (right[i] === undefined) return true;
    if (part === right[i]) continue;
    const numeric = /^\d+$/.test(part);
    if (numeric !== /^\d+$/.test(right[i])) return !numeric;
    return numeric ? Number(part) > Number(right[i]) : part > right[i];
  }
  return false;
}

export const newerProjectMessage = "This project was last saved in a newer version of ActOne. It may work just fine, though some features may behave differently. We recommend updating ActOne for the best experience.";

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function sourceId(content: string) {
  let crc = -1;
  for (const byte of strToU8(content.replace(/\r\n/g, "\n"))) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ((crc ^ -1) >>> 0).toString(16).padStart(8, "0");
}

function productionDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
}

function validate(script: ScriptInfo, data: ScriptRevisions) {
  const generation = (n: number) => Number.isInteger(n) && n >= 1 && n <= 8;
  const text = script.content.replace(/\r\n/g, "\n");
  const offset = (n: number) => Number.isInteger(n) && n >= 0 && n <= text.length &&
    !(text.charCodeAt(n) >= 0xdc00 && text.charCodeAt(n) <= 0xdfff);
  const valid = (m: RevisionMark) => generation(m.generation) && offset(m.from);
  if ((script.type ?? "fountain") !== "fountain" || data.version !== 1 ||
    (data.firstActivatedAt !== undefined && typeof data.firstActivatedAt !== "string") ||
    (data.pdfOptions !== undefined && (!data.pdfOptions || typeof data.pdfOptions !== "object" || Array.isArray(data.pdfOptions))) ||
    typeof data.tracking !== "boolean" || !generation(data.activeGeneration) ||
    ![data.visibleGenerations, data.pdfGenerations].every(list => list === undefined || (Array.isArray(list) && list.every(generation))) ||
    (data.dates !== undefined && (!data.dates || typeof data.dates !== "object" || Array.isArray(data.dates) ||
      !Object.entries(data.dates).every(([key, date]) => /^[1-8]$/.test(key) && productionDate(date)))) ||
    !Array.isArray(data.anchors) || !data.anchors.every(m => valid(m) && (m.affinity === undefined || m.affinity === "before" || m.affinity === "after") && Object.keys(m).every(key => ["generation", "from", "affinity"].includes(key))) ||
    ![data.ranges, data.removals].every(list => Array.isArray(list) && list.every(m =>
      valid(m) && offset(m.to) && m.to > m.from))) {
    throw new Error("Invalid screenplay revision data");
  }
}

function documentId(script: ScriptInfo, index: number, used: Set<string>) {
  const id = script.id ?? "legacy-" + (index + 1);
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || used.has(id)) throw new Error("Ambiguous document identifier");
  used.add(id);
  return id;
}

export function projectEntries(scripts: ScriptInfo[]) {
  const entries: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  const manifest = scripts.map((script, index) => {
    const id = documentId(script, index, used);
    if (script.fileName.startsWith("revisions/")) throw new Error("Reserved document path");
    if (script.revisions) {
      validate(script, script.revisions);
      entries["revisions/" + id + ".json"] = strToU8(JSON.stringify({ sourceCrc32: sourceId(script.content), data: script.revisions }));
    }
    return { id, name: script.name, file: script.fileName, type: script.type || "fountain" };
  });
  entries["format.json"] = strToU8(JSON.stringify({ version: 4, appVersion, revisionSchema: 1 }));
  entries["project.json"] = strToU8(JSON.stringify(manifest, null, 2));
  return entries;
}

export function loadMetadata(scripts: ScriptInfo[], entries: Record<string, Uint8Array>): Partial<ActoneBundle> {
  const meta: Partial<ActoneBundle> = {};
  try {
    const format = entries["format.json"] ? JSON.parse(strFromU8(entries["format.json"])) : {};
    if (typeof format?.appVersion === "string") meta.appVersion = format.appVersion;
    if (format?.version > 4 || (format?.revisionSchema !== undefined && format.revisionSchema !== 1)) {
      throw new Error("This project uses a newer bundle format");
    }
    const used = new Set<string>();
    const remaining = new Set(Object.keys(entries).filter(k => k.startsWith("revisions/") && !k.endsWith("/")));
    scripts.forEach((script, index) => {
      const original = script.id != null;
      script.id = documentId(script, index, used);
      const path = "revisions/" + script.id + ".json";
      if (!original || !remaining.delete(path)) return;
      const record = JSON.parse(strFromU8(entries[path]));
      if (record.sourceCrc32 !== sourceId(script.content)) throw new Error("Revision marks belong to different text");
      validate(script, record.data);
      script.revisions = record.data;
    });
    if (remaining.size) throw new Error("Unrecognized revision record");
  } catch (error) {
    meta.compatibilityIssue = String(error);
    scripts.forEach((script, index) => {
      script.id = "recovered-" + (index + 1);
      delete script.revisions;
    });
  }
  return meta;
}

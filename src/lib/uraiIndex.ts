import { parseScreenplay, type FountainDocument } from "../parser";
import { getPerScriptSetting } from "../utils/perScriptSettings";
import { screenplaySources, type UrAISceneRef, type UrAISource } from "./uraiSources";
import type { ChatFile } from "./uraiProject";

export interface IndexedFile extends ChatFile {
  id: string;
  content: string;
  type?: string;
}
export interface Passage extends UrAISceneRef {
  fileId: string;
  fileName: string;
  project: string;
  kind: string;
  fingerprint: string;
  revision: string;
  text: string;
  terms: string;
  speakers: string[];
  location: string;
}
export interface IndexedDocument {
  file: IndexedFile;
  parsed?: FountainDocument;
  scenes: UrAISource[];
  records: Passage[];
}
export function fingerprint(value: string) {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b, 33) ^ code;
  }
  return value.length + "-" + (a >>> 0).toString(36) + "-" + (b >>> 0).toString(36);
}
export function normalizeTerms(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
export function passageRef(p: Passage): UrAISceneRef {
  const { project, fileId, fileName, kind, fingerprint, revision, id, label, heading, startLine, endLine, passageId } =
    p;
  return { project, fileId, fileName, kind, fingerprint, revision, id, label, heading, startLine, endLine, passageId };
}
export function resolvePassage(records: Passage[], ref: UrAISceneRef) {
  const matches = records.filter(
    (p) =>
      p.project === ref.project &&
      p.fileId === ref.fileId &&
      p.kind === ref.kind &&
      p.fingerprint === ref.fingerprint &&
      p.heading === ref.heading,
  );
  if (matches.length === 1) return matches[0];
}
function readable(value: unknown): string {
  if (typeof value === "string") return /^(data:|blob:)/i.test(value) ? "" : value;
  if (Array.isArray(value)) return value.map(readable).filter(Boolean).join("\n");
  if (!value || typeof value !== "object") return "";
  return Object.entries(value)
    .filter(([key]) => !/^(?:id|file|url|image|photo|avatar|attachment|dataURL|createdAt|updatedAt)/i.test(key))
    .map(([key, v]) => {
      const text = readable(v);
      return text ? key + " · " + text : "";
    })
    .filter(Boolean)
    .join("\n");
}
function canvasText(content: string) {
  try {
    const canvas = JSON.parse(content);
    if (!Array.isArray(canvas?.elements)) return [];
    return canvas.elements.flatMap((element: { id: string; type: string; text: string; isDeleted: boolean }) =>
      element?.type === "text" && !element.isDeleted && typeof element.text === "string"
        ? [{ text: element.text, id: element.id }]
        : [],
    );
  } catch {
    return [];
  }
}
function indexDocument(
  project: string,
  file: IndexedFile,
  previous?: IndexedDocument,
  live?: FountainDocument,
): IndexedDocument {
  const text = file.content;
  const revision = fingerprint(text);
  const records: Passage[] = [];
  const prior = new Map(previous?.records.map((p) => [p.fingerprint, p]));
  function add(
    kind: string,
    heading: string,
    body: string,
    line: number,
    id = records.length + 1,
    label = String(id),
    speakers: string[] = [],
    location = "",
    passageId?: string,
  ) {
    if (!body.trim()) return;
    const key = fingerprint(heading + "\n" + body.trim());
    const cached = prior.get(key);
    const terms =
      cached?.text === body ? cached.terms : normalizeTerms([heading, body, ...speakers, location].join(" "));
    records.push({
      id,
      label,
      heading,
      startLine: line,
      endLine: line + body.split("\n").length - 1,
      kind,
      project,
      fileId: file.id,
      fileName: file.fileName,
      revision,
      fingerprint: key,
      text: body,
      terms,
      speakers,
      location,
      passageId,
    });
  }
  let parsed: FountainDocument | undefined;
  let scenes: UrAISource[] = [];
  if (file.type === "canvas" || /\.excalidraw$/i.test(file.fileName)) {
    for (const e of canvasText(text)) add("Canvas", file.name, e.text, 1, undefined, undefined, [], "", e.id);
  } else if (file.type === "markdown" || /\.(md|markdown)$/i.test(file.fileName)) {
    const lines = text.split("\n");
    const path: string[] = [];
    let start = 0;
    const section = (end: number) =>
      add("Notes", path.filter(Boolean).join(" / ") || file.name, lines.slice(start, end).join("\n"), start + 1);
    lines.forEach((line, i) => {
      const match = /^(#{1,6})\s+(.+)$/.exec(line);
      if (!match) return;
      section(i);
      start = i;
      path.length = match[1].length - 1;
      path.push(match[2]);
    });
    section(lines.length);
  } else if (!file.fileName || /\.(?:fountain|txt)$/i.test(file.fileName) || file.type === "fountain") {
    parsed = live?.screenplayText === text ? live : parseScreenplay(text);
    scenes = screenplaySources(parsed);
    const preamble = parsed.lines.slice(0, scenes.length ? scenes[0].startLine - 1 : undefined);
    add("Outline", file.name, preamble.map((l) => l.text).join("\n"), 1, 0);
    for (const scene of scenes) {
      add(
        "Scene",
        scene.heading,
        scene.text,
        scene.startLine,
        scene.id,
        scene.label,
        [...new Set(scene.dialogue.map((d) => d.speaker))],
        scene.location,
      );
    }
  } else add("Attachment", file.name, file.fileName, 1);
  return { file, parsed, scenes, records };
}

export function supportingRecords(
  project: string,
  file: IndexedFile,
  settings: Record<string, unknown>,
  single: boolean,
) {
  const records: Passage[] = [];
  for (const [key, kind] of Object.entries({
    characterProfiles: "Character",
    notepad: "Notepad",
    parking: "Parking lot",
    todos: "Task",
    uraiNotes: "Scene note",
  })) {
    const raw = settings[key];
    // Flat legacy collections have no script owner in multi-document bundles.
    const global = typeof raw === "string" || Array.isArray(raw);
    if (global && !single) continue;
    const value = getPerScriptSetting(key, settings, file.fileName);
    const items = Array.isArray(value)
      ? value.map((v, index) => [String(index + 1), v] as const)
      : typeof value === "string"
        ? [["", value] as const]
        : Object.entries(value ?? {});
    for (const [label, entry] of items) {
      const text = readable(entry);
      if (!text.trim()) continue;
      const heading = (kind + " " + label).trim();
      const hash = fingerprint(heading + "\n" + text);
      records.push({
        project,
        fileId: file.id,
        fileName: file.fileName,
        kind,
        heading,
        label: label || kind,
        id: records.length + 1,
        startLine: 1,
        endLine: 1,
        revision: hash,
        fingerprint: hash,
        text,
        terms: normalizeTerms(heading + " " + text),
        speakers: [],
        location: "",
      });
    }
  }
  return records;
}

export class ProjectIndex {
  private documents = new Map<string, IndexedDocument>();
  constructor(readonly project: string) {}
  read(file: IndexedFile, live?: FountainDocument) {
    const old = this.documents.get(file.id);
    if (old && old.file.content === file.content && old.file.fileName === file.fileName && old.file.name === file.name)
      return old;
    const next = indexDocument(this.project, file, old, live);
    this.documents.set(file.id, next);
    return next;
  }
  prune(files: IndexedFile[]) {
    const current = new Set(files.map((f) => f.id));
    for (const id of this.documents.keys()) if (!current.has(id)) this.documents.delete(id);
  }
  async warm(files: IndexedFile[], signal: AbortSignal) {
    this.prune(files);
    for (const file of files) {
      if (signal.aborted) return;
      if (this.documents.get(file.id)?.file.content === file.content) continue;
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (signal.aborted) return;
      this.read(file);
    }
  }
}

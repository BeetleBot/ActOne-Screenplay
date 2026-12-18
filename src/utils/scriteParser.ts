import { unzipSync, strFromU8 } from "fflate";

interface ScriteHeading {
  enabled?: boolean;
  locationType?: string;
  location?: string;
  moment?: string;
  text?: string;
  displayText?: string;
}

interface ScriteSceneElement {
  type?: string | number;
  text?: string;
}

interface ScriteScene {
  id?: string;
  heading?: ScriteHeading;
  synopsis?: string;
  title?: string;
  elements?: ScriteSceneElement[];
}

interface ScriteStructureElement {
  id?: string;
  scene?: ScriteScene;
}

interface ScriteScreenplayElement {
  elementType?: string | number;
  breakType?: string | number;
  breakTitle?: string;
  breakSubtitle?: string;
  sceneID?: string;
  userSceneNumber?: string;
  omitted?: boolean;
  scene?: ScriteScene;
}

interface ScriteDocumentJson {
  structure?: {
    elements?: ScriteStructureElement[];
  };
  screenplay?: {
    title?: string;
    subtitle?: string;
    author?: string;
    basedOn?: string;
    version?: string;
    contact?: string;
    address?: string;
    email?: string;
    phoneNumber?: string;
    website?: string;
    elements?: ScriteScreenplayElement[];
  };
}

type NormalizedElementType =
  | "action"
  | "character"
  | "dialogue"
  | "parenthetical"
  | "shot"
  | "transition"
  | "heading";

function normalizeElementType(raw: string | number | undefined): NormalizedElementType {
  if (typeof raw === "number") {
    switch (raw) {
      case 0:
        return "action";
      case 1:
        return "character";
      case 2:
        return "dialogue";
      case 3:
        return "parenthetical";
      case 4:
        return "shot";
      case 5:
        return "transition";
      case 6:
        return "heading";
      default:
        return "action";
    }
  }
  const lower = String(raw ?? "").trim().toLowerCase();
  switch (lower) {
    case "character":
      return "character";
    case "dialogue":
      return "dialogue";
    case "parenthetical":
      return "parenthetical";
    case "shot":
      return "shot";
    case "transition":
      return "transition";
    case "heading":
    case "scene heading":
      return "heading";
    case "action":
    default:
      return "action";
  }
}

function formatTitlePageValue(key: string, value: string): string {
  const lines = value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return "";
  if (lines.length === 1) return `${key}: ${lines[0]}`;
  return `${key}: ${lines[0]}\n${lines
    .slice(1)
    .map((l) => `   ${l}`)
    .join("\n")}`;
}

function buildTitlePage(screenplay: ScriteDocumentJson["screenplay"]): string[] {
  if (!screenplay) return [];

  const entries: string[] = [];
  const pushField = (key: string, val?: string) => {
    const trimmed = (val ?? "").trim();
    if (!trimmed) return;
    const formatted = formatTitlePageValue(key, trimmed);
    if (formatted) entries.push(formatted);
  };

  pushField("Title", screenplay.title);
  pushField("Subtitle", screenplay.subtitle);
  pushField("Author", screenplay.author);
  pushField("Source", screenplay.basedOn);
  pushField("Draft date", screenplay.version);

  const contactParts = [
    screenplay.contact,
    screenplay.address,
    screenplay.email,
    screenplay.phoneNumber,
    screenplay.website,
  ]
    .map((v) => (v ?? "").trim())
    .filter(Boolean);

  if (contactParts.length > 0) {
    pushField("Contact", contactParts.join("\n"));
  }

  return entries;
}

function buildHeadingText(heading?: ScriteHeading): string {
  if (!heading || heading.enabled === false) return "";

  const locType = (heading.locationType ?? "").trim();
  const loc = (heading.location ?? "").trim();
  const moment = (heading.moment ?? "").trim();

  let combined =
    locType && loc ? `${locType.replace(/\.+$/, "")}. ${loc}` : `${locType}${loc}`.trim();
  if (moment) {
    combined = combined ? `${combined} - ${moment}` : moment;
  }

  if (combined) return combined;
  return (heading.text ?? heading.displayText ?? "").trim();
}

function appendSceneToLines(lines: string[], scene: ScriteScene, userSceneNumber?: string) {
  const headingText = buildHeadingText(scene.heading);
  if (headingText) {
    let line = headingText.startsWith(".") ? headingText : `.${headingText}`;
    const num = (userSceneNumber ?? "").trim();
    if (num) {
      line = `${line} #${num}#`;
    }
    lines.push("");
    lines.push(line);
    lines.push("");
  }

  const synopsis = (scene.synopsis ?? scene.title ?? "").replace(/\r\n/g, "\n").trim();
  if (synopsis) {
    for (const synLine of synopsis.split("\n")) {
      const trimmed = synLine.trim();
      if (trimmed) {
        lines.push(`= ${trimmed}`);
      }
    }
    lines.push("");
  }

  const elements = Array.isArray(scene.elements) ? scene.elements : [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const text = (el.text ?? "").replace(/\r\n/g, "\n").trim();
    if (!text) continue;

    const kind = normalizeElementType(el.type);
    const nextKind = i + 1 < elements.length ? normalizeElementType(elements[i + 1].type) : null;
    const isDialogueContinuation = nextKind === "dialogue" || nextKind === "parenthetical";

    switch (kind) {
      case "heading": {
        lines.push("");
        lines.push(text.startsWith(".") ? text : `.${text}`);
        lines.push("");
        break;
      }
      case "character": {
        lines.push("");
        const clean = text.startsWith("@") ? text.slice(1).trim() : text;
        lines.push(`@${clean.toUpperCase()}`);
        break;
      }
      case "parenthetical": {
        const inner = text.replace(/^\(|\)$/g, "").trim();
        lines.push(`(${inner})`);
        if (!isDialogueContinuation) {
          lines.push("");
        }
        break;
      }
      case "dialogue": {
        lines.push(text);
        if (!isDialogueContinuation) {
          lines.push("");
        }
        break;
      }
      case "shot": {
        lines.push("");
        const clean = text.replace(/^!+/, "").trim();
        lines.push(`!! ${clean}`);
        lines.push("");
        break;
      }
      case "transition": {
        lines.push("");
        const clean = text.replace(/^>\s*/, "").trim();
        lines.push(`> ${clean}`);
        lines.push("");
        break;
      }
      case "action":
      default: {
        lines.push(text.startsWith("!") ? text : `!${text}`);
        lines.push("");
        break;
      }
    }
  }
}

function isBreakElement(el: ScriteScreenplayElement): boolean {
  if (el.elementType === "BreakElementType" || el.elementType === 1) return true;
  if (el.elementType === "SceneElementType" || el.elementType === 0) return false;
  return el.breakType !== undefined && el.breakType !== -1 && !el.sceneID;
}

function formatBreakLine(el: ScriteScreenplayElement): string {
  const rawBreak = el.breakType;
  const isEpisode =
    rawBreak === 1 ||
    String(rawBreak ?? "").toLowerCase() === "episode" ||
    String(rawBreak ?? "").toLowerCase() === "chapter";
  const prefix = isEpisode ? "##" : "#";

  const title = (el.breakTitle ?? "").trim();
  const subtitle = (el.breakSubtitle ?? "").trim();
  const sceneId = (el.sceneID ?? "").trim();
  let label = title || subtitle || sceneId || (isEpisode ? "EPISODE" : "ACT");
  if (subtitle && subtitle.toLowerCase() !== label.toLowerCase()) {
    label = `${label} - ${subtitle}`;
  }
  return `${prefix} ${label}`;
}

/**
 * Parses a Scrite document JSON string into Fountain text.
 */
export function parseScriteJsonToFountain(jsonText: string): string {
  if (!jsonText || typeof jsonText !== "string") return "";

  let doc: ScriteDocumentJson;
  try {
    doc = JSON.parse(jsonText) as ScriteDocumentJson;
  } catch {
    return "";
  }

  if (!doc || typeof doc !== "object") return "";

  const lines: string[] = [];

  const titlePageEntries = buildTitlePage(doc.screenplay);
  if (titlePageEntries.length > 0) {
    lines.push(titlePageEntries.join("\n"));
    lines.push("");
  }

  const structureElements = Array.isArray(doc.structure?.elements) ? doc.structure.elements : [];
  const sceneById = new Map<string, ScriteScene>();
  for (const item of structureElements) {
    const scene = item?.scene;
    if (!scene) continue;
    const id = scene.id ?? item.id;
    if (id) {
      sceneById.set(id, scene);
    }
  }

  const screenplayElements = Array.isArray(doc.screenplay?.elements) ? doc.screenplay.elements : [];
  if (screenplayElements.length > 0) {
    for (const el of screenplayElements) {
      if (!el || el.omitted) continue;
      if (isBreakElement(el)) {
        lines.push("");
        lines.push(formatBreakLine(el));
        lines.push("");
        continue;
      }
      const scene = (el.sceneID ? sceneById.get(el.sceneID) : undefined) ?? el.scene;
      if (scene) {
        appendSceneToLines(lines, scene, el.userSceneNumber);
      }
    }
  } else {
    for (const item of structureElements) {
      if (item?.scene) {
        appendSceneToLines(lines, item.scene);
      }
    }
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Parses a binary or plain-JSON .scrite file into Fountain text.
 */
export function parseScriteToFountain(data: Uint8Array | string): string {
  if (typeof data === "string") {
    const trimmed = data.replace(/^\uFEFF/, "").trim();
    if (trimmed.startsWith("{")) {
      return parseScriteJsonToFountain(trimmed);
    }
    return "";
  }

  const head = strFromU8(data.subarray(0, Math.min(data.length, 32))).replace(/^\uFEFF/, "").trimStart();
  if (head.startsWith("{")) {
    return parseScriteJsonToFountain(strFromU8(data).replace(/^\uFEFF/, ""));
  }

  const unzipped = unzipSync(data);
  if (unzipped["_header.json_encrypted"] && !unzipped["_header.json"]) {
    throw new Error("Encrypted .scrite files are not supported.");
  }

  let jsonBytes = unzipped["_header.json"] ?? unzipped["document.json"];
  if (!jsonBytes) {
    const key = Object.keys(unzipped).find((k) => {
      const lower = k.toLowerCase();
      return lower.endsWith("/_header.json") || (lower.endsWith(".json") && !lower.endsWith("_entries.json"));
    });
    if (key) {
      jsonBytes = unzipped[key];
    }
  }

  if (!jsonBytes) {
    throw new Error("No document JSON found inside .scrite archive");
  }

  return parseScriteJsonToFountain(strFromU8(jsonBytes));
}

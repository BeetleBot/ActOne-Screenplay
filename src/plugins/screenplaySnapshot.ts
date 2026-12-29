import { LineType, type FountainDocument, type ParsedLine } from "../parser/FountainParser";
import type { LineIdState } from "../editor/lineIds";
import { normalizeCharacterSpeaker } from "../document/characterRename";

export interface SnapshotLine {
  id: string;
  lineNumber: number;
  kind: string;
  rawText: string;
  displayText: string;
  from: number;
  to: number;
  sceneId: string | null;
  sectionId: string | null;
  dual: boolean;
}

export interface SnapshotScene {
  id: string;
  heading: string;
  lineId: string;
  lineNumber: number;
  from: number;
  to: number;
  sectionId: string | null;
}

export interface SnapshotSection {
  id: string;
  title: string;
  level: number;
  parentId: string | null;
  lineId: string;
  lineNumber: number;
  from: number;
  to: number;
}

export interface SnapshotSynopsis {
  id: string;
  text: string;
  lineId: string;
  lineNumber: number;
  sceneId: string | null;
  sectionId: string | null;
}

export interface SnapshotCharacter {
  name: string;
  dialogueCount: number;
  lineIds: string[];
}

export interface SnapshotDialogue {
  character: string;
  parenthetical: string | null;
  lines: string[];
  lineId: string;
  lineNumber: number;
  sceneId: string | null;
  dual: boolean;
}

export interface ScreenplaySnapshot {
  apiVersion: 1;
  scriptId: string;
  scriptName: string;
  generation: number;
  revision: number;
  titlePage: Record<string, string[]>;
  lines: SnapshotLine[];
  scenes: SnapshotScene[];
  sections: SnapshotSection[];
  synopses: SnapshotSynopsis[];
  characters: SnapshotCharacter[];
  dialogues: SnapshotDialogue[];
  currentLineId: string | null;
  currentSceneId: string | null;
  selection: {
    from: number;
    to: number;
    lineIds: string[];
  };
}

export interface BuildSnapshotInput {
  scriptId: string;
  scriptName?: string;
  doc: FountainDocument;
  lineIds: LineIdState;
  selection?: { from: number; to: number };
}

function normalizeDisplayText(line: ParsedLine): string {
  return (line.text ?? "").replace(/\r\n/g, "\n").trim();
}

export function buildScreenplaySnapshot(input: BuildSnapshotInput): ScreenplaySnapshot | null {
  const { scriptId, scriptName = "", doc, lineIds, selection } = input;
  const parsedLines = doc.lines ?? [];
  if (parsedLines.length !== lineIds.ids.length) {
    return null;
  }

  const lines: SnapshotLine[] = [];
  const scenes: SnapshotScene[] = [];
  const sections: SnapshotSection[] = [];
  const synopses: SnapshotSynopsis[] = [];
  const charMap = new Map<string, { dialogueCount: number; lineIds: string[] }>();
  const dialogues: SnapshotDialogue[] = [];

  const sectionStack: { id: string; level: number }[] = [];
  let currentSceneId: string | null = null;
  let activeDialogue: SnapshotDialogue | null = null;

  let offset = 0;
  for (let i = 0; i < parsedLines.length; i++) {
    const pl = parsedLines[i];
    const lineId = lineIds.ids[i];
    const lineNumber = i + 1;
    const rawText = (pl.text ?? "").replace(/\r\n/g, "\n");
    const displayText = normalizeDisplayText(pl);
    const from = offset;
    const to = offset + rawText.length;
    offset = to + 1;

    const kind =
      typeof pl.type === "number"
        ? (LineType[pl.type] ?? "unknown")
        : String(pl.type ?? "unknown");

    if (pl.type === LineType.section || kind === "section") {
      const level = pl.sectionDepth ?? (rawText.match(/^#+/)?.[0].length ?? 1);
      while (sectionStack.length > 0 && sectionStack[sectionStack.length - 1].level >= level) {
        sectionStack.pop();
      }
      const parentId = sectionStack.length > 0 ? sectionStack[sectionStack.length - 1].id : null;
      const secId = `sec:${lineId}`;
      sections.push({
        id: secId,
        title: displayText.replace(/^#+\s*/, ""),
        level,
        parentId,
        lineId,
        lineNumber,
        from,
        to,
      });
      sectionStack.push({ id: secId, level });
    }

    const sectionId = sectionStack.length > 0 ? sectionStack[sectionStack.length - 1].id : null;

    if (pl.type === LineType.heading || kind === "scene_heading" || kind === "heading") {
      currentSceneId = `scene:${lineId}`;
      scenes.push({
        id: currentSceneId,
        heading: displayText,
        lineId,
        lineNumber,
        from,
        to,
        sectionId,
      });
    }

    if (pl.type === LineType.synopse || kind === "synopsis" || kind === "synopse") {
      synopses.push({
        id: `syn:${lineId}`,
        text: displayText.replace(/^=\s*/, ""),
        lineId,
        lineNumber,
        sceneId: currentSceneId,
        sectionId,
      });
    }

    const isDual =
      pl.type === LineType.dualDialogueCharacter ||
      pl.type === LineType.dualDialogueParenthetical ||
      pl.type === LineType.dualDialogue ||
      kind === "dual_dialogue_character" ||
      rawText.trimEnd().endsWith("^");

    if (
      pl.type === LineType.character ||
      pl.type === LineType.dualDialogueCharacter ||
      kind === "character" ||
      kind === "dualDialogueCharacter"
    ) {
      const name = normalizeCharacterSpeaker(displayText) || displayText.replace(/\^$/, "").trim();
      activeDialogue = {
        character: name,
        parenthetical: null,
        lines: [],
        lineId,
        lineNumber,
        sceneId: currentSceneId,
        dual: isDual,
      };
      dialogues.push(activeDialogue);
      const entry = charMap.get(name) ?? { dialogueCount: 0, lineIds: [] };
      entry.dialogueCount += 1;
      entry.lineIds.push(lineId);
      charMap.set(name, entry);
    } else if (
      (pl.type === LineType.parenthetical ||
        pl.type === LineType.dualDialogueParenthetical ||
        kind === "parenthetical" ||
        kind === "dualDialogueParenthetical") &&
      activeDialogue
    ) {
      activeDialogue.parenthetical = displayText;
    } else if (
      (pl.type === LineType.dialogue ||
        pl.type === LineType.dualDialogue ||
        kind === "dialogue" ||
        kind === "dualDialogue") &&
      activeDialogue
    ) {
      activeDialogue.lines.push(displayText);
    } else if (
      pl.type !== LineType.parenthetical &&
      pl.type !== LineType.dualDialogueParenthetical &&
      pl.type !== LineType.dialogue &&
      pl.type !== LineType.dualDialogue &&
      kind !== "parenthetical" &&
      kind !== "dialogue"
    ) {
      activeDialogue = null;
    }

    lines.push({
      id: lineId,
      lineNumber,
      kind,
      rawText,
      displayText,
      from,
      to,
      sceneId: currentSceneId,
      sectionId,
      dual: isDual,
    });
  }

  const characters: SnapshotCharacter[] = Array.from(charMap.entries()).map(([name, data]) => ({
    name,
    dialogueCount: data.dialogueCount,
    lineIds: data.lineIds,
  }));

  const selFrom = selection?.from ?? 0;
  const selTo = selection?.to ?? selFrom;
  const selectedLineIds: string[] = [];
  let currentLineId: string | null = null;
  let activeSceneId: string | null = null;

  for (const line of lines) {
    if (selFrom >= line.from && selFrom <= line.to) {
      currentLineId = line.id;
      activeSceneId = line.sceneId;
    }
    if (line.to >= selFrom && line.from <= selTo) {
      selectedLineIds.push(line.id);
    }
  }

  const titlePage: Record<string, string[]> = {};
  const rawTitlePage = (doc as unknown as { titlePage?: Record<string, unknown> }).titlePage;
  if (rawTitlePage) {
    for (const [k, v] of Object.entries(rawTitlePage)) {
      titlePage[k] = Array.isArray(v) ? v.map(String) : [String(v)];
    }
  }

  return {
    apiVersion: 1,
    scriptId,
    scriptName,
    generation: lineIds.generation,
    revision: lineIds.revision,
    titlePage,
    lines,
    scenes,
    sections,
    synopses,
    characters,
    dialogues,
    currentLineId,
    currentSceneId: activeSceneId,
    selection: {
      from: selFrom,
      to: selTo,
      lineIds: selectedLineIds,
    },
  };
}

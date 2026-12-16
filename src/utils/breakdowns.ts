import { LineType, stripFormatting, type ParsedLine } from "../parser";

import { parseBreakdownNote, productionCategories } from "../parser/breakdownNotes";

interface BreakdownScene {
  number: string;
  heading: string;
  location: string;
  setting: string;
  time: string;
  cast: Set<string>;
  elements: Map<string, Set<string>>;
  offset: number;
}

export interface BreakdownReport {
  id: string;
  label: string;
  columns: string[];
  rows: string[][];
  tagExample?: string;
}

export interface LegacyProductionTags {
  definitions?: { id: string; name: string; type: string }[];
  tags?: { definitionId: string; range: [number, number] }[];
}

const productionExamples = new Map([
  ["prop", "Car, Car key, Gun"],
  ["costume", "Police uniform, Wedding saree"],
  ["makeup", "Grey wig, Bruised cheek"],
  ["extras", "100 police, 20 common people, 10 dogs"],
  ["vehicle", "Police jeep, City bus"],
  ["animal", "Temple elephant, Stray dog"],
  ["stunt", "Stair fall, Motorcycle skid"],
  ["setdesign", "Police station signboard, Reception counter"],
  ["camera", "Handheld rig, Macro lens"],
  ["vfx", "Crowd extension, Wire removal"],
  ["sfx", "Breakaway glass, Rain rig"],
  ["sound", "Temple bell, Distant traffic"],
  ["music", "Wedding band, Radio song"],
  ["other", "Tamil sign language interpreter, Choreography rehearsal"],
]);

const sceneColumns = ["Scene", "Heading"];
const relativeTimes = new Set([
  "CONTINUOUS", "CONTINUOUS ACTION", "SAME", "SAME TIME", "LATER",
  "MOMENT LATER", "A MOMENT LATER", "MOMENTS LATER", "SECONDS LATER",
  "MINUTES LATER", "SHORTLY AFTER", "SHORTLY LATER", "IMMEDIATELY AFTER",
]);

export function buildBreakdowns(lines: readonly ParsedLine[], legacy?: LegacyProductionTags): BreakdownReport[] {
  const scenes: BreakdownScene[] = [];
  const categories = new Map(productionCategories);
  let scene: BreakdownScene | undefined;
  let lastExplicitTime: string | undefined;
  let speaker = "";
  let offset = 0;
  const addElement = (target: BreakdownScene, key: string, label: string, item: string) => {
    const name = item.trim();
    if (!key || !name) return;
    if (key === "cast") {
      target.cast.add(name.toUpperCase());
      return;
    }
    if (!categories.has(key)) categories.set(key, label);
    const items = target.elements.get(key) ?? new Set<string>();
    items.add(name);
    target.elements.set(key, items);
  };

  // Mask boneyards and notes without shifting offsets used by legacy tags.
  const source = lines.map(line => line.text).join("\n");
  const withoutBoneyards = source.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, text => text.replace(/[^\n]/g, " "));
  const visible = withoutBoneyards.replace(/\[\[[\s\S]*?(?:\]\]|$)/g, text => text.replace(/[^\n]/g, " ")).split("\n");
  const annotations = withoutBoneyards.split("\n");

  lines.forEach((line, index) => {
    const text = visible[index].trim();
    if (text && line.type === LineType.heading) {
      speaker = "";
      const cue = line.timeOfDay?.trim().replace(/\s+/g, " ");
      const isRelative = cue !== undefined && relativeTimes.has(cue.toUpperCase());
      if (cue && !isRelative) lastExplicitTime = cue;
      scene = {
        number: line.sceneNumber || String(scenes.length + 1),
        heading: stripFormatting(text).replace(/^\./, "").replace(/#[^#\s]+#/g, "").trim(),
        location: line.location || "Unspecified",
        setting: line.setting || "Unspecified",
        time: (isRelative ? lastExplicitTime : cue) || "Unspecified",
        cast: new Set(),
        elements: new Map(),
        offset,
      };
      scenes.push(scene);
    }
    if (scene) {
      if (text && (line.type === LineType.character || line.type === LineType.dualDialogueCharacter)) {
        speaker = stripFormatting(text).replace(/^@\s*/, "").replace(/\s*\^$/, "").replace(/\s*\([^)]*\)/g, "").trim().toUpperCase();
      } else if (line.type === LineType.dialogue || line.type === LineType.dualDialogue) {
        if (text && speaker) scene.cast.add(speaker);
      } else if (!line.breakdownOnly && line.type !== LineType.parenthetical && line.type !== LineType.dualDialogueParenthetical) {
        speaker = "";
      }
      for (const [, content] of annotations[index].matchAll(/\[\[([^\]]*)\]\]/g)) {
        const note = parseBreakdownNote(content);
        if (note) for (const item of note.items) addElement(scene, note.key, note.category, item);
      }
    }
    offset += line.text.length + 1;
  });

  const definitions = new Map(
    (Array.isArray(legacy?.definitions) ? legacy.definitions : [])
      .filter(definition => definition && typeof definition.name === "string" && typeof definition.type === "string")
      .map(definition => [definition.id, definition]),
  );
  const tags = (Array.isArray(legacy?.tags) ? legacy.tags : [])
    .filter(tag => tag && Number.isInteger(tag.range?.[0]) && tag.range[0] >= 0 && tag.range[0] < source.length)
    .sort((a, b) => a.range[0] - b.range[0]);
  let sceneIndex = -1;
  for (const tag of tags) {
    while (sceneIndex + 1 < scenes.length && scenes[sceneIndex + 1].offset <= tag.range[0]) sceneIndex++;
    const definition = definitions.get(tag.definitionId);
    if (definition && sceneIndex >= 0) {
      const category = parseBreakdownNote(`breakdown ${definition.type}:`);
      if (category) addElement(scenes[sceneIndex], category.key, category.category, definition.name);
    }
  }

  const byItem = (id: string, label: string, column: string, items: (entry: BreakdownScene) => Iterable<string>): BreakdownReport => ({
    id, label, columns: [column, ...sceneColumns],
    rows: scenes.flatMap(entry => Array.from(items(entry), item => [item, entry.number, entry.heading]))
      .sort((a, b) => a[0].localeCompare(b[0])),
  });

  return [
    {
      id: "scenes", label: "Scenes", columns: [...sceneColumns, "Location", "Setting", "Time of day", "Cast", "Production elements"],
      rows: scenes.map(entry => [
        entry.number, entry.heading, entry.location, entry.setting, entry.time, [...entry.cast].join(", "),
        [...entry.elements].map(([key, items]) => `${categories.get(key)}: ${[...items].join(", ")}`).join("\n"),
      ]),
    },
    byItem("cast", "Cast", "Character", entry => entry.cast),
    byItem("locations", "Locations", "Location", entry => [entry.location]),
    byItem("settings", "Interior / Exterior", "Setting", entry => [entry.setting]),
    byItem("times", "Time of Day", "Time of day", entry => [entry.time]),
    ...Array.from(categories, ([key, label]) => {
      const items = productionExamples.get(key);
      return {
        ...byItem(`production-${key}`, label, "Element", entry => entry.elements.get(key) ?? []),
        tagExample: items ? `[[${label.toLowerCase()}: ${items}]]` : `[[breakdown ${label}: Item name]]`,
      };
    }),
  ];
}

export function breakdownCsv({ columns, rows }: BreakdownReport): string {
  const cell = (value: string) => {
    // Prevent spreadsheet apps from interpreting screenplay text as a formula.
    const safe = /^[\t\r\n]|^\s*[=+@-]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [columns, ...rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

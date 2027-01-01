import { LineType, parseScreenplay } from "../../parser";
import { analyzeFountainLine } from "../../utils/translationEngine";
import { dialogueStyle, dialogueStyles, preserveNames } from "../../lib/uraiPreferences";
import type { TranslationJob } from "../../context/UIContext";

export const categories = ["dialogue", "action", "parenthetical", "heading", "transition"] as const;
export type Category = (typeof categories)[number];
export const labels = {
  dialogue: "Dialogue",
  action: "Action",
  parenthetical: "Parentheticals",
  heading: "Scene headings",
  transition: "Transitions",
};
export const tones = {
  dialogue: dialogueStyles,
  action: ["Concise present tense", "Translate as it is (Literal)"],
  parenthetical: ["Natural/Conversational", "Translate as it is (Literal)"],
  heading: ["Translate as it is (Literal)", "Keep location names"],
  transition: ["Translate as it is (Literal)", "Standard film terminology"],
};
export interface Options {
  elements: Record<Category, boolean>;
  tones: Record<Category, string>;
  preserveNames: boolean;
  mixed: boolean;
  selectedModelId: string;
  customInstruction: string;
  remember: boolean;
  filename: string;
  lang: string;
}
export interface ModelChoice {
  id: string;
  name: string;
  destination: string;
}
export interface TranslationData {
  session: string;
  source: string;
  counts: Record<Category, number>[];
  languages: string[];
  models: ModelChoice[];
  job: TranslationJob | null;
  busy: boolean;
  error: string;
  pausing: boolean;
}
export type WindowAction =
  | "close"
  | "stop"
  | "pause"
  | "resume"
  | "retry"
  | "open"
  | { line: number }
  | { retryLine: number }
  | { keepLine: number; keep: boolean }
  | { start: Options };
export const preferencesKey = "actone-translate-doc-prefs";

export function initialOptions(data: TranslationData): Options {
  let saved: Partial<Options> = {};
  try {
    saved = JSON.parse(localStorage.getItem(preferencesKey) || "{}") || {};
  } catch {
    /* use application defaults */
  }
  const lang = data.languages.includes(saved.lang || "") ? saved.lang! : data.languages[0] || "";
  const selectedModelId = saved.selectedModelId || "current";
  const settings: Options = {
    lang,
    filename: data.source + "-" + lang,
    selectedModelId,
    elements: {
      dialogue: true,
      action: true,
      parenthetical: true,
      heading: false,
      transition: false,
      ...saved.elements,
    },
    tones: {
      dialogue: dialogueStyle(),
      action: tones.action[0],
      parenthetical: tones.parenthetical[0],
      heading: tones.heading[0],
      transition: tones.transition[0],
    },
    preserveNames: saved.preserveNames ?? preserveNames(),
    mixed: saved.mixed ?? false,
    customInstruction: saved.customInstruction ?? "",
    remember: !!saved.elements,
  };
  for (const key of categories) {
    const style = saved.tones?.[key];
    if (style && tones[key].includes(style)) settings.tones[key] = style;
  }
  return settings;
}

function category(type: LineType): Category | undefined {
  switch (type) {
    case LineType.dialogue:
    case LineType.dualDialogue:
    case LineType.lyrics:
      return "dialogue";
    case LineType.action:
    case LineType.centered:
    case LineType.synopse:
    case LineType.shot:
      return "action";
    case LineType.parenthetical:
    case LineType.dualDialogueParenthetical:
      return "parenthetical";
    case LineType.heading:
      return "heading";
    case LineType.transitionLine:
      return "transition";
  }
}

export function analyzeDocument(text: string) {
  const lines = text.split(/\r?\n/);
  const parsedDoc = parseScreenplay(text);
  const counts: TranslationData["counts"] = [];
  const analyzed = lines.map((line, i) => {
    const info = parsedDoc.lines[i];
    if (!counts.length || info?.type === LineType.heading)
      counts.push({ heading: 0, action: 0, dialogue: 0, parenthetical: 0, transition: 0 });
    const part = analyzeFountainLine(line, info);
    let key = category(info?.type);
    if (info?.marker || info?.breakdownOnly || !part.cleanText.trim()) key = undefined;
    // Keep scene identifiers and trailing production notes out of model input.
    const metadata = part.cleanText.match(/(\s*(?:\[\[.*?\]\]|#[^#]+#)\s*)+$/)?.[0];
    if (metadata) {
      part.cleanText = part.cleanText.slice(0, -metadata.length);
      part.suffix = metadata + part.suffix;
    }
    if (!part.cleanText.trim()) key = undefined;
    if (key) counts[counts.length - 1][key]++;
    return { part, key };
  });
  return { lines, parsedDoc, counts, analyzed };
}
export function selectionCounts(counts: TranslationData["counts"], elements: Options["elements"]) {
  const totals = counts.map((scene) => categories.reduce((sum, k) => sum + (elements[k] ? scene[k] : 0), 0));
  return { scenes: totals.filter(Boolean).length, lines: totals.reduce((a, b) => a + b, 0) };
}

import type { PromptConfig } from "../hooks/usePromptConfig";
import { STORAGE_KEYS } from "../constants";

export type WritingTask = "rephrase" | "translate";
export interface TaskModels {
  rephrase?: string;
  translate?: string;
}

export function taskModels(endpoint: string): TaskModels {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROMPT_TASK_MODELS) || "{}");
    if (saved?.endpoint !== endpoint) return {};
    return {
      rephrase: typeof saved.rephrase === "string" ? saved.rephrase : "",
      translate: typeof saved.translate === "string" ? saved.translate : "",
    };
  } catch {
    return {};
  }
}

export function writingConfig(config: PromptConfig, operation: WritingTask): PromptConfig {
  if (config.provider !== "ollama") return config;
  const model = taskModels(config.ollamaUrl)[operation];
  return typeof model === "string" && model ? { ...config, model } : config;
}

export const writingStyles = [
  { name: "Standard", prompt: "Improve clarity and pacing while preserving the writer's voice." },
  { name: "Tighten", prompt: "Remove unnecessary words without losing any details." },
  { name: "Cinematic", prompt: "Use strong verbs and concise, visible or audible action." },
  { name: "Natural Dialogue", prompt: "Make the dialogue sound conversational. Keep each speaker's voice." },
  { name: "Grammar Only", prompt: "Correct grammar and spelling only. Keep the original phrasing." },
];

export const dialogueStyles = ["Natural/Conversational", "Translate as it is (Literal)", "Casual/Slang"];
export function dialogueStyle() {
  const style = localStorage.getItem(STORAGE_KEYS.PROMPT_DIALOGUE_STYLE);
  return style && dialogueStyles.includes(style) ? style : dialogueStyles[0];
}
export function preserveNames() {
  return localStorage.getItem(STORAGE_KEYS.PROMPT_PRESERVE_NAMES) !== "false";
}

export function translationInstructions() {
  const saved = localStorage.getItem(STORAGE_KEYS.PROMPT_TRANSLATE_PROMPT);
  if (
    saved ===
    "You are a professional screenplay translation tool. Translate the user's text to the specified language using a natural, casual, spoken conversational tone suitable for film dialogue and modern cinema. Avoid stiff, formal, or textbook phrasing. Respond ONLY with the translated text — no explanations, quotes, or additional text."
  )
    return "";
  return saved ?? "";
}

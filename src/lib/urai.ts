import { writingConfig } from "./uraiPreferences";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { PromptConfig } from "../hooks/usePromptConfig";
import type { FountainDocument } from "../parser";
import { buildScreenplayIndex } from "../utils/sceneIndexer";
import type { UrAISceneRef, UrAISource } from "./uraiSources";
import { sceneRef } from "./uraiSources";
import type { UrAIStatistics } from "./uraiStats";

export type SharingScope = "none" | "selection" | "scene" | "scenes" | "full";
export interface UrAIContext {
  scope: SharingScope;
  scenes: { id: number; heading: string; text: string }[];
  sceneIds: number[];
  selection: string;
}
export interface UrAIUsage {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  finishReason: string;
}
export interface UrAIElement {
  id: string;
  text: string;
  kind: string;
  speaker: string;
}
export interface UrAIReplacement {
  id: string;
  text: string;
}
export interface UrAIActivity {
  name: string;
  result: string;
  args?: Record<string, unknown>;
  sources?: UrAISceneRef[];
  status?: "done" | "error";
}
export interface UrAILiveTurn {
  sequence?:number;
  sourceIds?:string[];
  requests?:number;
  estimatedInput?:number;
  status: "running" | "completed" | "cancelled" | "failed";
  content: string;
  toolCalls: (UrAIActivity & { id: string })[];
  sources: UrAISceneRef[];
  tokens: number;
  inputTokens?: number | null;
}
export interface UrAIReading {
  indexKey?: string;
  indexRequested?: boolean;
  showSource?: boolean;
  scenes: UrAISource[];
  focusIds: number[];
  candidateIds?: number[];
  review?: "continuity" | "setup";
  statistics?: UrAIStatistics;
  statisticsCategory?: string;
}
export const EMPTY_CONTEXT: UrAIContext = { scope: "none", scenes: [], sceneIds: [], selection: "" };
export function isUrAIDesktop() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function resolveNativeSceneFocus(query: string, scenes: UrAISource[], cursorLine: number, previous: UrAISceneRef[]) {
  return invoke<number[]>("urai_resolve_scene_focus", {
    query, scenes: scenes.map((scene) => ({ ...sceneRef(scene), explicitLabel: scene.explicitLabel })), cursorLine, previous,
  });
}
export function providerConfig(config: PromptConfig, contextTokens?: number) {
  return {
    provider: config.provider,
    endpoint: config.provider === "ollama" ? config.ollamaUrl : config.apiEndpoint,
    model: config.provider === "ollama" ? config.model : config.apiModel,
    apiKey: config.apiKey,
    contextTokens: contextTokens ?? (config.provider === "ollama" ? 8192 : 32768),
  };
}
export function screenplayContext(
  doc: FountainDocument | null,
  scope: SharingScope,
  sceneIds: number[],
  selection = "",
): UrAIContext {
  if (!doc || scope === "none" || scope === "selection") return { ...EMPTY_CONTEXT, scope, selection };
  const scenes = buildScreenplayIndex(doc)
    .scenes.filter((s) => scope === "full" || sceneIds.includes(s.id))
    .map((s) => ({
      id: s.id,
      heading: s.heading,
      text: doc.lines
        .slice(s.startLine - 1, s.endLine)
        .map((l) => l.text)
        .join("\n"),
    }));
  return { scope, scenes, sceneIds, selection: "" };
}
export function destination(config: PromptConfig) {
  return `${config.provider}:${config.provider === "ollama" ? config.ollamaUrl : config.apiEndpoint}`;
}
export function estimateUrAITokens(text: string) {
  return Math.ceil(new TextEncoder().encode(text).length / 3) + [...text].filter((c) => !/[\x00-\x7f]/.test(c)).length;
}

export async function nativeChat(
  config: PromptConfig,
  messages: { role: string; content: string }[],
  options: {
    instructions: string;
    context?: UrAIContext;
    signal?: AbortSignal;
    onChunk?: (text: string) => void;
    temperature?: number;
    maxTokens?: number;
    contextTokens?: number;
    onTool?: (tool: UrAIActivity) => void;
    onTurn?: (turn: UrAILiveTurn) => void;
    projectChat?:{ passages:{id:string;label:string;text:string}[]; deep:boolean; tools:boolean; safety:number };
    reading?: UrAIReading;
    memory?: string;
    compactHistory?: boolean;
  },
): Promise<UrAIUsage> {
  const requestId = crypto.randomUUID();
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  let sequence=-1;
  let terminalTurn = false;
  const projectTurn = (turn: UrAILiveTurn) => {
    if (terminalTurn || options.signal?.aborted) return;
    if(turn.sequence!==undefined){
      if(turn.sequence<=sequence)return;
      sequence=turn.sequence;
    }
    terminalTurn = turn.status !== "running";
    options.onTurn?.(turn);
  };
  const unlisten = options.compactHistory
    ? await listen<UrAILiveTurn & { requestId: string }>("urai-turn", (e) => {
        if(e.payload.requestId!==requestId)return;
        if(options.signal?.aborted && e.payload.status==="running") {
          void invoke("urai_cancel",{requestId}).catch(()=>undefined);
          return;
        }
        projectTurn(e.payload);
      })
    : await listen<{ requestId: string; text: string }>("urai-delta", (e) => {
        if (e.payload.requestId === requestId && !options.signal?.aborted) options.onChunk?.(e.payload.text);
      });
  let unlistenTool: (() => void) | undefined;
  const abort = () => {
    void invoke("urai_cancel", { requestId }).catch(() => undefined);
  };
  options.signal?.addEventListener("abort", abort, { once: true });
  try {
    if (!options.compactHistory) {
      unlistenTool = await listen<UrAIActivity & { requestId: string }>("urai-tool", (e) => {
        if (e.payload.requestId === requestId && !options.signal?.aborted) options.onTool?.(e.payload);
      });
    }
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const promise = invoke<UrAIUsage & { turn?: UrAILiveTurn }>("urai_chat", {
      request: {
        requestId,
        config: providerConfig(config, options.contextTokens),
        messages,
        instructions: options.instructions,
        context: options.context ?? EMPTY_CONTEXT,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        projectChat: options.projectChat,
        reading: options.reading,
        memory: options.memory,
        compactHistory: options.compactHistory,
      },
    });
    const result = await promise;
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (result.turn) projectTurn(result.turn);
    return result;
  } finally {
    unlisten();
    unlistenTool?.();
    options.signal?.removeEventListener("abort", abort);
  }
}
export async function nativeTransform(
  config: PromptConfig,
  operation: "translate" | "rephrase",
  elements: UrAIElement[],
  options: {
    language?: string;
    testConnection?: boolean;
    instructions?: string;
    signal?: AbortSignal;
  } = {},
): Promise<UrAIReplacement[]> {
  const requestId = crypto.randomUUID();
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const abort = () => {
    void invoke("urai_cancel", { requestId });
  };
  options.signal?.addEventListener("abort", abort, { once: true });
  try {
    const result = await invoke<{ replacements: UrAIReplacement[] }>("urai_transform", {
      request: {
        requestId,
        config: providerConfig(options.testConnection ? config : writingConfig(config, operation)),
        operation,
        elements,
        language: options.language ?? "",
        instructions: options.instructions ?? "",
      },
    });
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return result.replacements;
  } finally {
    options.signal?.removeEventListener("abort", abort);
  }
}

const conversationWrites = new Map<string, Promise<void>>();
const conversationRevisions = new Map<string, string>();

export async function loadNativeSessions(key: string): Promise<unknown> {
  await conversationWrites.get(key)?.catch(() => undefined);
  if (!isUrAIDesktop()) return null;
  const snapshot = await invoke<{ sessions: unknown; revision: string } | null>("urai_load_sessions", { key });
  if (snapshot) conversationRevisions.set(key, snapshot.revision);
  else conversationRevisions.delete(key);
  return snapshot?.sessions ?? null;
}
export async function saveNativeSessions(key: string, sessions: unknown): Promise<void> {
  if (!isUrAIDesktop()) return;
  const previous = conversationWrites.get(key);
  const write = (previous ?? Promise.resolve()).catch(() => undefined)
    .then(async () => {
      const revision = await invoke<string>("urai_save_sessions", { key, sessions, expectedRevision: conversationRevisions.get(key) ?? null });
      conversationRevisions.set(key, revision);
    });
  conversationWrites.set(key, write);
  try {
    await write;
  } finally {
    if (conversationWrites.get(key) === write) conversationWrites.delete(key);
  }
}

export async function contextFingerprint(config: PromptConfig, context: UrAIContext): Promise<string> {
  return textFingerprint(destination(config) + JSON.stringify(context));
}
export async function textFingerprint(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

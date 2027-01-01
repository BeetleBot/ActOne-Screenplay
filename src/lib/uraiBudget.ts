import { invoke } from "@tauri-apps/api/core";
import { useEffect, useSyncExternalStore } from "react";
import type { ApiEntry } from "../constants";
import type { PromptConfig } from "../hooks/usePromptConfig";
import { useApiList } from "../hooks/useApiList";
import { isUrAIDesktop, providerConfig } from "./urai";

interface ModelContext {
  advertised?: number | null;
  loaded?: number | null;
  digest?: string | null;
}

export interface ChatBudget {
  key: string;
  advertised?: number;
  loaded?: number;
  override?: number;
  estimated: boolean;
  requiresReload: boolean;
  limit: number;
  output: number;
  safety: number;
  usable: number;
}

const CHAT_MODEL = "actone-prompt-chat-choice";
const CHAT_CONTEXT = "actone-prompt-chat-context";
const listeners = new Set<() => void>();
let revision = 0;
function refresh() {
  revision++;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  const changed = (event: StorageEvent) => {
    if (!event.key || event.key === CHAT_MODEL || event.key === CHAT_CONTEXT) refresh();
  };
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", changed);
  };
}
const snapshot = () => revision;

function read(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    // Unavailable preferences use the configured default.
  }
  return {};
}

export function selectChatModel(model: string | ApiEntry | null) {
  const choice = typeof model === "string" ? { model } : model && { apiId: model.id };
  if (choice) localStorage.setItem(CHAT_MODEL, JSON.stringify(choice));
  else localStorage.removeItem(CHAT_MODEL);
  refresh();
}

export function useChatConfig(defaultConfig: PromptConfig): PromptConfig {
  const entries = useApiList();
  useSyncExternalStore(subscribe, snapshot);
  const choice = read(CHAT_MODEL);
  if (defaultConfig.provider === "none") return defaultConfig;
  if (choice.apiId) {
    const selected = entries.find((entry) => entry.id === choice.apiId);
    // A missing API must never silently route the next request to the default.
    return {
      ...defaultConfig,
      provider: "openai-compatible",
      apiModel: selected?.model ?? "",
      apiEndpoint: selected?.endpoint ?? "",
      apiKey: selected?.apiKey ?? "",
    };
  }
  if (typeof choice.model === "string" && choice.model) {
    return { ...defaultConfig, provider: "ollama", model: choice.model, apiKey: "" };
  }
  return defaultConfig;
}

function modelKey(config: PromptConfig) {
  const { provider, endpoint, model } = providerConfig(config);
  return JSON.stringify([provider, (endpoint ?? "").trim().replace(/\/+$/, ""), model]);
}

export const MAX_CONTEXT = 1_048_576;
export const MIN_CONTEXT = 1024;
export function validContext(n: number, advertised?: number) {
  return Number.isSafeInteger(n) && n >= MIN_CONTEXT && n <= Math.min(MAX_CONTEXT, advertised ?? MAX_CONTEXT);
}

export function setChatContext(config: PromptConfig, override?: number) {
  const key = modelKey(config);
  const saved = read(CHAT_CONTEXT);
  if (override === undefined) delete saved[key];
  else {
    if (!validContext(override, capacities.get(key)?.advertised ?? undefined))
      throw new Error("Choose a supported chat context.");
    saved[key] = override;
  }
  localStorage.setItem(CHAT_CONTEXT, JSON.stringify(saved));
  refresh();
}

// Context calibration stays in memory. Never retain questions, responses, or API keys.
const capacities = new Map<string, ModelContext>();
const reductions = new Map<string, number>();
const corrections = new Map<string, number>();

function makeBudget(limit: number, key: string, ratio: number) {
  const output = Math.min(2048, Math.floor(limit / 4));
  const input = limit - output;
  // Keep fixed framing headroom even after many optimistic provider samples.
  const safety = Math.max(256, Math.ceil(input * (1 - 0.92 / Math.max(1, ratio))));
  return { limit, key, output, safety, usable: input - safety };
}

export function resolveChatBudget(key: string, context: ModelContext = {}, override?: number): ChatBudget {
  const advertised = context.advertised ?? undefined;
  const loaded = context.loaded ?? undefined;
  const selected = override && validContext(override) ? override : undefined;
  const modelKey = JSON.stringify([key, context.digest ?? null]);
  const limit = Math.min(
    selected ?? loaded ?? 4096,
    advertised ?? MAX_CONTEXT,
    MAX_CONTEXT,
    reductions.get(modelKey) ?? Infinity,
  );
  const ratio = Math.max(corrections.get(modelKey + "-latin") ?? 1, corrections.get(modelKey + "-multilingual") ?? 1);
  return {
    ...makeBudget(limit, modelKey, ratio),
    advertised,
    loaded,
    override: selected,
    estimated: (!loaded && !selected) || reductions.has(modelKey),
    requiresReload: loaded !== undefined && loaded !== limit,
  };
}

export function recordChatUsage(
  budget: ChatBudget,
  question: string,
  estimatedInput: number,
  reportedInput?: number | null,
) {
  if (
    !reportedInput ||
    !Number.isFinite(reportedInput) ||
    !Number.isFinite(estimatedInput) ||
    estimatedInput < 64 ||
    reportedInput >= budget.limit - budget.output
  )
    return;
  const key = budget.key + (/[^\u0000-\u007f]/u.test(question) ? "-multilingual" : "-latin");
  const observed = Math.min(2, Math.max(0.75, reportedInput / estimatedInput));
  const previous = corrections.get(key) ?? 1;
  corrections.set(key, previous * 0.75 + observed * 0.25);
  refresh();
}

export function isContextOverflow(error: unknown) {
  return String(error).includes("Model context limit exceeded");
}

export function reduceChatBudget(budget: ChatBudget): ChatBudget {
  const reduced = Math.max(MIN_CONTEXT, Math.floor(budget.limit / 2));
  reductions.set(budget.key, Math.min(reductions.get(budget.key) ?? Infinity, reduced));
  refresh();
  return {
    ...budget,
    ...makeBudget(reduced, budget.key, 1.25),
    estimated: true,
    requiresReload: budget.loaded !== undefined && budget.loaded !== reduced,
  };
}

const inflight = new Map<string, Promise<ModelContext>>();
export async function refreshChatContext(config: PromptConfig, queryApi = false) {
  if (!isUrAIDesktop()) return {};
  const key = modelKey(config);
  const requestKey = key + String(queryApi);
  const active = inflight.get(requestKey);
  if (active) return active;
  const probe = invoke<ModelContext>("urai_chat_capacity", {
    queryApi,
    config: {
      ...providerConfig(config),
      apiKey: queryApi && config.provider === "openai-compatible" ? config.apiKey : "",
    },
  });
  inflight.set(requestKey, probe);
  try {
    const info = await probe;
    if (info) {
      capacities.set(key, info);
      refresh();
    }
    return info;
  } finally {
    inflight.delete(requestKey);
  }
}

export function useChatBudget(config: PromptConfig): ChatBudget {
  useSyncExternalStore(subscribe, snapshot);
  const key = modelKey(config);
  const { provider, endpoint, model } = providerConfig(config);
  useEffect(() => {
    if (provider === "none" || !model || !endpoint || !isUrAIDesktop()) return;
    const update = () => void refreshChatContext(config).catch(() => undefined);
    update();
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, [provider, model, endpoint]);
  return resolveChatBudget(key, capacities.get(key), read(CHAT_CONTEXT)[key]);
}

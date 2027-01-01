import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { PromptConfig } from "../hooks/usePromptConfig";
import {
  isContextOverflow,
  recordChatUsage,
  reduceChatBudget,
  refreshChatContext,
  resolveChatBudget,
  selectChatModel,
  setChatContext,
  useChatBudget,
  useChatConfig,
  validContext,
} from "./uraiBudget";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const config = {
  provider: "ollama",
  model: "writer",
  ollamaUrl: "http://localhost:11434",
  apiKey: "secret",
} as PromptConfig;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

describe("chat context", () => {
  it("respects loaded context, advertised capacity and explicit overrides", () => {
    const caps = { advertised: 32768, loaded: 2048 };
    expect(resolveChatBudget("test", caps)).toMatchObject({ limit: 2048, estimated: false, output: 512 });
    expect(resolveChatBudget("test", caps, 16384)).toMatchObject({ limit: 16384, requiresReload: true, output: 2048 });
    expect(resolveChatBudget("test", caps, 65536).limit).toEqual(32768);
    expect(resolveChatBudget("test", {})).toMatchObject({ limit: 4096, estimated: true });
    expect(resolveChatBudget("test", { advertised: 2048 }).limit).toEqual(2048);
    expect(validContext(4096.1)).toBe(false);
    expect(validContext(4096, 2048)).toBe(false);
    expect(validContext(1024)).toBe(true);
    expect(validContext(1048577)).toBe(false);
  });

  it("smooths reported usage, excludes truncation, and isolates calibration by model version", () => {
    const before = resolveChatBudget("multilingual", { digest: "v1", loaded: 16384 });
    recordChatUsage(before, "வணக்கம்", 2000, null);
    recordChatUsage(before, "வணக்கம்", 2000, 16384);
    expect(resolveChatBudget("multilingual", { digest: "v1", loaded: 16384 })).toEqual(before);
    recordChatUsage(before, "வணக்கம்", 2000, 3000);
    const after = resolveChatBudget("multilingual", { digest: "v1", loaded: 16384 });
    expect(after.safety).toBeGreaterThan(before.safety);
    expect(after.usable + after.safety + after.output).toEqual(after.limit);
    expect(resolveChatBudget("multilingual", { digest: "v2", loaded: 16384 }).safety).toEqual(before.safety);
    expect(resolveChatBudget("other", { digest: "v1", loaded: 16384 }).safety).toEqual(before.safety);
    expect(after.usable).toBeGreaterThan(before.usable / 2);
  });

  it("only reduces context for explicit overflow and keeps reductions scoped", () => {
    const before = resolveChatBudget("overflow", { digest: "test", advertised: 8192 }, 8192);
    expect(isContextOverflow("Connection lost")).toBe(false);
    expect(isContextOverflow(new Error("Model context limit exceeded"))).toBe(true);
    const after = reduceChatBudget(before);
    expect(after.limit).toBe(4096);
    expect(after.usable).toBeLessThan(before.usable);
    expect(resolveChatBudget("overflow", { digest: "test" }, 8192).limit).toBe(4096);
    expect(resolveChatBudget("overflow", { digest: "upgrade" }, 8192).limit).toBe(8192);
  });

  it("keeps chat preferences separate from provider credentials and writing models", () => {
    const hook = renderHook(() => useChatConfig(config));
    act(() => selectChatModel("helper"));
    expect(hook.result.current.model).toBe("helper");
    expect(config.model).toBe("writer");
    act(() =>
      selectChatModel({
        id: "saved",
        model: "remote",
        endpoint: "https://api.example.test",
        name: "Test",
        apiKey: "private",
      }),
    );
    expect(hook.result.current.apiEndpoint).toBe("");
    expect(hook.result.current.apiKey).toBe("");
    expect(JSON.stringify(localStorage)).not.toContain("private");
    act(() => selectChatModel(null));
    expect(hook.result.current).toBe(config);
  });

  it("refreshes the chosen model only, without passing an API key to Ollama", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    vi.mocked(invoke).mockResolvedValue({ advertised: 16384, loaded: 4096, digest: "42" });
    await refreshChatContext(config);
    expect(invoke).toHaveBeenCalledWith("urai_chat_capacity", {
      queryApi: false,
      config: expect.objectContaining({ model: "writer", apiKey: "" }),
    });
    const hook = renderHook(({ provider }) => useChatBudget(provider), { initialProps: { provider: config } });
    expect(hook.result.current.limit).toBe(4096);
    expect(() => setChatContext(config, 32768)).toThrow();
    act(() => setChatContext(config, 8192));
    expect(hook.result.current.limit).toBe(8192);
    hook.rerender({
      provider: {
        ...config,
        provider: "openai-compatible",
        apiModel: "writer",
        apiEndpoint: "https://api.example.test",
      },
    });
    expect(hook.result.current.limit).toBe(4096);
    expect(hook.result.current.override).toBeUndefined();
    expect(vi.mocked(invoke).mock.calls.every(([, request]) => request?.queryApi === false)).toBe(true);
    expect(invoke).toHaveBeenLastCalledWith("urai_chat_capacity", {
      queryApi: false,
      config: expect.objectContaining({ provider: "openai-compatible", apiKey: "" }),
    });
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAIChat, extractThinkingAndClean } from "./useAIChat";
import { parseScreenplay } from "../parser";
import { resolveSceneFocus, screenplaySources } from "../lib/uraiSources";
import { EMPTY_CONTEXT, nativeChat } from "../lib/urai";

// Mock dependencies
vi.mock("./usePromptConfig", () => ({
  usePromptConfig: () => ({
    provider: "ollama",
    model: "gemma:2b",
    systemPrompt: "Custom UrAI System Prompt",
    chatTemp: 0.7,
  }),
  getActiveModelName: () => "gemma:2b",
}));

vi.mock("../context", () => ({
  useUI: () => ({
    setAiStatus: vi.fn(),
    registerTranslationAbort: vi.fn(),
  }),
}));

vi.mock("../lib/urai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/urai")>()),
  loadNativeSessions: vi.fn(async () => null),
  saveNativeSessions: vi.fn(async () => undefined),
  nativeChat: vi.fn(async (_config, _messages, options) => {
    options?.onChunk?.("Hello from UrAI!");
    return { text: "Hello from UrAI!", inputTokens: 12, outputTokens: 5, finishReason: "stop" };
  }),
}));

describe("useAIChat (UrAI Chat Hook)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("initializes with default session after verified hydration", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));

    await act(async () => {});
    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.sessions[0].title).toBe("New Conversation");
    expect(result.current.turns).toEqual([]);
    expect(result.current.streaming).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("creates a new session and switches to it", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));

    await act(async () => {});
    const firstId = result.current.activeSessionId;

    await act(async () => {});
    act(() => {
      result.current.newSession();
    });

    expect(result.current.sessions).toHaveLength(2);
    expect(result.current.activeSessionId).not.toBe(firstId);
    expect(result.current.turns).toEqual([]);
  });

  it("selects an existing session", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));

    await act(async () => {});
    const firstId = result.current.activeSessionId;

    await act(async () => {});
    act(() => {
      result.current.newSession();
    });

    const secondId = result.current.activeSessionId;
    expect(secondId).not.toBe(firstId);

    act(() => {
      result.current.selectSession(firstId);
    });

    expect(result.current.activeSessionId).toBe(firstId);
  });

  it("deletes a session", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));

    await act(async () => {});
    act(() => {
      result.current.newSession();
    });

    expect(result.current.sessions).toHaveLength(2);
    const idToDelete = result.current.sessions[0].id;

    act(() => {
      result.current.deleteSession(idToDelete);
    });

    expect(result.current.sessions).toHaveLength(1);
  });

  it("recreates a session if the last one is deleted", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));

    await act(async () => {});
    const initialId = result.current.sessions[0].id;

    act(() => {
      result.current.deleteSession(initialId);
    });

    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.sessions[0].id).not.toBe(initialId);
  });

  it("sends a General greeting without project instructions or sources", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));
    await act(async () => {});
    await act(async () => result.current.send("hey", undefined, undefined, {
      key: "General",
      resolve: async () => ({ context: EMPTY_CONTEXT, records: [] }),
    }));
    expect(nativeChat).toHaveBeenCalledWith(
      expect.anything(),
      [{ role: "user", content: "hey" }],
      expect.objectContaining({
        instructions: "",
        projectChat: expect.objectContaining({ passages: [], tools: false }),
      }),
    );
  });

  it("sends message and appends turns", async () => {
    const { result } = renderHook(() => useAIChat(null, "file-1"));

    await act(async () => {});
    await act(async () => {
      await result.current.send("Hello UrAI!", "Hello UrAI!");
    });

    expect(result.current.turns).toHaveLength(2);
    expect(result.current.turns[0].role).toBe("user");
    expect(result.current.turns[1].role).toBe("assistant");
    expect(result.current.turns[1].content).toBe("Hello from UrAI!");
  });

  describe("extractThinkingAndClean", () => {
    it("strips completed think tags and returns clean content", () => {
      const input = "<think>Analyzing screenplay</think>Here is the answer.";
      const res = extractThinkingAndClean(input);
      expect(res.thinking).toBe("Analyzing screenplay");
      expect(res.cleanContent).toBe("Here is the answer.");
    });

    it("strips in-progress unclosed think tags during streaming", () => {
      const input = "<think>Analyzing screenplay in progress...";
      const res = extractThinkingAndClean(input);
      expect(res.thinking).toBe("Analyzing screenplay in progress...");
      expect(res.cleanContent).toBe("");
    });
  });
});

describe("UrAI sharing provenance", () => {
  it("keeps the conversation as the live scene changes and withholds protected history after revocation", async () => {
    localStorage.clear();
    vi.mocked(nativeChat).mockClear();
    const scenes = screenplaySources(parseScreenplay("INT. HOUSE - DAY #67#\n\nMaya runs.\n\nEXT. RIVER - NIGHT #68#\n\nMaya stops."));
    const { result, rerender } = renderHook(({ allowed }) => useAIChat(null, "continuous", "draft", {
      context: EMPTY_CONTEXT,
      contextTokens: 8192,
      resolveReading: allowed ? (query, previous) => ({ scenes, focusIds: resolveSceneFocus(query, scenes, undefined, previous).ids }) : undefined,
    }), { initialProps: { allowed: true } });
    await act(async () => {});
    await act(async () => { await result.current.send("Read scene 67"); });
    act(() => result.current.togglePin(result.current.turns[1].id));
    await act(async () => { await result.current.send("What happens in the next scene?"); });
    expect(vi.mocked(nativeChat).mock.calls[1][1]).toHaveLength(3);
    expect(vi.mocked(nativeChat).mock.calls[1][2]).toMatchObject({
      reading: { focusIds: [2] },
      memory: expect.stringContaining("Pinned"),
    });
    rerender({ allowed: false });
    await act(async () => { await result.current.send("A new question without access"); });
    expect(vi.mocked(nativeChat).mock.calls[2][1]).toEqual([{ role: "user", content: "A new question without access" }]);
    expect(vi.mocked(nativeChat).mock.calls[2][2]?.reading).toBeUndefined();
    expect(vi.mocked(nativeChat).mock.calls[2][2]?.memory).toBe("");
  });

  it("reopens the last selected conversation and flushes new messages on close", async () => {
    localStorage.clear();
    const first = renderHook(() => useAIChat("/workspace/project", "resume"));
    await act(async () => {});
    const original = first.result.current.activeSessionId;
    act(() => first.result.current.newSession());
    act(() => first.result.current.selectSession(original));
    await act(async () => { await first.result.current.send("Remember this"); });
    first.unmount();
    const reopened = renderHook(() => useAIChat("/workspace/project", "resume"));
    await act(async () => {});
    expect(reopened.result.current.activeSessionId).toBe(original);
    expect(reopened.result.current.turns[0].content).toBe("Remember this");
  });

  it("carries rewrite history forward when the active unsaved draft gets a path", async () => {
    localStorage.clear();
    const { result, rerender } = renderHook(({ path }) => useAIChat(path, "draft", "script", undefined, true),
      { initialProps: { path: null as string | null } });
    await act(async () => {});
    await act(async () => { await result.current.send("Keep this with the draft"); });
    rerender({ path: "/workspace/new.actone" });
    await act(async () => {});
    expect(result.current.ready).toBe(true);
    expect(result.current.turns[0].content).toBe("Keep this with the draft");
  });

  it("does not resend earlier turns when sharing changes", async () => {
    localStorage.clear();
    const { nativeChat } = await import("../lib/urai");
    vi.mocked(nativeChat).mockClear();
    const { result, rerender } = renderHook(({ selection }) => useAIChat(null, "scope-test", "script", {
      context: { scope: "selection", scenes: [], sceneIds: [], selection }, contextTokens: 8192,
    }), { initialProps: { selection: "first shared excerpt" } });
    await act(async () => {});
    await act(async () => { await result.current.send("Question one"); });
    await act(async () => { await result.current.send("Question two"); });
    expect(vi.mocked(nativeChat).mock.calls[1][1]).toHaveLength(3);
    rerender({ selection: "different excerpt" });
    await act(async () => { await result.current.send("New scope question"); });
    expect(vi.mocked(nativeChat).mock.calls[2][1]).toEqual([{ role: "user", content: "New scope question" }]);
  });
});
it("keeps both answers when regenerating a completed turn",async()=>{
 localStorage.clear();
 vi.mocked(nativeChat).mockClear();
 const {result}=renderHook(()=>useAIChat(null,"regenerate"));
 await act(async()=>{});
 await act(async()=>result.current.send("Imagine a storm"));
 const original=result.current.activeSessionId;
 await act(async()=>result.current.send("Imagine a storm",undefined,0));
 expect(result.current.activeSessionId).not.toBe(original);
 expect(result.current.sessions.map(s=>s.turns.at(-1)?.status)).toEqual(["completed","completed"]);
});
it("keeps a stopped partial response and rejects late snapshots",async()=>{
 localStorage.clear();
 let release!:()=>void;
 vi.mocked(nativeChat).mockImplementationOnce(async(_config,_messages,options)=>{
 const snapshot={status:"running" as const,content:"Early",sources:[],tokens:2,toolCalls:[],sequence:2};
 options.onTurn?.(snapshot);
 options.onTurn?.({...snapshot,sequence:1,content:"Old"});
 await new Promise<void>(resolve=>{release=resolve});
 options.onTurn?.({...snapshot,sequence:3,content:"Late"});
 return {text:"Late",inputTokens:1,outputTokens:1,finishReason:"stop"};
 });
 const {result}=renderHook(()=>useAIChat(null,"cancel-fixture"));
 await act(async()=>{});
 let work!:Promise<void>;
 await act(async()=>{work=result.current.send("Continue");await new Promise(resolve=>setTimeout(resolve,20))});
 act(()=>result.current.stop());
 await act(async()=>{release();await work});
 expect(result.current.turns.at(-1)).toMatchObject({status:"cancelled",content:"Early"});
});

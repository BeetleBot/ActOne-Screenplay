import { describe, it, expect, vi, beforeEach } from "vitest";
import { runTranslationJob, analyzeFountainLine } from "./translationEngine";
import { parseScreenplay } from "../parser";
const { invoke, listener } = vi.hoisted(() => ({
  invoke: vi.fn(),
  listener: { current: null as null | ((event: { payload: unknown }) => void) },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (_name, callback) => {
    listener.current = callback;
    return vi.fn();
  }),
}));
vi.mock("../lib/urai", async (original) => ({
  ...(await original<typeof import("../lib/urai")>()),
  isUrAIDesktop: () => true,
}));
beforeEach(() => {
  invoke.mockReset();
});
describe("native translation job integration", () => {
  function params() {
    const lines = ["INT. ROOM - DAY", "", "JOHN", "Hello there."];
    const parsedDoc = parseScreenplay(lines.join("\n"));
    return {
      lang: "Tamil",
      promptConfig: {
        provider: "ollama",
        model: "test",
        ollamaUrl: "http://localhost:11434",
        apiKey: "",
        translatePrompt: "natural",
        translateTemp: 0.2,
      } as never,
      sourceScriptName: "source",
      duplicatedName: "Tamil",
      targetFileId: "file",
      targetScriptIndex: 1,
      lines,
      analyzedLines: lines.map((l, i) => analyzeFountainLine(l, parsedDoc.lines[i])),
      parsedDoc,
      updateFileScriptContent: vi.fn(),
      uiActions: {
        setAiStatus: vi.fn(),
        setTranslationState: vi.fn(),
        setTranslatingTarget: vi.fn(),
        setTranslationJob: vi.fn(),

        registerTranslationAbort: vi.fn(),
        getTranslationState: () => "running",
      },
    };
  }
  it("sends original stable work ids and keeps the source untouched", async () => {
    const p = params();
    invoke.mockImplementation(async (name, args) => {
      expect(name).toBe("urai_run_job");
      const job = args.request.job;
      expect(job.items.map((i: { element: { id: string } }) => i.element.id)).toEqual([expect.any(String)]);
      expect(job.temperature).toBeUndefined();
      expect(job.items[0].element.id).not.toBe("line-3");
      const result = {
        ...job,
        lines: [...job.lines.slice(0, 3), "வணக்கம்"],
        completed: [job.items[0].element.id],
        failed: [],
        status: "completed",
      };
      listener.current?.({ payload: result });
      return result;
    });
    await runTranslationJob(p);
    expect(p.lines[3]).toBe("Hello there.");
    expect(p.updateFileScriptContent).toHaveBeenLastCalledWith("file", 1, expect.stringContaining("வணக்கம்"), "Tamil");
    expect(p.uiActions.registerTranslationAbort).toHaveBeenLastCalledWith(null);
  });
  it.each([undefined, 1])("excludes kept lines and limits a single retry to %s", async (retryLine) => {
    const p = params();
    const lines = ["!Already translated.", "~Sing again.~", "!Keep me.", "!Another."];
    const items = lines.map((line, i) => ({
      line: i, scene: 0, heading: "Room", indent: "", prefix: i === 1 ? "" : "!", suffix: "",
      element: { id: String(i), kind: "action", speaker: "", text: i === 1 ? line : line.slice(1) },
    }));
    invoke.mockResolvedValueOnce({
      id: "saved", lines, items, language: "Tamil", completed: ["0"], failed: ["1", "2", "3"],
      destination: "ollama:http://localhost:11434", totalScenes: 1, currentHeading: "Room",
    });
    invoke.mockImplementationOnce(async (_, args) => args.request.job);
    await runTranslationJob({ ...p, lines, nativeJobId: "saved", keptLines: [2], retryLine });
    const { job, retry } = invoke.mock.calls[1][1].request;
    expect(retry).toBe(false);
    expect(job.id).not.toBe("saved");
    expect(job.completed).toEqual(["0"]);
    expect(job.failed).toEqual(retryLine === undefined ? ["2"] : ["2", "3"]);
    expect(job.items[1]).toMatchObject({ prefix: "~", suffix: "~", element: { text: "Sing again." } });
  });

  it("rejects resume if a writer edited the translation target", async () => {
    const p = params();
    invoke.mockResolvedValueOnce({ lines: ["different checkpoint"] });
    await runTranslationJob({ ...p, nativeJobId: "saved-job" });
    expect(p.uiActions.setAiStatus).toHaveBeenCalledWith(expect.stringContaining("target changed"));
    expect(p.updateFileScriptContent).not.toHaveBeenCalled();
  });
});

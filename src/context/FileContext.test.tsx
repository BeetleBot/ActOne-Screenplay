import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { unzipSync } from "fflate";
import { UIProvider } from "./UIContext";
import { FileProvider, useFile } from "./FileContext";
import { CustomModalProvider } from "./CustomModalContext";
import { packActoneBundle, unpackActoneBundle } from "../utils";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { parseScriptFileToFountain } from "../utils/text";

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(UIProvider, null,
    React.createElement(CustomModalProvider, null,
      React.createElement(FileProvider, null, children)
    )
  );
}

describe("FileContext", () => {
  it("keeps cancellation safe for a standalone draft and binds metadata edits to its project and script", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { result.current.newFile("Draft"); });
    const fileId = result.current.activeFileId;
    const scriptId = result.current.scripts[0].id!;
    const marks = { version: 1 as const, tracking: true, activeGeneration: 1, ranges: [], removals: [], anchors: [] };
    let pending!: Promise<boolean>;
    await act(async () => { pending = result.current.persistScriptRevisions(fileId, scriptId, "Draft", marks); });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await act(async () => { expect(await pending).toBe(false); });
    expect(result.current.scripts[0].revisions).toBeUndefined();
    expect(invoke).not.toHaveBeenCalledWith("save_file_dialog", expect.anything());
    vi.mocked(invoke).mockImplementation(async cmd => cmd === "save_file_dialog" ? "C:/draft.actone" : null);
    await act(async () => { pending = result.current.persistScriptRevisions(fileId, scriptId, "Draft", marks); });
    fireEvent.click(await screen.findByRole("button", { name: "Save As" }));
    await act(async () => { expect(await pending).toBe(true); });
    expect(result.current.files.find(f => f.id === fileId)?.isDirty).toBe(true);
    await act(async () => { await result.current.saveFile(); });
    expect(result.current.files.find(f => f.id === fileId)?.isDirty).toBe(false);
    await act(async () => { expect(await result.current.persistScriptRevisions(fileId, scriptId, "stale", undefined)).toBe(false); });
    expect(result.current.scripts[0].revisions).toMatchObject(marks);
  });

  it("keeps project images and settings through active duplication, Save and Save As", async () => {
    const settings = { proseImages: { image1: "data:image/png;base64,YWJj" }, projectTitle: "Road" };
    const draft = { id: "source", name: "Pilot", fileName: "files/Pilot.fountain", content: "Scene", savedContent: "Scene", type: "fountain" };
    const notes = { id: "notes", name: "Notes", fileName: "files/Notes.md", content: "![Map](image1)", savedContent: "![Map](image1)", type: "markdown" };
    const writes: string[] = [];
    vi.mocked(invoke).mockImplementation(async (cmd, args) => {
      if (cmd === "read_actone_bundle") return { scripts: [draft, notes], settings };
      if (cmd === "save_file_dialog") return "C:/scripts/Copy.actone";
      if (cmd === "save_actone_bundle") {
        expect(args!.settings).toEqual(settings);
        const reopened = unpackActoneBundle(packActoneBundle(args!.scripts, args!.settings));
        expect(reopened.scripts.map(s => s.content)).toEqual(["Scene", "Scene", notes.content]);
        expect(reopened.settings.proseImages).toEqual(settings.proseImages);
        writes.push(args!.path);
      }
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/Road.actone"); });
    await act(async () => { await result.current.duplicateScript(0); });
    expect(result.current.parsedDoc.settings).toEqual(settings);
    await act(async () => { await result.current.saveFile(); });
    await act(async () => { await result.current.saveFileAs(); });
    expect(writes).toEqual(["C:/scripts/Road.actone", "C:/scripts/Copy.actone"]);
  });

  it("warns once on opening a newer project and keeps legacy upgrades in memory", async () => {
    const draft = { id: "pilot", name: "Pilot", fileName: "files/Pilot.fountain", content: "Hello", savedContent: "Hello",
      revisions: { version: 1, tracking: true, activeGeneration: 2, ranges: [], removals: [], anchors: [] } };
    vi.mocked(invoke).mockImplementation(async cmd => cmd === "read_actone_bundle"
      ? { scripts: [draft], settings: {}, isLegacy: true, appVersion: "99.10.0" } : null);
    const { result } = renderHook(() => useFile(), { wrapper });
    let opening!: Promise<void>;
    await act(async () => { opening = result.current.openFilePath("C:/scripts/future.actone"); });
    expect(await screen.findByText(/last saved in a newer version of ActOne/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Open Anyway" }));
    await act(async () => { await opening; });
    expect(invoke).not.toHaveBeenCalledWith("save_actone_bundle", expect.anything());
    await act(async () => { await result.current.duplicateScript(0, "Copy", false); });
    expect(result.current.scripts[1].id).not.toBe("pilot");
    expect(result.current.scripts[1].revisions?.tracking).toBe(false);
    expect(result.current.scripts[0].revisions?.tracking).toBe(true);
    await act(async () => { await result.current.renameScript(0, "Renamed"); });
    await act(async () => { await result.current.moveScript(0, 1); });
    expect(result.current.scripts[1]).toMatchObject({ name: "Renamed", id: "pilot", revisions: draft.revisions });
    await act(async () => { await result.current.saveFile(); });
    expect(invoke).toHaveBeenCalledWith("save_actone_bundle", expect.objectContaining({
      scripts: expect.arrayContaining([expect.objectContaining({ id: "pilot", revisions: draft.revisions })]),
    }));
  });

  it("restores a third screenplay with fresh identity and independent paused marks", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { result.current.newFile("Before"); });
    const preserved = result.current.scripts[0];
    const revisions = { version: 1 as const, activeGeneration: 1, tracking: true,
      ranges: [{ from: 0, to: 6, generation: 1 }], removals: [], anchors: [] };
    await act(async () => { await result.current.duplicateScript(0, "Working"); });
    await act(async () => { result.current.setRawText("After!"); });
    await act(async () => { await result.current.addScript("Restored", "fountain", preserved.content, revisions); });
    expect(new Set(result.current.scripts.map(s => s.id)).size).toBe(3);
    const restored = result.current.scripts[2];
    expect(restored.content).toBe("Before");
    expect(result.current.scripts[0].content).toBe("Before");
    expect(result.current.scripts[1].content).toBe("After!");
    expect(restored.revisions).toEqual({ ...revisions, tracking: false });
    expect(restored.revisions?.ranges).not.toBe(revisions.ranges);
    expect(revisions.tracking).toBe(true);
  });

  it("opens damaged records as a copy and protects the original through Save As", async () => {
    const path = "C:/scripts/keep.actone";
    vi.mocked(invoke).mockImplementation(async cmd => {
      if (cmd === "read_actone_bundle") return { scripts: [{ id: "recovered-1", name: "Draft", fileName: "files/Draft.fountain",
        content: "Readable", savedContent: "Readable" }], settings: {}, compatibilityIssue: "Invalid revision record" };
      if (cmd === "save_file_dialog") return path;
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    let opening!: Promise<void>;
    await act(async () => { opening = result.current.openFilePath(path); });
    expect(await screen.findByText(/Invalid revision record/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Open Anyway" }));
    await act(async () => { await opening; });
    expect(result.current.rawText).toBe("Readable");
    expect(result.current.filePath).toBeNull();
    let writing!: Promise<string | null>;
    await act(async () => { writing = result.current.saveFileAs(); });
    fireEvent.click(await screen.findByRole("button", { name: "OK" }));
    await act(async () => { expect(await writing).toBeNull(); });
    expect(invoke).not.toHaveBeenCalledWith("save_actone_bundle", expect.anything());
  });

  it("keeps unsaved text and marks together across script switches, deletion and Save As", async () => {
    const draft = { id: "a", name: "A", fileName: "files/A.fountain", content: "Hello", savedContent: "Hello" };
    const other = { ...draft, id: "b", name: "B", fileName: "files/B.fountain" };
    const marks = { version: 1 as const, tracking: true, activeGeneration: 1, ranges: [], removals: [], anchors: [] };
    let saved!: Uint8Array;
    vi.mocked(invoke).mockImplementation(async (cmd, args) => {
      if (cmd === "read_actone_bundle") return { scripts: [draft, other], isLegacy: true, settings: {} };
      if (cmd === "save_file_dialog") return "C:/scripts/second.actone";
      if (cmd === "save_actone_bundle") {
        const payload = args as { scripts: typeof draft[] };
        saved = packActoneBundle(payload.scripts, {});
      }
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/old.actone"); });
    expect(invoke).not.toHaveBeenCalledWith("save_actone_bundle", expect.anything());
    const fileId = result.current.activeFileId;
    await act(async () => { result.current.setRawText("Fresh"); });
    await act(async () => { expect(await result.current.persistScriptRevisions(fileId, "a", "Fresh", marks)).toBe(true); });
    await act(async () => { result.current.setActiveScript(1); });
    expect(result.current.scripts[1].revisions).toBeUndefined();
    await act(async () => { await result.current.duplicateScript(0, "Backup", false); });
    expect(result.current.activeScriptIndex).toBe(2);
    expect(result.current.scripts[1].content).toBe("Fresh");
    let deleting!: Promise<unknown>;
    await act(async () => { deleting = result.current.deleteScript(1); });
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await act(async () => { await deleting; });
    await act(async () => { await result.current.saveFileAs(); });
    const loaded = unpackActoneBundle(saved);
    expect(loaded.scripts.map(s => s.id)).toEqual(["a", "b"]);
    expect(loaded.scripts[0]).toMatchObject({ content: "Fresh", revisions: marks });
    expect(loaded.scripts[1].revisions).toBeUndefined();
  });

  it("publishes text with marks by script ID and rejects late edits after switching", async () => {
    const base = { id: "a", name: "A", fileName: "files/A.fountain", content: "First", savedContent: "First" };
    const second = { ...base, id: "b", name: "B", fileName: "files/B.fountain" };
    vi.mocked(invoke).mockImplementation(async cmd => cmd === "read_actone_bundle"
      ? { scripts: [base, second], settings: {}, isLegacy: false } : null);
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/edit.actone"); });
    const marks = { version: 1 as const, tracking: true, activeGeneration: 1, ranges: [{ generation: 1, from: 0, to: 4 }], removals: [], anchors: [] };
    const target = { fileId: result.current.activeFileId, scriptIndex: 0, scriptId: "a",
      revisionEdit: { previousContent: "First", revisions: marks } };
    await act(async () => { result.current.setRawText("Next", target); });
    await act(async () => { result.current.setActiveScript(1); });
    await act(async () => { result.current.setRawText("Stale", target); });
    expect(result.current.rawText).toBe("First");
    expect(result.current.scripts[0]).toMatchObject({ content: "Next", revisions: marks });
    expect(result.current.scripts[1].revisions).toBeUndefined();
    expect(await result.current.persistScriptRevisions("different", "a", "Next", marks)).toBe(false);
  });

  it.each([undefined, "0.0.1"])("opens version %s quietly and gives legacy entries stable IDs", async appVersion => {
    const old = { name: "Old", fileName: "files/Old.fountain", content: "Original", savedContent: "Original" };
    const bundle = unpackActoneBundle(packActoneBundle([old], {}));
    vi.mocked(invoke).mockImplementation(async cmd => cmd === "read_actone_bundle"
      ? { ...bundle, isLegacy: true, appVersion } : null);
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/old.actone"); });
    expect(screen.queryByText(/newer version of ActOne/)).toBeNull();
    expect(result.current.scripts[0].id).toBeTruthy();
    expect(invoke).not.toHaveBeenCalledWith("save_actone_bundle", expect.anything());
  });

  beforeEach(() => {
    vi.clearAllMocks();
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  });

  it("preserves the selected .actOne path when opening a file via openFilePath", async () => {
    const mockedBytes = Array.from(
      packActoneBundle(
        [{ name: "Test Script", fileName: "document.fountain", content: "hello", savedContent: "hello" }],
        {}
      )
    );
    vi.mocked(invoke).mockImplementation(async (cmd: string, _args: { path: string }) => {
      if (cmd === "read_actone_bundle" && _args.path.endsWith(".actOne")) {
        return unpackActoneBundle(new Uint8Array(mockedBytes));
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/my_movie.actOne");
    });

    const activeFile = result.current.files.find((f) => f.id === result.current.activeFileId);
    expect(activeFile).toBeDefined();
    expect(activeFile?.filePath).toBe("C:/scripts/my_movie.actOne");
    expect(result.current.filePath).toBe("C:/scripts/my_movie.actOne");
  });

  it("preserves the selected .actOne path when saving a file via saveFileAs", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "save_file_dialog") {
        return "C:/scripts/new_movie.actOne";
      }
      if (cmd === "save_actone_bundle") {
        return null;
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile();
    });

    await act(async () => {
      const savedPath = await result.current.saveFileAs();
      expect(savedPath).toBe("C:/scripts/new_movie.actOne");
    });

    const activeFile = result.current.files.find((f) => f.id === result.current.activeFileId);
    expect(activeFile?.filePath).toBe("C:/scripts/new_movie.actOne");
    expect(result.current.filePath).toBe("C:/scripts/new_movie.actOne");
  });

  it.each([
    { scenario: "a new project" },
    { scenario: "the last screenplay deleted", type: "fountain", extension: "fountain", content: "Old draft" },
    { scenario: "a prose document deleted", type: "markdown", extension: "md", content: "# Old draft", keepOtherDocument: true },
    { scenario: "a canvas deleted", type: "canvas", extension: "excalidraw", content: '{"type":"excalidraw","elements":[],"files":{}}', keepOtherDocument: true },
  ] as const)(
    "persists the correct document list when reopening $scenario",
    async testCase => {
      const hasDocument = "type" in testCase;
      const keepOtherDocument = "keepOtherDocument" in testCase;
      const path = keepOtherDocument ? "C:/scripts/Draft.actone.zip" : "C:/scripts/Draft.actone";
      const original = {
        name: "Draft",
        fileName: `files/Draft.${hasDocument ? testCase.extension : "fountain"}`,
        type: hasDocument ? testCase.type : "fountain" as const,
        content: hasDocument ? testCase.content : "",
        savedContent: hasDocument ? testCase.content : "",
      };
      const keep = { name: "Notes", fileName: "files/Notes.md", content: "# Notes", savedContent: "# Notes", type: "markdown" as const };
      const expectedNames = keepOtherDocument ? ["Notes"] : [];
      const scripts = keepOtherDocument ? [original, keep] : [original];
      let bytes = packActoneBundle(scripts, { characterProfiles: { [original.fileName]: ["Old profile"] } });
      vi.mocked(invoke).mockImplementation(async (command, args) => {
        if (command === "save_file_dialog") return path;
        if (command === "read_actone_bundle") return unpackActoneBundle(bytes, "Draft");
        if (command === "save_actone_bundle") {
          bytes = packActoneBundle(args!.scripts, args!.settings);
        }
        return null;
      });

      const { result, unmount } = renderHook(() => useFile(), { wrapper });
      if (!hasDocument) {
        await act(async () => { result.current.newFile(); });
      } else {
        await act(async () => { await result.current.openFilePath(path); });
        let deletion: Promise<boolean>;
        await act(async () => { deletion = result.current.deleteScript(0); });
        expect(await screen.findByText(/only if it exists in an earlier version of the project file or in a snapshot/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        await act(async () => { expect(await deletion!).toBe(true); });
        if (keepOtherDocument) {
          await act(async () => { result.current.setActiveScript(0); });
        }
        expect(result.current.files.find(file => file.id === result.current.activeFileId)?.isDirty).toBe(true);
      }

      await act(async () => { await result.current.saveFile(); });
      expect(result.current.scripts.map(script => script.name)).toEqual(expectedNames);
      expect(result.current.files.find(file => file.id === result.current.activeFileId)?.isDirty).toBe(false);
      expect((await result.current.getSnapshotPayload())?.project?.scripts.map(script => script.name)).toEqual(expectedNames);
      const saved = unpackActoneBundle(bytes, "Draft");
      expect(saved.scripts.map(script => script.name)).toEqual(expectedNames);
      expect(unzipSync(bytes.subarray(4))[original.fileName]).toBeUndefined();
      expect(saved.settings.characterProfiles ?? {}).not.toHaveProperty([original.fileName]);
      unmount();

      const reopened = renderHook(() => useFile(), { wrapper });
      await act(async () => { await reopened.result.current.openFilePath(path); });
      expect(reopened.result.current.scripts.map(script => script.name)).toEqual(expectedNames);
      await act(async () => { expect(await reopened.result.current.addScript("Draft")).toBe("Draft"); });
      expect(reopened.result.current.rawText).toBe("");
      reopened.unmount();
    },
  );

  it("opens case-distinct Linux projects separately and saves to the original path", async () => {
    const bytes = Array.from(packActoneBundle(
      [{ name: "Script", fileName: "files/script.fountain", content: "hello", savedContent: "hello" }], {}
    ));
    vi.mocked(invoke).mockImplementation(async (cmd: string) => cmd === "read_actone_bundle" ? unpackActoneBundle(new Uint8Array(bytes)) : null);
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("/home/me/Movie.ACTONE"); });
    await act(async () => { await result.current.openFilePath("/home/me/movie.actone"); });
    expect(result.current.files.map(file => file.filePath)).toEqual(
      expect.arrayContaining(["/home/me/Movie.ACTONE", "/home/me/movie.actone"])
    );
    await act(async () => { await result.current.openFilePath("/home/me/Movie.ACTONE"); });
    vi.mocked(invoke).mockClear();
    await act(async () => { await result.current.saveFile(); });
    expect(invoke).toHaveBeenCalledWith("save_actone_bundle", expect.objectContaining({ path: "/home/me/Movie.ACTONE" }));
  });

  it("uses the granted folder path for Save As", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "save_file_dialog") return "/run/user/1000/doc/file/Movie.ACTONE";
      if (cmd === "prepare_project_path") return "/run/user/1000/doc/folder/Movie.ACTONE";
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { result.current.newFile(); });
    await act(async () => {
      expect(await result.current.saveFileAs()).toBe("/run/user/1000/doc/folder/Movie.ACTONE");
    });
    expect(invoke).toHaveBeenCalledWith("save_actone_bundle", expect.objectContaining({ path: "/run/user/1000/doc/folder/Movie.ACTONE" }));
  });

  it("manages saveStatus transition during file saving", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd, _args) => {
      if (cmd === "save_file_dialog") {
        return "C:/scripts/new_movie.actOne";
      }
      if (cmd === "save_actone_bundle") {
        return null;
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile();
    });

    expect(result.current.saveStatus).toBe("idle");

    let savePromise;
    act(() => {
      savePromise = result.current.saveFileAs();
    });

    // Right after starting the async save operation, saveStatus should be "saving"
    expect(result.current.saveStatus).toBe("saving");

    await act(async () => {
      await savePromise;
    });

    // After resolution, it should transition to "saved"
    expect(result.current.saveStatus).toBe("saved");
  });

  it("duplicates a script with a custom name when provided", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("INT. ROOM - DAY");
    });

    await act(async () => {
      const newName = await result.current.duplicateScript(0, "Untitled-Tamil");
      expect(newName).toBe("Untitled-Tamil");
    });

    expect(result.current.scripts.map((s) => s.name)).toEqual(["Untitled", "Untitled-Tamil"]);
    expect(result.current.activeScriptIndex).toBe(1);
  });

  it("falls back to a unique suffixed name when the custom name already exists", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("INT. ROOM - DAY");
    });

    await act(async () => {
      const first = await result.current.duplicateScript(0, "Untitled-Tamil");
      expect(first).toBe("Untitled-Tamil");
    });

    await act(async () => {
      const second = await result.current.duplicateScript(0, "Untitled-Tamil");
      expect(second).toBe("Untitled-Tamil (2)");
    });

    expect(result.current.scripts.map((s) => s.name)).toEqual([
      "Untitled",
      "Untitled-Tamil (2)",
      "Untitled-Tamil",
    ]);
  });

  it("uses the default suffixed name when no custom name is provided", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("INT. ROOM - DAY");
    });

    await act(async () => {
      const newName = await result.current.duplicateScript(0);
      expect(newName).toBe("Untitled (2)");
    });

    expect(result.current.scripts.map((s) => s.name)).toEqual(["Untitled", "Untitled (2)"]);
  });

  it("preserves prose document content when saving an actone bundle", async () => {
    let savedBytes: number[] | null = null;
    const initialProseContent = "# Treatment\n\nThis is a prose document.";
    const mockedBytes = Array.from(
      packActoneBundle(
        [
          { name: "Treatment", fileName: "files/Treatment.md", type: "markdown", content: initialProseContent, savedContent: initialProseContent },
          { name: "Script", fileName: "files/Script.fountain", type: "fountain", content: "INT. ROOM - DAY\n\nHi.", savedContent: "INT. ROOM - DAY\n\nHi." },
        ],
        {}
      )
    );

    vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "read_actone_bundle") {
        return unpackActoneBundle(new Uint8Array(mockedBytes));
      }
      if (cmd === "save_actone_bundle") {
        const payload = args as { path: string; scripts: import("../utils").ScriptInfo[]; settings: Record<string, unknown> };
        savedBytes = Array.from(packActoneBundle(payload.scripts, payload.settings));
        return null;
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/project.actone");
    });

    expect(result.current.rawText).toBe(initialProseContent);
    expect(result.current.scripts[0].content).toBe(initialProseContent);

    await act(async () => {
      await result.current.saveFile();
    });

    expect(savedBytes).not.toBeNull();
    const unpacked = unpackActoneBundle(new Uint8Array(savedBytes!));
    expect(unpacked.scripts[0].content).toBe(initialProseContent);
    expect(unpacked.scripts[1].content).toBe("INT. ROOM - DAY\n\nHi.");
  });

  it("saves the target file directly during targeted saveFile call", async () => {
    let savedContent: string | null = null;
    vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "save_file_content") {
        const payload = args as { path: string; content: string };
        savedContent = payload.content;
        return null;
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("ACTIVE TAB CONTENT");
    });

    const activeId = result.current.activeFileId;

    await act(async () => {
      result.current.newFile("SECOND TAB CONTENT");
    });

    const secondId = result.current.activeFileId;
    expect(secondId).not.toBe(activeId);

    // Give the second file a path
    await act(async () => {
      result.current.files.find(f => f.id === secondId)!.filePath = "/path/second.fountain";
    });

    await act(async () => {
      await result.current.saveFile(secondId);
    });

    expect(savedContent).toBe("SECOND TAB CONTENT");
  });

  it("opens snapshot as a new unsaved project with null filePath", async () => {
    const initialProseContent = "# Treatment Notes";
    const mockedBytes = Array.from(
      packActoneBundle(
        [
          { name: "Treatment", fileName: "files/Treatment.md", type: "markdown", content: initialProseContent, savedContent: initialProseContent },
        ],
        {}
      )
    );

    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "read_actone_bundle") {
        return unpackActoneBundle(new Uint8Array(mockedBytes));
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openSnapshotAsNewProject("/project/.snapshots/project_20260822_190000.actone");
    });

    expect(result.current.filePath).toBeNull();
    const activeF = result.current.files.find(f => f.id === result.current.activeFileId);
    expect(activeF?.isDirty).toBe(true);
    expect(result.current.rawText).toBe(initialProseContent);
    expect(result.current.recentFiles.some(f => f.path.includes(".snapshots"))).toBe(false);
  });

  it("syncs active script edits when calling saveFileAs for an actone project", async () => {
    let savedBytes: number[] | null = null;
    vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "save_file_dialog") {
        return "C:/scripts/renamed.actone";
      }
      if (cmd === "save_actone_bundle") {
        const payload = args as { scripts: import("../utils").ScriptInfo[]; settings: Record<string, unknown> };
        savedBytes = Array.from(packActoneBundle(payload.scripts, payload.settings));
        return null;
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("Initial script content");
    });

    await act(async () => {
      result.current.setRawText("Updated text before Save As");
    });

    await act(async () => {
      await result.current.saveFileAs();
    });

    expect(savedBytes).not.toBeNull();
    const unpacked = unpackActoneBundle(new Uint8Array(savedBytes!));
    expect(unpacked.scripts[0].content).toBe("Updated text before Save As");
  });

  it("does not overwrite active tab when background parse completes for an older tab", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("Tab 1 original");
    });
    const tab1Id = result.current.activeFileId;

    await act(async () => {
      result.current.setRawText("Tab 1 fast typing");
    });

    await act(async () => {
      result.current.newFile("Tab 2 fresh");
    });
    const tab2Id = result.current.activeFileId;
    expect(tab2Id).not.toBe(tab1Id);

    // Wait for the 100ms debounce
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 150));
    });

    expect(result.current.activeFileId).toBe(tab2Id);
    expect(result.current.rawText).toBe("Tab 2 fresh");
    const tab1 = result.current.files.find(f => f.id === tab1Id);
    expect(tab1?.rawText).toBe("Tab 1 fast typing");
  });

  it("opens external .pdf file via openFilePath as untitled project without immediate save", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: string, args: any) => {
      if (cmd === "parse_pdf_to_fountain" && args.path.endsWith(".pdf")) {
        return "INT. COFFEE SHOP - DAY\n\nJOHN\nHello from PDF!";
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/Just_Married.pdf");
    });

    const activeFile = result.current.files.find(f => f.id === result.current.activeFileId);
    expect(activeFile).toBeDefined();
    // Project filePath must be null (unsaved Untitled project)
    expect(activeFile?.filePath).toBeNull();
    expect(activeFile?.isDirty).toBe(true);
    // Script inside should retain the imported file name
    expect(activeFile?.scripts?.[0].name).toBe("Just_Married");
    expect(activeFile?.rawText).toContain("Hello from PDF!");
  });

  it("opens external .fdx file via openFilePath converting to fountain", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: string, args: any) => {
      if (cmd === "import_script_content" && args.path.endsWith(".fdx")) {
        return parseScriptFileToFountain(args.path, `<?xml version="1.0" encoding="UTF-8"?><FinalDraft DocumentType="Script" Template="No" Version="1"><Content><Paragraph Type="Scene Heading"><Text>INT. HOUSE - NIGHT</Text></Paragraph></Content></FinalDraft>`);
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/MyScreenplay.fdx");
    });

    const activeFile = result.current.files.find(f => f.id === result.current.activeFileId);
    expect(activeFile).toBeDefined();
    expect(activeFile?.filePath).toBeNull();
    expect(activeFile?.scripts?.[0].name).toBe("MyScreenplay");
    expect(activeFile?.rawText).toContain("INT. HOUSE - NIGHT");
  });

  it("opens external .md file via openFilePath as prose document", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd: string, args: any) => {
      if (cmd === "read_file_content" && args.path.endsWith(".md")) {
        return "# My Treatment Notes\n\nSome prose content here.";
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/Treatment.md");
    });

    const activeFile = result.current.files.find(f => f.id === result.current.activeFileId);
    expect(activeFile).toBeDefined();
    expect(activeFile?.filePath).toBeNull();
    expect(activeFile?.scripts?.[0].name).toBe("Treatment");
    expect(activeFile?.scripts?.[0].type).toBe("markdown");
    expect(activeFile?.rawText).toContain("My Treatment Notes");
  });

  it.each(["path", "dialog"])("imports a Word screenplay via %s", async (route) => {
    const bundle = unpackActoneBundle(packActoneBundle(
      [{ name: "Original", fileName: "files/original.fountain", content: "INT. LAB - DAY", savedContent: "INT. LAB - DAY" }], {}
    ));
    const path = "C:/downloads/Word Draft.DOCX";
    const fountain = ".INT. CAFE - NIGHT\n\n@MITHRA\nவணக்கம்.";
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "read_actone_bundle") return bundle;
      if (cmd === "import_script_dialog") return { path };
      if (cmd === "import_script_content") return fountain;
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/original.actone"); });
    await act(async () => {
      if (route === "path") await result.current.importScriptFromPath(path);
      else await result.current.importScript();
    });
    expect(invoke).toHaveBeenCalledWith("import_script_content", { path });
    if (route === "dialog") expect(invoke).toHaveBeenCalledWith("import_script_dialog", undefined);
    expect(result.current.scripts).toHaveLength(2);
    expect(result.current.scripts[1]).toMatchObject({ name: "Word Draft", type: "fountain", content: fountain });
    expect(await screen.findByText("Word Import Note")).toBeInTheDocument();
    expect(screen.getByText(/Word screenplays can use different styles and spacing/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
  });

  it("imports Markdown as prose from the combined picker", async () => {
    const bundle = unpackActoneBundle(packActoneBundle(
      [{ name: "Original", fileName: "files/original.fountain", content: "", savedContent: "" }], {}
    ));
    const path = "C:/downloads/Notes.MARKDOWN";
    const content = "# Notes\n\n*Dialogue ideas*";
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      if (command === "read_actone_bundle") return bundle;
      if (command === "import_script_dialog") return { path };
      if (command === "read_file_content") return content;
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/original.actone"); });
    await act(async () => { await result.current.importScript(); });
    expect(invoke).toHaveBeenCalledWith("read_file_content", { path });
    expect(result.current.scripts[1]).toMatchObject({ name: "Notes", type: "markdown", content });
  });

  it.each(["path", "dialog"])("reports a rejected native import via %s without adding a blank script", async (route) => {
    const bundle = unpackActoneBundle(packActoneBundle(
      [{ name: "Original", fileName: "files/original.fountain", content: "INT. LAB - DAY", savedContent: "INT. LAB - DAY" }], {}
    ));
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "read_actone_bundle") return bundle;
      if (cmd === "import_script_dialog") return {path: "C:/downloads/broken.fdx", name: "broken"};
      if (cmd === "import_script_content") throw new Error("Invalid Final Draft XML");
      return null;
    });
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { await result.current.openFilePath("C:/scripts/original.actone"); });
    const previous = result.current.rawText;
    let pending!: Promise<string | null>;
    await act(async () => {
      pending = route === "path" ? result.current.importScriptFromPath("C:/downloads/broken.fdx") : result.current.importScript();
      await Promise.resolve();
    });
    expect(await screen.findByText("Import Failed")).toBeInTheDocument();
    expect(result.current.importingScriptName).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", {name: "OK"}));
      expect(await pending).toBeNull();
    });
    expect(result.current.scripts).toHaveLength(1);
    expect(result.current.rawText).toBe(previous);
    expect(result.current.files.find(file => file.id === result.current.activeFileId)?.isDirty).toBe(false);
  });

  it("imports .pdf via importScriptFromPath into the current active project", async () => {
    const mockedBytes = Array.from(
      packActoneBundle(
        [{ name: "Episode 1", fileName: "files/Episode_1.fountain", content: "INT. LAB - DAY", savedContent: "INT. LAB - DAY" }],
        {}
      )
    );
    vi.mocked(invoke).mockImplementation(async (cmd: string, args: any) => {
      if (cmd === "read_actone_bundle" && args.path.endsWith(".actone")) {
        return unpackActoneBundle(new Uint8Array(mockedBytes));
      }
      if (cmd === "parse_pdf_to_fountain" && args.path.endsWith(".pdf")) {
        return "INT. OFFICE - DAY\n\nSALLY\nHey!";
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/series.actone");
    });

    expect(result.current.scripts.length).toBe(1);

    await act(async () => {
      await result.current.importScriptFromPath("C:/downloads/Episode_2.pdf");
    });

    expect(result.current.scripts.length).toBe(2);
    expect(result.current.scripts[1].name).toBe("Episode_2");
    expect(result.current.scripts[1].type).toBe("fountain");
    expect(result.current.rawText).toContain("SALLY");
  });

  it("imports .md via importScriptFromPath as prose into the current active project", async () => {
    const mockedBytes = Array.from(
      packActoneBundle(
        [{ name: "Episode 1", fileName: "files/Episode_1.fountain", content: "INT. LAB - DAY", savedContent: "INT. LAB - DAY" }],
        {}
      )
    );
    vi.mocked(invoke).mockImplementation(async (cmd: string, args: any) => {
      if (cmd === "read_actone_bundle" && args.path.endsWith(".actone")) {
        return unpackActoneBundle(new Uint8Array(mockedBytes));
      }
      if (cmd === "read_file_content" && args.path.endsWith(".md")) {
        return "# Character Bible\n\nDetails about characters.";
      }
      return null;
    });

    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      await result.current.openFilePath("C:/scripts/series.actone");
    });

    await act(async () => {
      await result.current.importScriptFromPath("C:/downloads/Character_Bible.md");
    });

    expect(result.current.scripts.length).toBe(2);
    expect(result.current.scripts[1].name).toBe("Character_Bible");
    expect(result.current.scripts[1].type).toBe("markdown");
    expect(result.current.rawText).toContain("Character Bible");
  });

  it("discards stale parse results if rawText has changed while an async parse was in flight", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("Initial");
    });

    await act(async () => {
      result.current.setRawText("Stale Edit");
      result.current.setRawText("Latest Edit");
    });

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 150));
    });

    const activeF = result.current.files.find(f => f.id === result.current.activeFileId);
    expect(activeF?.rawText).toBe("Latest Edit");
  });

  it("updates script content via updateFileScriptContent and preserves latest update", async () => {
    const { result } = renderHook(() => useFile(), { wrapper });

    await act(async () => {
      result.current.newFile("Initial");
    });

    const fileId = result.current.activeFileId!;

    await act(async () => {
      await result.current.updateFileScriptContent(fileId, 0, "First Script Edit");
    });

    let activeF = result.current.files.find(f => f.id === fileId);
    expect(activeF?.rawText).toBe("First Script Edit");

    await act(async () => {
      const p1 = result.current.updateFileScriptContent(fileId, 0, "Second Edit");
      const p2 = result.current.updateFileScriptContent(fileId, 0, "Third Edit");
      await Promise.all([p1, p2]);
    });

    activeF = result.current.files.find(f => f.id === fileId);
    expect(activeF?.rawText).toBe("Third Edit");
  });
});


describe("remembered project document", () => {
  it.each([
    { method: "path", index: 1 }, { method: "dialog", index: 1 },
    { method: "path", index: 2 }, { method: "dialog", index: 2 },
  ].flatMap(test => [ { ...test, blank: false }, { ...test, blank: true } ]))(
    "reopens document $index through $method with blank=$blank after other projects and a new app session", async ({ method, index, blank }) => {
    localStorage.clear();
    vi.clearAllMocks();
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const prose = Array.from({ length: 80 }, (_, index) => `Line ${index + 1}`).join("\n");
    const bytes = Array.from(packActoneBundle([
      { name: "Screenplay", fileName: "files/script.fountain", content: "INT. ROOM - DAY\n\nHello.", savedContent: "INT. ROOM - DAY\n\nHello." },
      { name: "Test", fileName: "files/test.md", content: prose, savedContent: prose, type: "markdown" },
      { name: "Second Script", fileName: "files/second.fountain", content: "EXT. PARK - DAY\n\nA second script.", savedContent: "EXT. PARK - DAY\n\nA second script." },
    ], {}));
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "read_actone_bundle") return unpackActoneBundle(new Uint8Array(bytes));
      if (command === "open_file_dialog") return { path: "C:/projects/file1.actone", content: "" };
      return null;
    });
    const first = renderHook(() => useFile(), { wrapper });
    await act(async () => { await first.result.current.openFilePath("C:/projects/file1.actone"); });
    act(() => first.result.current.setActiveScript(index));
    const originalText = first.result.current.rawText;
    const originalSettings = structuredClone(first.result.current.parsedDoc.settings);
    await act(async () => { await first.result.current.closeFile(first.result.current.activeFileId); });
    await act(async () => { await first.result.current.openFilePath("C:/projects/file2.actone"); });
    first.unmount();
    const reopened = renderHook(() => useFile(), { wrapper });
    if (blank) act(() => reopened.result.current.newFile());
    await act(async () => {
      if (method === "path") await reopened.result.current.openFilePath("C:/projects/file1.actone");
      else await reopened.result.current.openFile();
    });
    expect(reopened.result.current.activeScriptIndex).toBe(index);
    expect(reopened.result.current.scriptFileName).toBe(index === 1 ? "files/test.md" : "files/second.fountain");
    expect(reopened.result.current.rawText).toBe(originalText);
    expect(reopened.result.current.parsedDoc.screenplayText).toBe(originalText);
    const file = reopened.result.current.files.find(file => file.id === reopened.result.current.activeFileId);
    expect(file?.isDirty).toBe(false);
    expect(file?.parsedDoc.settings).toEqual(originalSettings);
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === "save_actone_bundle")).toBe(false);
    reopened.unmount();
  });
});

describe("native saves preserve edits made during a write", () => {
  it.each(["text", "settings", "rename", "reorder", "add", "delete", "delete last"] as const)(
    "keeps %s changes dirty after acknowledging an older native save", async change => {
      localStorage.clear();
      vi.clearAllMocks();
      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
      const original = unpackActoneBundle(packActoneBundle([
        { name: "First", fileName: "files/first.fountain", content: "INT. ROOM - DAY\n\nOriginal.", savedContent: "", type: "fountain" as const },
        { name: "Notes", fileName: "files/notes.md", content: "# Notes", savedContent: "", type: "markdown" as const },
      ].slice(0, change === "delete last" ? 1 : 2), {}));
      let release: (() => void) | undefined;
      vi.mocked(invoke).mockImplementation(async command => {
        if (command === "read_actone_bundle") return structuredClone(original);
        if (command === "save_actone_bundle") return new Promise<void>(resolve => { release = resolve; });
        return null;
      });
      const { result, unmount } = renderHook(() => useFile(), { wrapper });
      await act(async () => { await result.current.openFilePath("C:/projects/race.actone"); });
      let saving: Promise<void>;
      await act(async () => { saving = result.current.saveFile(); await Promise.resolve(); });
      expect(release).toBeDefined();
      let deleting: Promise<boolean> | undefined;
      await act(async () => {
        if (change === "text") result.current.setRawText("INT. ROOM - DAY\n\nNew revision.");
        if (change === "settings") result.current.updateSettings(previous => ({ ...previous, notepad: "New notes" }));
        if (change === "rename") await result.current.renameScript(0, "Renamed");
        if (change === "reorder") await result.current.moveScript(0, 1);
        if (change === "add") await result.current.addScript("Third", "fountain", "INT. THIRD - DAY");
        if (change === "delete" || change === "delete last") deleting = result.current.deleteScript(change === "delete last" ? 0 : 1);
      });
      if (deleting) {
        fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
        await act(async () => { await deleting; });
      }
      await act(async () => { release!(); await saving!; });
      const file = result.current.files.find(file => file.id === result.current.activeFileId);
      expect(file?.isDirty).toBe(true);
      if (change === "text") expect(result.current.rawText).toContain("New revision.");
      if (change === "settings") expect(file?.parsedDoc.settings.notepad).toBe("New notes");
      if (change === "rename") expect(file?.scripts?.[0].name).toBe("Renamed");
      if (change === "reorder") expect(file?.scripts?.[0].name).toBe("Notes");
      if (change === "add") expect(file?.scripts).toHaveLength(3);
      if (change === "delete") expect(file?.scripts).toHaveLength(1);
      if (change === "delete last") expect(file?.scripts).toEqual([]);
      unmount();
    },
  );
});

describe("desktop-only file flows", () => {
  it("does not fall back to browser file pickers or downloads without the desktop runtime", async () => {
    vi.clearAllMocks();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    const { result } = renderHook(() => useFile(), { wrapper });
    await act(async () => { result.current.newFile("Draft"); });

    const createElement = vi.spyOn(document, "createElement");
    let savedPath: string | null = "not-called";
    await act(async () => {
      await result.current.openFile();
      savedPath = await result.current.saveFileAs();
      await result.current.importScript();
    });

    expect(createElement).not.toHaveBeenCalledWith("input");
    expect(invoke).not.toHaveBeenCalled();
    expect(savedPath).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    createElement.mockRestore();
  });
});

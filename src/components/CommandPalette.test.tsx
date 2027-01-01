import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

const { editorViewRef, copySceneMock, lineNumberToggle, structureLinesToggle, openFilePathMock, scrollToLineMock, fileStateRef, confirmMock } = vi.hoisted(() => ({
  editorViewRef: { current: null as { state: import("@codemirror/state").EditorState } | null },
  lineNumberToggle: vi.fn(),
  structureLinesToggle: vi.fn(),
  copySceneMock: vi.fn().mockResolvedValue(true),
  openFilePathMock: vi.fn(),
  scrollToLineMock: vi.fn(),
  confirmMock: vi.fn().mockResolvedValue("ok"),
  fileStateRef: {
    activeFileId: "file-1",
    files: [] as Array<{ id: string; filePath?: string; activeScriptIndex?: number; scripts?: Array<{ id?: string; name: string; fileName: string; type?: "fountain" | "markdown" | "canvas" }> }>,
  },
}));

const pluginInvoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (actual) => ({
  ...await actual<typeof import("@tauri-apps/api/core")>(),
  invoke: pluginInvoke,
  Channel: class { onmessage = vi.fn() },
}));
vi.mock("../hooks/useModalWindows", () => ({ useModalWindows: () => ({}) }));

const nativeProjectWindow = vi.hoisted(() => ({
  setDecorations: vi.fn().mockResolvedValue(undefined),
  show: vi.fn().mockResolvedValue(undefined),
}));
const openCharacterRenameMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => nativeProjectWindow }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: () => ({ label: "project-settings-main", listen: vi.fn().mockResolvedValue(() => {}) }),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {}, emitTo: vi.fn().mockResolvedValue(undefined) }));

const mockRecentFiles = [
  { path: "C:/Projects/MovieA.actone", name: "MovieA", lastOpened: Date.now() - 1000 * 60 * 5 },
  { path: "C:/Projects/ScriptB.fountain", name: "ScriptB", lastOpened: Date.now() - 1000 * 60 * 60 * 2 },
];

import { revisionExtension } from "../editor/revisions/state";
import { originalPass } from "../editor/revisions/management";
import { PluginManager, usePlugins } from "../plugins/PluginManager";
import { CommandPalette } from "./CommandPalette";
import { ProjectSettingsDialog, ProjectSettingsWindow } from "./ProjectSettingsDialog";
import * as quickActions from "./QuickActionsModule";
import { EditorState } from "@codemirror/state";
import { lineTypesField } from "../editor/fountainSyntax";
import { LineType } from "../parser";

const mockParsedDoc = {
  lines: [
    { id: "line-0", type: LineType.heading, text: "INT. COFFEE SHOP - DAY", sceneNumber: "1", setting: "INT", location: "COFFEE SHOP", timeOfDay: "DAY" },
    { id: "line-1", type: LineType.action, text: "Bob sips his coffee." },
    { id: "line-2", type: LineType.heading, text: "EXT. CITY STREET - NIGHT", sceneNumber: "2", setting: "EXT", location: "CITY STREET", timeOfDay: "NIGHT" },
  ],
  sceneHeadings: [],
};

vi.mock("../context", () => ({
  useWorkspaceMetadata: () => fileStateRef,
  useFileActions: () => ({ currentProject: () => fileStateRef.files.find(f => f.id === fileStateRef.activeFileId) }),
  useFile: () => ({
    rawText: "",
    parsedDoc: mockParsedDoc,
    scripts: [],
    scriptFileName: "test.fountain",
    activeFileId: fileStateRef.activeFileId,
    files: fileStateRef.files,
    recentFiles: mockRecentFiles,
    openFilePath: openFilePathMock,
    saveFile: vi.fn(),
    updateSettings: vi.fn(),
  }),
  useEditor: () => ({ editorView: editorViewRef.current, scrollToLine: scrollToLineMock }),
  usePageBreaks: () => [0, 55],
  useTheme: () => ({ theme: "dark", setTheme: vi.fn(), customThemes: [] }),
  useScriptEditor: () => ({ autoAddSceneNumbers: vi.fn(), clearSceneNumbers: vi.fn() }),
  useUI: () => ({
    typewriterMode: false,
    setTypewriterMode: vi.fn(),
    setActiveTab: vi.fn(),
    setFontFamily: vi.fn(),
    setPaperSize: vi.fn(),
    setShowSearchPanel: vi.fn(),
    setShowReplacePanel: vi.fn(),
    isZenMode: false,
    setIsZenMode: vi.fn(),
    zoomLevel: 100,
    setZoomLevel: vi.fn(),
    appScale: 100,
    hideSyntaxEnabled: false,
    setHideSyntaxEnabled: vi.fn(),
    hideTagsEnabled: false,
    setHideTagsEnabled: vi.fn(),
    lineNumbersEnabled: true,
    setLineNumbersEnabled: lineNumberToggle,
    structureLinesEnabled: true,
    setStructureLinesEnabled: structureLinesToggle,
    lineFocusEnabled: false,
    setLineFocusEnabled: vi.fn(),
    openCharacterRename: openCharacterRenameMock,
  }),
  useCustomModal: () => ({
    confirm: confirmMock,
    prompt: vi.fn().mockResolvedValue(""),
  }),
}));

vi.mock("../utils", () => ({
  copyToClipboard: copySceneMock,
  getTauriWindow: () => null,
  readFromClipboard: vi.fn().mockResolvedValue(""),
}));

const defaultProps = {
  isOpen: false,
  onClose: vi.fn(),
  onOpenPreview: vi.fn(),
  onOpenExportPdf: vi.fn(),
  toggleSidebar: vi.fn(),
  isSidebarOpen: false,
  onOpenStructureModal: vi.fn(),
  onOpenSettingsModal: vi.fn(),
  onOpenTitlePageModal: vi.fn(),
  onOpenBreakdowns: vi.fn(),
  onOpenThemeManagerModal: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  editorViewRef.current = null;
  fileStateRef.activeFileId = "file-1";
  fileStateRef.files = [];
});

it.each([
  { tracking: true, selected: true, visible: true },
  { tracking: false, selected: true, visible: false },
  { tracking: true, selected: false, visible: false },
  { tracking: false, selected: false, visible: false },
])("filters removal in the palette with tracking=$tracking and selection=$selected", ({ tracking, selected, visible }) => {
  fileStateRef.files = [{ id: "file-1", scripts: [{ id: "pilot", name: "Pilot", fileName: "Pilot.fountain" }] }];
  editorViewRef.current = { state: EditorState.create({
    doc: "Hello", selection: { anchor: 0, head: selected ? 5 : 0 },
    extensions: [lineTypesField, revisionExtension("file-1", "pilot", { ...originalPass(), tracking })],
  }) };
  render(React.createElement(CommandPalette, { ...defaultProps, isOpen: true }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Mark" } });
  expect(screen.queryByText("Mark as Revised")).toBeNull();
  expect(!!screen.queryByText("Mark for Removal")).toBe(visible);
});

it("removes native decorations before showing the Project Settings window", async () => {
  const previousUrl = window.location.href;
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  window.history.replaceState(null, "", "?modal=project-settings&owner=main");
  try {
    render(<ProjectSettingsWindow />);
    await waitFor(() => expect(nativeProjectWindow.show).toHaveBeenCalledOnce());
    expect(nativeProjectWindow.setDecorations).toHaveBeenCalledExactlyOnceWith(false);
    expect(nativeProjectWindow.setDecorations.mock.invocationCallOrder[0]).toBeLessThan(nativeProjectWindow.show.mock.invocationCallOrder[0]);
  } finally {
    window.history.replaceState(null, "", previousUrl);
    vi.unstubAllGlobals();
  }
});

it("applies project metadata and a removed image without closing the settings window", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn();
  render(<ProjectSettingsDialog name="Draft.actone"
    initial={{ projectGenre: "", projectLogline: "", projectThumbnail: "data:image/jpeg;base64,Y292ZXI=" }}
    onSave={save} onClose={close} />);
  expect(screen.getByRole("textbox", { name: "Project name" })).toHaveAttribute("readonly");
  fireEvent.change(screen.getByRole("textbox", { name: "Genre" }), { target: { value: " Mystery " } });
  fireEvent.change(screen.getByRole("textbox", { name: "Logline" }), { target: { value: "The lights go out." } });
  fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() => expect(screen.getByText("Applied")).toBeInTheDocument());
  expect(save).toHaveBeenCalledWith({ projectGenre: "Mystery", projectLogline: "The lights go out.", projectThumbnail: null });
  expect(close).not.toHaveBeenCalled();
});

it("lets the user choose between compressed and high quality project images with a file size note", async () => {
  const thumbnailUtils = await import("../utils/projectThumbnail");
  const pickSpy = vi.spyOn(thumbnailUtils, "pickProjectThumbnail").mockResolvedValue("data:image/jpeg;base64,aGlnaA==");
  render(<ProjectSettingsDialog name="Draft.actone"
    initial={{ projectGenre: "", projectLogline: "", projectThumbnail: null }}
    onSave={vi.fn().mockResolvedValue(undefined)} onClose={vi.fn()} />);

  expect(screen.getByText(/Compressed keeps your \.actone file size small\./i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "High quality" }));
  expect(screen.getByText(/Saving in high quality will increase the \.actone file size/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Add image" }));
  await waitFor(() => expect(pickSpy).toHaveBeenCalledWith("high"));
  pickSpy.mockRestore();
});

describe("CommandPalette Component", () => {
  it("searches namespaced plugin commands and removes disabled contributions", () => {
    const run = vi.fn();
    const manage = vi.fn();
    const commands = [{ id: "sample.tools:demo", name: "Read the draft", subtitle: "Sample Tools", run }];
    const view = render(<CommandPalette {...defaultProps} isOpen plugins={{ manage, commands }} />);
    fireEvent.click(screen.getByText("Plugin Manager"));
    expect(manage).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByPlaceholderText(/Type a command or search/i), { target: { value: "Read the draft" } });
    expect(screen.getByText("Sample Tools")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Read the draft"));
    expect(run).toHaveBeenCalledOnce();
    view.rerender(<CommandPalette {...defaultProps} isOpen plugins={{ manage, commands: [] }} />);
    expect(screen.queryByText("Read the draft")).toBeNull();
  });
  it("builds document lists only when their category is opened", () => {
    const scenes = vi.spyOn(quickActions, "buildSceneQuickActionItems");
    const characters = vi.spyOn(quickActions, "buildCharacterQuickActionItems");
    const view = render(<CommandPalette {...defaultProps} isOpen={false} />);
    expect(scenes).not.toHaveBeenCalled();
    expect(characters).not.toHaveBeenCalled();
    view.rerender(<CommandPalette {...defaultProps} isOpen />);
    expect(scenes).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText(/Type a command or search/i), { target: { value: "sc." } });
    expect(scenes).toHaveBeenCalled();
    expect(characters).not.toHaveBeenCalled();
    view.unmount();
    scenes.mockRestore();
    characters.mockRestore();
  });
  it("renders nothing when isOpen is false", () => {
    const { container } = render(React.createElement(CommandPalette, defaultProps));
    expect(container.textContent).toBe("");
  });

  it("renders command palette when isOpen is true", () => {
    render(React.createElement(CommandPalette, { ...defaultProps, isOpen: true }));
    expect(screen.getByPlaceholderText(/Type a command or search/i)).toBeTruthy();
  });

  it.each([
    { query: "preview", label: "Preview Script", action: "onOpenPreview", other: "onOpenExportPdf" },
    { query: "export pdf", label: "Export PDF", action: "onOpenExportPdf", other: "onOpenPreview" },
  ] as const)("opens the requested PDF mode from the command palette ($query)", ({ query, label, action, other }) => {
    render(<CommandPalette {...defaultProps} isOpen />);
    fireEvent.change(screen.getByPlaceholderText(/Type a command or search/i), { target: { value: query } });
    expect(screen.getAllByText(label, { exact: true })).toHaveLength(1);
    expect(screen.queryByText("Preview & PDF")).toBeNull();
    fireEvent.click(screen.getByText(label, { exact: true }));
    expect(defaultProps[action]).toHaveBeenCalledOnce();
    expect(defaultProps[other]).not.toHaveBeenCalled();
    expect(defaultProps.onClose).toHaveBeenCalledOnce();
  });

  it("opens one picker from Import Screenplay", () => {
    const picker = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
      expect(this.accept).toBe(".fountain,.txt,.fdx,.fadein,.scrite");
    });
    try {
      render(<CommandPalette {...defaultProps} isOpen />);
      fireEvent.click(screen.getByText("Import Screenplay..."));
      expect(picker).toHaveBeenCalledOnce();
    } finally {
      picker.mockRestore();
    }
  });

  it("opens the Wiki in the browser from the command palette", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);

    try {
      render(<CommandPalette {...defaultProps} isOpen />);
      fireEvent.click(screen.getByText("Wiki"));
      expect(open).toHaveBeenCalledWith(
        "https://github.com/BeetleBot/ActOne-Screenplay/wiki", "_blank", "noopener,noreferrer",
      );
      expect(defaultProps.onClose).toHaveBeenCalledOnce();
    } finally {
      open.mockRestore();
    }
  });

  it("triggers onOpenBugReportModal when clicking Report a Bug", () => {
    const onOpenBugReportModal = vi.fn();
    render(React.createElement(CommandPalette, { ...defaultProps, isOpen: true, onOpenBugReportModal }));
    const bugItem = screen.getByText("Report a Bug");
    bugItem.click();
    expect(onOpenBugReportModal).toHaveBeenCalledTimes(1);
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("opens scene navigation when clicking Go to Scene...", () => {
    render(React.createElement(CommandPalette, { ...defaultProps, isOpen: true }));
    const jumpItem = screen.getByText("Go to Scene...");
    fireEvent.click(jumpItem);
    expect(screen.getByPlaceholderText(/Search scenes/i)).toBeTruthy();
    expect(screen.getByText("INT. COFFEE SHOP - DAY")).toBeTruthy();
  });

  it("copies the scene under the cursor from the command palette", () => {
    const text = "INT. HOUSE - NIGHT\n\nBOB\nHello.\n\nEXT. STREET - DAY\n\nALICE\nHi.";
    const state = EditorState.create({
      doc: text,
      selection: { anchor: text.indexOf("Hello") },
      extensions: [lineTypesField],
    });
    editorViewRef.current = { state };

    render(React.createElement(CommandPalette, { ...defaultProps, isOpen: true }));
    screen.getByText("Copy Current Scene").click();

    expect(copySceneMock).toHaveBeenCalledWith("INT. HOUSE - NIGHT\n\nBOB\nHello.\n\n");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it.each(["ARUN", "Hello"])("opens Rename Character empty even with the cursor on %s", (word) => {
    const text = "INT. ROOM - DAY\n\nARUN (V.O.)\nHello.";
    editorViewRef.current = { state: EditorState.create({ doc: text, selection: { anchor: text.indexOf(word) } }) };
    render(<CommandPalette {...defaultProps} isOpen />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Rename Character" } });
    fireEvent.click(screen.getByText("Rename Character…"));
    expect(openCharacterRenameMock).toHaveBeenCalledWith("", "file-1", "test.fountain");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("can hide editor line numbers from the command palette", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Hide Line Numbers" } });
    fireEvent.click(screen.getByText("Hide Line Numbers"));
    expect(lineNumberToggle).toHaveBeenCalledWith(false);
  });

  it("opens recent projects sub-menu and opens selected project", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    
    // Find Open Recent Projects... entry and click it
    const recentEntry = screen.getByText("Open Recent Projects...");
    fireEvent.click(recentEntry);

    // Verify sub-menu title and placeholder
    expect(screen.getByPlaceholderText("Search recent projects...")).toBeTruthy();
    expect(screen.getAllByText("Recent Projects").length).toBeGreaterThan(0);
    expect(screen.getByText("MovieA")).toBeTruthy();
    expect(screen.getByText("ScriptB")).toBeTruthy();

    // Click MovieA to open
    fireEvent.click(screen.getByText("MovieA"));
    expect(openFilePathMock).toHaveBeenCalledWith("C:/Projects/MovieA.actone");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("dismisses the palette from a submenu with one Escape", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    fireEvent.click(screen.getByText("Open Recent Projects..."));
    expect(screen.getByPlaceholderText("Search recent projects...")).toBeTruthy();

    const input = screen.getByRole("textbox");
    fireEvent.keyDown(input, { key: "Escape" });

    expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
  });

  it("does not show recent projects in top-level search query", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "MovieA" } });

    // MovieA should NOT appear directly in top-level commands search
    expect(screen.queryByText("MovieA")).toBeNull();

    // Only appears after navigating into "Open Recent Projects..."
    fireEvent.change(input, { target: { value: "recent" } });
    fireEvent.click(screen.getByText("Open Recent Projects..."));
    expect(screen.getByText("MovieA")).toBeTruthy();
  });

  it("supports sc. quick action prefix to filter and select scenes", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "sc. coffee" } });

    // View switched to scenes mode and filtered by coffee
    expect(screen.getByPlaceholderText(/Search scenes/i)).toBeTruthy();
    expect(screen.getByText("INT. COFFEE SHOP - DAY")).toBeTruthy();
    expect(screen.queryByText("EXT. CITY STREET - NIGHT")).toBeNull();

    // Clicking scene jumps and closes palette
    fireEvent.click(screen.getByText("INT. COFFEE SHOP - DAY"));
    expect(scrollToLineMock).toHaveBeenCalledWith(0);
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("supports rf. quick action prefix to filter recent projects", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "rf. MovieA" } });

    // View switched to recent mode and filtered by MovieA
    expect(screen.getByPlaceholderText("Search recent projects...")).toBeTruthy();
    expect(screen.getByText("MovieA")).toBeTruthy();
    expect(screen.queryByText("ScriptB")).toBeNull();

    fireEvent.click(screen.getByText("MovieA"));
    expect(openFilePathMock).toHaveBeenCalledWith("C:/Projects/MovieA.actone");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("supports ch. quick action prefix to filter characters", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "ch." } });

    expect(screen.getByPlaceholderText(/Search characters/i)).toBeTruthy();
  });

  it("supports th. quick action prefix to switch theme", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "th." } });

    expect(screen.getByPlaceholderText(/Search themes/i)).toBeTruthy();
  });

  it("supports mk. quick action prefix to inspect markers", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "mk." } });

    expect(screen.getByPlaceholderText(/Search markers/i)).toBeTruthy();
  });
  it("can hide structure lines from the command palette", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Hide Structure Lines" } });
    fireEvent.click(screen.getByText("Hide Structure Lines"));
    expect(structureLinesToggle).toHaveBeenCalledWith(false);
  });

  it("opens Breakdowns from the screenplay command palette", () => {
    render(<CommandPalette {...defaultProps} isOpen />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Open Breakdowns" } });
    fireEvent.click(screen.getByText("Open Breakdowns..."));
    expect(defaultProps.onOpenBreakdowns).toHaveBeenCalledOnce();
  });

  it("shows only common and canvas-specific options in Canvas mode", () => {
    fileStateRef.files = [{
      id: "file-1",
      filePath: "C:/Projects/Board.actone",
      activeScriptIndex: 0,
      scripts: [{ name: "Moodboard", fileName: "files/Moodboard.excalidraw", type: "canvas" }],
    }];

    render(<CommandPalette {...defaultProps} isOpen />);

    // Canvas-specific options
    expect(screen.getByText("Export image...")).toBeTruthy();
    expect(screen.getByText("Ctrl+Shift+E")).toBeTruthy();
    expect(screen.getByText("Reset the canvas")).toBeTruthy();

    // Common options
    expect(screen.getByText("New Project")).toBeTruthy();
    expect(screen.getByText("Save Project")).toBeTruthy();
    expect(screen.getByText("Enable Zen Mode")).toBeTruthy();
    expect(screen.getByText("Open Settings...")).toBeTruthy();
    expect(screen.getByText("About ActOne")).toBeTruthy();

    // Non-canvas options should be hidden
    expect(screen.queryByText("Preview", { exact: true })).toBeNull();
    expect(screen.queryByText("Export PDF", { exact: true })).toBeNull();
    expect(screen.queryByText("Undo")).toBeNull();
    expect(screen.queryByText("Bold Text (**)")).toBeNull();
    expect(screen.queryByText("Go to Scene...")).toBeNull();
    expect(screen.queryByText("Open X-Ray Analysis...")).toBeNull();
    expect(screen.queryByText("Open Breakdowns...")).toBeNull();
    expect(screen.queryByText("Fountain Syntax Guide")).toBeNull();
    expect(screen.queryByText("Set Font: Courier Prime")).toBeNull();
    expect(screen.queryByText("Hide Line Numbers")).toBeNull();
  });

  it("dispatches canvas export and reset events from Canvas mode command palette", async () => {
    fileStateRef.files = [{
      id: "file-1",
      filePath: "C:/Projects/Board.actone",
      activeScriptIndex: 0,
      scripts: [{ name: "Moodboard", fileName: "files/Moodboard.excalidraw", type: "canvas" }],
    }];
    confirmMock.mockResolvedValueOnce("reset");

    const exportSpy = vi.fn();
    const resetSpy = vi.fn();
    window.addEventListener("actone:canvas-export-image", exportSpy);
    window.addEventListener("actone:canvas-reset", resetSpy);

    try {
      const view = render(<CommandPalette {...defaultProps} isOpen />);
      fireEvent.click(screen.getByText("Export image..."));
      expect(exportSpy).toHaveBeenCalledTimes(1);
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1);

      view.rerender(<CommandPalette {...defaultProps} isOpen />);
      fireEvent.click(screen.getByText("Reset the canvas"));
      await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(resetSpy).toHaveBeenCalledTimes(1));
    } finally {
      window.removeEventListener("actone:canvas-export-image", exportSpy);
      window.removeEventListener("actone:canvas-reset", resetSpy);
    }
  });
});

function PluginPalette() {
  const host = usePlugins();
  return <>
    <CommandPalette {...defaultProps} isOpen plugins={host.palette} />
    <PluginManager host={host} />
  </>;
}

it("binds palette requests to their project through preparation, switching, copying and reveal", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  const previous = { ...fileStateRef };
  fileStateRef.files = [
    { id: "file-1", filePath: "/A.actone", scripts: [{ name: "Prose", fileName: "text.md", type: "markdown" }] },
    { id: "file-2", filePath: "/B.actone" },
  ];
  const jobs: Array<{
    request: { requestId: string };
    events: { onmessage: (event: object) => Promise<void> };
    finish: () => void;
  }> = [];
  pluginInvoke.mockImplementation(async (method, payload) => {
    if (method === "plugin_list") return [{
      id: "sample.tools", status: "Enabled",
      manifest: { name: "Writer Tools", commands: [{ id: "extract", title: "Extract ActOne Bundle" }] },
    }];
    if (method === "plugin_run") return new Promise<void>((finish) => jobs.push({ ...payload, finish }));
  });
  const view = render(<PluginPalette />);
  try {
    async function launch() {
      fireEvent.change(screen.getByPlaceholderText(/Type a command or search/i), { target: { value: "Extract ActOne Bundle" } });
      fireEvent.click(await screen.findByText("Extract ActOne Bundle"));
      const task = jobs[jobs.length - 1];
      await act(() => task.events.onmessage({ type: "prepare", operation: "project.extractSavedBundle", sequence: 1 }));
      return task;
    }
    const stale = await launch();
    expect(pluginInvoke).toHaveBeenCalledWith("plugin_saved", expect.objectContaining({ path: "/A.actone", sequence: 1 }));
    fileStateRef.activeFileId = "file-2";
    view.rerender(<PluginPalette />);
    expect(pluginInvoke).toHaveBeenCalledWith("plugin_cancel", { requestId: stale.request.requestId, switched: true });
    await act(async () => stale.finish());
    await act(() => stale.events.onmessage({ type: "extracted", files: 1, folder: "A", token: "1-1" }));
    expect(screen.queryByText("Open Folder")).toBeNull();
    const copy = await launch();
    await act(() => copy.events.onmessage({ type: "copying", bytes: 20, total: 100 }));
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
    fileStateRef.activeFileId = "file-1";
    view.rerender(<PluginPalette />);
    const other = await launch();
    expect(jobs).toHaveLength(3);
    await act(async () => {
      await copy.events.onmessage({ type: "extracted", files: 2, folder: "B", token: "2-1" });
      copy.finish();
    });
    fireEvent.click(screen.getByText("Open Folder"));
    expect(pluginInvoke).toHaveBeenCalledWith("plugin_open", { requestId: "2-1" });
    await act(async () => other.finish());
  } finally {
    view.unmount();
    Object.assign(fileStateRef, previous);
    vi.unstubAllGlobals();
  }
});

import { PluginPane, present, removePanel } from "../plugins/Surfaces";
import { acknowledge, nextActivation } from "../plugins/liveScript";
import playgroundHtml from "../../test-plugins/ui-playground/ui/index.html?raw";
import playgroundSource from "../../test-plugins/ui-playground/Playground.actPlugin?raw";

it("routes a real Playground button through its hidden command to the active screenplay", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  const previous = { ...fileStateRef };
  fileStateRef.files = [
    {
      id: "file-1",
      filePath: "/A.actone",
      scripts: [{ id: "script", name: "A", fileName: "a.fountain", type: "fountain" }],
    },
  ];
  const manifest = JSON.parse(playgroundSource.slice(playgroundSource.indexOf("{"), playgroundSource.indexOf("*/")));
  const activation = nextActivation();
  acknowledge(activation, "script");
  pluginInvoke.mockImplementation(async (method) =>
    method === "plugin_list" ? [{ id: manifest.id, status: "Enabled", enabled: true, manifest }] : null,
  );
  const key = manifest.id + ":dashboard";
  const view = render(
    <>
      <PluginPalette />
      <PluginPane id={key} />
    </>,
  );
  try {
    await screen.findByText("UI Playground: Open");
    await act(async () =>
      present({
        owner: manifest.id,
        name: manifest.name,
        token: 12,
        automatic: false,
        activation,
        op: "openPanel",
        options: { id: "dashboard", html: "ui/index.html", data: { checks: {}, report: "{}" } },
        assets: { "ui/index.html": playgroundHtml },
        fields: {},
        key,
        location: "right",
      }),
    );
    const frame = screen.getByTitle("UI Playground") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toContain("allow-scripts");
    expect(frame.getAttribute("srcdoc")).toContain("script-src 'none'");
    fireEvent.load(frame);
    const doc = frame.contentDocument!;
    const report = doc.querySelector<HTMLElement>('[data-text="report"]')!;
    const toggle = doc.querySelector<HTMLButtonElement>('[data-action="report"]')!;
    expect(report.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(report.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const requests = () => pluginInvoke.mock.calls.filter(([method]) => method === "plugin_run");
    const count = requests().length;
    const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>("[data-command]"));
    expect(buttons.length).toBeGreaterThan(70);
    for (const [index, btn] of buttons.entries()) {
      await act(async () => {
        fireEvent.click(btn);
      });
      expect(requests()).toHaveLength(count + index + 1);
      expect(requests().at(-1)?.[1].request).toMatchObject({
        command: "example.playground:test",
        input: { id: "dashboard", fields: { search: "" }, value: btn.dataset.value },
      });
    }
    pluginInvoke.mockImplementation(async (method) => {
      if (method === "plugin_run") throw { kind: "denied", message: "Permission denied" };
      return [{ id: manifest.id, status: "Enabled", enabled: true, manifest }];
    });
    await act(async () => {
      fireEvent.click(doc.querySelector('[data-value="theme"]')!);
    });
    expect(doc.querySelector('[data-text="result"]')?.textContent).toBe("Permission denied");
  } finally {
    view.unmount();
    removePanel(key);
    Object.assign(fileStateRef, previous);
    vi.unstubAllGlobals();
  }
});

it("keeps keyboard selection until the pointer actually moves", () => {
  render(<CommandPalette {...defaultProps} isOpen />);
  const rows = document.querySelectorAll("[data-index]");
  expect(rows[0]).toHaveClass("Mui-selected");
  fireEvent.mouseEnter(rows[2]);
  expect(rows[0]).toHaveClass("Mui-selected");
  fireEvent.mouseMove(rows[2], { clientX: 40, clientY: 80 });
  expect(rows[2]).toHaveClass("Mui-selected");
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "ArrowUp" });
  fireEvent.mouseMove(rows[2], { clientX: 40, clientY: 80 });
  expect(rows[1]).toHaveClass("Mui-selected");
  fireEvent.mouseMove(rows[2], { clientX: 41, clientY: 80 });
  expect(rows[2]).toHaveClass("Mui-selected");
});

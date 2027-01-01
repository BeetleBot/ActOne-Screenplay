import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useState } from "react";
import { EditorPdfPreview } from "./EditorPdfPreview";
import { ExportScriptWindow } from "./ExportScriptWindow";
import { invoke } from "@tauri-apps/api/core";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";

const mockFileState = {
  rawText: "INT. HOUSE - DAY\nJohn sits alone.",
  isBundle: false,
  activeScriptName: "Draft",
  filePath: "/home/writer/Projects/Draft.fountain",
  parsedDoc: {
    titlePage: [],
    tokens: [],
    scenes: [],
    settings: {
      elementFormats: undefined,
      sceneNumberMode: "left_side",
      watermarkSettings: {
        headerEnabled: false,
        footerEnabled: false,
        centerEnabled: false,
      },
    },
  },
  scripts: [{ name: "Draft", type: "screenplay", path: "Draft.fountain" }],
  activeScriptIndex: 0,
  updateSettings: vi.fn(),
};

const navigationListeners = new Set<(lineIndex: number) => void>();
const subscribeToLineNavigation = (listener: (lineIndex: number) => void) => {
  navigationListeners.add(listener);
  return () => { navigationListeners.delete(listener); };
};
const editorView = {
  dom: { isConnected: true },
  dispatch: vi.fn(),
  focus: vi.fn(),
  state: {
    doc: { lines: 100, lineAt: () => ({ number: 10 }), line: (number: number) => ({ from: number * 10 }) },
    selection: { main: { head: 100 } },
  },
};

vi.mock("../context", () => ({
  useFile: () => mockFileState,
  useEditor: () => ({ editorView, subscribeToLineNavigation }),
  useUI: () => ({ fontFamily: "courier-prime", paperSize: "letter" }),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockImplementation(async (command) => {
    if (command === "get_detected_scripts") return [];
    if (command === "get_fonts_for_script") return [];
    return null;
  }),
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openPath: vi.fn().mockResolvedValue(undefined),
  revealItemInDir: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./PdfExportPreview", () => ({
  PdfExportPreview: ({ argumentsJson, navigation, onNavigateToSource }: {
    argumentsJson: string;
    navigation?: { lineNumber: number };
    onNavigateToSource?: (line: number) => void;
  }) => <div data-testid="pdf-preview" data-args={argumentsJson} data-line={navigation?.lineNumber}
    onDoubleClick={() => onNavigateToSource?.(37)} />,
}));

vi.mock("./TitleBar", () => ({
  TitleBar: ({ title, onClose }: { title: string; onClose: () => void }) => (
    <div data-testid="titlebar">
      <span>{title}</span>
      <button onClick={onClose}>Close</button>
    </div>
  ),
}));

vi.mock("./WindowResizeHandles", () => ({
  WindowResizeHandles: () => null,
}));

function PreviewWithSettings() {
  const [settingsContainer, setSettingsContainer] = useState<HTMLDivElement | null>(null);
  return <>
    <EditorPdfPreview settingsContainer={settingsContainer} />
    <div ref={setSettingsContainer} />
  </>;
}

describe("Preview PDF Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as unknown as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    mockFileState.scripts = [{ name: "Draft", type: "screenplay", path: "Draft.fountain" }];
    mockFileState.filePath = "/home/writer/Projects/Draft.fountain";
  });

  it("renders without crashing and displays unified PDF settings and preview", () => {
    render(<PreviewWithSettings />);
    expect(screen.getByRole("heading", { name: "Page & Layout" })).toHaveStyle({ fontSize: "13px", fontWeight: "600" });
    const watermarkSection = screen.getByRole("button", { name: /Watermarks & Security/ });
    expect(watermarkSection).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(watermarkSection);
    expect(watermarkSection).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("checkbox", { name: "Header Watermark" })).toBeInTheDocument();
    expect(screen.getByText("Element Styles & Scene Numbers")).toBeInTheDocument();
    expect(screen.getByText("Watermarks & Security")).toBeInTheDocument();
    expect(screen.getByTestId("pdf-preview")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "PDF export settings" })).toHaveStyle({ overflowY: "auto", minHeight: 0 });
  });

  it("offers all five prose styles and shares the selected style with preview and export", async () => {
    mockFileState.scripts = [{ name: "Notes", type: "markdown", path: "Notes.md" }];
    mockFileState.filePath = "/home/writer/Notes.md";
    render(<PreviewWithSettings />);
    const selector = screen.getByRole("combobox", { name: "Export Style" });
    expect(selector).toHaveTextContent("Classic");
    for (const style of ["Manuscript", "Treatment", "Modern", "Literary", "Classic"]) {
      fireEvent.mouseDown(selector);
      fireEvent.click(screen.getByRole("option", { name: new RegExp(style) }));
      const args = JSON.parse(screen.getByTestId("pdf-preview").getAttribute("data-args")!);
      expect(args.proseStyle).toBe(style.toLowerCase());
    }
    fireEvent.mouseDown(selector);
    fireEvent.click(screen.getByRole("option", { name: /Literary/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("export_prose_pdf", expect.objectContaining({ proseStyle: "literary", markdownText: mockFileState.rawText })));
  });

  it("resolves short image names identically for prose preview and saved PDF", async () => {
    mockFileState.scripts = [{ name: "Notes", type: "markdown", path: "Notes.md" }];
    mockFileState.filePath = "/home/writer/Notes.md";
    const originalText = mockFileState.rawText;
    const dataUrl = "data:image/png;base64,AAAA";
    const settings = mockFileState.parsedDoc.settings as typeof mockFileState.parsedDoc.settings & { proseImages?: Record<string, string> };
    settings.proseImages = { image1: dataUrl };
    mockFileState.rawText = "![image1](image1)";
    try {
      render(<PreviewWithSettings />);
      const preview = JSON.parse(screen.getByTestId("pdf-preview").getAttribute("data-args")!);
      expect(preview.markdownText).toBe(`![image1](${dataUrl})`);
      expect(preview.proseStyle).toBe("classic");
      fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("export_prose_pdf", expect.objectContaining({ markdownText: preview.markdownText, proseStyle: "classic" })));
      expect(mockFileState.rawText).toBe("![image1](image1)");
    } finally {
      mockFileState.rawText = originalText;
      delete settings.proseImages;
    }
  });

  it("prints only the active screenplay’s marks and refreshes both jobs on a pass change", async () => {
    const record = {
      version: 1, tracking: false, activeGeneration: 1, visibleGenerations: [],
      ranges: [{ from: 0, to: 3, generation: 1 }],
      removals: [{ from: 5, to: 7, generation: 2 }],
      anchors: [{ from: 8, generation: 3 }], dates: { 3: "2026-12-25" },
    } as const;
    const script = { ...mockFileState.scripts[0], id: "script-a", revisions: record };
    const persistScriptRevisions = vi.fn(async (_file, _script, _source, next) => {
      script.revisions = next;
      return true;
    });
    Object.assign(mockFileState, { scripts: [script], activeFileId: "project", persistScriptRevisions });
    vi.mocked(invoke).mockImplementation(async command => {
      if (command === "revision_generations") return ["White", "Blue", "Pink", "Yellow", "Green"].map((name, id) => ({ name, id, symbol: "*" }));
      if (command === "export_pdf") return "/tmp/Draft.pdf";
      return [];
    });
    const { rerender } = render(<PreviewWithSettings />);
    const args = () => JSON.parse(screen.getByTestId("pdf-preview").getAttribute("data-args")!);
    expect(args().pdfRevisions).toMatchObject({ selected: [1,2,3], highlight: "none", removal: "strike", header: null });
    fireEvent.click(screen.getByText("Revisions"));
    await screen.findByText(/Yellow/);
    expect(screen.queryByText(/Green/)).toBeNull();
    fireEvent.click(screen.getByText("Latest Only"));
    await waitFor(() => expect(persistScriptRevisions).toHaveBeenCalled());
    rerender(<PreviewWithSettings />);
    expect(args().pdfRevisions.selected).toEqual([3]);
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("export_pdf", expect.objectContaining(args())));
    mockFileState.scripts = [{ name: "Sibling", type: "screenplay", path: "Sibling.fountain" }];
    rerender(<PreviewWithSettings />);
    expect(screen.queryByText("Revisions")).toBeNull();
    expect(args().pdfRevisions).toBeNull();
  });

  it("keeps prose styles out of screenplay export", () => {
    render(<PreviewWithSettings />);
    expect(screen.queryByRole("combobox", { name: "Export Style" })).not.toBeInTheDocument();
  });

  it.each([false, true])("shares Preview pane settings and exports the displayed PDF (prose: %s)", async isProse => {
    if (isProse) {
      mockFileState.scripts = [{ name: "Notes", type: "markdown", path: "Notes.md" }];
      mockFileState.filePath = "/home/writer/Notes.md";
    }
    const path = "/home/writer/Exports/Draft.pdf";
    vi.mocked(invoke).mockImplementation(async command =>
      command === "export_pdf" || command === "export_prose_pdf" ? path : []);
    const settings = document.createElement("div");
    document.body.appendChild(settings);
    try {
      render(<EditorPdfPreview settingsContainer={settings} />);
      expect(settings).toContainElement(screen.getByRole("region", { name: "PDF export settings" }));
      expect(settings).toContainElement(screen.getByText("Watermarks & Security"));
      if (isProse) {
        fireEvent.mouseDown(screen.getByRole("combobox", { name: "Export Style" }));
        fireEvent.click(screen.getByRole("option", { name: /Literary/ }));
      } else {
        fireEvent.click(screen.getByText("Include Title Page"));
      }
      const args = JSON.parse(screen.getByTestId("pdf-preview").getAttribute("data-args")!);
      expect(args).toMatchObject(isProse ? { proseStyle: "literary" } : { exportTitlePage: false });
      fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
      await waitFor(() => expect(invoke).toHaveBeenCalledWith(isProse ? "export_prose_pdf" : "export_pdf", expect.objectContaining(args)));
      fireEvent.click(await screen.findByRole("button", { name: "Done" }));
      expect(screen.getByTestId("pdf-preview")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Back to editor" })).toBeNull();
    } finally {
      settings.remove();
    }
  });

  it("opens Preview at the caret and forwards repeated scene navigator requests", () => {
    render(<EditorPdfPreview settingsContainer={null} />);
    const preview = screen.getByTestId("pdf-preview");
    expect(preview).toHaveAttribute("data-line", "10");
    act(() => navigationListeners.forEach(listener => listener(36)));
    expect(preview).toHaveAttribute("data-line", "37");
    act(() => navigationListeners.forEach(listener => listener(1)));
    expect(preview).toHaveAttribute("data-line", "2");
  });

  it("returns to the clicked source line and focuses the editor after dismissing Preview", async () => {
    const close = vi.fn();
    render(<EditorPdfPreview settingsContainer={null} onClosePreview={close} />);
    fireEvent.doubleClick(screen.getByTestId("pdf-preview"));
    expect(close).toHaveBeenCalledOnce();
    await waitFor(() => expect(editorView.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      selection: { anchor: 370 },
    })));
    expect(editorView.focus).toHaveBeenCalledOnce();
  });

  it("offers actions after a successful PDF export", async () => {
    const path = "/home/writer/Exports/Draft.pdf";
    vi.mocked(invoke).mockImplementation(async (command) => command === "export_pdf" ? path : []);
    render(<PreviewWithSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(await screen.findByText(/export complete/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open file" }));
    await waitFor(() => expect(openPath).toHaveBeenCalledWith(path));
    fireEvent.click(screen.getByRole("button", { name: "Show in folder" }));
    await waitFor(() => expect(revealItemInDir).toHaveBeenCalledWith(path));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByTestId("pdf-preview")).toBeInTheDocument();
  });

  it("shows export error when export_pdf fails", async () => {
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "export_pdf") throw new Error("disk full");
      return [];
    });
    render(<PreviewWithSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("disk full");
    expect(screen.queryByRole("button", { name: "Open file" })).not.toBeInTheDocument();
  });
});

describe("ExportScriptWindow Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as unknown as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    mockFileState.scripts = [{ name: "Draft", type: "screenplay", path: "Draft.fountain" }];
    mockFileState.filePath = "/home/writer/Projects/Draft.fountain";
  });

  it.each([
    { prose: false, nav: "Fountain", button: "Export to Fountain (.fountain)", command: "export_fountain", extension: "fountain" },
    { prose: false, nav: "Final Draft (.fdx)", button: "Export to Final Draft (.fdx)", command: "export_fdx", extension: "fdx" },
    { prose: false, nav: "Fade In (.fadein)", button: "Export to Fade In (.fadein)", command: "export_fadein", extension: "fadein" },
    { prose: false, nav: "Scrite (.scrite)", button: "Export to Scrite (.scrite)", command: "export_scrite", extension: "scrite" },
    { prose: true, nav: "Markdown (.md)", button: "Export to Markdown (.md)", command: "export_markdown", extension: "md" },
  ])("offers completion actions for $extension exports", async ({ prose, nav, button, command, extension }) => {
    if (prose) mockFileState.scripts = [{ name: "Draft", type: "markdown", path: "Draft.md" }];
    const exported = `/home/writer/Exports/Draft.${extension}`;
    vi.mocked(invoke).mockImplementation(async (name, args) => name === "prepare_fountain_export" ? (args as { rawText: string }).rawText : name === command ? exported : []);
    const onClose = vi.fn();
    render(<ExportScriptWindow onClose={onClose} />);
    if (!prose) {
      fireEvent.click(screen.getByText(nav));
    }
    fireEvent.click(screen.getByRole("button", { name: button }));
    fireEvent.click(await screen.findByRole("button", { name: "Open file" }));
    expect(invoke).toHaveBeenCalledWith(command, expect.objectContaining(
      prose ? { content: mockFileState.rawText, defaultName: "Draft.md" } : { fountainText: mockFileState.rawText },
    ));
    await waitFor(() => expect(openPath).toHaveBeenCalledWith(exported));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps export options open when the save dialog is canceled", async () => {
    vi.mocked(invoke).mockImplementation(async (command, args) => command === "prepare_fountain_export" ? (args as { rawText: string }).rawText : command === "export_fountain" ? null : []);
    const onClose = vi.fn();
    render(<ExportScriptWindow onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Export to Fountain (.fountain)" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Export to Fountain (.fountain)" })).not.toBeDisabled());
    expect(screen.queryByText(/export complete/i)).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

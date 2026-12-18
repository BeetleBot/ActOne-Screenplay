import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { PdfExportPreview } from "./PdfExportPreview";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: {},
  PDFWorker: vi.fn(
    class {
      destroy = vi.fn();
    },
  ),
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({ numPages: 0, fingerprints: ["preview"], getPage: vi.fn().mockResolvedValue({ getViewport: () => ({ width: 612, height: 792 }) }) }),
    destroy: vi.fn().mockResolvedValue(undefined),
  })),
}));

beforeEach(() => {
  vi.clearAllMocks();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  vi.mocked(invoke).mockResolvedValue([37, 80, 68, 70]);
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

it("refreshes the actual PDF bytes when font and watermark settings change", async () => {
  const { rerender } = render(
    <PdfExportPreview argumentsJson={JSON.stringify({ fontFamily: "courier-prime" })} isProse={false} />,
  );
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("generate_pdf_bytes", { fontFamily: "courier-prime", includePageBreaks: true }));
  rerender(
    <PdfExportPreview
      argumentsJson={JSON.stringify({
        fontFamily: "courier-prime-sans",
        watermarkCenterText: "DRAFT",
        watermarkCenterEnabled: true,
      })}
      isProse={false}
    />,
  );
  await waitFor(() =>
    expect(invoke).toHaveBeenLastCalledWith("generate_pdf_bytes", {
      fontFamily: "courier-prime-sans",
      watermarkCenterText: "DRAFT",
      watermarkCenterEnabled: true,
      includePageBreaks: true,
    }),
  );
});

it("uses the prose renderer and shows recoverable generation failures", async () => {
  vi.mocked(invoke).mockRejectedValueOnce(new Error("failed"));
  render(<PdfExportPreview argumentsJson='{"markdownText":"Hello"}' isProse />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not generate");
  expect(invoke).toHaveBeenCalledWith("generate_prose_pdf_bytes", { markdownText: "Hello", includePageBreaks: true });
  screen.getByRole("button", { name: "Retry" }).click();
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
});

it("ignores stale native results and coalesces rapid settings changes", async () => {
  let resolve!: (value: number[]) => void;
  vi.mocked(invoke).mockImplementationOnce(
    () =>
      new Promise<number[]>((done) => {
        resolve = done;
      }),
  );
  const { rerender } = render(<PdfExportPreview argumentsJson='{"fontFamily":"first"}' isProse={false} />);
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
  rerender(<PdfExportPreview argumentsJson='{"fontFamily":"second"}' isProse={false} />);
  rerender(<PdfExportPreview argumentsJson='{"fontFamily":"latest"}' isProse={false} />);
  await act(async () => {
    resolve([]);
  });
  await waitFor(() => expect(invoke).toHaveBeenLastCalledWith("generate_pdf_bytes", { fontFamily: "latest", includePageBreaks: true }));
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("reuses the PDF worker and cached bytes when returning to recent settings", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { rerender } = render(<PdfExportPreview argumentsJson='{"fontFamily":"first"}' isProse={false} />);
  await waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(1));
  rerender(<PdfExportPreview argumentsJson='{"fontFamily":"second"}' isProse={false} />);
  await waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(2));
  rerender(<PdfExportPreview argumentsJson='{"fontFamily":"first"}' isProse={false} />);
  await waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(3));
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(pdfjs.PDFWorker).toHaveBeenCalledTimes(1);
  const calls = vi.mocked(pdfjs.getDocument).mock.calls;
  expect(calls[0][0]).toEqual(calls[2][0]);
});

it("regenerates image watermarks because their file contents may have changed", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const image = JSON.stringify({
    watermarkCenterEnabled: true,
    watermarkCenterType: "image",
    watermarkCenterImagePath: "logo.png",
  });
  const { rerender } = render(<PdfExportPreview argumentsJson={image} isProse={false} />);
  await waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(1));
  rerender(<PdfExportPreview argumentsJson="{}" isProse={false} />);
  await waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(2));
  rerender(<PdfExportPreview argumentsJson={image} isProse={false} />);
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3));
});

it("zooms with the keyboard and resets to fit width without regenerating the PDF", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  render(<PdfExportPreview argumentsJson="{}" isProse={false} />);
  await waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(1));
  const pages = screen.getByRole("region", { name: "PDF pages" });
  const getWidth = () => Number.parseFloat(screen.getByTestId("pdf-pages").style.width);
  fireEvent.click(screen.getByRole("button", { name: "Fit width" }));
  const base = getWidth();
  fireEvent.keyDown(pages, { ctrlKey: true, key: "+" });
  expect(getWidth()).toBeCloseTo(base * 1.25);

  for (let i = 0; i < 8; i++) fireEvent.keyDown(pages, { ctrlKey: true, key: "+" });
  expect(getWidth()).toBeCloseTo(base * 2);
  fireEvent.click(screen.getByRole("button", { name: "Fit width" }));
  expect(getWidth()).toBeCloseTo(base);
  for (let i = 0; i < 4; i++) fireEvent.keyDown(pages, { ctrlKey: true, key: "-" });
  expect(getWidth()).toBeCloseTo(base * 0.1);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(pdfjs.getDocument).toHaveBeenCalledTimes(1);
});

it("shows a highlighted Export PDF toolbar button in place of the zoom controls", () => {
  const open = vi.fn();
  const view = render(<PdfExportPreview argumentsJson="{}" isProse={false} onOpenExportOptions={open} />);
  const button = screen.getByRole("button", { name: "Export PDF" });
  expect(button).toHaveClass("MuiButton-contained");
  expect(screen.queryByRole("button", { name: "Zoom out PDF" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Zoom in PDF" })).toBeNull();
  expect(screen.queryByLabelText("PDF zoom")).toBeNull();
  fireEvent.click(button);
  expect(open).toHaveBeenCalledOnce();
  view.rerender(<PdfExportPreview argumentsJson="{}" isProse={false} />);
  expect(screen.queryByRole("button", { name: "Export PDF" })).toBeNull();
});

 it("constrains the preview and provides a keyboard accessible page scroll area", () => {
  render(<PdfExportPreview argumentsJson="{}" isProse={false} />);
  expect(screen.getByRole("region", { name: "Live PDF preview" })).toHaveStyle({ width: "100%", height: "100%", minHeight: 0, overflow: "hidden" });
  const pages = screen.getByRole("region", { name: "PDF pages" });
  expect(pages).toHaveAttribute("tabindex", "0");
  expect(pages).toHaveStyle({ overflow: "auto", minHeight: 0 });
});

it("defaults to fit page and keeps separate paper sheets fitted on resize", async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
  try {
    render(<PdfExportPreview argumentsJson="{}" isProse={false} />);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("0 pages"));
    const resize = (width: number, height: number) => act(() => {
      callbacks.forEach(callback => callback([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver));
    });
    resize(1200, 792);
    expect(screen.getByRole("button", { name: "Fit page" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 612px)");
    expect(screen.queryByRole("button", { name: "Two pages" })).not.toBeInTheDocument();
    expect(screen.getByTestId("pdf-pages")).toHaveStyle({ gap: "24px" });
    resize(1600, 792);
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 612px)");
    fireEvent.click(screen.getByRole("button", { name: "Fit width" }));
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 1600px)");
    fireEvent.click(screen.getByRole("button", { name: "Fit page" }));
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 612px)");
    expect(invoke).toHaveBeenCalledTimes(1);
  } finally {
    globalThis.ResizeObserver = original;
  }
});



it("supports mouse wheel zoom and PDF keyboard navigation", () => {
  render(<PdfExportPreview argumentsJson="{}" isProse={false} autoFocus />);
  const pages = screen.getByRole("region", { name: "PDF pages" });
  expect(pages).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Fit width" }));
  const getWidth = () => Number.parseFloat(screen.getByTestId("pdf-pages").style.width);
  const base = getWidth();
  fireEvent.wheel(pages, { ctrlKey: true, deltaY: -100 });
  expect(getWidth()).toBeCloseTo(base * 1.1);
  fireEvent.keyDown(pages, { ctrlKey: true, key: "-" });
  expect(getWidth()).toBeCloseTo(base * 0.85);
  fireEvent.keyDown(pages, { ctrlKey: true, key: "0" });
  expect(getWidth()).toBeCloseTo(base);
  pages.scrollTop = 100;
  fireEvent.keyDown(pages, { key: "Home" });
  expect(pages.scrollTop).toBe(0);
  fireEvent.keyDown(pages, { key: "ArrowDown" });
  expect(pages.scrollTop).toBe(40);
});

it("centers the requested line in the scroll viewport and follows later navigation requests", async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const original = globalThis.ResizeObserver;
  vi.stubGlobal("IntersectionObserver", class {
    observe() {}
    disconnect() {}
  });
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe() {}
    disconnect() {}
    unobserve() {}
  } as typeof ResizeObserver;
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const getPage = vi.fn(async (pageNumber: number) => ({
    getViewport: () => ({ width: 600, height: 800, convertToViewportPoint: (x: number, y: number) => [x, 800 - y] }),
    getTextContent: async () => ({
      items: [{ str: pageNumber === 2 ? "Target scene" : "Opening scene", transform: [1, 0, 0, 1, 0, 400], height: 12 }],
    }),
  }));
  vi.mocked(pdfjs.getDocument).mockReturnValueOnce({
    promise: Promise.resolve({ numPages: 2, fingerprints: ["navigation"], getPage }),
    destroy: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof pdfjs.getDocument>);
  vi.mocked(invoke).mockResolvedValue({ bytes: [37, 80, 68, 70], pageBreaks: [3] });
  const argumentsJson = JSON.stringify({ fountainText: "Opening scene\n\nTarget scene" });
  try {
    const view = render(<PdfExportPreview argumentsJson={argumentsJson} isProse={false} navigation={{ lineNumber: 3 }} />);
    const pages = screen.getByRole("region", { name: "PDF pages" });
    Object.defineProperty(pages, "clientHeight", { value: 800 });
    Object.defineProperty(pages, "scrollHeight", { value: 1624 });
    await waitFor(() => expect(screen.getByLabelText("PDF page 2")).toBeInTheDocument());
    for (const page of pages.querySelectorAll<HTMLElement>("[data-pdf-page]")) {
      const pageNumber = Number(page.dataset.pdfPage);
      vi.spyOn(page, "getBoundingClientRect").mockImplementation(() => ({
        top: (pageNumber - 1) * 824 - pages.scrollTop, height: 800, width: 600,
      }) as DOMRect);
    }
    act(() => { callbacks.forEach(callback => callback([{ contentRect: { width: 600, height: 800 } } as ResizeObserverEntry], {} as ResizeObserver)); });
    await waitFor(() => expect(pages.scrollTop).toBe(818));
    expect(invoke).toHaveBeenCalledWith("generate_pdf_bytes", {
      fountainText: "Opening scene\n\nTarget scene", includePageBreaks: true,
    });
    view.rerender(<PdfExportPreview argumentsJson={argumentsJson} isProse={false} navigation={{ lineNumber: 1 }} />);
    await waitFor(() => expect(pages.scrollTop).toBe(0));
    expect(invoke).toHaveBeenCalledTimes(1);
  } finally {
    globalThis.ResizeObserver = original;
    vi.unstubAllGlobals();
  }
});

it("highlights navigable text rows, double-clicks the correct line, and returns from the visible PDF position", async () => {
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe() { this.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver); }
    disconnect() {}
  });
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const getPage = vi.fn(async (pageNumber: number) => ({
    getViewport: () => ({ width: 600, height: 800, convertToViewportPoint: (x: number, y: number) => [x, 800 - y] }),
    getTextContent: async () => ({
      items: pageNumber === 2 ? [
        { str: "Target scene", transform: [1, 0, 0, 1, 100, 400], height: 12, width: 120 },
        { str: "continued", transform: [1, 0, 0, 1, 100, 390], height: 12, width: 80 },
      ] : [{ str: "Opening scene", transform: [1, 0, 0, 1, 100, 400], height: 12, width: 120 }],
    }),
    render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
  }));
  vi.mocked(pdfjs.getDocument).mockReturnValueOnce({
    promise: Promise.resolve({ numPages: 2, fingerprints: ["clickable"], getPage }),
    destroy: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof pdfjs.getDocument>);
  vi.mocked(invoke).mockResolvedValue({ bytes: [37, 80, 68, 70], pageBreaks: [3] });
  const navigate = vi.fn();
  let exit: (() => void) | undefined;
  const registerPreviewExit = (handler: () => void) => {
    exit = handler;
    return () => { if (exit === handler) exit = undefined; };
  };
  try {
    render(<PdfExportPreview argumentsJson={JSON.stringify({ fountainText: "Opening scene\n\nTarget scene continued" })} isProse={false}
      onNavigateToSource={navigate} registerPreviewExit={registerPreviewExit} />);
    const targets = await screen.findAllByRole("button", { name: "Edit source line 3" });
    expect(targets).toHaveLength(2);
    const [firstRow, secondRow] = targets;
    expect(firstRow).toHaveAttribute("title", "Double-click to open editor");
    expect(firstRow).toHaveStyle({ cursor: "pointer" });
    const original = screen.getByRole("button", { name: "Edit source line 1" });
    const initialPageRequests = getPage.mock.calls.length;
    fireEvent.mouseOver(firstRow);
    const highlight = screen.getByTestId("pdf-source-highlight");
    expect(highlight).toHaveAttribute("data-pdf-highlighted-line", "3");
    expect(highlight).toHaveStyle({ opacity: "0.14", pointerEvents: "none" });
    expect(highlight.children).toHaveLength(2);
    const [firstShape, secondShape] = Array.from(highlight.children) as HTMLElement[];
    const firstTop = Number.parseFloat(getComputedStyle(firstShape).top);
    const firstHeight = Number.parseFloat(getComputedStyle(firstShape).height);
    const secondTop = Number.parseFloat(getComputedStyle(secondShape).top);
    expect(firstTop + firstHeight).toBeGreaterThan(secondTop);
    expect(firstShape).toHaveStyle({ backgroundColor: "rgb(85, 91, 100)" });
    expect(secondShape).toHaveStyle({ backgroundColor: "rgb(85, 91, 100)" });
    expect(original.closest("[data-pdf-page]")?.querySelector('[data-testid="pdf-source-highlight"]')).toBeNull();
    fireEvent.mouseOut(firstRow);
    expect(screen.queryByTestId("pdf-source-highlight")).toBeNull();
    fireEvent.mouseOver(secondRow);
    expect(screen.getByTestId("pdf-source-highlight").children).toHaveLength(2);
    expect(getPage).toHaveBeenCalledTimes(initialPageRequests);
    expect(invoke).toHaveBeenCalledTimes(1);
    fireEvent.doubleClick(secondRow);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(3);
    navigate.mockClear();

    const pages = screen.getByRole("region", { name: "PDF pages" });
    vi.spyOn(pages, "getBoundingClientRect").mockReturnValue({ top: 0, bottom: 800, height: 800 } as DOMRect);
    for (const page of pages.querySelectorAll<HTMLElement>("[data-pdf-page]")) {
      const top = Number(page.dataset.pdfPage) === 1 ? -824 : 0;
      vi.spyOn(page, "getBoundingClientRect").mockReturnValue({ top, bottom: top + 800, height: 800, width: 600 } as DOMRect);
    }
    act(() => exit?.());
    await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith(3));
  } finally {
    vi.unstubAllGlobals();
  }
});

it("uses native source row geometry for Indic text and supersamples Fit Page while releasing hidden canvases", async () => {
  const intersections: IntersectionObserverCallback[] = [];
  const sizes: ResizeObserverCallback[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) { intersections.push(callback); }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) { sizes.push(callback); }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("devicePixelRatio", 1);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const getTextContent = vi.fn().mockRejectedValue(new Error("native geometry should bypass extraction"));
  const getPage = vi.fn(async () => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
    getTextContent,
    render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
  }));
  vi.mocked(pdfjs.getDocument).mockReturnValueOnce({
    promise: Promise.resolve({ numPages: 1, fingerprints: ["native-geometry"], getPage }),
    destroy: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof pdfjs.getDocument>);
  vi.mocked(invoke).mockResolvedValue({
    bytes: [37, 80, 68, 70],
    pageBreaks: [],
    sourceRegions: [
      { pageNumber: 1, lineNumber: 1, left: 0.1, right: 0.9, top: 0.2, bottom: 0.24 },
      { pageNumber: 1, lineNumber: 1, left: 0.1, right: 0.6, top: 0.23, bottom: 0.27 },
    ],
  });
  const navigate = vi.fn();
  try {
    render(<PdfExportPreview argumentsJson={JSON.stringify({ fountainText: "ஒரு தபால்காரர் கடிதங்களை அடுக்கிக்கொண்டிருக்கிறார்." })}
      isProse={false} onNavigateToSource={navigate} />);
    const canvas = await screen.findByLabelText("PDF page 1") as HTMLCanvasElement;
    act(() => {
      for (const callback of sizes) callback([{ contentRect: { width: 600, height: 800 } } as ResizeObserverEntry], {} as ResizeObserver);
      for (const callback of intersections) callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    await waitFor(() => expect(canvas.width).toBe(1200));
    expect(canvas.height).toBe(1600);
    const rows = await screen.findAllByRole("button", { name: "Edit source line 1" });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveStyle({ width: "80%" });
    fireEvent.mouseOver(rows[1]);
    expect(screen.getByTestId("pdf-source-highlight").children).toHaveLength(2);
    fireEvent.doubleClick(rows[0]);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(1);
    expect(getTextContent).not.toHaveBeenCalled();
    act(() => {
      for (const callback of intersections) callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    await waitFor(() => expect(canvas.width).toBe(1));
    expect(canvas.height).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

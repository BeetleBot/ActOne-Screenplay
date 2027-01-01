import { motion } from "../theme/motion";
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

it("defers embedded generation until the workspace entrance finishes and cancels a quick close", async () => {
  vi.useFakeTimers();
  try {
    const registerPreviewExit = () => () => {};
    const first = render(<PdfExportPreview argumentsJson="{}" isProse={false} registerPreviewExit={registerPreviewExit} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(motion.duration.smooth - 1); });
    expect(invoke).not.toHaveBeenCalled();
    first.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(invoke).not.toHaveBeenCalled();

    const second = render(<PdfExportPreview argumentsJson="{}" isProse={false} registerPreviewExit={registerPreviewExit} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(motion.duration.smooth); });
    expect(invoke).toHaveBeenCalledTimes(1);
    second.unmount();
  } finally {
    vi.useRealTimers();
  }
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
  fireEvent.keyDown(screen.getByRole("region", { name: "PDF pages" }), { ctrlKey: true, key: "2" });
  const base = getWidth();
  fireEvent.keyDown(pages, { ctrlKey: true, key: "+" });
  expect(getWidth()).toBeCloseTo(base * 1.25);

  for (let i = 0; i < 8; i++) fireEvent.keyDown(pages, { ctrlKey: true, key: "+" });
  expect(getWidth()).toBeCloseTo(base * 2);
  fireEvent.keyDown(screen.getByRole("region", { name: "PDF pages" }), { ctrlKey: true, key: "2" });
  expect(getWidth()).toBeCloseTo(base);
  for (let i = 0; i < 4; i++) fireEvent.keyDown(pages, { ctrlKey: true, key: "-" });
  expect(getWidth()).toBeCloseTo(base * 0.1);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(pdfjs.getDocument).toHaveBeenCalledTimes(1);
});

it("does not render an Export PDF button or zoom controls in the preview toolbar", () => {
  render(<PdfExportPreview argumentsJson="{}" isProse={false} />);
  expect(screen.queryByRole("button", { name: "Export PDF" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Zoom out PDF" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Zoom in PDF" })).toBeNull();
  expect(screen.queryByLabelText("PDF zoom")).toBeNull();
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
    const options = document.createElement("div");
    document.body.append(options);
    render(<PdfExportPreview argumentsJson="{}" isProse={false} optionsContainer={options} />);
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading preview" })).toBeNull());
    expect(screen.getByRole("heading", { name: "Overview" })).toHaveStyle({ fontSize: "13px", fontWeight: "600" });
    const resize = (width: number, height: number) => act(() => {
      callbacks.forEach(callback => callback([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver));
    });
    resize(1200, 792);
    expect(screen.getByRole("button", { name: "Page" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 612px)");
    expect(screen.queryByRole("button", { name: "Two pages" })).not.toBeInTheDocument();
    expect(screen.getByTestId("pdf-pages")).toHaveStyle({ gap: "24px" });
    resize(1600, 792);
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 612px)");
    expect(screen.getByRole("button", { name: "Fit Page" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Fit Width" }));
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 1600px)");
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));
    expect(screen.queryByRole("button", { name: "Fit Width" })).toBeNull();
    expect(screen.getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "true");
    const gridColumns = () => Number(screen.getByTestId("pdf-pages").style.gridTemplateColumns.match(/repeat\((\d+),/i)?.[1]);
    const mediumColumns = gridColumns();
    fireEvent.click(screen.getByRole("button", { name: "Small" }));
    expect(gridColumns()).toBeGreaterThan(mediumColumns);
    fireEvent.click(screen.getByRole("button", { name: "Large" }));
    expect(gridColumns()).toBeLessThan(mediumColumns);
    fireEvent.click(screen.getByRole("button", { name: /Element Highlighting/i }));
    fireEvent.click(screen.getByRole("button", { name: "Action color" }));
    expect(screen.getByRole("dialog", { name: "Action highlight color" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mint" }));
    expect(screen.getByRole("button", { name: "Action color: Mint" })).toHaveStyle({ backgroundColor: "#BCE8D4" });
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    expect(screen.getByRole("button", { name: "Fit Width" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Fit Page" }));
    expect(screen.getByTestId("pdf-pages").style.gridTemplateColumns).toBe("repeat(1, 612px)");
    fireEvent.click(screen.getByRole("button", { name: "Action color: Mint" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Highlighting" }));
    expect(screen.getByRole("button", { name: "Action color" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));
    expect(screen.getByRole("button", { name: "Large" })).toHaveAttribute("aria-pressed", "true");
    options.remove();
    expect(invoke).toHaveBeenCalledTimes(1);
  } finally {
    globalThis.ResizeObserver = original;
  }
});



it("supports mouse wheel zoom and PDF keyboard navigation", () => {
  render(<PdfExportPreview argumentsJson="{}" isProse={false} autoFocus />);
  const pages = screen.getByRole("region", { name: "PDF pages" });
  expect(pages).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("region", { name: "PDF pages" }), { ctrlKey: true, key: "2" });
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
    promise: Promise.resolve({ numPages: 3, fingerprints: ["navigation"], getPage }),
    destroy: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof pdfjs.getDocument>);
  vi.mocked(invoke).mockResolvedValue({ bytes: [37, 80, 68, 70], pageBreaks: [3] });
  const argumentsJson = JSON.stringify({ fountainText: "Opening scene\n\nTarget scene" });
  const options = document.createElement("div");
  document.body.append(options);
  try {
    const view = render(<PdfExportPreview argumentsJson={argumentsJson} isProse={false} optionsContainer={options} navigation={{ lineNumber: 3 }} />);
    const pages = screen.getByRole("region", { name: "PDF pages" });
    Object.defineProperty(pages, "clientHeight", { value: 800 });
    Object.defineProperty(pages, "scrollHeight", { value: 2472 });
    const originalBounds = HTMLElement.prototype.getBoundingClientRect;
    const boundsSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === pages) return { top: 0, left: 0, right: 600, bottom: 800, width: 600, height: 800 } as DOMRect;
      if (this.dataset.pdfPage) {
        const top = (Number(this.dataset.pdfPage) - 1) * 824 - pages.scrollTop;
        return { top, left: 0, right: 600, bottom: top + 800, width: 600, height: 800 } as DOMRect;
      }
      return originalBounds.call(this);
    });
    act(() => { callbacks.forEach(callback => callback([{ contentRect: { width: 600, height: 800 } } as ResizeObserverEntry], {} as ResizeObserver)); });
    await waitFor(() => expect(screen.getByLabelText("PDF page 2")).toBeInTheDocument());
    expect(screen.getByLabelText("PDF page 1")).toBeInTheDocument();
    await waitFor(() => expect(pages.scrollTop).toBeGreaterThan(750));
    expect(screen.queryByLabelText("Current page")).toBeNull();
    expect(invoke).toHaveBeenCalledWith("generate_pdf_bytes", {
      fountainText: "Opening scene\n\nTarget scene", includePageBreaks: true,
    });
    view.rerender(<PdfExportPreview argumentsJson={argumentsJson} isProse={false} optionsContainer={options} navigation={{ lineNumber: 1 }} />);
    await waitFor(() => expect(screen.getByLabelText("PDF page 1")).toBeInTheDocument());
    await waitFor(() => expect(pages.scrollTop).toBeLessThan(100));
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Open page 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open page 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open page 2" }));
    expect(screen.getByRole("button", { name: "Page" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("PDF page 1")).toBeInTheDocument();
    expect(screen.getByLabelText("PDF page 2")).toBeInTheDocument();
    expect(screen.getByLabelText("PDF page 3")).toBeInTheDocument();
    const padding = Number.parseFloat(getComputedStyle(pages).paddingTop) || 0;
    expect(pages.scrollTop).toBeCloseTo(824 - padding);
    expect(pages).toHaveFocus();
    const start = pages.scrollTop;
    fireEvent.keyDown(pages, { key: "PageDown" });
    expect(pages.scrollTop).toBe(start + 760);
    fireEvent.keyDown(pages, { key: "PageUp" });
    expect(pages.scrollTop).toBe(start);
    boundsSpy.mockRestore();
    expect(invoke).toHaveBeenCalledTimes(1);
  } finally {
    globalThis.ResizeObserver = original;
    options.remove();
    vi.restoreAllMocks();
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
    await screen.findByLabelText("PDF page 1");
    fireEvent.keyDown(screen.getByRole("region", { name: "PDF pages" }), { key: "PageDown" });
    const targets = await screen.findAllByRole("button", { name: "Edit source line 3" });
    expect(targets).toHaveLength(2);
    const [firstRow, secondRow] = targets;
    expect(firstRow).toHaveAttribute("title", "Double-click to open editor");
    expect(firstRow).toHaveStyle({ cursor: "pointer" });
    expect(screen.getByRole("button", { name: "Edit source line 1" })).toBeInTheDocument();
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

it("highlights native screenplay element rows in Page and Grid views using twenty pastel swatches", async () => {
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe() { this.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver); }
    disconnect() {}
  });
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  vi.mocked(pdfjs.getDocument).mockReturnValueOnce({
    promise: Promise.resolve({
      numPages: 2,
      fingerprints: ["element-highlights"],
      getPage: vi.fn(async () => ({
        getViewport: () => ({ width: 612, height: 792 }),
        render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
      })),
    }),
    destroy: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof pdfjs.getDocument>);
  const row = { left: 0.2, right: 0.8, top: 0.1, bottom: 0.13 };
  vi.mocked(invoke).mockResolvedValue({
    bytes: [37, 80, 68, 70], pageBreaks: [8],
    sourceRegions: [
      { ...row, pageNumber: 1, lineNumber: 1, highlightElement: "sceneHeading" },
      { ...row, pageNumber: 1, lineNumber: 3, top: 0.2, bottom: 0.23, highlightElement: "action" },
      { ...row, pageNumber: 1, lineNumber: 3, top: 0.22, bottom: 0.25, highlightElement: "action" },
      { ...row, pageNumber: 1, lineNumber: 5, top: 0.3, bottom: 0.33, highlightElement: "dialogue", highlightCharacter: "CALVIN" },
      { ...row, pageNumber: 1, lineNumber: 6, top: 0.4, bottom: 0.43 },
      { ...row, pageNumber: 2, lineNumber: 8, highlightElement: "lyrics" },
      { ...row, pageNumber: 2, lineNumber: 9, top: 0.2, bottom: 0.23, highlightElement: "action" },
      { ...row, pageNumber: 2, lineNumber: 10, top: 0.3, bottom: 0.33, highlightElement: "dialogue", highlightCharacter: "REBECCA" },
    ],
  });
  const options = document.createElement("div");
  document.body.append(options);
  try {
    const view = render(<PdfExportPreview argumentsJson='{"fountainText":"INT. ROOM - DAY"}' isProse={false} optionsContainer={options} />);
    await screen.findByLabelText("PDF page 1");
    const highlights = (element: string) => view.container.querySelectorAll(`[data-pdf-element-highlight="${element}"]`);
    expect(highlights("action")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Element Highlighting/i }));
    fireEvent.click(screen.getByRole("button", { name: "Action color" }));
    const picker = screen.getByRole("dialog", { name: "Action highlight color" });
    expect(picker.querySelectorAll('button[aria-pressed]')).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(picker.querySelectorAll('button[aria-pressed]')).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "Less" }));
    expect(picker.querySelectorAll('button[aria-pressed]')).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Periwinkle" }));
    expect(screen.getByRole("button", { name: "Action color: Periwinkle" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Action color: Periwinkle" }));
    expect(screen.getByRole("dialog", { name: "Action highlight color" }).querySelectorAll('button[aria-pressed]')).toHaveLength(10);
    fireEvent.change(screen.getByLabelText("Custom color picker"), { target: { value: "#b7eb83" } });
    expect(highlights("action")[0].firstElementChild).toHaveStyle({ backgroundColor: "#b7eb83" });
    expect(screen.getByLabelText("Custom color picker")).toHaveValue("#b7eb83");
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Action highlight color" }), { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Action color: #b7eb83" }));
    fireEvent.click(screen.getByRole("button", { name: "Mint" }));
    expect(highlights("action")).toHaveLength(2);
    expect(highlights("action")[0].children).toHaveLength(2);
    expect(highlights("action")[0]).toHaveStyle({ mixBlendMode: "multiply", pointerEvents: "none" });
    expect(highlights("action")[0].firstElementChild).toHaveStyle({ backgroundColor: "#BCE8D4" });
    expect(Number.parseFloat(getComputedStyle(highlights("action")[0].firstElementChild!).width)).toBeCloseTo(60);
    fireEvent.click(screen.getByRole("button", { name: "Scene Headers color" }));
    fireEvent.click(screen.getByRole("button", { name: "Rose" }));
    fireEvent.click(screen.getByRole("button", { name: "All Dialogue color" }));
    fireEvent.click(screen.getByRole("button", { name: "Peach" }));
    fireEvent.click(screen.getByRole("button", { name: "Lyrics color" }));
    fireEvent.click(screen.getByRole("button", { name: "Sky" }));
    expect(highlights("sceneHeading")).toHaveLength(1);
    expect(highlights("dialogue")).toHaveLength(2);
    expect(highlights("lyrics")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));
    await waitFor(() => expect(highlights("lyrics")).toHaveLength(1));
    expect(highlights("action")).toHaveLength(2);
    expect(highlights("sceneHeading")).toHaveLength(1);
    expect(highlights("dialogue")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Action color: Mint" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Highlighting" }));
    expect(highlights("action")).toHaveLength(0);
    expect(highlights("lyrics")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Open page 2" }));
    expect(highlights("lyrics")).toHaveLength(1);
    expect(screen.getByText("Character Highlighting")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Character Highlighting/i }));
    const charHighlights = (character: string) => view.container.querySelectorAll(`[data-pdf-character-highlight="${character}"]`);
    expect(charHighlights("CALVIN")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "CALVIN color" }));
    fireEvent.change(screen.getByLabelText("Custom color picker"), { target: { value: "#e8b4dd" } });
    expect(charHighlights("CALVIN")[0].firstElementChild).toHaveStyle({ backgroundColor: "#e8b4dd" });
    fireEvent.click(screen.getByRole("button", { name: "Sky" }));
    expect(charHighlights("CALVIN")).toHaveLength(1);
    expect(charHighlights("CALVIN")[0].firstElementChild).toHaveStyle({ backgroundColor: "#C8DEF8" });
    fireEvent.click(screen.getByRole("button", { name: "REBECCA color" }));
    fireEvent.click(screen.getByRole("button", { name: "Rose" }));
    expect(charHighlights("REBECCA")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "CALVIN color: Sky" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Highlighting" }));
    expect(charHighlights("CALVIN")).toHaveLength(0);
    expect(charHighlights("REBECCA")).toHaveLength(1);
    expect(highlights("sceneHeading")).toHaveLength(1);
    expect(invoke).toHaveBeenCalledTimes(1);
  } finally {
    options.remove();
    vi.unstubAllGlobals();
  }
});

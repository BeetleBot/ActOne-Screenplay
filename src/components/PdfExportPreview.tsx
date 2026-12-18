import { motion } from "../theme/motion";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, Typography } from "@mui/material";
import { createPortal } from "react-dom";
import { PreviewOverview, type CharacterHighlightColors, type PreviewGridSize, type PreviewHighlightColors, type PreviewOverviewOptions, type PreviewPageFit } from "./PreviewOverview";
import { invoke } from "@tauri-apps/api/core";
import { getPdfClickableLines, getPdfPageSourceRange, locatePdfSourceLine, locateSourceAtPdfPoint, type PdfClickableLine, type PdfHighlightElement, type PdfSourceNavigation, type PdfSourceRegion } from "../utils/pdfSourceNavigation";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, PDFWorker } from "pdfjs-dist";

export type RegisterPreviewExit = (handler: () => void) => () => void;

interface PdfExportPreviewProps {
  argumentsJson: string;
  isProse: boolean;
  optionsContainer?: HTMLDivElement | null;
  overviewOptions?: PreviewOverviewOptions;
  autoFocus?: boolean;
  navigation?: PdfSourceNavigation;
  onNavigateToSource?: (lineNumber: number | null) => void;
  registerPreviewExit?: RegisterPreviewExit;
}

interface PdfPageProps {
  document: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  ratio: number;
  fitPage: boolean;
  onDoubleClick?: (pageNumber: number, y: number, x: number) => void;
  sourceText?: string;
  pageBreaks?: readonly number[];
  sourceRegions?: readonly PdfSourceRegion[];
  highlightColors: PreviewHighlightColors;
  characterColors: CharacterHighlightColors;
  isProse: boolean;
  onNavigateToSource?: (lineNumber: number) => void;
  hoveredSourceLine: number | null;
  onHoverSourceLine: (lineNumber: number | null) => void;
}

const PdfPage = memo(function PdfPage({ document, pageNumber, width, ratio, fitPage, onDoubleClick, sourceText, pageBreaks, sourceRegions, highlightColors, characterColors, isProse, onNavigateToSource, hoveredSourceLine, onHoverSourceLine }: PdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [clickable, setClickable] = useState<{ document: PDFDocumentProxy; sourceText: string; lines: PdfClickableLine[] } | null>(null);
  useEffect(() => {
    if (!visible || sourceText === undefined || !pageBreaks) return;
    let canceled = false;
    void getPdfClickableLines(document, pageBreaks, sourceText, pageNumber, sourceRegions, isProse)
      .then(lines => { if (!canceled) setClickable({ document, sourceText, lines }); })
      .catch(() => {});
    return () => { canceled = true; };
  }, [visible, document, sourceText, pageBreaks, pageNumber, sourceRegions, isProse]);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "600px" });
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 1;
        canvas.height = 1;
      }
      return;
    }
    if (!width) return;
    let canceled = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    void document
      .getPage(pageNumber)
      .then(async (page) => {
        if (canceled || !canvasRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const displayHeight = width * (base.height / base.width);
        const deviceScale = window.devicePixelRatio || 1;
        // Supersample fitted pages for sharper small type, with a per-page
        // pixel budget to keep high-DPI and heavily zoomed previews bounded.
        const preferredScale = fitPage ? Math.max(2, Math.min(3, deviceScale * 1.5)) : Math.min(deviceScale, 2);
        const scale = Math.min(preferredScale, Math.sqrt(4_000_000 / (width * displayHeight)), 4096 / Math.max(width, displayHeight));
        const viewport = page.getViewport({ scale: (width / base.width) * scale });
        const canvas = canvasRef.current;
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvas, viewport });
        await renderTask.promise;
      })
      .catch(() => {
        /* Document replacement cancels pending rendering. */
      });
    return () => {
      canceled = true;
      renderTask?.cancel();
    };
  }, [document, pageNumber, width, visible, fitPage]);
  const clickableRows = visible && clickable?.document === document && clickable.sourceText === sourceText
    ? clickable.lines : [];
  const highlightedRows = hoveredSourceLine === null ? [] :
    clickableRows.filter(line => line.lineNumber === hoveredSourceLine);
  const elementHighlights = useMemo(() => {
    const groups: Partial<Record<PdfHighlightElement, PdfSourceRegion[]>> = {};
    for (const region of sourceRegions ?? []) {
      if (region.highlightElement) (groups[region.highlightElement] ??= []).push(region);
    }
    return groups;
  }, [sourceRegions]);
  const characterHighlights = useMemo(() => {
    const groups: Record<string, PdfSourceRegion[]> = {};
    for (const region of sourceRegions ?? []) {
      if (region.highlightCharacter) (groups[region.highlightCharacter] ??= []).push(region);
    }
    return groups;
  }, [sourceRegions]);
  return (
    <Box
      ref={containerRef}
      data-pdf-page={pageNumber}
      onDoubleClick={onDoubleClick ? event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        onDoubleClick(pageNumber, (event.clientY - bounds.top) / bounds.height, (event.clientX - bounds.left) / bounds.width);
      } : undefined}
      style={{ width: "100%", aspectRatio: `1 / ${ratio}`, backgroundColor: "#fff", boxShadow: "var(--shadow-md)", outline: "1px solid rgba(0,0,0,0.12)", position: "relative", isolation: "isolate" }}
    >
      <canvas
        ref={canvasRef}
        aria-label={`PDF page ${pageNumber}`}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
      {visible && (Object.keys(highlightColors) as PdfHighlightElement[]).map(element => {
        const color = highlightColors[element];
        const rows = elementHighlights[element];
        if (!color || !rows?.length) return null;
        return (
          <Box
            key={element}
            aria-hidden="true"
            data-pdf-element-highlight={element}
            sx={{ position: "absolute", inset: 0, pointerEvents: "none", mixBlendMode: "multiply" }}
          >
            {rows.map((row, index) => (
              <Box
                key={index}
                sx={{
                  position: "absolute",
                  left: `${row.left * 100}%`,
                  top: `${row.top * 100}%`,
                  width: `${(row.right - row.left) * 100}%`,
                  height: `${(row.bottom - row.top) * 100}%`,
                  bgcolor: color,
                  borderRadius: "var(--radius-xs)",
                }}
              />
            ))}
          </Box>
        );
      })}
      {visible && Object.keys(characterColors).map(character => {
        const color = characterColors[character];
        const rows = characterHighlights[character];
        if (!color || !rows?.length) return null;
        return (
          <Box
            key={`char:${character}`}
            aria-hidden="true"
            data-pdf-character-highlight={character}
            sx={{ position: "absolute", inset: 0, pointerEvents: "none", mixBlendMode: "multiply" }}
          >
            {rows.map((row, index) => (
              <Box
                key={index}
                sx={{
                  position: "absolute",
                  left: `${row.left * 100}%`,
                  top: `${row.top * 100}%`,
                  width: `${(row.right - row.left) * 100}%`,
                  height: `${(row.bottom - row.top) * 100}%`,
                  bgcolor: color,
                  borderRadius: "var(--radius-xs)",
                }}
              />
            ))}
          </Box>
        );
      })}
      {highlightedRows.length > 0 && (
        <Box
          aria-hidden="true"
          data-testid="pdf-source-highlight"
          data-pdf-highlighted-line={hoveredSourceLine}
          sx={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.14 }}
        >
          {highlightedRows.map((line, index) => (
            <Box
              key={index}
              sx={{
                position: "absolute",
                left: `${line.left * 100}%`,
                top: `${line.top * 100}%`,
                width: `${(line.right - line.left) * 100}%`,
                height: `${(line.bottom - line.top) * 100}%`,
                bgcolor: "rgb(85, 91, 100)",
                borderRadius: "var(--radius-xs)",
              }}
            />
          ))}
        </Box>
      )}
      {onNavigateToSource && clickableRows.map((line, index) => (
          <Box
            component="button"
            type="button"
            key={`${line.lineNumber}-${index}`}
            aria-label={`Edit source line ${line.lineNumber}`}
            title="Double-click to open editor"
            data-pdf-source-line={line.lineNumber}
            onMouseEnter={() => onHoverSourceLine(line.lineNumber)}
            onMouseLeave={event => {
              const next = event.relatedTarget;
              if (!(next instanceof Element) || next.closest("[data-pdf-source-line]")?.getAttribute("data-pdf-source-line") !== String(line.lineNumber)) {
                onHoverSourceLine(null);
              }
            }}
            onDoubleClick={event => {
              event.stopPropagation();
              onNavigateToSource(line.lineNumber);
            }}
            onClick={event => {
              if (event.detail === 0) onNavigateToSource(line.lineNumber);
            }}
            sx={{
              position: "absolute",
              left: `${line.left * 100}%`,
              top: `${line.top * 100}%`,
              width: `${(line.right - line.left) * 100}%`,
              height: `${(line.bottom - line.top) * 100}%`,
              border: 0,
              p: 0,
              bgcolor: "transparent",
              borderRadius: "var(--radius-xs)",
              cursor: "pointer",
              "&:focus-visible": {
                outline: "1px solid rgba(85, 91, 100, 0.32)",
                outlineOffset: 1,
              },
              "@media (prefers-reduced-motion: reduce)": { transition: "none" },
            }}
          />
        ))}
    </Box>
  );
});

interface PdfGenerationResult {
  bytes: Uint8Array;
  pageBreaks: number[];
  sourceRegions: PdfSourceRegion[];
}

export function PdfExportPreview({ argumentsJson, isProse, optionsContainer, overviewOptions, autoFocus, navigation, onNavigateToSource, registerPreviewExit }: PdfExportPreviewProps) {
  const [loaded, setLoaded] = useState<{ document: PDFDocumentProxy; task: PDFDocumentLoadingTask; pageBreaks: number[]; sourceRegions: PdfSourceRegion[]; argumentsJson: string } | null>(null);
  const document = loaded?.document;
  const sourceText = useMemo(() => loaded ? JSON.parse(loaded.argumentsJson).fountainText as string : undefined, [loaded]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [viewMode, setViewMode] = useState<"page" | "grid">("page");
  const [gridSize, setGridSize] = useState<PreviewGridSize>("medium");
  const [highlightColors, setHighlightColors] = useState<PreviewHighlightColors>({});
  const [characterColors, setCharacterColors] = useState<CharacterHighlightColors>({});
  const characters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const region of loaded?.sourceRegions ?? []) {
      if (region.highlightCharacter) {
        counts.set(region.highlightCharacter, (counts.get(region.highlightCharacter) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([character]) => character);
  }, [loaded?.sourceRegions]);
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState<PreviewPageFit>("page");
  const [hoveredSourceLine, setHoveredSourceLine] = useState<number | null>(null);
  const pageNavigation = useMemo(() => {
    if (!loaded) return [];
    const pages = Array.from({ length: loaded.document.numPages }, (_, index) => ({
      ...getPdfPageSourceRange(loaded.pageBreaks, index + 1),
      regions: [] as PdfSourceRegion[],
      nativeLines: new Set<number>(),
    }));
    for (const region of loaded.sourceRegions) {
      const page = pages[region.pageNumber - 1];
      if (!page) continue;
      page.regions.push(region);
      page.nativeLines.add(region.lineNumber);
    }
    return pages;
  }, [loaded]);
  const [height, setHeight] = useState(0);
  const [pageRatio, setPageRatio] = useState(792 / 612);
  const [width, setWidth] = useState(0);
  const pagesRef = useRef<HTMLDivElement>(null);
  const generationRef = useRef(0);
  const appliedNavigation = useRef<PdfSourceNavigation | null>(null);
  const sourceRequestRef = useRef(0);
  // Serialize native generation: rapid changes replace the queued request.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const rendererRef = useRef<Promise<{ pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs"); worker: PDFWorker }> | null>(null);
  const cacheRef = useRef(new Map<string, PdfGenerationResult>());
  const initialDelay = registerPreviewExit && typeof window !== "undefined" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? motion.duration.smooth : motion.duration.instant;
  const desktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

  useEffect(() => {
    if (!desktop) return;
    const createRenderer = () => Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]).then(
      async ([pdfjs, { default: workerUrl }]) => {
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
        const worker = new pdfjs.PDFWorker();
        try {
          await worker.promise;
          return { pdfjs, worker };
        } catch (error) {
          worker.destroy();
          throw error;
        }
      },
    );
    // Start the worker only after the workspace entrance has settled.
    const timer = window.setTimeout(() => {
      const renderer = createRenderer();
      rendererRef.current = renderer;
      void renderer.catch(() => {});
    }, initialDelay);
    return () => {
      window.clearTimeout(timer);
      void rendererRef.current?.then(({ worker }) => worker.destroy()).catch(() => {});
      rendererRef.current = null;
    };
  }, [desktop, initialDelay]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(1, Math.floor(entry.contentRect.width)));
      setHeight(Math.max(1, Math.floor(entry.contentRect.height)));
    });
    if (pagesRef.current) observer.observe(pagesRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const generation = ++generationRef.current;
    if (!desktop) return;
    setBusy(true);
    setError("");
    let loading: PDFDocumentLoadingTask | undefined;
    let adopted = false;
    const timer = window.setTimeout(() => {
      queueRef.current = queueRef.current
        .catch(() => {})
        .then(async () => {
          if (generation !== generationRef.current) return;
          try {
            const cacheKey = `${isProse}:${argumentsJson}`;
            let generated = cacheRef.current.get(cacheKey);
            if (!generated) {
              const result = await invoke<number[] | { bytes: number[]; pageBreaks: number[]; sourceRegions?: PdfSourceRegion[] } | null>(
                isProse ? "generate_prose_pdf_bytes" : "generate_pdf_bytes",
                { ...JSON.parse(argumentsJson), includePageBreaks: true },
              );
              const bytes = Array.isArray(result) ? result : result?.bytes;
              if (!bytes?.length) throw new Error("No PDF generated");
              generated = {
                bytes: new Uint8Array(bytes),
                pageBreaks: Array.isArray(result) ? [] : result?.pageBreaks ?? [],
                sourceRegions: Array.isArray(result) ? [] : result?.sourceRegions ?? [],
              };
              // Bound cache memory, and avoid caching image files that can change on disk.
              const settings = JSON.parse(argumentsJson);
              if (
                generated.bytes.byteLength <= 16 * 1024 * 1024 &&
                !(settings.watermarkCenterEnabled && settings.watermarkCenterType === "image")
              ) {
                cacheRef.current.set(cacheKey, generated);
                while (
                  cacheRef.current.size > 3 ||
                  Array.from(cacheRef.current.values()).reduce((sum, value) => sum + value.bytes.byteLength, 0) >
                    16 * 1024 * 1024
                ) {
                  cacheRef.current.delete(cacheRef.current.keys().next().value!);
                }
              }
            } else {
              cacheRef.current.delete(cacheKey);
              cacheRef.current.set(cacheKey, generated);
            }
            if (generation !== generationRef.current) return;
            const renderer = await rendererRef.current;
            if (!renderer || generation !== generationRef.current) return;
            const { pdfjs, worker } = renderer;
            // PDF.js transfers this buffer to its worker, so retain the cached original.
            const task = pdfjs.getDocument({ data: generated.bytes.slice(), worker });
            loading = task;
            const next = await task.promise;
            if (generation !== generationRef.current) {
              await task.destroy();
              return;
            }
            if (next.numPages > 0) {
              const firstPage = await next.getPage(1);
              const viewport = firstPage.getViewport({ scale: 1 });
              if (generation !== generationRef.current) {
                await task.destroy();
                return;
              }
              setPageRatio(viewport.height / viewport.width);
            }
            adopted = true;
            setLoaded({ document: next, task, pageBreaks: generated.pageBreaks, sourceRegions: generated.sourceRegions, argumentsJson });
          } catch {
            if (generation === generationRef.current)
              setError("Could not generate the PDF preview. Change a setting or retry.");
          } finally {
            if (generation === generationRef.current) setBusy(false);
          }
        });
    }, loaded ? motion.duration.instant : initialDelay);
    return () => {
      ++generationRef.current;
      window.clearTimeout(timer);
      if (!adopted) void loading?.destroy();
    };
  }, [argumentsJson, isProse, desktop, retry, initialDelay]);

  useEffect(
    () => () => {
      void loaded?.task.destroy();
    },
    [loaded],
  );

  const gridView = viewMode === "grid";
  const gap = gridView ? 12 : 24;
  const fitWidth = Math.max(1, width);
  const targetThumbnailWidth = { small: 190, medium: 230, large: 320 }[gridSize];
  const columns = gridView
    ? gridSize === "large"
      ? 3
      : Math.max(1, Math.floor((fitWidth + gap) / (targetThumbnailWidth + gap)))
    : 1;
  const thumbnailWidth = Math.max(1, (fitWidth - (columns - 1) * gap) / columns);
  const pageWidth = fit === "page"
    ? Math.max(1, Math.min(fitWidth, Math.round(height / pageRatio * 100) / 100))
    : fit === "width" ? fitWidth : fitWidth * zoom / 100;
  const [locationVersion, setLocationVersion] = useState(0);
  const pendingLocation = useRef<{ pageNumber: number; fraction?: number } | null>(null);
  useEffect(() => {
    if (!navigation || appliedNavigation.current === navigation || !loaded ||
        loaded.argumentsJson !== argumentsJson || !width || !height) return;
    let canceled = false;
    const pageContainer = pagesRef.current;
    const source = JSON.parse(argumentsJson).fountainText as string;
    void locatePdfSourceLine(loaded.document, loaded.pageBreaks, source ?? "", navigation.lineNumber, loaded.sourceRegions)
      .then(location => {
        if (canceled || !pageContainer) return;
        pendingLocation.current = location;
        setViewMode("page");
        setLocationVersion(version => version + 1);
        appliedNavigation.current = navigation;
      })
      .catch(() => { /* A superseding PDF load can cancel text extraction. */ });
    return () => { canceled = true; };
  }, [navigation, loaded, argumentsJson, width, height, pageWidth]);

  useLayoutEffect(() => {
    const container = pagesRef.current;
    const location = pendingLocation.current;
    if (!container || !location) return;
    const page = container.querySelector<HTMLElement>(`[data-pdf-page="${location.pageNumber}"]`);
    if (!page) return;
    const bounds = page.getBoundingClientRect();
    const offset = bounds.top - container.getBoundingClientRect().top;
    const padding = Number.parseFloat(getComputedStyle(container).paddingTop) || 0;
    const target = location.fraction === undefined ? offset - padding :
      offset + bounds.height * location.fraction - container.clientHeight / 2;
    container.scrollTop = Math.max(0, Math.min(container.scrollHeight - container.clientHeight,
      container.scrollTop + target));
    pendingLocation.current = null;
    container.focus({ preventScroll: true });
  }, [viewMode, locationVersion]);

  const getVisiblePage = () => {
    const container = pagesRef.current;
    if (!container) return 1;
    const bounds = container.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    let nearest = 1;
    let bestDistance = Infinity;
    for (const page of container.querySelectorAll<HTMLElement>("[data-pdf-page]")) {
      const rect = page.getBoundingClientRect();
      const distance = Math.hypot(centerX - (rect.left + rect.width / 2), centerY - (rect.top + rect.height / 2));
      if (distance < bestDistance) {
        nearest = Number(page.dataset.pdfPage);
        bestDistance = distance;
      }
    }
    return nearest;
  };

  const goToPage = (next: number, mode: "page" | "grid" = "page") => {
    pendingLocation.current = { pageNumber: Math.max(1, Math.min(document?.numPages ?? 1, next)) };
    setViewMode(mode);
    setHoveredSourceLine(null);
    setLocationVersion(version => version + 1);
  };

  useEffect(() => () => { ++sourceRequestRef.current; }, []);

  useEffect(() => { setHoveredSourceLine(null); }, [document]);

  const navigateFromPdf = useCallback(async (pageNumber: number, y: number, x?: number) => {
    if (!onNavigateToSource || !loaded) {
      if (x === undefined) onNavigateToSource?.(null);
      return;
    }
    const request = ++sourceRequestRef.current;
    try {
      const rawText = JSON.parse(loaded.argumentsJson).fountainText as string;
      const line = await locateSourceAtPdfPoint(loaded.document, loaded.pageBreaks, rawText ?? "", pageNumber, y, x, loaded.sourceRegions, isProse);
      if (request !== sourceRequestRef.current) return;
      if (line !== null || x === undefined) onNavigateToSource(line);
    } catch {
      if (x === undefined && request === sourceRequestRef.current) {
        onNavigateToSource(loaded.pageBreaks[pageNumber - 2] ?? 1);
      }
    }
  }, [loaded, onNavigateToSource, isProse]);

  useEffect(() => {
    if (!registerPreviewExit || !onNavigateToSource) return;
    return registerPreviewExit(() => {
      const container = pagesRef.current;
      if (!loaded || !container) {
        onNavigateToSource(navigation?.lineNumber ?? null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const center = bounds.top + bounds.height / 2;
      const pages = Array.from(container.querySelectorAll<HTMLElement>("[data-pdf-page]"));
      const nearest = pages.reduce<{ page: HTMLElement; distance: number } | null>((best, page) => {
        const rect = page.getBoundingClientRect();
        const distance = Math.max(rect.top - center, center - rect.bottom, 0);
        return !best || distance < best.distance ? { page, distance } : best;
      }, null);
      const rect = nearest?.page.getBoundingClientRect();
      if (!nearest || !rect?.height) {
        onNavigateToSource(navigation?.lineNumber ?? null);
        return;
      }
      const pageNumber = Number(nearest.page.dataset.pdfPage);
      void navigateFromPdf(pageNumber, (center - rect.top) / rect.height);
    });
  }, [loaded, navigation, navigateFromPdf, registerPreviewExit, onNavigateToSource]);

  const handlePdfDoubleClick = useCallback((page: number, y: number, x: number) => {
    void navigateFromPdf(page, y, x);
  }, [navigateFromPdf]);
  const handleSourceLine = useCallback((line: number) => {
    ++sourceRequestRef.current;
    onNavigateToSource?.(line);
  }, [onNavigateToSource]);

  const effectiveZoom = fit === "custom" ? zoom : Math.round(pageWidth / fitWidth * 100);
  const changeZoom = (delta: number) => {
    setZoom(Math.max(10, Math.min(200, effectiveZoom + delta)));
    setFit("custom");
  };

  useEffect(() => {
    if (autoFocus) pagesRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const pages = pagesRef.current;
    if (!pages) return;
    const wheel = (event: WheelEvent) => {
      if (gridView || !(event.ctrlKey || event.metaKey) || !event.deltaY) return;
      event.preventDefault();
      event.stopPropagation();
      changeZoom(event.deltaY < 0 ? 10 : -10);
    };
    pages.addEventListener("wheel", wheel, { passive: false });
    return () => pages.removeEventListener("wheel", wheel);
  }, [effectiveZoom, gridView]);

  return (
    <Box
      onKeyDown={event => {
        const ctrl = event.ctrlKey || event.metaKey;
        const pages = pagesRef.current;
        if (!pages || event.altKey || event.target instanceof HTMLInputElement) return;
        if (!gridView && ctrl && ["+", "=", "-", "0", "1", "2"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "0" || event.key === "1") { setZoom(100); setFit("custom"); }
          else if (event.key === "2") setFit("width");
          else changeZoom(event.key === "-" ? -25 : 25);
          return;
        }
        if (!gridView && !ctrl && event.target === pages && document && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          goToPage(getVisiblePage() + (event.key === "ArrowLeft" ? -1 : 1));
          return;
        }
        const pageStep = Math.max(1, pages.clientHeight - 40);
        const scroll = {
          ArrowUp: -40, ArrowDown: 40, PageUp: -pageStep, PageDown: pageStep,
          " ": event.shiftKey ? -pageStep : pageStep,
        }[event.key];
        if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          event.stopPropagation();
          pages.scrollTop = event.key === "Home" ? 0 : pages.scrollHeight;
        } else if (!ctrl && scroll !== undefined && event.target === pages) {
          event.preventDefault();
          event.stopPropagation();
          pages.scrollTop += scroll;
        }
      }}
      component="section"
      aria-label="Live PDF preview"
      aria-busy={desktop && busy}
      sx={{
        width: "100%",
        height: "100%",
        flex: 1,
        minHeight: 0,
        overflow: "hidden",
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.default",

      }}
    >
      {optionsContainer && createPortal(
        <PreviewOverview
          gridView={gridView}
          onViewModeChange={mode => {
            if (mode !== viewMode) goToPage(getVisiblePage(), mode);
          }}
          gridSize={gridSize}
          onGridSizeChange={setGridSize}
          fit={fit}
          onFitChange={setFit}
          colors={highlightColors}
          onColorChange={(element, color) => setHighlightColors(previous => ({ ...previous, [element]: color }))}
          characters={characters}
          characterColors={characterColors}
          onCharacterColorChange={(character, color) => setCharacterColors(previous => ({ ...previous, [character]: color }))}
          overviewOptions={overviewOptions}
        />,
        optionsContainer,
      )}
      {error && (
        <Alert
          severity="error"
          action={<Button size="small" color="inherit" onClick={() => setRetry((value) => value + 1)}>Retry</Button>}
          sx={{ mx: 2, mt: 1 }}
        >
          {error}
        </Alert>
      )}
      <Box ref={pagesRef} component="div" role="region" aria-label="PDF pages" tabIndex={0} onMouseDown={() => pagesRef.current?.focus()} sx={{ overflow: "auto", flex: 1, minHeight: 0, minWidth: 0, p: { xs: 1.5, md: 3 }, overscrollBehavior: "contain", scrollbarGutter: "stable" }}>
        {desktop && !document && !error && (
          <Box
            role="status"
            aria-label="Loading preview"
            sx={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", minHeight: 200 }}
          >
            <Box sx={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <CircularProgress
                variant="determinate"
                value={100}
                size={52}
                thickness={2.5}
                sx={{ color: "divider", position: "absolute" }}
              />
              <CircularProgress
                size={52}
                thickness={2.5}
                sx={{ "& .MuiCircularProgress-circle": { strokeLinecap: "round" } }}
              />
              <Box
                component="svg"
                viewBox="0 0 256 256"
                fill="currentColor"
                aria-hidden="true"
                sx={{
                  position: "absolute",
                  width: 22,
                  height: 22,
                  color: "primary.main",
                  animation: "actone-breathe var(--duration-breathe) var(--ease-flow) infinite",
                }}
              >
                <path d="M200,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V40A16,16,0,0,0,200,24Zm0,192H56V40H200V216ZM96,76A12,12,0,1,1,84,64,12,12,0,0,1,96,76Zm0,104a12,12,0,1,1-12-12A12,12,0,0,1,96,180Zm0-52a12,12,0,1,1-12-12A12,12,0,0,1,96,128Z" />
              </Box>
            </Box>
          </Box>
        )}
        <Box sx={{ width: "100%" }}>
          <Box
            data-testid="pdf-pages"
            style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, ${gridView ? thumbnailWidth : pageWidth}px)`, gap: `${gap}px`, width: gridView ? fitWidth : pageWidth, marginInline: gridView || pageWidth <= width ? "auto" : 0, opacity: busy ? 0.8 : 1 }}
          >
            {document && document.numPages > 0 &&
              Array.from({ length: document.numPages }, (_, index) => (
                <Box key={`${document.fingerprints[0]}-${index}`}>
                <Box component={gridView ? "button" : "div"} type={gridView ? "button" : undefined} aria-label={gridView ? `Open page ${index + 1}` : undefined} onClick={gridView ? () => goToPage(index + 1) : undefined} sx={{ display: "block", width: "100%", p: 0, border: 0, bgcolor: "transparent", cursor: gridView ? "pointer" : undefined }}>
                <PdfPage
                  key={`${document.fingerprints[0]}-${index}`}
                  document={document}
                  pageNumber={index + 1}
                  width={gridView ? thumbnailWidth : pageWidth}
                  ratio={pageRatio}
                  fitPage={gridView || fit === "page"}
                  onDoubleClick={!gridView && onNavigateToSource ? handlePdfDoubleClick : undefined}
                  onNavigateToSource={!gridView && onNavigateToSource ? handleSourceLine : undefined}
                  sourceText={!gridView && onNavigateToSource ? sourceText : undefined}
                  pageBreaks={loaded?.pageBreaks}
                  sourceRegions={pageNavigation[index].regions}
                  highlightColors={highlightColors}
                  characterColors={characterColors}
                  isProse={isProse}
                  hoveredSourceLine={hoveredSourceLine !== null && (
                    pageNavigation[index].nativeLines.has(hoveredSourceLine) ||
                    (hoveredSourceLine >= pageNavigation[index].first &&
                      hoveredSourceLine <= pageNavigation[index].next)
                  ) ? hoveredSourceLine : null}
                  onHoverSourceLine={setHoveredSourceLine}
                />
                </Box>
                {gridView && <Typography sx={{ textAlign: "center", fontSize: 12, mt: 0.5 }}>{index + 1}</Typography>}
                </Box>
              ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

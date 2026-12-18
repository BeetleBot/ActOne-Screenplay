import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, CircularProgress, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { DownloadIcon } from "./Icons";
import { alpha } from "@mui/material/styles";
import { invoke } from "@tauri-apps/api/core";
import { getPdfClickableLines, getPdfPageSourceRange, locatePdfSourceLine, locateSourceAtPdfPoint, type PdfClickableLine, type PdfSourceNavigation, type PdfSourceRegion } from "../utils/pdfSourceNavigation";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, PDFWorker } from "pdfjs-dist";

export type RegisterPreviewExit = (handler: () => void) => () => void;

interface PdfExportPreviewProps {
  argumentsJson: string;
  isProse: boolean;
  autoFocus?: boolean;
  navigation?: PdfSourceNavigation;
  onNavigateToSource?: (lineNumber: number | null) => void;
  registerPreviewExit?: RegisterPreviewExit;
  onOpenExportOptions?: () => void;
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
  isProse: boolean;
  onNavigateToSource?: (lineNumber: number) => void;
  hoveredSourceLine: number | null;
  onHoverSourceLine: (lineNumber: number | null) => void;
}

const PdfPage = memo(function PdfPage({ document, pageNumber, width, ratio, fitPage, onDoubleClick, sourceText, pageBreaks, sourceRegions, isProse, onNavigateToSource, hoveredSourceLine, onHoverSourceLine }: PdfPageProps) {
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
  return (
    <Box
      ref={containerRef}
      data-pdf-page={pageNumber}
      onDoubleClick={onDoubleClick ? event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        onDoubleClick(pageNumber, (event.clientY - bounds.top) / bounds.height, (event.clientX - bounds.left) / bounds.width);
      } : undefined}
      style={{ width: "100%", aspectRatio: `1 / ${ratio}`, backgroundColor: "#fff", boxShadow: "var(--shadow-md)", outline: "1px solid rgba(0,0,0,0.12)", position: "relative" }}
    >
      <canvas
        ref={canvasRef}
        aria-label={`PDF page ${pageNumber}`}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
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

export function PdfExportPreview({ argumentsJson, isProse, autoFocus, navigation, onNavigateToSource, registerPreviewExit, onOpenExportOptions }: PdfExportPreviewProps) {
  const [loaded, setLoaded] = useState<{ document: PDFDocumentProxy; task: PDFDocumentLoadingTask; pageBreaks: number[]; sourceRegions: PdfSourceRegion[]; argumentsJson: string } | null>(null);
  const document = loaded?.document;
  const sourceText = useMemo(() => loaded ? JSON.parse(loaded.argumentsJson).fountainText as string : undefined, [loaded]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState<"page" | "width" | "custom">("page");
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
  const desktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

  useEffect(() => {
    if (!desktop) return;
    const renderer = Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]).then(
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
    rendererRef.current = renderer;
    void renderer.catch(() => {});
    return () => {
      void renderer.then(({ worker }) => worker.destroy()).catch(() => {});
    };
  }, [desktop]);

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
    }, 80);
    return () => {
      ++generationRef.current;
      window.clearTimeout(timer);
      if (!adopted) void loading?.destroy();
    };
  }, [argumentsJson, isProse, desktop, retry]);

  useEffect(
    () => () => {
      void loaded?.task.destroy();
    },
    [loaded],
  );

  const columns = 1;
  const gap = 24;
  const fitWidth = Math.max(1, (width - (columns - 1) * gap) / columns);
  const pageWidth = fit === "page"
    ? Math.max(1, Math.min(fitWidth, Math.round(height / pageRatio * 100) / 100))
    : fit === "width" ? fitWidth : fitWidth * zoom / 100;
  useEffect(() => {
    if (!navigation || appliedNavigation.current === navigation || !loaded ||
        loaded.argumentsJson !== argumentsJson || !width || !height) return;
    let canceled = false;
    const pageContainer = pagesRef.current;
    const source = JSON.parse(argumentsJson).fountainText as string;
    void locatePdfSourceLine(loaded.document, loaded.pageBreaks, source ?? "", navigation.lineNumber, loaded.sourceRegions)
      .then(location => {
        if (canceled || !pageContainer) return;
        const page = pageContainer.querySelector<HTMLElement>(`[data-pdf-page="${location.pageNumber}"]`);
        if (!page) return;
        const bounds = page.getBoundingClientRect();
        const containerBounds = pageContainer.getBoundingClientRect();
        const center = bounds.top - containerBounds.top + bounds.height * location.fraction;
        const target = pageContainer.scrollTop + center - pageContainer.clientHeight / 2;
        const maxScroll = Math.max(0, pageContainer.scrollHeight - pageContainer.clientHeight);
        pageContainer.scrollTop = Math.max(0, Math.min(maxScroll, target));
        appliedNavigation.current = navigation;
      })
      .catch(() => { /* A superseding PDF load can cancel text extraction. */ });
    return () => { canceled = true; };
  }, [navigation, loaded, argumentsJson, width, height, pageWidth]);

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
      if (!(event.ctrlKey || event.metaKey) || !event.deltaY) return;
      event.preventDefault();
      event.stopPropagation();
      changeZoom(event.deltaY < 0 ? 10 : -10);
    };
    pages.addEventListener("wheel", wheel, { passive: false });
    return () => pages.removeEventListener("wheel", wheel);
  }, [effectiveZoom]);

  return (
    <Box
      onKeyDown={event => {
        const ctrl = event.ctrlKey || event.metaKey;
        const pages = pagesRef.current;
        if (!pages || event.altKey || event.target instanceof HTMLInputElement) return;
        if (ctrl && ["+", "=", "-", "0", "1", "2"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "0" || event.key === "1") { setZoom(100); setFit("custom"); }
          else if (event.key === "2") setFit("width");
          else changeZoom(event.key === "-" ? -25 : 25);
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
      <Box
        sx={{
          px: 2,
          py: 0.75,
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          minHeight: 44,
          flexShrink: 0,
          flexWrap: "wrap",
          bgcolor: "background.paper",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700, lineHeight: 1.4 }}>Preview</Typography>
          {desktop && busy && <CircularProgress size={13} />}
          <Typography role="status" sx={{ fontSize: 11, color: "text.secondary", lineHeight: 1.4, whiteSpace: "nowrap" }}>
            {!desktop
              ? "Available in the desktop app"
              : busy
                ? "Updating…"
                : error
                  ? "Preview unavailable"
                  : `${document?.numPages ?? 0} ${document?.numPages === 1 ? "page" : "pages"}`}
          </Typography>
        </Box>
        <Box sx={{ ml: "auto", display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label="Page sizing"
            value={fit === "custom" ? null : fit}
            onChange={(_, value: "page" | "width" | null) => { if (value) setFit(value); }}
            sx={{
              p: 0.25,
              gap: 0.25,
              bgcolor: theme => alpha(theme.palette.text.primary, 0.05),
              borderRadius: "var(--radius-sm)",
              "& .MuiToggleButtonGroup-grouped": {
                m: 0,
                px: 1.1,
                py: 0.5,
                minHeight: 26,
                border: "none",
                borderRadius: "var(--radius-xs) !important",
                fontSize: 11,
                fontWeight: 600,
                lineHeight: 1.3,
                color: "text.secondary",
                textTransform: "none",
                whiteSpace: "nowrap",
                "&.Mui-selected": {
                  color: "primary.main",
                  bgcolor: theme => alpha(theme.palette.primary.main, 0.12),
                  "&:hover": { bgcolor: theme => alpha(theme.palette.primary.main, 0.18) },
                },
              },
            }}
          >
            <ToggleButton value="page">Fit page</ToggleButton>
            <ToggleButton value="width">Fit width</ToggleButton>
          </ToggleButtonGroup>
          {onOpenExportOptions && (
            <Button
              variant="contained"
              size="small"
              startIcon={<DownloadIcon sx={{ fontSize: 15 }} />}
              onClick={onOpenExportOptions}
              sx={{ px: 1.5, minHeight: 30, textTransform: "none", fontSize: 12, fontWeight: 700, boxShadow: "none", whiteSpace: "nowrap" }}
            >
              Export PDF
            </Button>
          )}
        </Box>
      </Box>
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
        <Box sx={{ width: "100%" }}>
          <Box
            data-testid="pdf-pages"
            style={{ display: "grid", gridTemplateColumns: `repeat(1, ${pageWidth}px)`, gap: `${gap}px`, width: pageWidth, marginInline: pageWidth <= width ? "auto" : 0, opacity: busy ? 0.8 : 1 }}
          >
            {document &&
              Array.from({ length: document.numPages }, (_, index) => (
                <PdfPage
                  key={`${document.fingerprints[0]}-${index}`}
                  document={document}
                  pageNumber={index + 1}
                  width={pageWidth}
                  ratio={pageRatio}
                  fitPage={fit === "page"}
                  onDoubleClick={onNavigateToSource ? handlePdfDoubleClick : undefined}
                  onNavigateToSource={onNavigateToSource ? handleSourceLine : undefined}
                  sourceText={onNavigateToSource ? sourceText : undefined}
                  pageBreaks={loaded?.pageBreaks}
                  sourceRegions={pageNavigation[index].regions}
                  isProse={isProse}
                  hoveredSourceLine={hoveredSourceLine !== null && (
                    pageNavigation[index].nativeLines.has(hoveredSourceLine) ||
                    (hoveredSourceLine >= pageNavigation[index].first &&
                      hoveredSourceLine <= pageNavigation[index].next)
                  ) ? hoveredSourceLine : null}
                  onHoverSourceLine={setHoveredSourceLine}
                />
              ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

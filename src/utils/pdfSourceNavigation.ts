import type { PDFDocumentProxy } from "pdfjs-dist";

export interface PdfSourceNavigation {
  lineNumber: number;
}

interface PdfSourceLocation {
  pageNumber: number;
  fraction: number;
}

function normalizeText(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");
}

function cleanSourceText(text: string): string {
  return text
    .replace(/\[\[.*?\]\]/g, "")
    .replace(/\s+#[^#]+#\s*$/, "")
    .replace(/!?(\[([^\]]*)\])\([^)]*\)/g, "$2")
    .replace(/^\s*(title|credit|author[s]?|source|draft date|contact|copyright):\s*/i, "")
    .replace(/<[^>]*>/g, "");
}

function sourceTextForLine(text: string): string {
  return normalizeText(cleanSourceText(text));
}

function normalizeClickableText(text: string): string {
  return normalizeText(text) || text.normalize("NFKC").replace(/\s+/g, "");
}

export async function locatePdfSourceLine(
  document: PDFDocumentProxy,
  pageBreaks: readonly number[],
  rawText: string,
  lineNumber: number,
  sourceRegions?: readonly PdfSourceRegion[],
): Promise<PdfSourceLocation> {
  const lines = rawText.split("\n");
  const line = Math.max(1, Math.min(lines.length, lineNumber));
  const native = sourceRegions?.find(region => region.lineNumber === line);
  if (native) return { pageNumber: native.pageNumber, fraction: (native.top + native.bottom) / 2 };
  const starts = [1, ...pageBreaks];
  const pageNumber = Math.max(1, Math.min(document.numPages, starts.filter(start => start <= line).length));
  const start = starts[pageNumber - 1] ?? 1;
  const end = starts[pageNumber] ?? lines.length + 1;
  const fraction = Math.max(0.1, Math.min(0.9, 0.1 + 0.8 * (line - start) / Math.max(1, end - start)));
  const fallback = { pageNumber, fraction };

  const needle = sourceTextForLine(lines[line - 1] ?? "");
  if (!needle || !document.numPages) return fallback;

  // Use matching text coordinates from the actual PDF. Restrict matches to the
  // source page and adjacent pages, which also covers wrapped lines at a break.
  const candidates = [pageNumber];
  for (let before = pageNumber - 1; before >= 1 && (before === pageNumber - 1 || starts[before] === start); before--) {
    candidates.push(before);
  }
  if (pageNumber < document.numPages) candidates.push(pageNumber + 1);

  for (const candidate of candidates) {
    const page = await document.getPage(candidate);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent().catch(() => null);
    if (!content) continue;
    let searchable = "";
    const segments: { offset: number; fraction: number }[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const value = normalizeText(item.str);
      if (!value) continue;
      const [, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      segments.push({ offset: searchable.length, fraction: (y - item.height / 2) / viewport.height });
      searchable += value;
    }

    // A single source line can wrap across a sheet boundary. Its prefix
    // locates the first rendered part even when the whole line is split.
    const prefix = needle.length > 40 ? needle.slice(0, 40) : needle;
    const matches: number[] = [];
    for (let offset = searchable.indexOf(prefix); offset !== -1; offset = searchable.indexOf(prefix, offset + 1)) {
      for (let index = segments.length - 1; index >= 0; index--) {
        if (segments[index].offset <= offset) {
          matches.push(segments[index].fraction);
          break;
        }
      }
    }
    if (matches.length) {
      const closest = matches.reduce((best, value) =>
        Math.abs(value - fraction) < Math.abs(best - fraction) ? value : best);
      return { pageNumber: candidate, fraction: Math.max(0, Math.min(1, closest)) };
    }
  }
  return fallback;
}


interface PdfTextSegment {
  offset: number;
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface SourceTextMatch {
  start: number;
  end: number;
  lineNumber: number;
}

async function readClickablePdfText(document: PDFDocumentProxy, pageNumber: number) {
  const page = await document.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const segments: PdfTextSegment[] = [];
  let text = "";
  for (const item of content.items) {
    if (!("str" in item) || Math.abs(item.transform[1]) > 0.1) continue;
    const normalized = normalizeClickableText(item.str);
    if (!normalized) continue;
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const [endX] = viewport.convertToViewportPoint(item.transform[4] + item.width, item.transform[5]);
    const height = Math.max(1, item.height);
    segments.push({
      offset: text.length,
      text: normalized,
      left: Math.min(x, endX),
      right: Math.max(x, endX),
      top: y - height,
      bottom: y + height * 0.25,
    });
    text += normalized;
  }
  return { text, segments, width: viewport.width, height: viewport.height };
}

export function getPdfPageSourceRange(pageBreaks: readonly number[], pageNumber: number, lastLine = Infinity) {
  const first = pageNumber === 1 ? 1 : pageBreaks[pageNumber - 2] ?? 1;
  // Prose paragraphs can span multiple pages with the same starting source line.
  let next = lastLine;
  for (let index = pageNumber - 1; index < pageBreaks.length; index++) {
    if (pageBreaks[index] > first) {
      next = pageBreaks[index];
      break;
    }
  }
  return { first, next };
}

function sourceLinesOnPage(rawText: string, pageBreaks: readonly number[], pageNumber: number) {
  const lines = rawText.split("\n");
  const { first, next } = getPdfPageSourceRange(pageBreaks, pageNumber, lines.length + 1);
  const pageLines = lines.slice(Math.max(0, first - 1), Math.min(next, lines.length))
    .map((line, index) => ({ lineNumber: first + index, text: normalizeClickableText(cleanSourceText(line)) }))
    .filter(line => line.text.length > 0);
  return { pageLines, first, next };
}

function matchSourceLines(text: string, lines: { lineNumber: number; text: string }[]): SourceTextMatch[] {
  let offset = 0;
  const matches: SourceTextMatch[] = [];
  for (const line of lines) {
    const start = text.indexOf(line.text, offset);
    if (start === -1) continue;
    const end = start + line.text.length;
    matches.push({ start, end, lineNumber: line.lineNumber });
    offset = end;
  }
  return matches;
}

export interface PdfClickableLine {
  lineNumber: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type PdfHighlightElement = "sceneHeading" | "action" | "dialogue" | "lyrics" | "shot";

export interface PdfSourceRegion extends PdfClickableLine {
  pageNumber: number;
  highlightElement?: PdfHighlightElement;
  highlightCharacter?: string;
}

interface ClickablePageCache {
  rawText: string;
  breaksKey: string;
  pages: Map<number, Promise<PdfClickableLine[]>>;
}

const clickablePageCache = new WeakMap<PDFDocumentProxy, ClickablePageCache>();

export function getPdfClickableLines(
  document: PDFDocumentProxy,
  pageBreaks: readonly number[],
  rawText: string,
  pageNumber: number,
  sourceRegions?: readonly PdfSourceRegion[],
  isProse = false,
): Promise<PdfClickableLine[]> {
  const native = sourceRegions?.filter(region => region.pageNumber === pageNumber) ?? [];
  if (native.length && !isProse) return Promise.resolve(native);
  const breaksKey = pageBreaks.join(",");
  let cache = clickablePageCache.get(document);
  if (!cache || cache.rawText !== rawText || cache.breaksKey !== breaksKey) {
    cache = { rawText, breaksKey, pages: new Map() };
    clickablePageCache.set(document, cache);
  }
  let pending = cache.pages.get(pageNumber);
  if (!pending) {
    pending = buildClickableLines(document, pageBreaks, rawText, pageNumber).catch(error => {
      cache.pages.delete(pageNumber);
      throw error;
    });
    cache.pages.set(pageNumber, pending);
  }
  if (!native.length) return pending;
  // Prose paragraphs/headings have exact native rows; structured blocks
  // without native source offsets use the existing PDF text mapping.
  return pending.then(fallback => [
    ...native,
    ...fallback.filter(region => !native.some(exact =>
      region.left < exact.right && region.right > exact.left &&
      region.top < exact.bottom && region.bottom > exact.top)),
  ]).catch(() => native);
}

async function buildClickableLines(
  document: PDFDocumentProxy,
  pageBreaks: readonly number[],
  rawText: string,
  pageNumber: number,
): Promise<PdfClickableLine[]> {
  if (pageNumber < 1 || pageNumber > document.numPages) return [];
  const { text, segments, width, height } = await readClickablePdfText(document, pageNumber);
  if (!width || !height) return [];
  const { pageLines, first, next } = sourceLinesOnPage(rawText, pageBreaks, pageNumber);
  const matches = matchSourceLines(text, pageLines);
  const regions: PdfClickableLine[] = [];
  const add = (lineNumber: number, segment: PdfTextSegment, left: number, right: number) => {
    const region = { lineNumber, left, right, top: segment.top, bottom: segment.bottom };
    const adjacent = regions.find(item =>
      item.lineNumber === lineNumber && Math.abs(item.top - region.top) <= 3 &&
      !regions.some(other => other.lineNumber !== lineNumber &&
        Math.abs(other.top - region.top) <= 3 &&
        other.left < Math.max(item.right, region.right) &&
        other.right > Math.min(item.left, region.left)));
    if (adjacent) {
      adjacent.left = Math.min(adjacent.left, region.left);
      adjacent.right = Math.max(adjacent.right, region.right);
      adjacent.top = Math.min(adjacent.top, region.top);
      adjacent.bottom = Math.max(adjacent.bottom, region.bottom);
    } else {
      regions.push(region);
    }
  };

  for (const segment of segments) {
    const finish = segment.offset + segment.text.length;
    const direct = matches.filter(match => match.start < finish && match.end > segment.offset);
    if (direct.length === 1) {
      add(direct[0].lineNumber, segment, segment.left, segment.right);
      continue;
    }
    if (direct.length) {
      for (const match of direct) {
        const span = segment.right - segment.left;
        const left = segment.left + span * (Math.max(match.start, segment.offset) - segment.offset) / segment.text.length;
        const right = segment.left + span * (Math.min(match.end, finish) - segment.offset) / segment.text.length;
        add(match.lineNumber, segment, left, right);
      }
      continue;
    }
    const sameRow = segments.filter(item =>
      Math.abs(item.top - segment.top) <= 3 &&
      item.right >= segment.left - 12 && item.left <= segment.right + 12);
    const rowText = sameRow.map(item => item.text).join("");
    // A source line can wrap across sheets, so a visible fragment may be
    // shorter than its corresponding editor line.
    const partial = pageLines.filter(line =>
      (rowText.length >= 4 && line.text.includes(rowText)) ||
      (segment.text.length >= 4 && line.text.includes(segment.text)));
    if (partial.length) {
      const expected = first + (next - first) * (segment.top / height);
      const match = partial.reduce((best, line) =>
        Math.abs(line.lineNumber - expected) < Math.abs(best.lineNumber - expected) ? line : best);
      add(match.lineNumber, segment, segment.left, segment.right);
      continue;
    }
    // Scene-number and continuation text may share the row with a source line.
    const rowMatches = matches.filter(match => sameRow.some(item =>
      match.start < item.offset + item.text.length && match.end > item.offset));
    if (rowMatches.length) {
      const match = rowMatches.reduce((best, candidate) =>
        Math.abs(candidate.start - segment.offset) < Math.abs(best.start - segment.offset) ? candidate : best);
      add(match.lineNumber, segment, segment.left, segment.right);
    }
  }

  return regions.map(region => ({
    lineNumber: region.lineNumber,
    left: Math.max(0, (region.left - 2) / width),
    right: Math.min(1, (region.right + 2) / width),
    top: Math.max(0, (region.top - 1) / height),
    bottom: Math.min(1, (region.bottom + 1) / height),
  }));
}

/**
 * Translate a position on a physical PDF sheet back to a one-based source line.
 * Supplying x performs a text hit test; omitting x finds the closest source
 * text vertically, for restoring the reading position when leaving Preview.
 */
export async function locateSourceAtPdfPoint(
  document: PDFDocumentProxy,
  pageBreaks: readonly number[],
  rawText: string,
  pageNumber: number,
  yFraction: number,
  xFraction?: number,
  sourceRegions?: readonly PdfSourceRegion[],
  isProse = false,
): Promise<number | null> {
  const regions = await getPdfClickableLines(document, pageBreaks, rawText, pageNumber, sourceRegions, isProse);
  const y = Math.max(0, Math.min(1, yFraction));
  const distance = (region: PdfClickableLine) => {
    const vertical = Math.max(region.top - y, y - region.bottom, 0);
    const horizontal = xFraction === undefined ? 0 : Math.max(region.left - xFraction, xFraction - region.right, 0);
    return vertical * 3 + horizontal;
  };
  const candidates = xFraction === undefined ? regions : regions.filter(region =>
    y >= region.top && y <= region.bottom && xFraction >= region.left && xFraction <= region.right);
  const nearest = candidates.reduce<PdfClickableLine | null>((best, region) =>
    !best || distance(region) < distance(best) ? region : best, null);
  if (nearest) return nearest.lineNumber;
  if (xFraction !== undefined) return null;
  const { pageLines, first } = sourceLinesOnPage(rawText, pageBreaks, pageNumber);
  return pageLines.length ? pageLines[0].lineNumber : Math.max(1, Math.min(first, rawText.split("\n").length));
}

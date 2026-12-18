import { describe, expect, it, vi } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { getPdfClickableLines, locatePdfSourceLine, locateSourceAtPdfPoint } from "./pdfSourceNavigation";

function fakePdf(pages: { text: string; y: number; x?: number; width?: number }[][]): PDFDocumentProxy {
  return {
    numPages: pages.length,
    getPage: vi.fn(async (page: number) => ({
      getViewport: () => ({
        width: 600,
        height: 800,
        convertToViewportPoint: (x: number, y: number) => [x, 800 - y],
      }),
      getTextContent: async () => ({
        items: pages[page - 1].map(({ text, y, x = 80, width = 100 }) => ({
          str: text, transform: [1, 0, 0, 1, x, 800 - y], height: 12, width,
        })),
      }),
    })),
  } as unknown as PDFDocumentProxy;
}

describe("PDF source navigation", () => {
  it("uses actual rendered text position, including when a title page precedes the screenplay", async () => {
    const document = fakePdf([
      [{ text: "The title", y: 400 }],
      [{ text: "INT. KITCHEN - DAY", y: 100 }],
      [{ text: "EXT. STREET - NIGHT", y: 300 }, { text: "Specific action", y: 600 }],
    ]);
    const rawText = "Title: The title\n\nINT. KITCHEN - DAY\n\nEXT. STREET - NIGHT #2#\nSpecific action";
    const location = await locatePdfSourceLine(document, [3, 5], rawText, 5);
    expect(location).toEqual({ pageNumber: 3, fraction: (300 - 6) / 800 });
    expect(await locatePdfSourceLine(document, [3, 5], rawText, 6)).toEqual({
      pageNumber: 3, fraction: (600 - 6) / 800,
    });
  });

  it("locates markdown text across PDF text items and split pages", async () => {
    const document = fakePdf([
      [{ text: "First", y: 100 }],
      [{ text: "A bold", y: 520 }, { text: "link", y: 520 }],
      [{ text: "Continued paragraph", y: 450 }],
    ]);
    const raw = "# First\n\nA **bold** [link](https://example.test)\nContinued paragraph";
    expect(await locatePdfSourceLine(document, [3, 3], raw, 3)).toEqual({
      pageNumber: 2, fraction: (520 - 6) / 800,
    });
  });

  it("keeps an omitted source line on its corresponding physical PDF page", async () => {
    const document = fakePdf([[], [], []]);
    expect(await locatePdfSourceLine(document, [3, 5], "1\n2\n3\n[[note]]\n5", 4)).toEqual({
      pageNumber: 2, fraction: 0.5,
    });
  });
});


describe("clickable PDF lines", () => {
  it("distinguishes repeated lines by their rendered order and ignores sheet margins", async () => {
    const pdf = fakePdf([[
      { text: "INT. ROOM - DAY", y: 100 },
      { text: "ALICE", y: 150 },
      { text: "Yes.", y: 175 },
      { text: "BOB", y: 225 },
      { text: "Yes.", y: 250 },
    ]]);
    const raw = "INT. ROOM - DAY\n\nALICE\nYes.\n\nBOB\nYes.";
    const lines = await getPdfClickableLines(pdf, [], raw, 1);
    expect(lines.map(line => line.lineNumber)).toEqual([1, 3, 4, 6, 7]);
    expect(await locateSourceAtPdfPoint(pdf, [], raw, 1, 169 / 800, 100 / 600)).toBe(4);
    expect(await locateSourceAtPdfPoint(pdf, [], raw, 1, 244 / 800, 100 / 600)).toBe(7);
    expect(await locateSourceAtPdfPoint(pdf, [], raw, 1, 244 / 800, 500 / 600)).toBeNull();
    expect(await locateSourceAtPdfPoint(pdf, [], raw, 1, 246 / 800)).toBe(7);
  });

  it("maps wrapped source lines on another page and uses horizontal position for dual dialogue", async () => {
    const pdf = fakePdf([
      [{ text: "A long source line that", y: 700 }],
      [
        { text: "continues on this sheet", y: 100 },
        { text: "Left speech", x: 80, y: 180 },
        { text: "Right speech", x: 320, y: 180 },
      ],
    ]);
    const raw = "A long source line that continues on this sheet\nLeft speech\nRight speech";
    expect(await locateSourceAtPdfPoint(pdf, [1], raw, 2, 94 / 800, 100 / 600)).toBe(1);
    expect(await locateSourceAtPdfPoint(pdf, [1], raw, 2, 174 / 800, 100 / 600)).toBe(2);
    expect(await locateSourceAtPdfPoint(pdf, [1], raw, 2, 174 / 800, 350 / 600)).toBe(3);
  });
});


describe("native PDF source geometry", () => {
  it("uses complete Indic source rows directly without asking PDF.js to extract text", async () => {
    const pdf = fakePdf([[]]);
    const regions = [
      { pageNumber: 1, lineNumber: 3, left: 0.1, right: 0.8, top: 0.2, bottom: 0.25 },
      { pageNumber: 1, lineNumber: 3, left: 0.1, right: 0.65, top: 0.24, bottom: 0.29 },
      { pageNumber: 1, lineNumber: 4, left: 0.1, right: 0.9, top: 0.4, bottom: 0.45 },
    ];
    const raw = "INT. ROOM - DAY\n\nஒரு தபால்காரர் கடிதங்களை அடுக்கிக்கொண்டிருக்கிறார்.\nలేఖలను అందించి అతను బయలుదేరుతాడు.";
    expect(await getPdfClickableLines(pdf, [], raw, 1, regions)).toEqual(regions);
    expect(await locateSourceAtPdfPoint(pdf, [], raw, 1, 0.22, 0.43, regions)).toBe(3);
    expect(await locateSourceAtPdfPoint(pdf, [], raw, 1, 0.43, 0.72, regions)).toBe(4);
    expect(await locatePdfSourceLine(pdf, [], raw, 3, regions)).toEqual({ pageNumber: 1, fraction: 0.225 });
    expect(pdf.getPage).not.toHaveBeenCalled();
  });
});

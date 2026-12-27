# Export Commands

Native PDF, Fountain, Final Draft, Fade In, and Markdown exports add the format's extension when the picker returns a filename without one. If the resulting filename already exists, the app asks before replacing it.

A Linux document portal can grant a file without granting permission to write sibling files. Single-file exports write directly to a portal-granted destination. Other destinations use atomic replacement. If extension normalization would change a portal-granted filename, the native picker requests access to the corrected destination. Breakdown reports suggest `scriptname_breakdownname.csv` and add the CSV extension when needed.

Both screenplay PDF commands accept optional `pdfRevisions`. Send `ranges`, `removals` and `anchors` using UTF-16 offsets into the same LF-normalized `fountainText` as the request. Include `selected` generation IDs, `include`, `highlight` (none, text, background), `removal` (strike, keep, omit), a nullable `header` generation and optional `dates` keyed by ID. Preview uses the same payload plus navigation flags. Current clients send an empty `revisedLines` array.

## `export_pdf`

Full PDF export pipeline with native save dialog. Parses Fountain text, renders pages via krilla, and saves.

```typescript
invoke<string | null>("export_pdf", {
    fountainText: string,
    paperSize: "Letter" | "A4",
    fontFamily: string,
    elementFormats: ElementFormats,
    mirrorSceneNumbers: "Off" | "LeftSide" | "Mirror",
    exportSections: boolean,
    exportSynopses: boolean,
    exportTitlePage: boolean,
    exportSceneColors: boolean,
    scenePageBreaks: boolean,
    revisedLines: boolean[],
    pdfRevisions?: RevisionPrintSettings & Marks & { dates?: Record<string, string> } | null,
    watermarkHeader: string,
    watermarkFooter: string,
    watermarkCenter: string,
    watermarkCenterImage: string | null,
    watermarkOpacity: number,
    watermarkHeaderOpacity: number,
    watermarkFooterOpacity: number,
    watermarkCenterOpacity: number,
    watermarkFontSize: number,
    watermarkColor: string,
    scriptFonts: Record<string, string>,
});
```

**Returns:** Saved file path or `null` if cancelled.

**Parameters (18 total):**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `fountainText` | `string` | — | Raw Fountain screenplay text |
| `paperSize` | `"Letter" \| "A4"` | `"Letter"` | Page size |
| `fontFamily` | `string` | `"courier-prime"` | Base font family |
| `elementFormats` | `ElementFormats` | See below | Per-element bold/italic/underline |
| `mirrorSceneNumbers` | `"Off" \| "LeftSide" \| "Mirror"` | `"Off"` | Scene number positioning |
| `exportSections` | `boolean` | `true` | Include section headers |
| `exportSynopses` | `boolean` | `true` | Include synopsis lines |
| `exportTitlePage` | `boolean` | `true` | Include title page |
| `exportSceneColors` | `boolean` | `true` | Include scene colors |
| `scenePageBreaks` | `boolean` | `false` | Start each scene heading on a new page |
| `revisedLines` | `boolean[]` | `[]` | Line numbers to mark as revised |
| `watermarkHeader` | `string` | `""` | Header watermark text |
| `watermarkFooter` | `string` | `""` | Footer watermark text |
| `watermarkCenter` | `string` | `""` | Center watermark text |
| `watermarkCenterImage` | `string \| null` | `null` | Center watermark image path |
| `watermarkOpacity` | `number` | `0.08` | Center watermark opacity (0-1) |
| `watermarkHeaderOpacity` | `number` | `0.08` | Header opacity |
| `watermarkFooterOpacity` | `number` | `0.08` | Footer opacity |
| `watermarkCenterOpacity` | `number` | `0.08` | Center image opacity |
| `watermarkFontSize` | `number` | `48` | Watermark font size (pt) |
| `watermarkColor` | `string` | `"#000000"` | Watermark color |
| `scriptFonts` | `Record<string, string>` | `{}` | Per-script font overrides |

**ElementFormats structure (snake_case keys):**
```typescript
interface ElementFormats {
    scene_heading: ElementFormat;
    action: ElementFormat;
    character: ElementFormat;
    parenthetical: ElementFormat;
    dialogue: ElementFormat;
    lyrics: ElementFormat;
    transition: ElementFormat;
    shot: ElementFormat;
    centered_text: ElementFormat;
}
interface ElementFormat { bold: boolean; italic: boolean; underline: boolean; }
```

**Default formats:** Scene headings and shots are bold by default; all others plain.

---

## `generate_pdf_bytes`

Generates PDF bytes in memory without a save dialog. Both screenplay and prose commands are async Tauri commands; PDF shaping and rendering run on the blocking worker pool so the desktop event loop remains available. The screenplay and prose preview commands return a byte array by default. Passing optional `includePageBreaks: true` returns `{ bytes, pageBreaks, sourceRegions }` from the same rendering pass. Page breaks and region line/page numbers are one-based. Region rectangles use normalized page coordinates, derived from the rendered shaping/layout geometry, for source navigation and highlighting. Screenplay rows additionally carry optional `highlightElement` values `sceneHeading`, `action`, `dialogue` or `lyrics`. Scene numbers, other screenplay elements and prose rows omit the category; preview color selection is handled by the frontend.

```typescript
invoke<number[] | null>("generate_pdf_bytes", {
    fountainText: string,
    paperSize: "Letter" | "A4",
    fontFamily: string,
    elementFormats: ElementFormats,
    mirrorSceneNumbers: "Off" | "LeftSide" | "Mirror",
    exportSections: boolean,
    exportSynopses: boolean,
    exportTitlePage: boolean,
    exportSceneColors: boolean,
    scenePageBreaks: boolean,
    revisedLines: boolean[],
    pdfRevisions?: RevisionPrintSettings & Marks & { dates?: Record<string, string> } | null,
    watermarkHeader: string,
    watermarkFooter: string,
    watermarkCenter: string,
    watermarkCenterImage: string | null,
    watermarkOpacity: number,
    watermarkHeaderOpacity: number,
    watermarkFooterOpacity: number,
    watermarkCenterOpacity: number,
    watermarkFontSize: number,
    watermarkColor: string,
    scriptFonts: Record<string, string>,
});
```

**Returns:** PDF bytes as `number[]`, or `null` on failure.

---

## `get_page_breaks`

Dry-run page break calculation — renders the PDF mentally and returns line numbers where page breaks occur.

```typescript
invoke<number[] | null>("get_page_breaks", {
    // Same 18 parameters as export_pdf
});
```

**Returns:** Array of 0-indexed line numbers where page breaks fall, or `null` on failure.

---

## `save_pdf_dialog`

Opens a native save dialog for PDF and writes pre-generated bytes.

```typescript
invoke<string | null>("save_pdf_dialog", { bytes: number[] });
```

**Parameters:**
- `bytes: number[]` — PDF bytes to write

**Returns:** Saved file path or `null` if cancelled.

---

## `select_watermark_image`

File picker for watermark images.

```typescript
invoke<string | null>("select_watermark_image");
```

**Filters:** PNG, JPG, JPEG, BMP images.

**Returns:** Selected image path or `null`.

---

## `export_fountain`

Save dialog for `.fountain` export.

```typescript
invoke<string | null>("export_fountain", { content: string });
```

---

## `export_fdx`

Full Final Draft XML export with save dialog.

```typescript
invoke<string | null>("export_fdx", { fountainText: string });
```

Parses Fountain text, generates FDX XML, opens save dialog for `.fdx` file.

---

## `export_fadein`

Full FadeIn `.fadein` export with save dialog.

```typescript
invoke<string | null>("export_fadein", { fountainText: string });
```

Parses Fountain text, generates Open Screenplay Format XML, wraps in ZIP archive.

---

## `generate_fadein_bytes`

Returns FadeIn ZIP bytes directly (no dialog).

```typescript
invoke<number[]>("generate_fadein_bytes", { fountainText: string });
```

---

## `generate_fdx_string`

Returns FDX XML string directly (no dialog).

```typescript
invoke<string>("generate_fdx_string", { fountainText: string });
```

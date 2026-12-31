# PDF Export Engine

The PDF engine is the most complex part of ActOne, written in Rust using **krilla 0.7** for PDF generation and **cosmic-text 0.12** for text shaping and layout.

## Live export preview

Preview is integrated into the editor. The Eye button and the **Preview** palette command enter Preview with a dedicated Preview Options pane. The **Export PDF** palette command and Ctrl+P open Preview with its export settings pane visible. PDF.js renders bytes from the existing `generate_pdf_bytes` / `generate_prose_pdf_bytes` commands, using the same arguments as the final export. Settings changes refresh automatically after a 80 ms debounce. PDF.js uses one worker for the export session, warmed in parallel with native generation. A session cache retains up to three recent PDF byte buffers (16 MiB total); image watermarks bypass it so edits to the source image are reflected. The Rust exporters share a cached font catalog with independent shaping state; newly installed system fonts become available after restarting the app. Native requests are serialized and superseded results are ignored. Page view mounts all sheets in a continuous, single-column scrolling layout and fits each sheet by default. Grid view mounts numbered thumbnails with responsive columns and lazy canvas rendering. The Overview section selects target thumbnail widths of 110, 190 or 320 pixels and calculates the number of columns from available width. Page view exposes Fit Width and Fit Page in the same section. Preview highlight selections are local to the viewer. Native screenplay source regions include an optional `highlightElement` category for scene headings, action, dialogue (including characters, parentheticals and dual dialogue) or lyrics. `PdfExportPreview` composites the selected pastel colors on the rendered row boundaries in both Page and Grid views without regenerating the PDF. Each category uses a single multiply-blended layer per page. Selecting a thumbnail switches to Page view and scrolls to that sheet in the continuous document. Page Up/Down and Space scroll by the viewport, Left/Right move to adjacent pages, and Home/End scroll to the document ends. Fit Page supersamples text at a 2–3× backing scale, bounded by a four-million-pixel and 4096-pixel dimension limit per canvas. Pages outside the render window release their pixel buffers. Preview zoom ranges from 10% to 200%, with 25% keyboard steps and 10% Ctrl+Scroll steps. Fit width resets to 100%. Zoom redraws existing pages without calling the native generator and enables horizontal scrolling when needed. Preview generation does not open a save dialog or write a file.

The Preview (Eye) button above Quick Settings toggles `EditorPdfPreview` inside the main workspace for screenplay and prose documents. `PreviewContent` owns the export settings, arguments and save action, and `PdfExportPreview` renders the generated pages. The settings render into the workspace’s resizable `RightPane` through a React portal. `PdfPaneSections` provides the shared section cards, accordion summaries, control row styling, and pane spacing for `PreviewOverview` and the export settings. The Export PDF command switches the right pane to export settings. Closing export settings restores the Preview Options pane, which stays open throughout Preview. Export PDF saves with the same arguments used to render the displayed pages. Closing the export completion dialog leaves Preview open. The editor stays mounted underneath Preview to preserve editing state. Preview captures the current caret source line on entry. The editor context forwards Outline navigation requests to the mounted Preview without focusing the hidden editor. The native preview requests include page breaks and normalized source-region rectangles emitted by the same rendering pass. Screenplay body rows and prose paragraph/heading rows use their actual shaped layout widths and source lines, including Indic scripts and wrapped dialogue. PDF.js text geometry remains the fallback for title pages and structured prose blocks without native source offsets. Hovering a source line composites all its wrapped row rectangles into one translucent layer per visible page, so overlapping rows do not darken, and double-clicking returns to the corresponding source line. Closing Preview through the Eye button maps the center of the visible PDF viewport to the nearest source line before restoring editor focus.

The preview loads the PDF.js legacy renderer and matching legacy worker to provide compatibility polyfills for WebKitGTK. Native Linux testing is still required for the supported runtime versions.

## Pipeline

```
Fountain Text
  │
  ▼
Rust Fountain Parser (src-tauri/src/pdf/parser/)
  │
  ▼
Screenplay AST (src-tauri/src/pdf/screenplay.rs)
  │
  ▼
PdfExporter (src-tauri/src/pdf/export/pdf.rs)
  ├─ build_font_system() → FontSystem with bundled fonts + system fonts
  ├─ generate_pdf() → page-by-page rendering
  │   ├─ Orphan/widow protection
  │   ├─ Sentence-boundary splitting
  │   ├─ Dialogue (MORE)/(CONT'D) continuation
  │   ├─ Dual dialogue column layout
  │   ├─ Scene numbers (left/mirror/off)
  │   ├─ Scene colors
  │   ├─ Watermarks (header/footer/center text or image)
  │   └─ PDF outline (bookmarks from scene headings)
  │
  ▼
krilla Document → bytes
```

## Page Layout (`layout.rs`)

### Paper Sizes

| Size | Width (pt) | Height (pt) |
|------|-----------|-------------|
| US Letter | 612.0 | 792.0 |
| A4 | 595.0 | 842.0 |

### Margins (industry standard)

| Margin | Value |
|--------|-------|
| Top | 72pt (1") |
| Bottom | 72pt (1") |
| Left | 108pt (1.5") |
| Right | `page_width - 540pt` (variable to keep content width at 432pt / 6") |

### Element Indentation

| Element | Left Margin | Width |
|---------|------------|-------|
| Scene Heading / Action | 108pt (1.5") | 432pt (6") |
| Dialogue Character | 266.4pt (3.7") | 144pt (2") |
| Dialogue Parenthetical | 223.2pt (3.1") | ~172.8pt (2.4") |
| Dialogue Text | 180pt (2.5") | 252pt (3.5") |
| Dual Dialogue (left) | 144pt (2") | 288pt (4") |
| Dual Dialogue (right) | `page_width/2 + 36pt` | to right margin |

## Text Shaping (`elements.rs`)

### Font Architecture

Three tiers of fonts:
1. **Bundled screenplay, prose, and fallback fonts** compiled into the binary via `include_bytes!`
2. **System fonts** loaded via cosmic-text's fontdb
3. **User-specified script font overrides** (`script_fonts: HashMap<String, String>`)

### Embedded Fonts

| Family | Styles | Coverage |
|--------|--------|----------|
| Courier Prime | Regular, Bold, Italic, BoldItalic | Screenplay standard |
| Courier Prime Sans | Regular, Bold, Italic, BoldItalic | Screenplay standard (sans) |
| Mukta Malar (×2) | Regular, Bold | Tamil |
| Mukta (×2) | Regular, Bold | Hindi / Devanagari |
| Hind Guntur (×2) | Regular, Bold | Telugu |
| Baloo Chettan 2 (×2) | Regular, Bold | Malayalam |
| Baloo Tamma 2 (×2) | Regular, Bold | Kannada |
| Hind Siliguri (×2) | Regular, Bold | Bengali |
| Hind Vadodara (×2) | Regular, Bold | Gujarati |
| Baloo Paaji 2 (×2) | Regular, Bold | Gurmukhi / Punjabi |
| Baloo Bhaina 2 (×2) | Regular, Bold | Oriya |
| Noto Sans Symbols 2 | Regular | Fallback symbols |
| Noto Sans JP | Regular | Japanese fallback, including kana and common kanji |

### Script Detection

The engine detects text scripts by Unicode range and assigns appropriate fonts:
- **English/Latin**: Courier Prime or Courier Prime Sans
- **Indic scripts**: Auto-detected (Tamil, Devanagari, Telugu, etc.) and mapped to bundled fonts
- **Neutral characters** (spaces, punctuation): Inherit the preferred family from surrounding text. Shaping can select a different face when a glyph is missing.

Resolve per-script preferences before shaping. In `export/elements.rs`, `PdfFontCache` embeds the exact font bytes and collection index for each cosmic-text face ID. Glyph IDs are local to that face. Never replace a shaped run’s font based on the paragraph language, even for a single punctuation mark. The cache belongs to one export and is shared by its pages.

The Japanese fallback is a static weight-400 instance of [Noto Sans JP](https://github.com/google/fonts/tree/main/ofl/notosansjp), generated with FontTools using `fonttools varLib.instancer 'NotoSansJP[wght].ttf' wght=400 --update-name-table -o NotoSansJP-Regular.ttf`. Keep the license in `public/fonts/NotoSansJP-OFL.txt`. Run the Rust tests filtered by `mixed_script` to check bundled coverage and revision-marked PDFs.

### RichString Processing

Text is parsed into `RichString` — a sequence of `Element { text, attributes }` where attributes include:
- **BOLD**
- **ITALIC**
- **UNDERLINE**
- **SANS** (switches to Courier Prime Sans)

Bold/italic/underline is parsed from Fountain markup (`*italic*`, `**bold**`, `_underline_`) following CommonMark delimiter rules.

## Pagination Algorithm

### Orphan/Widow Protection

`PdfExporter::generate_pdf` is shared by exported bytes, export preview and native page-break calculation. The editor now requests this engine through `useDocumentPagination` after parsing, using the current document identity and editor layout settings. The TypeScript source-line paginator remains a fallback while native layout is pending or unavailable. Export-only settings can differ from the editor preset.

- `required_group_height` measures a chain of scene headings, shots and enabled sections plus the next block's smallest legal fragment. It includes the 12 pt inter-element gaps, skips disabled outline elements, and uses the same uppercase text, element styles, fonts and actual dialogue column widths as drawing.
- Action, lyrics, centered text and exported synopses keep three-line-or-shorter paragraphs intact. Longer paragraphs split with at least two rendered lines on each side. A complete one-line paragraph is valid. Sentence-ending lines are preferred when choosing a split.
- Dialogue is planned across the entire speech, including multiple source lines and parentheticals. A split requires two spoken rendered lines on both sides; parentheticals do not count toward this minimum and cannot be the final line of a fragment. Short complete speeches stay with their cue and opening parentheticals.
- Closing transitions reserve their full height plus the inter-element gap in the preceding block's drawable area, including multi-page action and dialogue. This prevents the final fragment from pushing the transition alone to the next page. The reservation can leave additional whitespace on intermediate pages.
- `===` and the scene-per-page setting explicitly override normal grouping. A trailing heading with no following content has nothing to attach to.
- Pagination must advance its element iterator or continuation cursor on each page. Physically impossible unsplittable content returns an `InvalidData` error instead of looping over empty pages.

### Dialogue Continuation

`DialogueLayout` measures the cue, all remaining shaped lines and `(MORE)` before drawing anything. A split reserves the entire marker inside the body margins. The next page repeats the uppercase cue with `(CONT'D)` while retaining existing extensions, such as `(V.O.)`. Source element/line cursors resume exactly once; a cue deferred without any printed speech does not change automatic character-continuation state.

Legal rendered sentence endings include `.`, `?`, `!`, Indic danda and common CJK equivalents, optionally followed by closing quotes or brackets. If no legal sentence-ending fragment fits, a speech retries on a fresh page. Oversized sentences (including the space consumed by a required heading) can fall back to a rendered line boundary while preserving the two-line minimum. This is a layout heuristic, not linguistic sentence parsing.

### Dual Dialogue

Measure both speakers at their actual left/right column widths. A pair that fits a fresh page stays intact; longer pairs use each column's protected dialogue plan. Capture which columns were continuing before drawing either one, evaluate both writers even when the other overflows, and resume only unfinished columns. Advance Y to the larger end position. A finished speaker must not restart on a later page.

The shaper converts cosmic-text's per-hard-line glyph ranges into global RichString byte ranges before selecting PDF text or styling. Hard newlines must not repeat the first source line or apply the wrong rich-text spans. Direct UTF-8 and mixed-style regression tests cover this mapping.

### Pagination regression checks

- `cargo test --manifest-path src-tauri/Cargo.toml --locked`: includes the reproduced Letter/A4 orphan-heading case, oversized-element termination, sentence/parenthetical rules, and exhaustive fragment invariants over variable line heights and available space.
- `npm run test:pdf-layout`: builds real PDFs and inspects PDF.js text coordinates. Targeted cases and a Letter/A4 × Courier Prime/Courier Prime Sans × eight page-boundary offsets matrix assert heading attachment, two-line splits, parenthetical attachment, continuation markers within margins, transitions below preceding content, independent dual-column continuation, and exact text preservation without omissions or duplication. The test runs in backend CI and in the Linux/Windows desktop CI jobs.
- `cargo run --manifest-path src-tauri/Cargo.toml --locked --example bee_export -- INPUT.fountain OUTPUT.pdf`: reproducible Letter/Courier Prime screenplay export with title page for manual review.

## Other Export Formats

### Final Draft (`.fdx`)

`src-tauri/src/pdf/fdx.rs` (396 lines) — Exports to Final Draft XML format:
- Maps all Element types to FDX paragraph types
- Handles scene colors, dual dialogue, centered text
- Generates title page with proper positioning
- 15 unit tests

### FadeIn (`.fadein`)

`src-tauri/src/pdf/fadein.rs` (708 lines) — Exports to FadeIn's Open Screenplay Format v50:
- Full style definitions (7 built-in styles)
- Character/location/transition lists
- Revision colors
- Packaged as ZIP via `fadein_pack.rs`
- 17 unit tests

## Screenplay revision printing

`PreviewContent` builds one immutable job through `screenplayPdfArguments`. The serialized job includes script text, spans, anchors, dates and print settings. Switching scripts remounts the preview. The script stores `pdfGenerations` and `pdfOptions` independently of screen visibility. An absent generation filter includes future passes too.

`pdf/revisions.rs` validates UTF-16 marks and applies explicit omissions to a temporary source before parsing. Line origins map navigation back to the document. The renderer projects physical rows onto plain rich text and uses the original shaped cluster offsets for decorations. Each page collects the highest generation per baseline across dialogue columns. The header uses a separate baseline at 19 pt, above the watermark and page number. The title page is rendered separately. Use `ACTONE_REVISION_SAMPLES` with the native test `individual_revision_pdfs_match_preview_and_clean_layout` to retain the Letter and A4 fixtures. Run `node tests/pdf-layout/revisions.mjs <fixture-directory>` to assert margin clearance, header spacing, pass selection and page counts.

## Watermarks

Configurable watermarks with:
- **Header text** — centered at top, configurable opacity
- **Footer text** — centered at bottom, configurable opacity
- **Center image or text** — scaled to max 300×300 or rotated 45 degrees, configurable opacity

Scene headings are recognized even when action follows immediately without a blank line. Trailing scene numbers (`#1#`, `#1A#`) and scene color tags are extracted as metadata in either order; the syntax is not printed in the heading.

Export startup uses the shared WindowLoading component, displaying the transparent ActOne SVG mark with a breathing pulse while the window receives its document. The mark follows the theme text color and disables its animation for reduced-motion preferences. No loading text is displayed.

## Desktop project paths and Flatpak access

Existing project paths retain their exact extension case; POSIX paths are compared case-sensitively, while drive-letter and backslash UNC paths use Windows comparisons. Only suggested new filenames are normalized.

In Flatpak, opening a project or choosing Save As calls `prepare_project_path` before any bundle upgrade or write. It checks sibling-file creation; if blocked, a portal directory picker requests access. Existing projects must match the selected file's device and inode. New destinations cannot overwrite an existing file in a different granted folder. Cancellation stops the operation. The granted path is retained for subsequent saves and sibling snapshots. No blanket filesystem permissions are added. Test this flow on native Linux outside Documents, including cancellation, a wrong folder, save, reopen and snapshots; Windows unit tests cannot verify portal grants.

## Prose export styles

The prose parser maps a top-level Markdown paragraph consisting of three or more equals signs to `Block::PageBreak`. The pagination loop consumes consecutive markers and records the next block's source line. Leading and trailing markers produce no extra pages. Setext headings and code blocks retain their Markdown meaning. Markdown export preserves the literal marker.

`src/constants/proseExportStyles.ts` defines the five prose export choices; `src-tauri/src/pdf/prose/styles.rs` owns their rendering metrics. Keep IDs synchronized. Classic (Literata) is the UI/exporter default; Manuscript uses Courier Prime, Treatment uses Source Serif 4, Modern uses Inter, and Literary uses EB Garamond. Styles set the body size, side margins, line leading, heading sizes, and main-heading alignment. Measurement and rendering share those metrics, including residual blocks that cross pages.

`export_prose_pdf` and `generate_prose_pdf_bytes` accept optional `proseStyle` and use the same exporter. A selected preset supplies its own font rather than inheriting the screenplay editor font. Invalid IDs fall back to Classic metrics. Paper size, script fallbacks, and watermarks remain independent.

`get_prose_page_breaks` runs the Classic exporter on a blocking worker and returns one-based source block lines for pages after the first. StatusBar requests this after a debounce; document/text/paper changes invalidate earlier results. Counts match the generated Classic PDF, including wrapping and Markdown blocks, rather than estimating pages from source lines. Page navigation is at block granularity: a paragraph, table, or list spanning multiple pages repeats its source line. Footnotes are appended as endnotes and map to the end of the document. While calculation is pending the prose total shows an ellipsis.

Static regular/bold/italic/bold-italic fonts reside in `public/fonts/prose/`, with each upstream OFL license. `shared.rs` embeds them into the native font catalog; `fonts.css` registers browser faces. `scripts/bundle-prose-fonts.py` regenerates static instances from Google Fonts using fonttools, fixing optical size to 12 where available. Courier Prime continues using the existing bundle. The PDF subsets embed actual shaped faces so preview and recipients do not need local fonts installed.

Validation: `cargo test --manifest-path src-tauri/Cargo.toml --locked --test prose_styles` checks embedded family names, actual page counts, layout differences, and byte parity between regular export and pagination generation. Set `ACTONE_PROSE_STYLE_SAMPLES` to an output directory to retain sample PDFs for visual inspection.

### Prose images

Standalone Markdown image paragraphs containing imported `data:image/png;base64,...`, `data:image/jpeg;base64,...`, or `data:image/webp;base64,...` references become image blocks. The editor's image import/bundle codecs restore these data URLs before export; PDF rendering does not fetch URLs or read arbitrary image paths. Mixed inline image references retain alt text. Image decode errors fail the export rather than silently omitting a picture.

Images preserve aspect ratio and use `min(content_width / pixel_width, printable_height / pixel_height, 0.75)` as their point scale (96 px/in, no upscaling). They are centered, fit within each preset's side margins, and move intact to the next page when necessary. JPEG orientation is applied before sizing. The decoder bounds encoded input length, dimensions, and allocation. The same measurement and rendering path handles preview, saved PDF, and Classic pagination. Table header shading and cell padding also vary by preset. Modern uses Inter with 32 pt bold H1; all presets have individual heading sizes.

### Style spacing

Preset metrics independently control paragraph gaps, object gaps, and heading space before/after. Heading margins collapse against the previous block's trailing gap. Source blank-line counts are ignored. Manuscript follows the traditional 12 pt Courier double-spaced model with zero added paragraph gaps and half-inch first-line indents on continuing narrative paragraphs; tables use compact leading. Literary uses smaller first-line indents with no added paragraph gap. Classic, Treatment, and Modern use balanced spaced paragraphs. Image/table/code containers retain clear separation. Text coordinates represent line-box tops, including table cells and markers. `extra_source_blank_lines_do_not_change_pdf_spacing` compares exported bytes for different source whitespace counts across all five presets.

Formatting references: William Shunn's manuscript guide (https://www.shunn.net/format/pdf/ManuscriptFormat_Classic_WilliamShunn.pdf), Scrivener compile formats (https://www.literatureandlatte.com/blog/how-to-customize-compile-formats-in-scrivener-for-ipad-and-iphone), and Reedsy's manuscript guide (https://reedsy.com/studio/resources/book-manuscript-format/). Image/table spacing is an ActOne design choice; manuscript guidance primarily concerns narrative text.

### Compact Markdown lists

The prose AST parser handles compact (tight) list items as complete inline runs because CommonMark omits paragraph events for them. Inline style endings must not close a list item. Nested blocks and item endings remain owned by the block parser, preserving descriptions after bold labels, nested lists, and following sections. Regression coverage lives in `pdf::prose::ast::tests` and `test_nested_list_export_does_not_halt`.

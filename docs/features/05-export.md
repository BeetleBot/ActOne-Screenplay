# Export

You can type a name without its extension when saving a project or exporting a document. For example, entering `test` when saving a project creates `test.actone`. Entering `test` when exporting a PDF creates `test.pdf`. If the resulting file already exists, ActOne asks before replacing it.

Open Preview with the Eye button or the Preview command in the command palette. Preview opens in a continuous, vertically scrollable Page view with a Preview Options pane on the right. Use the Grid icon to browse numbered page thumbnails. Click a thumbnail to jump to that page in Page view. Scroll freely through the surrounding pages, or use Page Up and Page Down. In Overview, choose Small, Medium or Large to resize Grid thumbnails, or Fit Width and Fit Page in Page view. Choose from twenty pastel colors to highlight scene headers, action, all dialogue or lyrics throughout your screenplay in both views. Choose More to display the additional ten colors, or use Custom color to select your own. Use Remove Highlighting to clear a color. The highlights are for Preview only and do not appear in the saved PDF. Ctrl+P or the Export PDF command opens Preview with the right pane already visible. The pane contains the PDF options and the Export PDF button. Opening Preview or Export closes any open left sidebar to give the document more space. You can reopen the sidebar from the Activity Bar during Preview. Use Ctrl+Shift+P to export to another document format.

## PDF Export

### Revision printing

Preview shows **Revisions** for the active screenplay when it contains additions, suggested removals or deletion anchors. The pane reads the screenplay’s saved PDF choices independently of editor visibility. Pass filters apply to current wording. **Latest Only** selects the highest pass in use. The highest selected mark on each printed row supplies its margin symbol, while individual words can use text or background color. A dated header uses the chosen pass’s production date on body pages.

**Show strikethrough** prints suggested cuts in black. **Keep text** leaves them plain and is the default when marks are disabled. **Omit suggested text** removes selected cuts for marked jobs or every suggested cut for clean jobs before pagination. This changes only the PDF job. Fountain, FDX and Fade In follow their existing text-only export paths.


Professional-grade screenplay PDF generation using ActOne's custom krilla + cosmic-text engine.

### Configuration Options

**Page:**
- Paper size: US Letter or A4
- Font family: Courier Prime, Courier Prime Sans, or system fonts
- Mixed-language paragraphs use per-script fonts. Bundled fonts cover nine Indic scripts and common Japanese characters. Other characters may require installed fonts.
- Per-element formatting (bold/italic/underline for each element type)
- Mirror scene numbers: Off, Left side only, Mirror (both sides)
- Include/exclude: sections, synopses, title page, scene colors
- Start each scene on a new page: forces a page break before every scene heading

**Watermarks:**
- Header text (centered, top)
- Footer text (centered, bottom)
- Center text or image (rotated 45 degrees or scaled)
- Configurable opacity for each watermark layer
- Font size and color for text watermarks
- Image watermark selector (PNG/JPG/BMP)

**Page Numbering:**
- Right-aligned page numbers with leading dot
- Title page is isolated (no number)

### Industry-Standard Layout

- 1.5" left margin, 1" top/bottom, 1" right (Letter)
- 60-character line width (6")
- Proper dialogue indentation
- Dual dialogue side-by-side columns
- Scene number placement
- Scene headings, shots and included sections stay with following content, including required element spacing.
- Character cues and parentheticals remain attached to spoken dialogue; action/dialogue splits leave at least two rendered text lines on both pages.
- Dialogue continuation reserves (MORE) inside the page margins and repeats the cue with (CONT'D), retaining existing extensions.
- Sentence-ending rendered lines are preferred; oversized speeches have a line-boundary fallback to ensure progress.
- Dual dialogue that fits a fresh page moves intact; oversized pairs continue independently in their actual columns without repeating a completed column.
- Closing transitions stay with the preceding content, including the final fragment of a multi-page block.
- Explicit Fountain page breaks and scene-per-page export remain authoritative. Impossible oversized elements return an export error rather than hanging.

## Final Draft Export (.fdx)

Exports to Final Draft XML format, the industry-standard screenplay exchange format.

Features:
- All element types preserved
- Scene colors
- Dual dialogue
- Centered text
- Title page with proper positioning
- Empty lines for positioning

## FadeIn Export (.fadein)

Exports to the Open Screenplay Format v50, usable by FadeIn and other professional screenwriting software.

Features:
- Full style definitions (7 built-in styles)
- Character, location, and transition lists
- Revision colors
- UUID-based document identification
- Packaged as ZIP archive

## Fountain Export (.fountain)

Saves the raw Fountain text as a standalone `.fountain` file (extracting from `.actone` bundle if applicable).

During export, ActOne automatically normalizes:
- **Scene Headings** (standard `INT/EXT` and forced `.SLUGLINE`) to UPPERCASE.
- **Character Names** (forced `@NAME`, dual dialogue `NAME ^`, and standard character cues) to UPPERCASE, including extensions like `(V.O.)` and `(CONT'D)`.
- **Shots** (`!!SHOT`) to UPPERCASE.
- **Transitions** (forced `>TRANSITION`, transitions ending in `TO:`, and standard transition phrases) to UPPERCASE.

ActOne-specific tags (`[[marker …]]`, `[[color …]]`, `[[storyline …]]`) are stripped while dialogue, action, parentheticals, centered text, and lyrics retain their casing and formatting.

## Remember Last Export Directory

The app remembers the last directory you exported to. When you export again (PDF, Fountain, FDX, or FadeIn), the file dialog opens in the same directory you used last time, making repeated exports to the same location more convenient. The last-used directory is persisted across app restarts.

### Watermark Settings Persistence

The watermark configuration (header/footer/center opacity and grayscale) is saved to the document settings when exporting a PDF from Preview.

## FDX Scene Color Encoding

Scene colors in FDX export are written as standard 6-hex `RRGGBB` codes for compatibility with Final Draft and other screenwriting software.

### Preview sizing

`PreviewContent` renders settings in the resizable editor right pane beside the preview. Settings and PDF pages scroll independently with a constrained flex height; title, toolbar and export actions do not shrink. `PdfExportPreview` fills its parent and exposes a focusable page scroll region, including horizontal scrolling when zoomed.

The preview defaults to fit-page sizing using the scroll viewport content width/height and the generated first page aspect ratio (including A4). Fit width and keyboard or Ctrl+Scroll zoom remain available. Pages use a single-column grid with an explicit 24px gap and paper edges; fit-page constrains both page width and height. Viewport resize and layout changes recompute fitting without regenerating PDF bytes. These controls affect preview only.

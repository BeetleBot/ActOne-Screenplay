# Changelog

## [0.9.0] - 2026-12-27

### Added / Improved

- **Screenplay Revision Tracking** – Track edits independently for each screenplay using eight colored revision passes. Pause or resume tracking, switch passes, filter visible marks, navigate between changes, set pass dates, and choose how revision marks appear in the editor. Convert marks between passes or remove marks while keeping the text. The floating revision toolbar keeps navigation and review controls close to the screenplay.
- **Suggested Cuts and Commit All** – Mark selected text for removal without deleting it immediately. Review each suggested cut and choose **Accept Cut** or **Keep Text**. **Commit All** keeps additions, applies remaining cuts, clears marks, and turns off tracking. The confirmation offers a marked duplicate and stops the operation if the requested duplicate cannot be created. Undo and redo restore the screenplay and its marks.
- **Baselines and Draft Recovery** – Starting revision tracking or choosing **Start Next Pass** saves the current wording when it differs from the latest baseline. **Manage Baselines** saves named drafts and lets writers rename, compare, or delete them. Save a baseline as a separate script or revert the active screenplay with an optional backup. Saved baselines remain available through commit, restore, undo, and redo.
- **Diff Viewer** – Compare saved baselines with the active screenplay or compare project scripts and external drafts in a dedicated viewer. Switch between the combined comparison and full drafts, compare Fountain formatting, navigate changes, and jump to the corresponding editor position. Generate revision marks from differences on the active modified screenplay, with a review of overlapping marks. The viewer checks for changed drafts before applying actions.
- **Revision PDF Preview and Export** – Export clean or marked PDFs, select the passes to display, choose revision highlighting, and add a dated pass header. Optionally omit suggested cuts from the PDF while keeping the words in the screenplay. The preview reflects the selected revision options and updated pagination.
- **Rename Character** – Rename a character from the Command Palette or a character cue's context menu. Review occurrences across the screenplay, include or exclude individual matches, and preview replacements before applying. Full renames update the character's saved profile and related references. Undo and redo restore the screenplay and character data.
- **Automatic Screenplay Capitalization** – Capitalize recognized scene headings, forced character cues, shots, and completed transitions while writing or pasting. Preserve scene numbers, notes, and mixed-case centered text.
- **Breakdowns Window Redesign** – Redesigned the Breakdowns window with a grouped left category sidebar (**Overview** and **Production Elements**) showing live entry counts (collapsing to a dropdown on narrow windows), a top summary strip with clickable **Scenes**, **Cast**, **Locations**, and **Tagged elements** stats, real-time entry filtering, a collapsible **Tag syntax** hint, divided table rows and columns with scene badges, cast chips, and structured production element lines, plus `WindowLoading` and `Escape`-to-close support. Added a custom `BreakdownsIcon` with Dual Tone, Solid, and Stroke variants, and toned down the **Support Us** buttons to a minimal outlined style.
- **Scene Navigator and Status Bar** – Display scene synopses by default, use more compact scene rows, and improve the layout of a crowded status bar.
- **Startup Improvements** – Streamline Welcome screen initialization, recent-file loading, and workspace startup. Add startup measurements and performance checks for the Windows desktop workflow.

### Fixed

- **Revision Recovery and Comparison** – Preserve saved baselines when undoing or redoing a commit or restore. Refresh the viewer when a different comparison is requested, and keep baseline management and the viewer usable when reopened. Prevent stale comparisons or failed backups from changing the working screenplay.
- **Revision Review and Navigation** – Refresh suggested-cut decisions while retaining the current comparison, and jump between the viewer and the correct screenplay position using the change location.
- **Custom Icon Style Variants** – Fixed `DiffViewerIcon`, `RevisionIcon`, and `BreakdownsIcon` rendering as solid squares in **Dual Tone** and **Stroke (Regular)** modes by setting `fill="none"` directly on their stroked SVG shapes.
- **Project Compatibility** – Keep revision information with its screenplay in ActOne projects and protect readable screenplay text when incompatible or damaged revision records are encountered.

### Documentation and Testing

- Updated the Quick Guide and developer documentation for revisions, draft recovery, comparison, and PDF choices. Added coverage for revision management, baselines, comparison, backups, PDF output, character renaming, capitalization, and startup behavior.

## [0.8.2] - 2026-12-19

### Added / Improved

- **Scrite (`.scrite`) Import & Export** – Added import and export support for Scrite (`.scrite`) files across desktop and browser file pickers, the Welcome screen, Scripts sidebar, Command Palette, and the Export Script window. Imports and exports title page metadata, Act/Episode breaks, synopses, scene headings, action, characters, parentheticals, dialogue, shots, and transitions, and displays a **Scrite Import Note** explaining unsupported Scrite-specific features (structure canvas, notes, attachments, and character relationships).
- **Theme Manager Revamp & Live Theme** – Rebuilt Theme Manager (`1000 × 700` resizable window) around a three-seed palette compiler (`interface`, `paper`, `accent`) with automatic 4.5:1 contrast calculation, optional UI/writing ink overrides, named palette presets, and live preview tabs.
  - **Live Theme**: Added live palette synchronization for **Windows Accent** (default on Windows), **External file / Matugen** (`live.actheme`, default on Linux), and **Pywal / Pywal16**, with **Entire workspace**, **Interface only**, and **Accent only** scope modes plus an in-app Integration guide.
  - **Unified Theme Swatches**: Added a shared `ThemeSwatch` indicator across Quick Settings, Theme Manager, and the Welcome screen.
- **PDF Preview & Export Workflow** – Integrated PDF export directly into the right-hand Preview Options pane (`Ctrl+P` opens Preview with options visible; `Ctrl+Shift+P` opens document export), replacing the standalone PDF export window.
  - **Overview & Sizing**: Added a Grid **Overview** mode with **Small**, **Medium**, and **Large** thumbnails, **Fit Width** / **Fit Page** sizing (defaulting to fit-page), and clickable PDF-to-source navigation.
  - **Preview Highlights & Shortcuts**: Added 20 pastel preview highlighters (plus custom color) for scene headers, action, dialogue, or lyrics, and keyboard shortcuts (`Ctrl+Scroll` zoom, `Ctrl+2` fit width, `Page Down / Page Up` scroll, `Home / End` first/last page).
- **ActOne Motion System** – Introduced unified motion tokens (`public/motion.css`, `src/theme/motion.ts`) and patterns (`Fade`, `Rise`, `Reveal`, `Focus`, `Breathe`, `Press`) across workspace side panes, Timeline, Zen Mode, dialogs, menus, startup/document loading, Theme Manager, and Welcome screen, honoring system reduced-motion preferences.
- **Welcome Screen, Settings & Support Links** – Added a **Theme** dropdown, **Settings** button, and **Support Us** links on the Welcome screen, Settings window, and About window (alongside `.github/FUNDING.yml` and refreshed `README.md`).

### Fixed

- **Editor Selection Guard** – The editor keeps the previous selection when a click or drag returns an invalid or malformed cursor position while edits still apply.
- **Per-Script To-Dos** – **Create Task** and UrAI now keep To-Dos with the active script and preserve tasks in other scripts.
- **Snapshots Reliability** – Snapshots work before the first visit to Settings, continuous typing no longer postpones scheduled snapshots, and the Snapshots panel explains failed attempts while keeping manual notes for retry.
- **Parser Worker Recovery** – The parser can recover from worker startup errors without opening the crash window.
- **Unified Crash Reports & Privacy** – Crash reports combine diagnostics and stack frames in one event, release builds can upload private source maps to Sentry, and the Bug Report modal and `PRIVACY.md` clarify data collection.
- **Welcome Screen & Theme Motion Polish** – Fixed box-sizing in the Welcome screen layout and aligned Theme Manager and Live Theme transitions with ActOne Motion (including pointer-event handling for the Welcome screen theme picker).

## [0.8.1] - 2026-12-16

### Added / Improved

- **Production Breakdowns Window** – Open **Breakdowns** from the desktop Command Palette (`Open Breakdowns...`) for any active screenplay (hidden for prose and canvas documents). Pending editor edits are flushed before opening, and the window live-updates as you edit or switch screenplays.
  - **Generated Reports**: Builds **Scenes**, **Cast**, **Locations**, **Interior / Exterior**, **Time of Day**, and 14 production category reports (**Props**, **Costumes**, **Hair & Makeup**, **Extras**, **Vehicles**, **Animals**, **Stunts**, **Set Design**, **Camera**, **VFX**, **Special Effects**, **Sound**, **Music**, and **Other**).
  - **Automatic Cast & Manual Tags**: Speaking character cues populate **Cast** automatically (normalizing forced `@` prefixes, dual-dialogue `^` markers, and extensions like `(V.O.)`), merged with explicit `[[cast: ...]]` tags. **Scenes** and **Cast** reports display an info alert noting that only speaking characters are detected automatically.
  - **Relative Time-of-Day Resolution**: Resolves relative cues (`CONTINUOUS`, `CONTINUOUS ACTION`, `SAME`, `SAME TIME`, `LATER`, `MOMENT LATER`, `A MOMENT LATER`, `MOMENTS LATER`, `SECONDS LATER`, `MINUTES LATER`, `SHORTLY AFTER`, `SHORTLY LATER`, `IMMEDIATELY AFTER`) in screenplay order using the most recent explicit time of day. Headings without a time or unresolved relative cues appear as `Unspecified` without resetting the lookup.
  - **Tag Syntax & Legacy Support**: Supports inline `[[category: item, item]]` tags, older `[[breakdown category: item]]` tags, and legacy tag definitions/character ranges stored in screenplay settings. Each production report shows a category-specific tag example, entry/scene count, and a verification caption (*"For best accuracy, check this breakdown against your screenplay."*).
  - **Breakdown CSV Export**: Export any report to UTF-8 CSV with CRLF line endings, spreadsheet formula-injection protection (prefixing leading tabs, newlines, or `=`, `+`, `-`, `@` with `'`), a suggested filename (`<script>_<breakdown>.csv`, such as `Interstellar_scenes.csv`), and automatic `.csv` extension appending.
  - **Clean Exports & Pagination**: Both the TypeScript and Rust Fountain parsers strip breakdown tags (`stripBreakdownNotes`) so tags remain in the project source without affecting pagination, character/dialogue continuity, or exported scripts.
- **Marker & Breakdown Tag Autocomplete** – Typing `[[` in the screenplay editor now offers inline ghost-text and popup completions:
  - On **scene headings**: suggests scene colors and `storyline `, closing scene colors with `]]` (without duplicating existing closing brackets).
  - On **other lines**: suggests `marker ` (followed by color options with `: `) and all production breakdown categories (`cast`, `props`, `costumes`, `hair & makeup`, `extras`, `vehicles`, `animals`, `stunts`, `set design`, `camera`, `vfx`, `special effects`, `sound`, `music`, `other`) with `: `.
  - Editor line classification and decorations strip breakdown tags before classifying lines and highlight breakdown tags alongside markers.
- **Microsoft Word (`.docx`) Screenplay Import** – Added native `.docx` screenplay import on desktop via the file picker and drag-and-drop. Uses a Rust port of Story Architect's paragraph classifier (evaluating spacing, alignment, inherited indentation, capitalization, font size, and neighboring elements) to convert scenes, characters, dialogue, parentheticals, transitions, and action to Fountain. Opening cover pages with a centered or Title-styled heading and byline become Fountain title metadata, and additional cover text before an explicit page break maps to Fountain notes. Displays a **Word Import Note** dialog after import advising writers to review formatting.
- **Streamlined Script & Prose Import** – Unified and simplified import across the Welcome screen, Scripts sidebar, Command Palette, and Workspace menus:
  - Desktop imports open directly with an **All Supported Scripts** filter (`.pdf`, `.fdx`, `.fadein`, `.docx`, `.fountain`, `.txt`, `.md`, `.markdown`) alongside per-format filters, and warn if a format-filtered selection does not match the chosen extension.
  - Importing `.md` or `.markdown` files through the script import flow automatically creates Prose documents instead of Fountain scripts; browser-mode import accepts `.fountain,.txt,.fdx,.fadein,.md,.markdown` and handles cancelled file pickers cleanly via `input.oncancel`.
- **Automatic Save Extensions & Overwrite Confirmation** – Project saves and exports (`.actone`, `.pdf`, `.fountain`, `.fdx`, `.fadein`, `.md`, `.html`, `.txt`, `.csv`) automatically append the default extension when omitted. If adding the extension targets an existing file, ActOne prompts with a **"Replace existing file?"** confirmation dialog before overwriting.
- **Welcome Screen Layout Polish** – Updated Recent files grid row sizing (`190px`), cover thumbnail positioning (`inset: 0`), and explicit `line-height` values on headings, Continue Writing labels, timestamps, and metadata for consistent card alignment.
- **Help & Onboarding Updates** – Added Production Breakdown Notes to the in-app Syntax Reference (`F1`) and updated the Onboarding Tour's Markers steps to clarify writer bookmarks vs. production breakdowns.

### Fixed

- **Linux Document Portal Exports** – Fixed export failures and extension handling in Linux Flatpak/sandboxed environments (`$XDG_RUNTIME_DIR/doc/...`) by writing directly to portal-granted paths instead of creating sibling temporary files, and prompting a new save dialog when appending a missing extension changes the destination filename under a portal grant.
- **Non-Blocking Import Dialogs** – Converted `import_script_dialog` and `import_fountain_dialog` to asynchronous Tauri commands using `rfd::AsyncFileDialog` and `rfd::AsyncMessageDialog` so file pickers do not block the main thread.

### Removed

- **AppImage Packaging & Workflows** – Removed Linux AppImage build/verification scripts (`Release/appimage/*`), `src-tauri/tauri.appimage.conf.json`, AppImage tests, AppImage CI jobs, and AppImage installation/CLI documentation in favor of Flatpak.
- **Stale Root Scratch Files** – Removed leftover `URAI-CHAT-REWRITE-PLAN.md`, `URAI-CHAT-TASKS.md`, and `sample_document.md` files from the repository root.

### Packaging / Development

- Bumped application version to `0.8.1` across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, and `flatpak/ink.iyal.actone.metainfo.xml`.
- Added Tauri window/bridge wiring for Breakdowns (`breakdownWindowBridge.ts`, `src-tauri/capabilities/default.json`).
- Updated developer documentation (`docs/api-reference/`, `docs/developer-guide/`, `docs/features/`, `docs/DESIGN.md`, `README.md`) for Breakdowns, DOCX import, streamlined imports, export extensions, and Flatpak-only Linux packaging.
- Added and updated frontend unit/component tests (`BreakdownsWindow`, `breakdowns`, `exportBreakdown`, `inlineAutocomplete`, `fountainExport`, `parser`, `useModalWindows`, `CommandPalette`, `ScriptsView`, `WelcomeScreen`, `FileContext`, `useNativeAppBehavior`, `linuxWorkflow`, `linuxWorkflowPublishing`, `imageSecurity`), Rust unit tests in `src-tauri/src/lib.rs`, and `Test-Files/Interstellar.actone`.

## [0.8.0] - 2026-12-11

### Added / Improved

- **Editor zoom** defaults to 120%. Reset Editor Scale returns to 120%, and saved zoom preferences still apply.
- **Redesigned Welcome screen** – New Project, Open Project, Import Script, Templates, and Tutorials are grouped in one action bar. **Continue Writing** highlights the most recent project. The Welcome screen shows up to six recent files with their location, when they were last opened, and any available cover image, genre, and logline. Entries can be removed from the list without deleting the project.
- **Project Settings** – Open **Project Settings** from the Command Palette for a saved `.actone` project. Add a genre, logline, or cover image, and choose compressed or high-quality thumbnails for JPEG, PNG, or WebP images. Apply changes without closing the settings window. Details are saved in the project and appear in Recent files.
- **Screenplay structure templates** – Browse templates with the keyboard and preview their numbered beats side by side. Start a Fountain script from a template in an empty project, or insert it at the cursor, append it, or replace the current screenplay after confirmation.
- **Canvas-aware Command Palette** – Canvas documents show drawing commands alongside shared project and workspace actions. The palette keeps recent-project and theme searches available and filters out screenplay and prose commands. Use **Export image** (`Ctrl+Shift+E`) or **Reset the canvas**, which asks for confirmation before clearing the drawing. These commands replace the embedded Canvas menu.
- **Standalone About ActOne window** – The resizable window follows the active theme and shows the installed version and release channel, project and license links, and searchable credits for major libraries. **Copy support details** includes the version, release channel, OS, and architecture.

### Fixed

- **Canvas text editing** – The inline text editor now uses the Canvas font instead of inheriting ActOne’s general interface font.
- **Empty projects** – Saving and reopening a project with no documents keeps it on the Landing Pad. Documents are added through actions you choose, such as creating or importing a file.
- **Document deletion** – Saving removes deleted screenplays, prose documents, and canvases from the project file. You can reuse a deleted document’s name immediately. The confirmation explains that deletion cannot be undone and that recovery requires an earlier project file or snapshot containing the document.

### Removed

- **Bundled Help window** – The desktop manual now opens in the default browser from **Wiki** on the Welcome screen, in the Command Palette, or in the Quick Guide. Press **F1** for the in-app shortcuts, quick actions, and Fountain syntax reference. [ActOne desktop manual](https://github.com/BeetleBot/ActOne-Screenplay/wiki)

### Packaging / Development

- Updated the npm and Tauri application manifests, Rust package metadata, and Flatpak release entry for 0.8.0. Flatpak’s Help link now points to the wiki, and the retired Help window’s Markdown HTML renderer was removed.
- Refreshed the Bee Detective tutorial, Interstellar, and multilingual sample projects. Added or updated regression coverage for the Welcome screen, Canvas commands, Project Settings, structure templates, Wiki links, and the About window.


## [0.7.1] - 2026-12-03

### Added / Improved

- **Editor & PDF Pagination Alignment** – Desktop screenplay page counts and page jumps now use the native PDF export pagination engine (`get_page_breaks`) after a short typing debounce, falling back to parser estimates while layout is pending or in browser-only sessions.
- **Screenplay PDF Orphan & Widow Rules** – Tightened page-break rules across screenplay exports:
  - Scene headings, shots, and included outline sections stay attached to the following block and never sit alone at the bottom of a page.
  - Action, lyric, centered, and synopsis paragraphs of three lines or fewer stay intact; longer blocks split with at least two lines on each page, preferring natural sentence endings.
  - Dialogue keeps cues and parentheticals with at least two spoken lines on both sides of a break, reserves `(MORE)` inside body margins, and repeats the cue with `(CONT'D)` (keeping extensions like `(V.O.)`).
  - Closing transitions reserve space inside the preceding block so they are not pushed onto a page by themselves.
  - Dual dialogue stays together when it fits on a fresh page; longer pairs continue column by column without restarting a finished speaker. Impossible unsplittable elements now return an explicit error instead of looping.
- **Shared Document Calculations & Caching** – Added a per-document calculation store for text statistics, line facts, scene indexes, search results (including regex, whole-word, and case sensitivity), and X-Ray reading-rate analysis. Timeline, Sprint, Status Bar, syntax highlighting, and UrAI context lookups reuse cached results instead of rescanning lines.
- **X-Ray Window Data Bridge** – Precomputed document snapshots and X-Ray reports are shared between the main editor and the X-Ray window with schema validation and fallback recovery.
- **Shared Font Inventory** – Concurrent font inventory lookups are deduplicated across windows and components.

### Fixed

- **Single-Page Status Bar Count** – Fixed the status bar showing stale or incorrect counts when a document has no page breaks (`Page 1 of 1`).
- **Document Switching & Pagination Races** – Discarded late native pagination results after switching documents, editing, or unmounting so older layout passes cannot overwrite newer text.
- **Render & CodeMirror Crashes** – Guarded `automaticInk` calls against non-hex scene colors in Outline and Timeline views, moved the `!isBundle` early return below hooks in Scripts view, clamped restored context-menu selection offsets to the document length, and deferred prose table cell commits on blur when CodeMirror is mid-update.
- **Listener & Callback Cleanup** – Fixed a `pointerdown` listener leak when closing the prose table cell menu, guarded Tauri `invoke` calls when opening the snapshots folder from Settings, and canceled pending auto-save idle/timeout callbacks on cleanup.

### Packaging / Development

- **PDF Layout Fixtures & Export Tooling** – Added standalone `bee_export` and `pdf_layout_fixture` Rust examples alongside expanded PDF.js layout assertions across Letter/A4 and Courier Prime variants.
- **Document Data Benchmarks** – Added benchmark suites (`tests/performance/`, `tests/desktop/benchmark.py`, `scripts/benchmark-document-data.mjs`), baseline results, and dev-mode calculation reuse counters.
- **Workflow & Documentation Updates** – Removed `.github/workflows/ci.yml`, aligned `linuxWorkflow.test.ts` with tag-triggered Linux releases, and updated developer docs and writer help articles for native pagination and orphan/widow rules.

## [0.7.0] - 2026-11-09

### Added / Improved

- **Prose Image Import** – Import, paste, or drop PNG, JPEG, and WebP pictures into prose documents. Images travel inside the `.actone` bundle and use short references such as `image1`, keeping image data out of the writing text. Added image descriptions, replacement, removal, and portable Markdown exports with accompanying pictures.
- **Optional Image Optimization** – Prose and Canvas imports offer **Keep original** or **Optimize image**, with a preview and file-size comparison. Optimized copies fit within 2400 pixels, preserve transparency, and leave source files untouched. Canvas pictures retain their position and size. Once accepted, undo and redo keep the optimized version.
- **Visual Prose Tables** – Markdown tables now display as editable grids with shaded headers, clearer borders, wrapping cells, and theme-aware styling. Choose table dimensions when inserting; click or double-click cells to edit; use Tab and Shift+Tab to navigate; and add, remove, or align rows and columns from the cell menu. Tab from the final cell adds a row.
- **Five Prose PDF Styles** – Added **Classic**, **Manuscript**, **Treatment**, **Modern**, and **Literary**, each with its own bundled font and layout. Classic uses Literata; Manuscript uses Courier Prime; Treatment uses Source Serif 4; Modern uses Inter; and Literary uses EB Garamond. Style changes appear in the PDF preview and saved output. Classic is the default and also determines prose page counts in the editor.
- **Prose PDF Images and Layout** – Imported pictures appear in PDF previews and exports, retain their proportions, and stay within a single page. Improved heading, paragraph, list, and table spacing; extra blank lines in Markdown no longer create oversized export gaps. Presets include their own heading treatment, margins, leading, paragraph indents, and table spacing where applicable.
- **Script Structure Lines and Folding** – Added themed rails for acts, sequences, and scenes, with thicker lines, heading tooltips, a pointer cursor, and subtle hover widening. Click a rail to scroll to its starting heading and place the writing cursor there. Collapse or expand acts, sequences, and scene bodies using margin controls. Acts and sequences outdent into the margin while screenplay text keeps its normal alignment. Structure lines can be shown or hidden from the Command Palette, with the preference remembered.
- **Redesigned UrAI Chat** – Rebuilt the assistant pane with clearer messages, a compact composer, conversation history, streaming replies, Stop, and Retry. Conversations persist locally and carry forward when an unsaved draft is saved to a new path.
- **UrAI Live Screenplay Context** – Approved lookups read the current editor text, including unsaved changes. Added printed scene-number lookup, scene-aware follow-up questions, clickable scene references, exact quoted-text search, and access to ActOne screenplay statistics. Replies identify when their source draft has changed.
- **Whole-Screenplay Reading** – Explicit whole-screenplay requests show reading progress and save completed scene summaries locally. Stopped reads can reuse completed work, and later reads refresh changed scenes while retaining unchanged summaries. Added overview reuse and conversation context budgeting for longer chats.
- **Workspace Motion and Loading** – Refined sidebar and right-pane transitions, dialogs, menus, controls, and UrAI message appearance, with reduced-motion support. Added an animated ActOne logo during window and document preparation, clearer loading failures, and retry support. Unused pane contents and background analysis are deferred to improve responsiveness.
- **Faster PDF Preparation** – Shared native font caching and export-session preview caching reduce repeated preparation. Preview generation handles superseded requests, while bundled prose font faces keep output consistent without requiring those fonts to be installed separately.

### Fixed

- **Unused Prose Image Cleanup** – Saving now excludes pictures no longer referenced by any prose document in the project. Live image data remains available for session undo; saving again after restoring a picture includes it in the bundle. Pictures still used by another document are preserved.
- **Prose Table Cell Focus** – Clicking, double-clicking, and keyboard navigation correctly reveal and focus the cell editor. Cell text reaches the document as it is typed, so saving captures the latest edit without requiring a click outside the table.
- **Canvas Image Import in Packaged Apps** – Allowed temporary blob image sources used by Canvas resizing and cursor previews, fixing the `ImageBlobReduce: failed to create Image() from blob` error caused by the desktop image policy. Added checks covering image loading across Canvas, prose, previews, and X-Ray.
- **Snapshot Recovery and Safe Deletion** – Missing or damaged snapshot indexes can be rebuilt from saved revisions, with damaged indexes backed up first. Rapid and concurrent snapshots retain distinct files and index entries. Failed deletions restore their entries, failed index writes preserve revision files, and retention protects manual and recovered snapshots.
- **Document Switching and Save Consistency** – Hardened document preparation, live-editor flushing, and asynchronous parsing so late results do not overwrite another document or discard newer edits. Restoring a prose document also restores its image references correctly.
- **Cross-Window Preferences and Chat History** – Preference updates are persisted before being broadcast, and concurrent windows cannot overwrite newer committed settings or UrAI history. Provider changes and revoked screenplay access prevent protected earlier context from being sent to a different destination.

### Packaging / Development

- **Native Desktop File Core** – Moved project bundle encoding, decoding, import conversion, file writes, and export text preparation into the Rust desktop service. Preserved legacy bundle compatibility, Canvas assets, per-document metadata, Unicode text, and live snapshot capture, with explicit errors for corrupt data and missing assets.
- **Separate Linux Release and Test Workflows** – The main Linux workflow runs on version tags and continues building and publishing AppImage, GitHub release packages, and the signed Flatpak repository. A separate manual workflow builds the latest pushed commit on the selected branch and uploads downloadable AppImage and/or Flatpak artifacts for 30 days, without publishing a release or updating the public repository.
- **Flatpak Runtime and Release Metadata** – Updated the Flatpak runtime to GNOME 50 and refreshed release metadata. Version synchronization now updates Flatpak AppStream releases alongside the application version.
- **Expanded Automated Verification** – Added continuous integration for frontend and Rust checks, native/reference file-core parity tests, isolated preference tests, desktop create/edit/save/reopen workflows, PDF layout checks, real-browser structure layout checks, and image, table, folding, navigation, loading, onboarding, and snapshot regression coverage. Added valid, damaged, and multilingual project fixtures.
- **Documentation, Privacy, and Artwork** – Updated writer help, developer guides, architecture and file-format documentation, and UrAI privacy information to describe current sharing and local-storage behaviour. Refreshed application/store screenshots and cards, removed obsolete artwork and screenshot-generation tooling, and retired the superseded UrAI pane and browser-side indexing hook.

## [0.6.2] - 2026-11-01

### Added / Improved

- **Fit Page PDF Preview** – PDF previews now open with the whole page visible. Added a Fit page control alongside Fit width and manual zoom, with automatic fitting when the window is resized.
- **Separate Paper Sheets** – Added clear spacing, edges, and shadows between preview pages.

### Fixed

- **PDF Export Window Layout and Scrolling** – The preview fills the available space and scrolls independently from export settings. Export buttons stay visible, and the settings column adapts to the window width.
- **X-Ray Window Resizing** – Charts adapt to the available width while keeping labels and row heights consistent. Panels stack in narrower windows, and shorter windows scroll without squeezing chart content.

## [0.6.1] - 2026-11-01

### Removed

- **Translation Glossary Preparation** – Removed the required glossary generation and review step. Start Translation now starts translation directly, with custom instructions available for preferred names and terminology.

## [0.6.0] - 2026-11-01

### Added / Improved

- 🪟 **Dedicated Export Windows (<kbd>Ctrl+P</kbd> / <kbd>Ctrl+Shift+P</kbd>)** – Split export workflows into dedicated, focused dialogs:
  - **Export PDF (<kbd>Ctrl+P</kbd>)**: Direct access to paginated PDF rendering, custom diagonal watermarks, page preview controls, and layout preferences.
  - **Export Script (<kbd>Ctrl+Shift+P</kbd>)**: Modernized full-screen script export dialog with segmented format switching (Fountain, Plain Text, Markdown, Final Draft FDX, HTML), customizable formatting toggles, and unified export triggers.
- ⚡ **Unified Quick Actions & Navigation Palette** – Expanded the Command Palette (<kbd>Ctrl+K</kbd>) into a versatile Quick Actions launcher with keyboard prefixes:
  - **`sc.` (Scenes & Headings)**: Instant fuzzy navigation across scenes, sluglines, times of day, locations, or Markdown headings.
  - **`rf.` (Recent Projects)**: Instant filtering and reopening of recent screenplays and projects.
  - **`ch.` (Characters & Dialogue Pass)**: Audit speaking characters, dialogue counts, and jump directly to character scenes.
  - **`th.` (Theme Switcher)**: Live theme preview and switching in seconds.
  - **`mk.` (Markers & Notes)**: Search and navigate inline revision markers, color tags, and notes.
- 🤖 **UrAI AI Writing Assistant Overhaul** – Upgraded the integrated assistant (rebranded to UrAI) with native inline writing tools:
  - **Native UrAI Engine & Provider Architecture**: Added native Rust backend integration with encrypted credential storage, job processing, and flexible AI provider support (Ollama, custom endpoints).
  - **UrAI Transform Tools**: Contextual inline writing and rewrite actions with native prompt templates and screenplay indexing.
  - **Translation Glossaries & Safe Jobs**: Added structured glossary generation, chunked batch translation, and non-destructive screenplay translation pipelines preserving original source formatting.
- 📸 **Live In-Memory Snapshot Capture** – Manual and automatic snapshot creation now captures live unsaved editor buffer content across active documents in the project bundle without requiring prior manual saves.
- 🛡️ **Resilient Atomic File Saves & Oversized Line Protection** – Backend atomic file operations preserve the original document if writes fail or encounter disk issues. Enhanced CodeMirror line and decoration handling to safely manage oversized source lines without editor freeze or indexing crashes.
- 🐧 **Linux Packaging & Flatpak Repository** –
  - Fully signed OSTree Flatpak repository published via Cloudflare R2 with dedicated installation script (`scripts/install-flatpak.sh`).
  - Standardized application ID to `ink.iyal.actone` with AppStream/Discover metadata and screenshots.
  - Migrated portable AppImage packaging to the Tauri bundler pipeline with automated structure verification and smoke testing.
- 🎨 **Theme & Timeline Polish** –
  - Refined timeline styling and track contrast to match active editor themes smoothly.
  - Enhanced color conversion, palette generation, and contrast calculation utilities in theme management.
  - Line numbers now default to off (`false`) for a cleaner, distraction-free writing canvas.

## [0.5.7] - 2026-10-29

### Added / Improved

- 🎨 **Canvas Documents & Visual Story Planning** – Added full support for .excalidraw Canvas documents inside .actone project bundles, complete with asset packaging/unpacking, offline bundled fonts, and non-screenplay document handling.
- 📜 **Open Source Credits & Dependencies Viewer** – Added an expandable Credits section to the About modal highlighting major dependencies (CodeMirror 6, Excalidraw, Material UI, Tauri v2, React 19, Krilla, Phosphor Icons, and backend crates) with direct project links and descriptions.
- 🎨 **Enhanced Color Management & Contrast** – Refined theme color utilities and high-contrast styling across UI views and editor highlights.

## [0.5.6] - 2026-10-28

### Added / Improved

- 📄 **Interactive PDF Export Preview & Watermarking** – Live paginated PDF export preview with zoom controls, page jumps, thumbnail navigation, fit-to-width/page modes, and optional custom diagonal watermarks with adjustable opacity.
- 🪟 **Native Multi-Window Export Dialog** – Desktop exports now open in dedicated multi-window dialogs on Tauri with clean window loading states and unified file export options.
- 🎨 **Enhanced Scene Color Contrast** – Tuned yellow scene heading and outline colors to dedicated high-contrast hex values across light and dark themes.
- 🐧 **Platform-Aware Path Normalization** – Case-sensitive file path handling on Linux and case-insensitive matching on Windows for consistent project and file resolution.

## [0.5.5] - 2026-10-26

### Added / Improved

- 📊 **Rebuilt X-Ray Story Atlas** – Replaced the previous analysis views with a compact visual dashboard: stacked scene-rhythm bars, dialogue/action rings, character dialogue rankings, a speaking-presence heatmap, a shared-scene matrix, and location, setting, and time-of-day charts.
- 🔎 **Interactive Scene & Cast Exploration** – Select chart marks to inspect scene details, navigate to the screenplay, or edit character profiles. Added scene search and sorting, compact eight-item scene and cast pages, and adjustable reading estimates with measurement notes.
- 📄 **Visual Analysis PDF Export** – Export a paginated atlas containing the charts, scene and cast breakdowns, locations, and shared-scene connections. Reports include all results regardless of active search filters, with a light print palette, high-resolution visuals, and native save dialogs.

### Fixed
- 📄 **PDF Export Crash on Orphan Combining Marks** – Resolved a PDF export subsetter failure (`failed to subset font: malformed font`) caused by unattached or floating Indic combining marks (such as vowel signs typed after English punctuation or whitespace). Added an automated Unicode Indic sanitizer across screenplay and prose parsers that strips orphan marks before text shaping while preserving all valid Indic text.
- 💱 **Rupee Symbol (`₹`) PDF Font Fallback** – Routed the Indian Rupee symbol (`₹` / `U+20B9`) directly to the bundled symbol fallback font (`NotoSansSymbols2-Regular.ttf`), preventing accidental fallback to complex OS system fonts that fail during PDF subsetting.

## [0.5.3] - 2026-10-24

### Added / Improved
- 💾 **Remember Last Document & Editor Position** – Saved projects now remember the last open document, caret selection, and scroll position across sessions. Restores editor offsets accurately when reopening scripts without altering screenplay content or project files.
- 💬 **Smart Character Alternation & Contextual Suggestions** – Character autocomplete and suggestion dropdowns now detect dialogue patterns within the current scene, prioritizing alternating speakers and recent speakers when typing character cues or "@".
- 🚀 **Export Completion Dialog & File Actions** – Desktop exports now display an Export Complete dialog with direct "Open file" and "Show in folder" actions using associated system viewers and native file managers.
- 📄 **Jump to Page Navigation** – Clicking the page count indicator in the status bar opens a quick keyboard-accessible page jump popover (<kbd>Enter</kbd> to jump, <kbd>Esc</kbd> to dismiss).
- ⚡ **Optimized Loading & Suspense Fallbacks** – Refined window loading fallbacks across secondary windows and workspaces, providing smoother initial render and eliminating UI flicker.

### Fixed
- 🛡️ **Sentry Development Event Filtering** – Filtered all development and debug environment events from inadvertently transmitting to Sentry.
- 🪟 **Tauri Teardown Panic Filtering** – Safely ignore transient teardown panics during application launch and exit in Sentry reporting.
- ⚛️ **Hook Call Order in Scripts View** – Resolved React hook order violation in `ScriptsView` by ensuring all hooks execute before early returns.

## [0.5.2] - 2026-10-17

### Added / Improved
- 📋 **Copy Current Scene** – Copy the scene around the editor cursor from the Command Palette, or copy a scene directly from the Outline context menu.
- 🧭 **More Reliable Outline Navigation** – The navigator keeps scene and section identity in sync while editing, reveals the active row in the virtualized list, preserves measured row sizes through filtering and reordering, and supports deeper section nesting and outline moves.
- 🔎 **Faster Search Updates** – Search results and editor highlights update incrementally as the screenplay changes, with more reliable navigation between matches.
- 🎞️ **More Precise Timeline Navigation** – Timeline scene positions now align to screenplay lines, and scrubbing follows edits more accurately while keeping the playhead aligned with the editor.
- ⚙️ **More Reliable Editing and Parsing** – Refined file state updates, background parsing, and editor synchronization to handle rapid edits and saves more safely. Added pagination and performance tracking support.
- 🐧 **Linux Build Workflows** – Added separate manual AppImage and Flatpak build workflows. AppImages now bundle WebKitGTK and other runtime dependencies for more reliable launches.
- 📝 **Markdown and Scrollbar Polish** – Refined horizontal-rule styling in the Markdown preview and made scrollbars more visible and consistent.

### Fixed
- 🎭 **Automatic `(CONT'D)` Placement** – Continuation cues now update correctly around edits and do not carry across a new scene.
- 🧩 **Scene and Section Boundaries** – Scene copying stops at the next scene or section, and screenplay parsing and outline moves handle deeper section levels correctly.

## [0.5.1] - 2026-09-20

### Added / Improved
- 🎞️ **Screenplay Timeline View (<kbd>Alt+T</kbd>)** – Introduced a multi-track interactive visual timeline docked seamlessly into the status bar area for pacing, structure, and real-time scene navigation. Key capabilities include:
  - **Multi-Track Visualization**: Displays acts, sequences, scenes, and custom markers proportionally mapped across script duration.
  - **Dynamic Filtering & Highlighting**: Instantly filter scenes by character, location, or marker type via the status bar menu.
  - **Customizable Display Options**: Persistent multi-select display toggles (Section Lines, Scene Numbers, Scene Colors) saved to `localStorage` (sections off by default).
  - **Interactive Scrubbing & Navigation**: Click or drag the playhead across the timeline to smoothly navigate through the script, with the playhead cleanly layered behind text labels and numbers.
  - **Smooth Status Bar Docking & Animation**: Clean floating typography without box borders, split track lines around section labels, and a smooth slide-up entrance animation emerging directly from the status bar.
  - **Keyboard Shortcut**: Quickly toggle the timeline on or off at any time using <kbd>Alt+T</kbd> or via the Command Palette.
- 📤 **UPPERCASE Fountain Normalization on Export** – Enhanced the Fountain export pipeline (`exportToFountain` & `transformBodyLinesUppercase`) with an optional automatic normalization toggle that transforms scene headings, shots, transitions, and character cue names into standard UPPERCASE without modifying action or dialogue formatting.
- 📄 **Robust Title Page Parser & Editor Modal** – Upgraded `TitlePageEditorModal` with a comprehensive key dictionary recognizing all standard Fountain title page keys (e.g. `title`, `author`, `notes`, `contact`, `draft date`, `copyright`, `watermark`, `revision`). Safely differentiates title blocks from transitions or headings, accurately extracts multi-line fields, and cleanly preserves screenplay body lines starting at line 1 when clearing or modifying metadata.
- 📦 **Updated `pdf2fountain` to `0.1.3`** – Upgraded the native Rust PDF screenplay converter to version `0.1.3` with refreshed lockfile checksums for enhanced character set mapping and parsing stability.

### Fixed
- 🛡️ **Editor Selection Bounds & Truncation Guard** – Clamped cursor and selection positions (`Math.max(0, Math.min(pos, doc.length))`) across `useCoreCodeMirror`, `activeLineAlwaysPlugin`, `computeEmptyLineDecorations`, and `computeFountainDecorations`, preventing out-of-range indexing exceptions when content is truncated or replaced.
- 🪟 **Tauri Teardown Error Handling** – Enhanced global error handlers (`window.onerror` and `unhandledrejection`) with defensive boundary checks, suppressing transient teardown exceptions (such as Windows `tao` event loop destruction `cannot move state from Destroyed`) from triggering false-positive crash screens during application exit.

## [0.5.0] - 2026-09-16

### Added / Improved
- ⚡ **Granular External Sync & Undo Preservation** – Integrated `diff-match-patch` into CodeMirror external text synchronization (`useCoreCodeMirror`), applying targeted changes rather than full-document replacements when external tools (such as AI modifications or translation) update document text, keeping the undo/redo history intact.
- 🛡️ **Collision-Resistant Atomic File Saves** – Enhanced `write_file_atomically` in the Rust backend to incorporate process IDs and an atomic sequence counter (`.{filename}.{pid}-{seq}.tmp`), eliminating temporary file naming collisions during concurrent saves.
- 💾 **Atomic Preference & Theme Persistence** – Migrated preferences (`app_prefs.rs`) and theme configuration (`lib.rs`) writes to use the atomic temp-and-rename pipeline, preventing configuration corruption during abrupt shutdowns.
- 📦 **Manifest-Less `.actone` Script Recovery** – Added fallback recovery in `unpackActoneBundle` for legacy or corrupted archives missing `project.json`/`fountain.json`, discovering `.fountain`, `.md`, or `.markdown` scripts instead of returning empty content.
- 🔐 **Transparent AES-GCM Encryption for AI API Keys** – Integrated installation-bound AES-256-GCM encryption using standard Web Crypto (`window.crypto.subtle`) for AI API keys in `localStorage`, eliminating plaintext exposure while ensuring full cross-platform compatibility across Windows, Linux (Flatpak, AppImage), and headless/minimal desktop setups without OS keyring daemon dependencies.
- 🐞 **Direct Bug Reporting & Feedback via Sentry** – Updated "Report a Bug" to submit user reports directly via Sentry User Feedback alongside system diagnostics and logs without screenplay content, eliminating reliance on vulnerable hardcoded Discord webhooks.
- 📡 **Automated Crash Reporting via Sentry** – Integrated Sentry error monitoring with strict PII and privacy scrubbing (`sendDefaultPii: false`, screenplay content and local paths stripped) to capture unhandled exceptions and Rust panics reliably without webhook leaks.
- 🛡️ **Sanitized AI Output Rendering** – Sanitized Assistant Markdown rendering in `AIChatMessage` by neutralizing `img` tags to prevent tracking pixels/network requests and enforcing safe external link attributes (`rel="noopener noreferrer"`, `target="_blank"`).
- 🔍 **AI Tool Argument Validation** – Added strict numeric bounds checking, integer validation, and scene existence verification to AI tools (`replace_scene`, `tag_scene`, `read_scene`, `read_active_cursor_context`).
- 📁 **Snapshot Folder Path Validation** – Hardened backend `open_folder` command to reject path traversal (`..`) and restrict automatic directory creation strictly to `.snapshots` directories.

### Fixed
- 🔄 **Async Parse Race Condition** – Implemented sequence tracking and staleness guards in `FileContext` (`setRawText` and `updateFileScriptContent`), preventing older in-flight background parse completions from overwriting newer user edits.
- 🔒 **Discord Webhook Exposure** – Completely removed public Discord webhook URLs from the client bundle.


## [0.4.25] - 2026-09-12

### Added / Improved
- 🎬 **Scene Jump Palette (`Ctrl+J`)** – New fast scene navigation palette with fuzzy search across scene headings, scene numbers, settings, locations, and synopses. Shows scene colors, storyline tags, and metadata chips, supports prose headings/chapters, and is accessible via shortcut, Command Palette ("Jump to Scene..."), and keyboard navigation.
- 📥 **PDF Screenplay Import via `pdf2fountain`** – Import `.pdf` screenplays directly from the Welcome Screen, Project Pane import menu, Command Palette, drag-and-drop, and CLI (`actone draft.pdf`) using the native Rust `parse_pdf_to_fountain` converter (bumped to `pdf2fountain 0.1.2`). A brief accuracy notice reminds users to review formatting since PDF exports vary across apps.
- 🖱️ **Drag-and-Drop Import Targets** – Dropping files onto the Project & Scripts pane now adds them directly into the current `.actone` bundle (screenplays as scripts, Markdown as prose), while dropping onto the editor opens them as a new project. Empty projects (Landing Pad) accept drops anywhere, with a refreshed drop overlay listing supported types (`.pdf`, `.fdx`, `.fadein`, `.fountain`, `.md`, `.actone`) and an in-pane drop indicator plus import progress state.
- 🖍️ **Refreshed Highlight Styling** – Solid high-contrast highlight rendering (`#ffd600` with dark text, square corners) in screenplay and prose editors, plus per-theme highlight colors for visual consistency across light/dark modes.
- 📏 **Tighter Scene Number Spacing** – Brought scene numbers closer to scene headings in the editor for a cleaner screenplay page.
- 💾 **Hardened Save Pipeline & State Sync** – Atomic writes now fall back to copy on cross-drive rename failures, folder-open validates canonical directory targets, editor content/dirty state syncs immediately via refs (no lost keystrokes when switching scripts mid-parse or rapid `Ctrl+S`), and bundle saves sync active script content before zipping.
- 📚 **CLI Documentation & Help Refresh** – New dedicated CLI guide (`docs/features/23-cli.md`), README installation/usage section, and updated in-app help articles covering `actone [file]` launches, instant imports (PDF/FDX/Fade In/Markdown), expanded import/drag-and-drop docs, and Linux-focused cleanup.
- 🧪 **Expanded Automated Test Coverage** – New unit tests for SceneJump fuzzy matching/palette, PDF/Markdown import paths, drag-and-drop behavior, `stripFormatting` classification, atomic save fallbacks, and folder validation.

### Removed
- 🗑️ **Legacy `.spmd` Import Support** – Removed `.spmd` from all import filters, file pickers, and filename handling in favor of PDF/FDX/Fade In/Fountain/Markdown.
- 🐧 **In-App AppImage Desktop Integration Controls** – Removed the Settings "Desktop Integration" card and backend `is_appimage` / `is_appimage_integrated` / `integrate_appimage` commands, plus the first-run install/uninstall integration scripting from the Linux packaging flow and Windows-specific CLI references in docs.

### Fixed
- 🔄 **Mid-Parse Script Switch Races** – Parse completions now only update the document they started for, preventing background parsing from overwriting or dirty-flagging the wrong script.
- 📂 **Fresh File & Snapshot State Sync** – New files and snapshot-opened projects immediately sync active file/script refs so background updates and saves target the correct document.

## [0.4.24] - 2026-09-09

### Added / Improved
- 📦 **Unified Linux Distribution Pipeline (AppImage & Flatpak CI)** – Consolidated Linux packaging workflows into a single pipeline (`.github/workflows/build-linux.yml`) that compiles the core Tauri binary once, and then branches into parallel packaging jobs for both Universal AppImage and Flatpak bundles with automatic GitHub Releases publishing.
- 🐧 **Universal Linux AppImage with System Desktop Integration** – Built custom AppImage packaging tooling with automatic desktop integration on first run (creating application menu shortcuts, MIME file associations for `.fountain` and `.actone`, and high-res icon deployment), plus explicit manual integration and removal controls directly within App Settings.
- 🎛️ **Streamlined AI Model Switcher Palette** – Compacted the `AiModelPalette` modal into a lightweight quick-picker (`320px`), embedded "Disable AI" at the top of the list, moved "Configure Models…" to the bottom of the list, and optimized key navigation.
- 📚 **Linux Desktop Integration Help Documentation** – Added a dedicated help article covering installation, Flatpak sandbox permissions, system font sharing, and desktop integration troubleshooting.

### Removed
- **Removed Custom In-App Interface Scaling (`appScale`) & CSS `zoom`**: Removed custom interface scaling (`Ctrl+Alt+=`, `Ctrl+Alt+-`, `Ctrl+Alt+0` and the Settings slider) which relied on CSS `zoom`. This permanently resolves the cursor placement drift and text selection misalignment on WebKitGTK / Flatpak runtimes, eliminates texture blurriness, and relies on native OS-level display scaling (which works seamlessly across all platforms) alongside the dedicated **Editor Zoom** (`Ctrl+=` / `Ctrl+-`) for screenplay text scaling.

### Fixed
- 📐 **WebKitGTK & Flatpak Editor Selection Alignment** – Resolved selection highlight offset and caret positioning drift on WebKitGTK / Flatpak runtimes by removing artificial interface zoom transforms and aligning editor layout dimensions cleanly with native system pixel ratios.
- 📜 **Editor Viewport Scroll Jump on Palette Toggle** – Fixed a bug where opening or closing the AI Model Palette would forcibly scroll the editor viewport back to the top by removing aggressive `scrollIntoView` effects and configuring non-intrusive focus management.
- ⌨️ **Palette Double-Jump Keyboard Navigation** – Fixed duplicate keydown event bubbling between the modal container and search input that caused arrow key navigation to skip list items.
- 🔤 **Flatpak Font Access Permissions** – Configured sandbox filesystem access to user font directories (`~/.local/share/fonts:ro`, `~/.fonts:ro`, `/usr/local/share/fonts:ro`) so custom installed screenplay fonts render seamlessly in Flatpak.
- 🔍 **Translation Engine Regex Syntax** – Corrected escaped character classes in the screenplay translation regex parser to ensure clean linting and regex evaluation.

## [0.4.23] - 2026-09-09

### Added / Improved
- ⚡ **Quick AI Model Switcher Palette (<kbd>Alt+Shift+M</kbd>)** – Introduced a minimal, fast floating model chooser dialog to switch between custom OpenAI-compatible API models and locally running Ollama models on the fly. Includes quick options to disable AI or jump straight to provider configuration in Settings. Accessible via shortcut, Command Palette, or UrAI panels.
- 🎬 **Scene-by-Scene Screenplay Translation Architecture** – Transitioned whole-document translation from fixed line batches to narrative scene-by-scene units (`LineType.heading` boundaries) with adaptive sub-chunking for scenes exceeding 35 lines. Preserves narrative context, character speaker attributions, and emotional tone across scene progression.
- 🛡️ **Tauri Drag-and-Drop Listener Lifecycle Guard** – Hardened window event listener cleanup in `useNativeAppBehavior` against unhandled Tauri `TypeError: Cannot read properties of undefined (reading 'handlerId')` unregistration crashes during React unmounts and hot reloads.
- 🔄 **Synchronous Active Script State Synchronization** – Ensured `activeScriptIndexRef` and `activeFileIdRef` immediately synchronize during script duplication, deletion, creation, switching, and reordering in `FileContext`, preventing background updates from dropping or targeting outdated scripts.
- 🏷️ **Fountain Character Prefix Guard & Body Text Cleanup** – Cleaned character name glossaries so leading `@` symbols are never passed to AI prompt instructions, and enforced strict prompt rules and post-processing filters ensuring `@` prefixes appear strictly on character cue lines and never leak into action descriptions or dialogue lines.
- 💬 **Dialogue Quotation Stripping** – Automatically strips model-generated surrounding quotes (`"..."`, `'...'`, `“...”`) from translated dialogue lines to adhere to industry screenplay formatting standards.
- 🎭 **Action Parentheses Cleanup** – Automatically strips model-generated enclosing parentheses `(...)` from action and description lines, preventing the Fountain parser from misinterpreting action lines as parentheticals.
- 🌐 **Cross-Lingual Tokenizer Script Sanitizer** – Built automatic glyph sanitization to filter out cross-lingual tokenizer bleeding (e.g. accidental Japanese/CJK ideographs or neighboring Indic scripts like Telugu leaking into Tamil translations).
- 🧹 **Production Tags Removal** – Cleaned up legacy production breakdown tag data structures and CSV export routines to reduce bundle overhead.
- 🧪 **Comprehensive Automated Test Coverage** – Expanded translation engine unit tests to **23 tests** covering scene segmentation, adaptive chunking, rate-limit backoffs, character prefix preservation, quote removal, action parenthesis cleanup, and foreign glyph sanitization.

## [0.4.22] - 2026-09-05

### Added / Improved
- 🌍 **Complete Rewrite of "Translate Whole Document"** – Overhauled the screenplay translation system to eliminate mid-stream parsing race conditions, transitioning to clean batch wait-then-parse execution with preceding scene context for narrative continuity.
- 🔄 **Intelligent 5-Attempt Auto-Retry & Failure Reporting** – Batches automatically retry missing or unparsed lines up to 5 times with exponential backoff. Any remaining unparsed lines are surfaced in the completion screen with an instant **"Retry Failed Lines"** recovery button.
- 📡 **Live Streaming Translation Preview** – Added a real-time live preview pane inside the translation modal displaying streaming output as the AI model produces it.
- 🌐 **Expanded Multilingual Support** – Expanded supported translation languages from 10 to 18 (adding Korean, Arabic with RTL direction, Russian, Turkish, Telugu, Kannada, Malayalam, and Thai), each configured with native script examples.
- ⚡ **Dynamic Token Limits & Safe Ollama Streaming** – Enabled dynamic `maxTokens` (8192 tokens for translation) in AI providers, and safeguarded Tauri event listeners with idempotent unlisten guards to prevent unhandled IPC unregister errors.
- 🐛 **In-App Bug Reporting & Diagnostic System** – Added a dedicated in-app Bug Report Modal (`Ctrl+K` → "Report a Bug") with reproducible steps input, system diagnostics (OS, memory, screen resolution, Tauri backend state), privacy opt-in controls, sanitized session log attachments, and direct Discord webhook integration.
- 💬 **Automatic Consecutive `(CONT'D)` Dialogue Tagging** – Integrated smart screenplay dialogue continuation tags, automatically appending `(CONT'D)` to character names during consecutive dialogue blocks.
- 📋 **Cross-Platform Robust Clipboard Utility** – Built a unified cross-platform clipboard service with asynchronous native clipboard access and synchronous fallback support across Windows and Linux.
- 🪟 **Seamless Borderless Chrome & Extruded Pane Geometry** – Redesigned the primary application layout into a continuous borderless chrome surface (`MainLayout`, `ActivityBar`, `HeaderBar`, `StatusBar`) with a smooth 12px rounded editor canvas that dynamically extrudes sidebars and side panels.
- 📐 **Mutual Pane Exclusivity** – Enforced single-pane workspace focus: opening any left-side panel instantly closes right-side panels (UrAI AI / Find & Replace) and vice versa.
- ⌨️ **Intelligent Workspace Shortcuts** – <kbd>Alt+M</kbd> now smoothly toggles the UrAI AI assistant open and closed while auto-dismissing the sidebar; <kbd>Ctrl+\\</kbd> closes any open right panel and opens the Outline View.
- 📏 **Persistent Workspace Dimensions** – Sidebar and Right Pane widths now persist across sessions and Zen Mode in `localStorage` with safety clamping.
- 🌊 **Fluid Pane Layout & Symmetrical Transitions** – Replaced static inner container pixel constraints with fluid 100% responsive width and synchronized 240ms `cubic-bezier(0.25, 1, 0.5, 1)` natural deceleration curves across all panel entrance and exit animations.
- 🧪 **Expanded Automated Test Coverage** – Expanded test suite to **71 test files and 709 tests** (100% pass rate), adding unit tests for translation retries, provider max_tokens, and element mapping.

### Fixed
- 🎯 **Translation Element Type Mapping** – Fixed critical bug in translation setup where integer constants did not match `LineType` enum values, ensuring checkboxes for Dialogue, Action, Headings, Parentheticals, and Transitions correctly map to the intended Fountain line types.
- 🛡️ **Tauri Event Listener Unregister Race Condition** – Fixed unhandled `@user-script` IPC errors thrown during rapid translation batches by ensuring Tauri stream listener cleanups are idempotent.

## [0.4.21] - 2026-08-27

### Added / Improved
- 📦 **Gen 3 Multi-Document `.actone` Bundle Layout** – Standardized the `.actone` bundle architecture so all screenplay and prose documents are cleanly organized and preserved within the `files/` directory alongside the `project.json` manifest. Automatically migrates legacy root-level script bundles on open.
- 🔄 **Automatic Script Metadata Migration** – Renaming a document inside the Project Pane now automatically migrates all associated metadata—including notes (`notepad`), tasks (`todos`), parking lots (`parking`), character genders (`genders`), character profiles (`characterProfiles`), and production tags (`productionTags`)—to the new file path, preventing orphaned data.
- 🧹 **Orphaned Metadata Cleanup on Script Deletion** – Deleting a script cleans up its associated metadata across all settings maps, and multi-script bundle export isolates production tags via `resolvePerScript()`.
- 🖱️ **Project Pane Right-Click Context Menu** – Added direct `onContextMenu` support across all document cards in the Project Pane, providing instant right-click access to Rename, Move Up, Move Down, Duplicate, and Delete actions.
- 🖱️ **1:1 Scrollbar Pointer Tracking & Rubber-Band Removal** – Replaced global `scroll-behavior: smooth` with `scroll-behavior: auto` and applied `overscroll-behavior: none` across the editor scroll area and sidebar cards. Dragging the scrollbar thumb now tracks the mouse pointer instantaneously without elastic lag or boundary bounce.
- 🚀 **Streamlined Welcome Screen** – Removed redundant Theme dropdown options from the Welcome Screen for a cleaner, distraction-free project launcher interface.
- 🌐 **Cross-Platform Docs Generation & Web Sync** – Created dedicated `generate_docs_linux.js`, `generate_docs_windows.js`, and auto-detecting `generate_docs.js` scripts in `iyal-ink/`, keeping the public web documentation in sync with all 88 help articles across 10 categories.
- 🧪 **Automated Test Coverage** – Expanded the test suite across the codebase to **63 test files and 652 tests** (100% pass rate).

### Fixed
- ✏️ **Project Pane Rename Focus & Typing Glitch** – Fixed an issue where opening the Rename input from the context menu caused focus-restoration race conditions in MUI Menu to blur the input prematurely. Configured autofocus with one-time text selection on focus to ensure uninterrupted typing.
- 💾 **Save Pipeline Data Integrity & Re-Entrancy Guard** – Updated `saveFile` to write `rawText` directly, eliminating latency from debounced AST reconstruction. Added an `isSaving` guard to prevent Windows file-lock collisions (`SharingViolation`) during rapid double `Ctrl+S` keystrokes.
- 🔒 **Atomic Backend File Writes** – Updated Tauri backend save dialogs for PDF and Theme exports (`save_pdf_dialog`, `save_theme_dialog`) to write atomically via temporary files, preventing partially written or corrupted files upon system interruptions.



## [0.4.20] - 2026-08-26

### Added / Improved
- 🎨 **Comprehensive UI Overhaul & Design System Unification** – Unified all UI elements across the app with consistent border radii (pill buttons, rounded cards, dialog surfaces) and soft multi-layered elevation shadows across both light and dark modes.
- 🚀 **Redesigned Welcome Screen** – Modernized the welcome experience with floating window controls, an enlarged ActOne brand mark, elevated floating island cards with smooth hover feedback, and a StatusBar-styled footer with centered copyright info.
- 🪟 **Streamlined TitleBar Across All Windows** – Cleaned up TitleBar headers across all secondary windows and modals (Settings, Help, Export, Themes, X-Ray, About, Tutorials, Fix Formatting, Title Page Editor, Structure Import) by removing redundant icons and resolving hardware-accelerated tile clipping on WebKitGTK.
- 🎬 **Standalone Fountain Mode Refinement** – Automatically hides the Project / Scripts pane from the Activity Bar when working on standalone Fountain files (`.fountain`, `.txt`), preserving a focused, distraction-free environment.
- 🧹 **Feature & Footprint Cleanup** – Completely removed legacy ambient sound features and dependencies, streamlining application settings and memory footprint.

### Fixed
- 📂 **Welcome Screen File Picker Stability** – Prevented duplicate dialog triggers when dismissing or canceling the file picker on the Welcome Screen.
- 🖥️ **WebKitGTK Compositor Artifacts** – Fixed hardware-accelerated clipping and uninitialized tile issues on borderless windows under Linux WebKitGTK.

## [0.4.19] - 2026-08-22

### Fixed
- 💾 **Prose Document Save & Content Preservation** – Resolved an issue where opening an `.actone` bundle with an active prose/markdown document (`.md`) caused its text content to be saved as an empty string. The saving and file-opening routines now directly use raw markdown text and initialize dedicated prose structures rather than reading empty screenplay line lists.

## [0.4.18] - 2026-08-22

### Added / Improved
- 🚀 **Project Landing Pad & Zero-Script Projects** – New `.actone` projects now start cleanly on the interactive Landing Pad, offering instant actions to create a Screenplay (`.fountain`), start Prose (`.md`), or import existing files without forcing a blank editor.
- 📝 **Prose & Markdown Document Support (`.md`)** – Introduced native multi-document Prose support within `.actone` bundles. Write treatments, outlines, character bibles, and prose notes alongside your screenplays with full Markdown formatting (headings, blockquotes, ordered/unordered lists, and code blocks).
- 📊 **Prose-Specific Statistics & Metrics** – Switched status bar and document metrics to context-aware modes: displaying word count, character count, and estimated reading time for Prose documents, and page count, scene count, and characters for Screenplay documents.
- 📄 **Native Rust Markdown PDF Export** – Extended the backend Rust PDF export engine to render Markdown prose documents with clean typography, blockquote indentation, formatted lists, and custom styling.
- 🏗️ **Modularized Core Editor Architecture** – Refactored the editing core into `CoreEditor`, `useCoreCodeMirror`, and `useScriptCodeMirror` with `ScriptEditorContext`, streamlining state management, scene navigation, and multi-document switching.
- 🗂️ **"Project Pane" Nomenclature & UI Unification** – Renamed the legacy "Scripts Pane" to "Project Pane" across the Activity Bar, tooltips, Command Palette, and documentation to reflect multi-document screenplay and prose workspaces.
- 🎓 **Interactive Onboarding Tutorials Redesign** – Updated interactive tours for the new UI: the Basic UI Tour launches on the Landing Pad and seamlessly loads the sample screenplay (*Bee Detective v2*) upon advancing. Completely removed obsolete tagging steps and updated Outline View guides.
- ⌨️ **High-Visibility Shortcut Badge on Tour Cards** – Replaced the condensed shortcut label on Tour Card buttons with a prominent, high-contrast `Shift+Enter` badge.
- 📋 **Seamless Structure Template Import on Plain Projects** – Importing screenplay structure templates (Save the Cat, Hero's Journey, Three-Act Structure) into an empty project now automatically generates `<filename>_<structurename>.fountain`, populates the structure beats, and opens the editor.

### Fixed
- 🔌 **Tauri IPC Listener Cleanup Stability** – Fixed race conditions during window and file switching where unlisteners could trigger before handler registration completed, eliminating `TypeError: Cannot read properties of undefined (reading 'handlerId')` errors.
- 📜 **Prose Document Parsing in File Context** – Corrected settings merging and document state updates when switching between screenplay and markdown documents within multi-script bundles.

## [0.4.17] - 2026-08-17

### Added / Improved
- 🔤 **Curly Apostrophe & Typographic Contraction Support** – Enhanced spellchecking and word tokenization to natively recognize right single quotation marks / curly apostrophes (`\u2019`), preventing false-positive spelling errors on contractions like `couldn’t` or `don’t`.
- 🎭 **Character Name Exclusions in Spellchecking** – Integrated dynamic screenplay character name awareness into the spellchecking engine so character names from the script are automatically excluded from being flagged as spelling errors.
- ⚡ **Optimized Background Spellcheck Scheduling** – Streamlined spellcheck scheduling by caching full document checks on startup/forced events and utilizing debounced viewport checks during edits to minimize background re-processing.
- 🎨 **Enhanced Catppuccin & Custom Theme Mappings** – Expanded theme system with dynamic Catppuccin palette color mapping overrides across light and dark modes, standardizing surface, accent, and typography colors.
- 💬 **Native Tauri Dialogs** – Migrated browser confirm and alert dialogs (such as project structure and screenplay element imports) to native Tauri dialogs for a cohesive desktop experience.
- 🔍 **Command Palette Streamlining** – Refactored the Command Palette to remove redundant recent command tracking and polished category subheader typography and spacing.

### Fixed
- 📜 **Dialogue & Parenthetical Contiguity** – Refactored Fade In and screenplay dialogue parsers to maintain contiguity between dialogue and parenthetical lines, preventing improper breaks during script import.

## [0.4.16] - 2026-08-16

### Added / Improved
- ✍️ **Native Rust Spellcheck Engine** – Integrated a high-performance, pure-Rust spellchecking engine using `spellbook` (from the Helix editor team), delivering instantaneous, memory-safe spellchecking without any C++ runtime dependencies.
- 📦 **Embedded Offline English Dictionary** – Bundled American English dictionary files (`.aff` + `.dic`) directly into the application binary via `include_str!`, ensuring out-of-the-box offline spellchecking with zero downloads.
- 🌐 **Multi-Language Dictionary Downloads** – Built-in dictionary manager supporting on-demand downloads for international languages (Spanish, French, German, Italian, Portuguese, Russian, and more) directly from CDN with disk caching.
- 🎬 **Screenplay Element Awareness** – Screenplay-specific syntax and terms (`INT`, `EXT`, `POV`, `VO`, `FOUNTAIN`, `SLUGLINE`, uppercase acronyms $\le 5$ chars), as well as Scene Heading lines, Character lines, Dual Character lines, and Transition lines, are intelligently excluded from spellchecking.
- 〰️ **Persistent High-DPI Squiggly Underlines** – Replaced coarse native wavy underlines with crisp, symmetrical repeating SVG wave decorations that hug the character baseline and stay persistent across clicks, cursor movements, and scrolling.
- 🖱️ **Context Menu Corrections & Dictionary** – Right-clicking any flagged typo displays instant spelling replacement suggestions, **"Add '[word]' to Dictionary"** (persisted across sessions), and **"Ignore '[word]'"** (for the current session).
- ⚙️ **Dedicated Spellcheck Settings Tab** – Introduced a new **Spellcheck** tab in Settings with a master toggle (off by default), active language selector, installed dictionary management, downloadable languages catalog, and custom dictionary word list management.
- 📊 **Status Bar Language Indicator & Quick Menu** – Added an active language indicator to the status bar (rendered normally when enabled, faded when disabled) with a popup menu to toggle spellcheck on/off, switch languages, or open settings.
- 📥 **Script Importers (Final Draft, Fade In & Fountain)** – Added direct script import from the Welcome Screen and editor supporting **Final Draft (`.fdx`)**, **Fade In (`.fadein`)**, and **Fountain (`.fountain`, `.txt`)** formats.
- 🎯 **Forced Fountain Element Formatting** – Parsed scripts automatically receive forced Fountain syntax (Scene Headings with `.`, Characters with `@`, Actions with `!`, Transitions with `>`, and Shots with `!!`), guaranteeing 100% accurate screenplay element classification.
- 💾 **Instant `.actone` Project Conversion** – Imported scripts are instantly structured into native ActOne projects and trigger an immediate save prompt to preserve work directly as `.actone` bundles.
- ⌨️ **Command Palette Actions** – Added "Import Screenplay...", "Enable Spellcheck" / "Disable Spellcheck", and "Open Spellcheck Settings..." commands.
- 📄 **Stable & Accurate Editor Pagination** – Harmonized editor status bar pagination with native Rust PDF export metrics; eliminated rapid page number jumping during typing by preserving authoritative Rust page breaks in desktop mode and correctly distinguishing title page headers from content pages.
- 🪟 **Window Size & Position Retention** – The main editor window now remembers its size, position, and maximized state across sessions on Windows, Linux, and macOS, restoring it instantly on launch without any resize flash.

## [0.4.15] - 2026-08-11

### Fixed
- 💾 **Large Screenplays & `.actone` Bundle Save Fix** – Resolved a critical saving freeze on large screenplays (80–100+ pages) by restoring synchronous direct zipping (`zipSync`) and converting byte buffers to flat numeric arrays before Tauri IPC transfer. This prevents Web Worker security blocks and JSON object map inflation from hanging the save process.
- 🔄 **Infinite Page Breaks Loop Fix** – Eliminated a main-thread deadlock in `paginateScreenplay` where backtracking for consecutive scene headings or character names at page breaks created an infinite pagination loop.
- 🔌 **Safeguarded Tauri IPC Event Cleanup** – Wrapped event unlisten handlers in `App.tsx` with safety `try/catch` guards to prevent `TypeError: Cannot read properties of undefined (reading 'handlerId')` crashes during hot-reloads and unmounts.

### Added / Improved
- 🗄️ **Project-Centric Snapshots** – Standardized screenplay snapshot backups to save exclusively inside the `.snapshots/` folder within your active project directory. Removed redundant save location dropdowns from Settings.
- 📂 **Snapshots Folder Shortcut** – Updated the "Open Snapshots Folder" action to open the root `.snapshots/` directory, allowing instant visibility of all historical script backups.
- 📦 **Streamlined Repository** – Cleaned up the repository by removing legacy Flatpak configuration files, workflows (`build-flatpak.yml`, `update-flathub.yml`), version syncing tasks, and developer guide references.

## [0.4.14] - 2026-08-11

### Fixed
- ⏭️ **Scene Navigation Keybinding Fix** – Intercepted `Alt-ArrowUp` and `Alt-ArrowDown` in CodeMirror's internal keymap to prevent default line dragging, restoring smooth `Alt+↑` / `Alt+↓` scene navigation (`useCodeMirror.ts`).
- 📦 **Flatpak Host Fonts Permission** – Added `--filesystem=host-fonts` to Flatpak finish-args (`flatpak/ink.iyal.actone.yml`), allowing access to host system fonts without sandboxing path reservation warnings.

## [0.4.13] - 2026-08-11

### Added
- 📖 **Quick Guide Overlay (`F1`)** – Pressing `F1` opens the new **Quick Guide** modal (`QuickGuideModal.tsx`), featuring sticky tabs for **Shortcuts** and **Syntax Reference**, generous spacing, and a brand footer with `iyal.ink`.
- ⌨️ **Phosphor `KeyReturn` Icon** – Integrated Phosphor's `KeyReturn` icon (`KeyboardShortcutsIcon`) for the Quick Guide header, supporting all 3 dynamic icon style variants (`fill`, `regular`, `duotone`).
- ⏭️ **Previous & Next Scene Navigation** – Added `Alt+↑` / `Alt+PageUp` (Previous Scene) and `Alt+↓` / `Alt+PageDown` (Next Scene) shortcuts for rapid keyboard navigation between scene headings (`EditorContext.tsx`).
- 🔄 **Centralized Dynamic Shortcuts & Syntax Registry** – Created `src/constants/shortcuts.ts` as a single source of truth for all keyboard shortcuts and exact Fountain syntax rules (sluglines, character names, transitions, lyrics, dual dialogue, markers, storylines, and scene colors).

### Fixed
- 🐛 **Linux CodeMirror `p.top` Layout Crash** – Refactored scroll position measurements in `useCodeMirror.ts` to use CodeMirror's native `view.requestMeasure()` API instead of raw `requestAnimationFrame` calls, eliminating `TypeError: undefined is not an object (evaluating 'p.top')` crashes on WebKit / Linux.
- 📦 **GitHub Actions Flatpak Workflow** – Fixed CI/CD Flatpak build failures by implementing a 2-job pipeline (`build-binary` on bare runner + `package-flatpak` inside `ghcr.io/flathub-infra/flatpak-github-actions:gnome-48` container with `--privileged` and `safe.directory` setup).

## [0.4.12] - 2026-08-10

### Fixed
- 🪟 **Windows App Shutdown Crash Fix** – Fixed an intermittent Windows application crash (`tao` event loop runner panic: `cannot move state from Destroyed`) when closing the app by intercepting exit signals cleanly.

### Added / Improved
- 🛑 **Graceful App Shutdown Sequence** – Implemented a clean process teardown sequence that automatically aborts active background streaming/AI requests (`ollama::cancel_all_sessions`), flushes pending panic/error logs to disk, and safely releases OS system resources before process exit.

## [0.4.11] - 2026-08-10

### Fixed
- 🔢 **Scene Renumbering & Clearing Fix** – Fixed "Renumber Scene Headings" and "Clear Scene Numbers" in the Command Palette by dispatching document changes directly to CodeMirror's `editorView`, resolving an issue where updates were blocked or lost.
- 🎨 **Classic Dark Theme Selection Contrast** – Fixed low contrast bug on selected active items in Classic Dark theme where dark grey text rendered on dark grey backgrounds by forcing high-contrast text rendering.

### Added / Improved
- 🇮🇳 **Enhanced Indic Script Language Support** – Integrated font fallback chain (`--font-editor-indic`) featuring bundled fonts for Malayalam (*Baloo Chettan 2*, *Mukta Malar*), Hindi/Marathi (*Mukta*), Telugu (*Hind Guntur*), Bengali (*Hind Siliguri*), Gujarati (*Hind Vadodara*), Kannada (*Baloo Tamma 2*), Punjabi (*Baloo Paaji 2*), and Odia (*Baloo Bhaina 2*).
- 🔤 **Global UI Font Engine** – Migrated the application design system to **Inter** across all UI elements, navigation panels, header tabs, and popovers (`src/index.css`, `src/theme/muiTheme.ts`).
- 🏷️ **Uniform Fixed-Size Script Tabs** – Standardized open file tabs in the header bar to a clean 175px fixed width with text-overflow ellipsis for long titles (`HeaderBar.tsx`).
- 💡 **Rich Script Tooltips & 1-Second Hover Delay** – Added rich script title and file path tooltips to tabs and configured a global 1-second (1000ms) hover delay across all tooltips, including Activity Bar buttons (`muiTheme.ts`).
- 🎨 **Outline View Overhaul** – Redesigned scene cards with soft, translucent background color fills (`color-mix`), bold 700 scene titles, readable `0.7rem` scene number badges, and separate attached sub-cards for Storylines and Synopses.
- ✍️ **Enhanced Synopsis Styling** – Improved synopsis font size (`0.75rem` / 12px) with comfortable line-height (`1.4`) and dedicated sub-card presentation.
- 🖱️ **Theme-Adaptable Mouse Cursor** – Integrated Bootstrap text selection mouse cursor with dynamic light/dark mode color adaptation (pitch black in light mode, pure white in dark mode).

## [0.4.10] - 2026-08-09

### Fixed
- 🖱️ **Linux Caret & Selection Fix** – Fixed duplicate caret and selection rendering bugs on Linux by replacing CodeMirror's `drawSelection` with a custom cursor layer.

### Changed / Improved
- 🎨 **Catppuccin Mocha Theme** – Made the theme more consistent using proper Mocha palette colors (Mantle sidebar, darker Crust editor).

## [0.4.9] - 2026-08-08

### Added
- 🤖 **Agentic AI Tools & Batch Tool Calls** – Enabled dynamic tool execution within UrAI AI (`src/lib/aiTools.ts`), supporting batch tool calls, direct script reading/editing, line insertions, deletions, replacements, scene metadata extraction, and automatic character profile syncing with the X-Ray window.
- 💬 **Direct AI Chat & Composer** – Replaced legacy prompt listeners with direct AI chat session management in `UrAIPanel.tsx` and `useAIChat.ts`, featuring streaming responses, custom prompt configurations, rich markdown rendering, and interactive Fountain script diff cards (`FountainBlock.tsx`).
- ⚡ **Scene Indexing Engine** – Integrated a high-performance AST scene indexer (`src/utils/sceneIndexer.ts`) with character, location, dialogue, and line range extraction for instant script navigation and precise AI tool targeting.
- 🎯 **Global Cursor Context** – Added `CursorContext` to track active cursor positions, line numbers, and script selections globally across the editor and AI features.
- 🎨 **App Native Context Menus** – Replaced heavy Material-UI context menus with zero-dependency native-style custom app context menus (`ContextMenu.tsx`) across the editor, tab bar, and snapshot panel with full keyboard accessibility, submenus, and viewport auto-clamping.

### Changed / Improved
- 💾 **Smart Idle Auto-Save** – Enhanced auto-save logic in `FileContext.tsx` to monitor user keypress activity and defer background file saves until the user has been idle for at least 1500ms using `requestIdleCallback`, eliminating micro-stutters while typing.
- 🚀 **Active Line Render Optimization** – Refactored CodeMirror's `activeLineAlwaysPlugin` to update line decorations only when the cursor line number changes or document updates, reducing redundant re-renders on selection events.
- 📜 **Typewriter Pointer Selection** – Extracted typewriter scroll logic into `src/editor/typewriter.ts` and disabled viewport centering on pointer selection events to prevent erratic scrolling during mouse drag selection.
- 📦 **Asynchronous Bundle Packing** – Converted `.actone` file bundle compression (`src/utils/actone.ts`) to execute asynchronously off the main UI thread using `fflate`.
- 👁️ **Enhanced Editor Caret Visibility** – Increased cursor width to 2px with high-contrast dynamic theme color matching (`var(--text-color, var(--editor-cursor))`) for improved visibility across light and dark themes.

### Fixed
- 🏷️ **Publisher Display Name Fixes** – Updated MSIX installer manifests (`AppxManifest.xml`, `bundle.config.json`, `Cargo.toml`, `tauri.conf.json`) to use `iyal.ink` as the publisher display name and removed deprecated configuration properties.
- 🪟 **Tauri Window Teardown Crash** – Prevented invalid resource ID rejections during window dragging and teardown from surfacing as false crash windows, while retaining them for diagnostics.

## [0.4.7] - 2026-08-05

### Added
- ✨ **Fix Formatting Feature** – Introduced a standalone screenplay layout formatting engine (`src/utils/fixFormatting.ts`) accessible via the Command Palette (`Ctrl+K`). Automatically collapses dialogue blank lines, enforces 1 blank line between elements, preserves multi-line action paragraphs, trims whitespace after forced syntax symbols (`.`, `#`, `=`, `@`, `!`, `~`), trims inline notes (`[[ ]]`), and normalizes title page headers.
- 📊 **Fix Formatting Summary Modal** – Added a 0px border-radius summary modal (`FixFormattingModal.tsx`) that opens upon completion of Fix Formatting, displaying a breakdown of lines removed, dialogue spaces collapsed, syntax prefixes trimmed, and note spaces cleaned.
- 📚 **Help Guide & Docs Integration** – Added a dedicated "Fix Formatting" article to the Help Guide (`src/data/helpArticles.tsx`) and updated feature documentation (`13-command-palette.md`, `19-help-guide.md`).

### Changed / Improved
- ⚡ **Accelerated Startup & Welcome Screen** – Parallelized initial recent file `file_exists` filesystem checks using `Promise.allSettled()` and pre-cached theme state synchronously from `localStorage`, eliminating load lag on Windows and Linux.
- 🎨 **App Re-branding & Title** – Updated Welcome Screen header title to **"Welcome To ActOne Screenplay!"**.
- 🔲 **Studio-Style About Modal** – Redesigned `AboutModal.tsx` with a sharp 0px border-radius layout, integrated `<TitleBar />`, and squarish container cards.
- 🏷️ **Copyright Tag Link** – Replaced plain copyright text in AboutModal and WelcomeScreen footers with a tag badge containing a clickable `iyal.ink` link.
- 🔒 **Viewport & Scroll Lock** – Added root-level scroll position snapshotting in `useModals.ts` to prevent editor viewport jumps when opening or closing modals.

### Removed
- 🔋 **Low Power Mode Removal** – Removed deprecated Low Power / Battery Saver mode settings, CSS overrides (`body.low-power-mode`), and parse-delay throttle logic across the app.

## [0.4.5] - 2026-08-03

### Changed / Improved
- 🇮🇳 **Indic Font & Typography Support** – Integrated comprehensive Indic script fonts (Mukta Malar, Mukta, Noto Sans Telugu/Tamil/Malayalam/Kannada/Bengali/Gujarati/Devanagari/Oriya/Gurmukhi) in the editor font stack and resolved fallback italic glyph rendering.
- ✒️ **Non-English Underline Offset** – Configured `text-underline-offset: 3px` and `text-decoration-skip-ink: none` for `.cm-fountain-underline` to ensure underlines clear low glyph descenders and vowel signs in complex scripts.
- 📄 **PDF Italic Export** – Enhanced backend Rust PDF export engine to support italic text rendering across script elements.

## [0.4.4] - 2026-08-03

### Added
- 🚨 **Severity-based Crash Recovery** – Crashes are classified by severity (`pane` / `window` / `app`) and recovered based on where the failure happened, not the error type: contained pane failures show an inline Retry bar and keep the app running, window-level failures open a compact crash window with a Reload action, and app-level failures offer a full Restart.
- 🪟 **Compact Crash Window** – New standalone 540×480 crash window showing the error code, diagnostics, and severity-matched recovery actions (`Reload Window` / `Restart App`) with Dismiss and Copy options.
- 🎛️ **Recovery Commands** – Added `reload_window(label)` (reloads only the affected webview so other windows survive) and `restart_app` Tauri commands.
- 🟩 **UrAI Status Indicator** – The UrAI entry moved from the header bar to a full-height square at the far right of the status bar: green when an AI provider is configured (click toggles the UrAI pane), red when none is set (click opens UrAI Settings).
- 🎯 **Consolidated UrAI Commands** – The Command Palette now offers exactly two UrAI entries — "Open UrAI Pane" (`Alt+M`) and "Open UrAI Settings" — replacing the four overlapping options (Toggle UrAI, Open UrAI, Open UrAI Pane, Switch Sidebar Tab: UrAI).

### Changed / Improved
- **Always-Complete Diagnostics** – Crash reports merge system info at send time, so reports captured before OS/CPU/RAM resolution still ship with full system details in Discord.
- **Cleaner Discord Embeds** – Footer simplified to "Automatic crash report"; added a Scope field reporting crash severity.
- **Dev-Safe Reporting** – Reports are captured and surfaced in the crash UI but never queued or posted to Discord during development (`npm run dev` / `npm run tauri dev`); only production builds send.

### Removed
- **Previous-Session Crash Detection** – Removed heartbeat/clean-exit tracking, the startup "previous session crashed" notice, and the `webview-crash` report type. A crashed session already sent its report live, and Alt+F4 no longer triggers false positives.
- **Title Bar UrAI Button** – Removed in favor of the status bar indicator and Command Palette.

### Fixed
- **UrAI AI Test Regression** – Fixed the `useAIChat` test that failed on the `registerTranslationAbort` mock introduced during 0.4.3's AI cancellation work.

## [0.4.3] - 2026-08-01

### Added
- 📤 **Export Pane Overhaul** – Redesigned the screenplay Export Modal into a modern, compact, two-column window with a vertical format sidebar and fixed height (`520px`) to eliminate layout jumping.
- ⏹️ **Immediate AI Cancel/Stop** – Integrated a global Stop button in the status bar with pulsing square indicator to immediately terminate active UrAI chat generation or document translation tasks.
- ⚙️ **Atomic File Writing** – Reimplemented Rust file saving (`save_file_content` and `save_file_binary`) to write to a temp file first and rename it, preventing 0-byte file corruption on OS crashes.
- ⚡ **Web Worker Background Parser** – Offloaded Fountain script AST parsing to a background Web Worker thread, eliminating typing lag and keeping the main UI thread completely fluid.
- 🗂️ **Virtualized Outline View** – Virtualized rendering of the screenplay outline panel, allowing navigation of scripts with thousands of scenes with zero lag.
- 📜 **Dialog-aware Typewriter Scroll** – Enhanced Zen-mode typewriter scrolling with smooth CSS transitions and dialogue block tracking.
- 🏷️ **Clean Translation Names** – Translated scripts are now automatically named `[ScriptName]-[Language]` (e.g. `Script-Tamil`) rather than appending duplicate counters like `Script (2)`.

### Changed / Improved
- **MUI Icon Overhaul** – Replaced broken font icon buttons (B/I/U element style selectors) in the Export dialog with high-legibility native text styling and a clear heading row.
- **Watermark Controls** – Compacted watermark security preferences (headers, footers, center text/images) into inline cards with opacity sliders.
- **Editor Responsiveness** – Optimized tag state lookups, decreased editor debouncing timers, and broadened CodeMirror viewport margins to speed up typing on massive screenplays.

## [0.4.0] - 2026-07-24

- 🤖 AI – completely Bring Your Own Model (Either Local or by API).
- 💬 Chat interface – custom sidebar panel now features complete session history and advanced prompt configuration.
- 📐 Layout updates – streamlined MainLayout header bar with status bar indicators and removed the deprecated X-Ray launch button.
- ✍️ Smart editing – simplified blank line insertion logic after specific active fountain elements, improved key press detection, and cleaned up window native application keyboard shortcut event handling.
- 🎨 UI components – default properties configured for text fields to ensure consistent input text box styling.
- 📊 Script analysis – advanced metrics added for calculating acts, scenes, and settings. Get much better statistical details on all active project reports.
- 🧹 Deprecated cleanup – completely removed the legacy moodist subproject code files to keep our active repository clean and lightweight.

## [0.2.16] - 2026-07-06

### Added
- **Production Tagging Undo/Redo**: Integrated the production tagging system with CodeMirror's history stack. Adding or removing tags via the editor's context menu can now be fully reverted and restored using standard undo/redo shortcuts.
- **Redo Shortcut**: Added `Ctrl+Shift+Z` as a supported shortcut for Redo on Windows and Linux, matching modern text editor standards alongside `Ctrl+Y`.
- **Custom Theme Sharing**: Added import/export support for custom themes via the `.actheme` JSON file format, featuring native save/open dialogs and schema structure validation.
- **Custom File Icons**: Created and integrated dedicated custom document icons for `.actone` screenplay bundles (dark-themed logo) and `.actheme` files (gradient-themed logo) for OS-level file associations.

### Changed
- **Cursor Focus Retention**: Implemented event capture in the workspace area so clicking in empty margins or below the screenplay page no longer hides the cursor, keeping the editor active.
- **Cursor Initialization**: The editor now automatically focuses and places the caret at the first line of the document on initial project load or script switch.

### Fixed
- **Tagging System Corruption**: Fixed right-click text selection loss and re-parsing data corruption bugs. Added `migrateProductionTags` to auto-repair flat/hybrid tag layouts in older or corrupted `.actone` bundles.

## [0.2.15] - 2026-07-06

### Changed
- **Ambient Sound Engine**: Completely rewrote the focus sound generator. Replaced synthetic procedural audio (Oscillators/Noise) with a file-based asset loading engine (`AudioBufferSourceNode`) using high-quality static MP3 loops (Light Rain, Coffee Shop, Wind in Trees, Ocean Waves) for smoother, less fatiguing background audio.
- **Window Resize Handles**: Reduced edge hit zone from 8px → 2px and corner size from 24px → 6px so the resize cursor only appears at the very edge of the window.
- **Window Border**: Added a thin 1px border around the app window (`body`) using `var(--border-color)` as a visible grab handle.
- **Empty Line Selection**: Plugin now only activates during actual drag-selection (skips cursor-only positions). Empty lines within a selection show a single-character-width marker via `::before` pseudo-element, matching Windows native selection behavior.
- **Animations Removed**: Removed `bouncy-zoom-in` dialog animation, `editor-fade-in`, `skeleton-shimmer`, `cinematic-drift`, `orb-drift-*`, `quote-fade-in`, and `logo-glow-pulse` keyframes for improved UI responsiveness. Removed `MuiPaper-root` from transition list.
- **MUI Transition Duration**: Set `MuiDialog` transition duration to `0`, `MuiPopover` and `MuiMenu` to `1` (instant). Tooltip `enterDelay` and `leaveDelay` set to `0`.
- **Welcome Screen**: Removed aurora breathing animation from background gradient.

### Added
- **Interactive Tutorials**: Added a new guided Onboarding Tour feature with two modes: a quick UI tour of the app interface, and an interactive Fountain writing sandbox that live-validates your formatting as you learn.
- **Clipboard Fallback**: Copy/cut operations now fall back to `document.execCommand("copy")` via a temporary textarea when `navigator.clipboard.writeText` fails.
- **Context Menu Focus**: Editor refocuses after context menu opens (`setTimeout(() => view?.focus(), 0)`).

### Fixed
- **Tutorial Closure Bug**: Fixed an issue in the Onboarding Tour where closing the tutorial overlay would incorrectly force-close the user's active project file and drop them back to the Welcome Screen.

### Removed
- **Retro Typewriter Audio**: Removed the typewriter ambient track and its procedural logic.

## [0.2.13] - 2026-07-04

### Changed
- **Header Bar**: Height increased from 30px → 40px. Command Palette button moved from ActivityBar into HeaderBar (replaces the ActivityBar `ActionKey` icon). Window control button heights adjusted (minimize: 48px, maximize/close: 40px). Tab border radius removed. Titlebar border-bottom removed.
- **ActivityBar**: Replaced MUI `IconButton` with custom `Box`-based buttons for better click feedback and performance. Removed `onOpenPalette` prop. Added press-bounce animation on active state. Active tab styling changed to filled primary background.
- **Store Update**: Simplified `install_store_update` — now returns a Microsoft Store URL instead of performing the installation directly. The frontend opens the URL via Tauri's `openUrl` plugin. Outside Tauri, falls back to `window.open` for the Store page.

### Fixed
- **ActivityBar Layout**: Removed unused vertical padding/gap that was causing inconsistent spacing.

## [0.2.12] - 2026-07-04

### Added
- **X-Ray Analysis**: Completed the screenplay analysis dashboard feature.

## [0.2.11] - 2026-07-04

### Changed
- **Welcome Screen**: Restored the v0.1.x welcome layout — centered logo, dynamic quote, three action cards (New Project, Open Project, Templates) and recent project chips — instead of the cinematic redesign.
- **Welcome Screen Animation**: Replaced static gradient with a subtle aurora glow at the top that breathes (slow scale + opacity pulse) using the theme's primary color. Theme-aware opacity (0.22 dark, 0.38 light) so it stays visible on both backgrounds.

### Added
- **Microsoft Store Update Check (Welcome)**: "Update available" button in the welcome screen footer appears when a Microsoft Store update is detected. Clicking it triggers the Store install flow.
- **Theme Cubes in Welcome**: Footer theme picker now shows the 2x2 color cube (editor / sidebar / accent / dropdown) on both the button and each menu item, matching the Quick Settings pattern.
- **Keyboard Shortcuts**: Ctrl+N and Ctrl+O now work in the standalone welcome window, using the `editor:ready` event pattern for reliable window transitions.

### Fixed
- **Logo Drag**: The welcome screen logo is no longer draggable (the browser default `img` drag behavior was making the app feel like a website). Added `draggable={false}`, `onDragStart` preventDefault, and `WebkitUserDrag: none`.

## [0.2.9] - 2026-06-29

### Added
- **Fade In (.fadein) Export**: Native OSF v5.0 XML exporter with correct `<style basestyle="..."/>` format, DEFLATE-ZIP packaging, and proper settings units (1/100 cm). Supports all element types (scene headings, action, character, parenthetical, dialogue, dual dialogue, transitions, lyrics, shots, centered text), scene numbers, inline bold/italic/underline, and title page metadata. 21 unit tests covering ZIP round-trip and format correctness.
- **Batch Export (Export All)**: New "Export All" button in the ScriptsView pane opens the same Export Modal. On export, prompts for a target folder and writes all scripts in the bundle as individual files using each script's name as the filename with the chosen format extension (.fdx, .fadein, .fountain, .pdf).
- **Export Modal Header**: Batch mode displays all script names comma-separated; export button text updates accordingly ("Export All as PDF" vs "Export to PDF").

### Changed
- **Export Formats**: Export Modal toggle group expanded from 3 (PDF / Fountain / FDX) to 4 (PDF / Fountain / FDX / Fade In).
- **FDX Export**: Added `generate_fdx_string` and `generate_fadein_bytes` Rust commands for generating export content without save dialogs (used by batch export).

### Internals
- Added `zip = "2"` crate dependency for `.fadein` archive packaging and `.actone` bundle read/write.

## [0.2.6] - 2026-06-28

### Added
- **Cross-Window Settings Sync**: Rust `AppPrefs` backend (`app_prefs.rs`) with cross-window `app-prefs:changed` broadcast event, paired with a frontend `AppPrefsEngine` mirroring the `ThemeEngine` pattern. Changing a setting in any window propagates automatically to all open windows (SettingsWindow, HelpWindow, ThemeManagerWindow, TagManagerWindow, and main editor).
- **"Hide the Tags" Toggle**: Ne    w setting hides production breakdown tag markers (`=`) in the editor for a cleaner reading view. Toggle via Settings/Quick Settings or Command Palette.
- **Quick Settings Theme Picker**: Redesigned theme section with color swatches grouped by Light / Dark / Adaptive / Custom, matching the Welcome Screen pattern.
- **Per-Script Settings**: New `perScriptSettings.ts` utility enables script-specific settings in multi-script `.actone` bundles. Production tags, parking items, todos, notepad, and character genders are now stored and retrieved per individual script rather than globally.

### Changed
- **Theme Resolution**: Introduced shared `resolveThemeConfig()` in `themeUtils.ts` for consistent theme resolution across all windows, including custom themes and adaptive (system dark/light) mode.
- **SettingsWindow**: Removed theme dropdown; theme selection is now exclusively in Quick Settings. The window now respects cross-window pref changes.
- **TagManagerWindow**: Removed Edit Tags tab. The window now receives resolved per-script production tag settings on init.
- **.actone Bundle Format**: Multi-script bundles now store `characters.json`, `todos.json`, `parking.json`, and `notepad.json` as per-script maps. Removed `marker.json` entirely from the bundle.
- **Editor Line Tracking**: Active line tracking switched from ID-based to index-based (`activeLineNumber`), improving OutlineView scroll synchronization and scene selection accuracy.
- **Smart Clipboard**: Copy, cut, and paste in Command Palette now use `navigator.clipboard` API instead of deprecated `document.execCommand`.
- **Chunk Splitting**: Improved Rollup chunk partitioning in `vite.config.ts` for smaller async bundles.

### Fixed
- **HelpWindow & ThemeManagerWindow**: Now correctly load custom themes and respect `appScale` / `systemDark` from the broadcast state.
- **Page Breaks**: Removed stale `pageBreaks: undefined` spread from `FileContext` when merging parsed document settings.

### Removed
- **Scrite References**: Removed residual Scrite-related comments from the PDF exporter Rust source.
- **marker.json**: Removed from `.actone` bundle read/write (legacy artifact; marker data was never actually used).

## [0.1.16] - 2026-06-22

### Changed
- **Branding Attribution**: Renamed Lune Studio Works to Write Up Film Service Company.
- **Markers Navigation Filters**: Rebuilt the Markers list filter UI. Replaced static color chips with a popover filter menu containing Marker Color and Storyline filters.
- **Marker Lists Item Details**: Added outlined storyline tag chips inside each list item matching navigator style.

### Fixed
- **Vite Developer Server**: Ignored Visual Studio `.vs/` files in Vite's HMR watcher to prevent file lock crashes on Windows.
- **CI Workflows**: Enabled Rust caching in release actions and resolved MSIX packaging build failure by correcting the Square310x310Logo icon target.

## [0.1.13] - 2026-06-21

### Added
- **Inline Ghost Text Autocomplete**: Character names, locations, and parenthetical extensions (V.O., O.S., etc.) now appear as faint ghost text inline as you type. Press Tab to accept; press ArrowDown to open the full dropdown for alternative matches.
- **Quick Tag Mode**: Hold Ctrl while right-clicking a selection to open a streamlined context menu showing only category/tag options — no more wading through the full menu for production breakdown tagging.
- **Empty Line Visual Selection**: Empty lines now properly show selection highlighting, making multi-line selections visually consistent.
- **Gender Cycle Pill**: In the Characters sidebar, gender is now set by clicking a colored pill that cycles through Unknown → Male → Female → Non-Binary, replacing the previous dropdown menu.
- **Tutorial Topics Reference**: Added `TUTORIAL_TOPICS.md` outlining planned video tutorial topics for future documentation.
- **Production Breakdown Matrix**: Added a structured, scene-wise grid view that aggregates breakdown tags (Cast, Prop, VFX, etc.) under their corresponding scenes for easier reference.
- **CSV Export**: Added support for exporting production breakdown data to a CSV sheet (using native save dialogs under Tauri, and data-URI downloads under web browsers).
- **Automatic Cast Detection**: Scenes automatically include speaking characters in their Cast list columns by scanning for dialogue elements, saving manual tagging overhead.
- **Focus Mode**: Added a Focus Mode toggle (Settings → Editor, or via Command Palette) that fades all non-active lines to reduce visual clutter and help writers concentrate on the current line.

### Changed
- **Autocomplete Activation**: Autocomplete now activates only on explicit request (Ctrl+Space), avoiding unwanted popups while typing. Character and location completions appear inline as ghost text instead.
- **Autocomplete Dropdown Styling**: Cleaner, tighter dropdown with reduced padding, no backdrop blur, and rounded item corners.
- **Section Heading Detection**: `#` and `##` section headings are now properly distinguished from invalid `###` prefixes.
- **Shot Line Blank Line Insertion**: Pressing Enter after a shot line now automatically inserts the required blank line, matching other Fountain element behavior.
- **Context Menu Styling**: Backdrop blur removed from context menus for better consistency across platforms.
- **Repository Optimization**: Streamlined `.gitignore` rules and removed untracked vendored folders (like `ref/`) from version control tracking.
- **Build Chunk Optimization**: Configured Rollup code-splitting in `vite.config.ts` to separate Material UI and CodeMirror libraries into separate chunks, eliminating the 500 KB bundle size warning.
- **Character Autocomplete Case Sensitivity**: Ghost text and dropdown character suggestions on action lines now only trigger when the typed text is all-uppercase (e.g., `SM` → `SMITH`) or forced with `@`. Lowercase input no longer produces unwanted character suggestions.

### Removed
- **ACTONE Metadata Comments**: The embedded `/* ... ACTONE: ... END_ACTONE*/` comment block system has been removed. Settings are no longer stored inside `.fountain` files, simplifying the format. Existing files with these blocks will read cleanly — the blocks are simply ignored.
- **Legacy Autocomplete Module**: Replaced the old `autocomplete.ts` system with the new inline ghost-text autocomplete (`inlineAutocomplete.ts`).
- **Collapsible Headings (Folding)**: Removed the editor folding/collapse feature for section and scene headings.
- **Active Line Highlight**: Removed the active line background highlight from the editor.

### Fixed
- **Test Environment & Dependencies**: Fixed the missing/corrupted package installation of `pretty-format` that caused the Vitest runner to fail rendering test suites.
- **Inter UI Font Assets**: Restored the Inter UI font files (`woff2` formats) to `public/fonts/` to resolve asset-resolution warnings during compilation and ensure consistent UI styling.

## [0.1.12] - 2026-06-20

### Changed
- **Editor Font Rendering**: Applied `text-rendering: optimizeLegibility` and `font-weight: 450` to `.cm-editor` for smoother Courier Prime glyph rendering on Windows/Linux.

## [0.1.11] - 2026-06-15

### Added
- **Dynamic Versioning**: Implemented automated version synchronization from `package.json` to Tauri configuration and Rust compiler config (`Cargo.toml`).

### Changed
- **Planning Board Drag & Drop**: Enabled seamless, fluid drag-and-drop animation and container layout shifting across different section columns.
- **View Switcher Control**: Redesigned the Editor/Planning mode switcher in the status bar to operate as a direct toggle click instead of a dropdown menu.
- **Branding Attribution**: Transitioned project metadata, author fields, and copyright elements to brand under "Write Up Film Service Company".

### Fixed
- **Windows Drag & Drop**: Resolved exceptions under WebView2 (Windows WebView) that caused drag-and-drop actions to silently abort.
- **Delete Button on Virtual Section**: Hidden the delete button on the unassigned/preamble section header to prevent deletion of the virtual column.

## [0.1.10] - 2026-06-15

### Added
- **Planning Board**: New kanban-style storyboard view that visualizes screenplay structure as columns (sections), grouped areas (subsections), and draggable scene cards with synopsis editing. Switch via status bar or `Ctrl+Shift+P`. (src/components/PlanningBoard.tsx, src/utils/boardUtils.ts)
- **Hide Fountain Markup**: New toggle in Settings and Quick Settings menu to hide Fountain syntax prefixes (`.`, `@`, `!`, `>`, `~`, `#`, `=`) on inactive lines for a clean manuscript-like reading view. Active line still shows prefixes. (src/editor/fountainSyntax.ts, src/editor/useCodeMirror.ts, src/components/SettingsModal.tsx, src/components/layout/ActivityBar.tsx, src/constants.ts, src/context/UIContext.tsx)
- **View Mode Switching**: Toggle between Editor and Planning Board modes via status bar dropdown or `Ctrl+Shift+P` keyboard shortcut. Status bar shows context-sensitive stats for each mode. (src/components/layout/StatusBar.tsx, src/components/layout/Workspace.tsx, src/hooks/useKeyboardShortcuts.ts)
- **Scene Highlighting (Color Coding)**: Right-click a scene heading in the editor and choose Highlight Scene to assign a color (Red, Orange, Yellow, Green, Blue, Purple, Pink). Colored left border shows in editor; colored card border shows in Planning Board. (src/components/FountainEditor.tsx)
- **Text Parking**: New sidebar tab for storing temporary text snippets. Right-click a selection and choose "Park Selection". Click a parked item to re-insert it at cursor. Persists in .actone bundles. (src/components/layout/ActivityBar.tsx)
- **Tab-to-Cycle Line Prefixes**: Press Tab at the start of a line to cycle through Fountain prefixes: `@` (forced character) → `.` (forced scene heading) → `>` (forced transition) → normal. (src/editor/fountainSyntax.ts)
- **Smart Newline Handling**: Pressing Enter after scene headings, character names, parentheticals, dialogue, or transitions automatically inserts correct blank line spacing per Fountain spec.
- **Look Up Word**: Right-click any selected word and choose "Look Up" to search it on Google in a new browser tab.
- **Scene Numbers**: Command Palette options to auto-number scene headings (`#1#`, `#2#`, ...) and clear all scene numbers at once.
- **Scene Drag-and-Drop Reordering**: Drag scenes in the Outline sidebar to reorder them with visual insertion indicator. Editor text updates automatically.
- **Editor Context Menu Expansion**: Right-click menu now includes Tag (production breakdown), Highlight Scene (color), Drop Marker, Format (Bold/Italic/Underline), Transform Case (UPPER/Title/lower), Look Up Word, Create Task, and Park Selection.
- **Import Structure Template**: Command Palette > Import Structure Template to insert predefined screenplay structures (Three-Act Structure, Save the Cat, Hero's Journey) as outline elements.
- **Title Page Editor**: Command Palette > Edit Title Page to set screenplay title, author, contact, draft date, and more. Embedded in Fountain file and appears in PDF exports.
- **4 New Built-in Themes**: Warm Sepia, Matrix Charcoal, Pitch Black, and Pitch White.
- **5 Preset Custom Themes**: Noir, Ocean, Sunset, Forest, Lavender available in Theme Manager.
- **Font & Paper Settings**: Choose Courier Prime or Courier Prime Sans; switch paper size between US Letter and A4 for PDF formatting. (src/components/SettingsModal.tsx)
- **Autosave, Smart Quotes, Auto-Parentheses, Autocomplete Toggles**: New Settings toggles for all smart editing features. (src/components/SettingsModal.tsx, src/context/UIContext.tsx)
- **Keyboard Shortcuts**: `Ctrl+Tab`/`Ctrl+PageDown` (next tab), `Ctrl+Shift+Tab`/`Ctrl+PageUp` (prev tab), `Ctrl+A` (select all) added to help reference.
- **Help Modal Overhaul**: Added "Settings & Config" tab; restructured and expanded feature documentation with detailed descriptions for all new features. (src/components/HelpModal.tsx)
- **Theme Manager**: Full modal UI for creating, editing, and applying custom color themes with color pickers and presets. (src/components/ThemeManagerModal.tsx)

### Changed
- Status bar displays Planning Board stats (Sections/Subsections/Scenes) when in board mode; hides sprint details for bundle files. (src/components/layout/StatusBar.tsx)
- File save-as (.fountain and .actone) now correctly persists scripts state, filePath, isDirty, and activeScriptIndex after both Tauri save dialog and browser download flows. (src/context/FileContext.tsx)
- Editor syntax highlighting refactored to support "hide syntax" mode; `syntaxDeco` uses `Decoration.replace` vs `Decoration.mark` based on line activity and setting. (src/editor/fountainSyntax.ts)
- Theme mode toggles (Light/Dark) replaced with full theme selector supporting 6 built-in themes + custom themes. (src/theme/muiTheme.ts, src/components/ThemeManagerModal.tsx)
- Workspace component conditionally renders `<PlanningBoard />` or `<FountainEditor />` based on `mainView` state. (src/components/layout/Workspace.tsx)
- `useKeyboardShortcuts` accepts new `toggleViewMode` action mapped to `Ctrl+Shift+P`. (src/hooks/useKeyboardShortcuts.ts)

### Fixed
- vitest config excludes `ref/` directory to prevent test discovery in vendored code. (vitest.config.ts)
- `.actone` bundle re-save (Ctrl+S) now correctly updates scripts array on the file state instead of losing multi-script data.
- Browser download save-as for plain `.fountain` files properly resets scripts state to avoid stale script references.
- Editor scroll area conditionally renders search panel and paper only in editor mode; prevents planning board from inheriting editor scroll/zoom styles.

## [0.1.8] - 2026-06-14

### Changed
- Editor: Added "Start writing here" placeholder text when document is empty.
- `ProductionBreakdownModal` fully typed — 16 `: any` replaced with proper interfaces.
- `PILL_RADIUS` constant used across 6 component files + muiTheme (replaces hardcoded `"9999px"`).

### Fixed
- Build: test files excluded from `tsc` compilation to prevent pipeline failures.
- Unused imports removed from SidebarViews (`LinearProgress`, `ListItem`) and Workspace (`setIsSidebarOpen`).
- Fragile `key={idx}` in HelpModal replaced with stable keys.
- Windows portable zip removed from release workflow (MSI/MSIX preferred).

## [0.1.7] - 2026-06-14

### Changed
- Modal focus rings removed globally (MuiDialog paper `outline: none`).
- All modals standardised to compact layout with consistent padding and `borderRadius: 10px`.
- Hover transitions consolidated to `0.12s ease` across the entire UI.
- Script list icon changed to `LibraryBooksIcon`.
- Structure Import Modal layout rebuilt with flex for independent pane scrolling.
- `updateSettings` uses a shared `SettingsUpdater` type instead of `(prev: any) => any`.
- `isTauri` detection uses safe `"__TAURI_INTERNALS__" in window` cast.
- All localStorage keys centralised in `src/constants.ts` as `STORAGE_KEYS`.

### Fixed
- Empty `catch` blocks across 17 locations now log errors instead of silent failures.
- `editorView` typed as `EditorView | null` instead of `any` (10+ unsafe casts eliminated).
- Windows `\r\n` line endings normalised in TitlePageEditorModal and FileContext.
- Stale recent files proactively removed on startup via `file_exists` Tauri command.
- Fragile React keys in ScriptsView and StatusBar replaced with stable identifiers.

## [0.1.6] - 2026-06-12

### Changed
- Shifted Welcome Screen cards horizontally for a modern, compact, and non-clashing structure.
- Status Bar: Removed "Fountain Mode" indicator, moved document counts to the right, and fully adapted style/colors to the active theme.
- Help Modal: Added instant-search guide containing fully indexed docs, keyboard shortcut references, and Fountain rules.
- Header Bar: Shrunk tab height to a sleek 30px, increased the size of tab close buttons, and made them always visible.
- Autocomplete: Restricted autocomplete popup suggestions strictly to character names.

### Fixed
- WebView Hang/Exit Loop: Resolved event-loop crash when exiting. Added `isExitingRef` close-request synchronization to handle native window close calls safely.
- Security Capability permissions: Added `"core:window:allow-destroy"` capability to allow programmatic frontend exit commands.
- Last Tab Exit: Closing the last open tab now cleanly closes the editor window and redirects back to the Welcome Screen.
- Startup File Associations: Added instant startup check to load double-clicked `.fountain` or `.actone` files directly into the editor, skipping the welcome screen.
- Autocomplete: Pressing Enter on a character name suggestion now inserts the name and moves the cursor to the next line.

## [0.1.5] - 2026-06-11

### Changed
- Parenthetical autocomplete suggestions no longer include parentheses in the suggestion list; stored as bare text (e.g. `smiles` instead of `(smiles)`). The `(` and `)` are preserved in the document via auto-match and the completion range logic.
- Removed "Language" group from parenthetical suggestions (in French, in Spanish, etc.).
- Autocomplete dropdown styling: reduced border-radius, added backdrop blur, tighter padding, accent-colored matched text, reduced item spacing with border-radius on hover.
- Editor context menu styling: denser layout, reduced border-radius and shadow.
- Editor Enter key now skips over a trailing `)` on parenthetical lines instead of breaking.

### Fixed
- Parenthetical completions now correctly replace only the text between `(` and `)`, keeping both parentheses intact.

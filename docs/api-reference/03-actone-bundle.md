# .actone Bundle Format and Desktop File Core

## Ownership

Desktop project encoding/decoding is implemented in `src-tauri/src/actone.rs`. `src/utils/fileCore.ts` is the guarded Tauri command boundary used by FileContext and embedded tutorial loading. Native commands fail explicitly if the desktop service is unavailable; they do not switch to a TypeScript codec.

The previous implementations in `src/utils/actone.ts`, `canvasAssets.ts`, `fountainExport.ts`, `fadeinParser.ts`, and `text.ts` are deliberately retained for reference, test comparison, and rollback. Existing non-native branches are legacy code, not a web release target. Android is outside this migration.

React still owns live editor state, pending-edit flushing, document selection, save queues, per-script setting updates, and dirty-state acknowledgement. This is an explicit runtime boundary, not a completed migration of UI state to Rust. `project_state.rs` is compiled only for Rust parity tests; its reference implementations are not production services. Rust owns bundle conversion, disk writes, native import conversion, snapshot packing/storage, and export text preparation. The existing Rust PDF/FDX/Fade In engines remain in use. Canvas image rendering and X-Ray page rendering retain their existing graphics pipeline.

## Native Commands

All payload keys use camelCase. `ScriptInfo` contains `name`, `fileName`, `type` (`fountain`, `markdown`, or `canvas`), `content`, and `savedContent`. The last field is UI bookkeeping; only current content is stored in the archive.

| Command | Payload | Result |
| --- | --- | --- |
| `read_actone_bundle` | `{ path, bundleName? }` | Decoded bundle, reading disk in Rust |
| `unpack_actone_bundle` | `{ bytes, bundleName? }` | Decoded bundle for embedded samples |
| `pack_actone_bundle` | `{ scripts, settings }` | Encoded bytes; available for boundary testing/explicit byte consumers |
| `save_actone_bundle` | `{ path, scripts, settings }` | Completes only after encoding and atomic replacement |
| `import_script_content` | `{ path }` | Fountain text from FDX, Fade In, or Word DOCX, or normalized text |
| `prepare_fountain_export` | `{ rawText, options }` | Cleaned Fountain text |

A decoded bundle contains ordered `scripts`, `settings`, `promptChats`, and `isLegacy`. The file core runs blocking encoding/decoding and file work through `spawn_blocking`. Core errors reject the frontend invocation.

`prepare_fountain_export` accepts `sections`, `synopses`, `titlePage`, and optional `uppercaseElements` (default true). FDX/Fade In export callers disable section/synopsis output as before. Native Fountain export accepts `fountainText`; Markdown export accepts `content`, `defaultDirectory?`, and `defaultName?`.

## Storage Format

Output is a ZIP archive prefixed by the four bytes `ACT1` (`41 43 54 31`). `format.json` records version 4. ZIP compression bytes/timestamps may differ between implementations without changing project contents.

```text
format.json
project.json
files/<document>.fountain
files/<document>.md
files/<document>.excalidraw
assets/<encoded-document-path>/<encoded-image-id>
settings.json
characters.json
todos.json
parking.json
notepad.json
sprint_data.json
urai.json
```

`project.json` is an ordered array of `{ id, name, file, type }`. An empty array represents a project with zero documents. Unknown settings, character profiles and productionTags remain in `settings.json`. The current writer does not emit separate production_tags.json or marker.json entries.

Canvas images are binary asset entries. Stored Canvas JSON references `actoneAsset`; opening restores data URLs, preserving binary bytes and MIME information. A missing referenced image is an error. JSON field order is preserved; floating-point parsing uses round-trip precision. Tests compare Canvas JSON values where JSON numeric spelling differs between serializers.

Single-document and multiple-document metadata shapes preserve existing compatibility rules. Packing filters orphaned keys for genders, todos, parking and notepad in keyed multi-document metadata. Existing rename/delete UI helpers cover notepad, todos, parking, genders and characterProfiles; productionTags is not implicitly migrated by those helpers.

Opening and saving use the same inclusive limits of 512 MiB for the complete file, 4,096 entries, 128 MiB for any individual unpacked entry, and 512 MiB for all unpacked contents. Count metadata and assets as well as documents. Check the final file size including the ACT1 signature before atomic replacement. A rejected save leaves the existing file intact and the edits open.

Duplicate or reserved document archive paths are rejected before the destination is written. Entries are decoded in memory and never extracted to filesystem paths. Arbitrary unknown ZIP entries were not round-tripped by the previous codec and are not newly promised by this migration.

## Document identities and compatibility

The additive v4 extension uses `format.json` fields `appVersion` (last writer, updated each save) and `revisionSchema` (1). The native writer uses the crate version and the reference writer uses the app version. Keep both synchronized with package.json. Missing version tags open quietly. FileContext compares numeric releases and prerelease identifiers on open. A newer writer triggers a one-button advisory. Existing builds predating this reader require a backport to display the advisory and may discard unfamiliar fields on save.

Each project.json entry owns an ASCII `id` of 1–128 letters, digits, underscores or hyphens. Old entries receive a project-scoped legacy ID on read. New documents use fresh UUIDs. Preserve IDs across moves, renames and Save As. A duplicate has an independent copy with tracking disabled. Records follow the current manifest on every write, so deleting a document drops its optional entry.

An optional `revisions/<id>.json` pairs `sourceCrc32` (eight lowercase hex digits over LF-normalized UTF-8, for stale text detection) with `data`. Schema 1 stores tracking, activeGeneration (1–8), ranges and removals (half-open UTF-16 from/to, generation), anchors (from, generation), optional firstActivatedAt, dates, visibleGenerations, pdfGenerations and pdfOptions. Only Fountain scripts can own records. Global display preferences live outside this record.

Unsupported formats, mismatched text, orphan records and ambiguous IDs open a recovery copy with revision data detached. Save the copy at a new path. Keep the source for recovery in a compatible release. FileContext.persistScriptRevisions targets the open project ID, document ID and expected text. Treat revision state as immutable. Save acknowledgement uses the captured record reference to preserve concurrent edits. The standalone Save As guard runs before applying metadata.

## Legacy Input

The reader accepts prefixed ACT1, historical trailing ACT1, and ordinary ZIP bytes. It supports flat `project.json` paths, older `fountain.json` manifests, manifest-less Fountain/Markdown files and missing optional metadata. Flat document paths normalize to `files/`, along with supported keyed metadata.

Conversation precedence is `urai.json`, then historical `muse.json`, then `prompt.json`. Malformed optional metadata uses its existing defaults; corrupt archives and invalid required manifests fail. Opening a legacy bundle migrates entries in memory. The next project save writes the current layout.

## Save Semantics

Frontend code flushes pending editor/Canvas edits before capturing the project. `save_actone_bundle` compresses and writes within Rust, avoiding the previous frontend ZIP-to-number-array transfer. The shared writer uses a unique sibling temporary file, writes and syncs it, then renames it over the destination. Failed replacement preserves the original and reports the complete temporary file's location.

A completed save acknowledges only the captured revision. Later text, metadata or document-structure changes remain dirty. Existing per-project frontend queues and save-before-close checks remain necessary; atomic filesystem replacement alone does not establish UI revision correctness.

Native script and PDF exports also finish generation before atomic replacement. Cancellation returns null; export/write errors reject. The PDF renderer and export settings remain unchanged.

## Verification and Fixture Maintenance

- `npm test`: retained UI/TypeScript tests plus native boundary and save-race tests.
- `cargo test --manifest-path src-tauri/Cargo.toml --locked`: Rust unit tests, named TypeScript-oracle tests, real Tauri MockRuntime command decoding, and PDF output comparison.
- `npm run test:file-core:native`: builds the test process bridge and verifies real samples and generated projects through both codecs in both directions. TypeScript is the retained reference implementation, not a browser product requirement.
- `npm run test:file-core:fixtures`: explicitly reruns the six original logic suites and regenerates their committed oracle fixtures and named Rust cases. Review fixture changes; do not regenerate expected results merely to silence a regression.

Oracle fixtures reside in `src-tauri/tests/fixtures/file-core/`; their original test names are retained. Seventy named Rust tests cover calls made by the 71 original tests (the parameterized Canvas cases share a name). UI tests remain in TypeScript; Rust equivalents do not replace webview state/integration coverage.

Production samples are read-only during comparisons. No test rewrites the checked-in project files. Windows execution does not establish Linux/Flatpak runtime parity; verify native dialogs, folder grants, permissions and locks on each release platform.

## Compatibility edge cases

Missing, empty, and null manifest document types default to Fountain. Canvas base64 decoding accepts browser-compatible unpadded input, ASCII spacing, and nonzero trailing bits, while rejecting malformed data. Fountain cleanup matches ECMAScript whitespace (including BOM, excluding NEL) and ASCII word boundaries. The cross-language suite checks these inputs against the retained TypeScript functions across all export option combinations.

Word DOCX imports use a Rust port of Story Architect’s paragraph classifier in `src-tauri/src/file_formats/docx.rs`. Paragraph spacing, alignment, inherited indentation, capitalization, and neighboring elements determine the Fountain output. An opening cover with a centered or Title-styled heading and a byline becomes Fountain title metadata. Additional cover text is mapped to Notes when an explicit page boundary separates it from the script. The desktop UI shows a format-specific notice after successful Word and PDF imports.

Native Fade In/FDX XML parsing accepts DOCTYPE declarations with bounded document node counts. External entities are not loaded. Malformed XML rejects the native import command instead of returning an empty success or raw XML. FileContext displays an Import Failed dialog, clears the progress indicator, and adds no document on either import route. Empty Fade In `basestyle` attributes fall back to `name`, including when deciding dialogue continuity.

## Prose images

Visible Markdown uses short project-wide names such as `![image1](image1)`, `![image2](image2)`. The separate `settings.proseImages` registry maps each name to a supported raster data URL in live project state. Numbering increases beyond existing names; removing/replacing an image retains its registry entry for undo and recovery. Scripts share the project registry, so renaming or duplicating a document preserves its references. The live registry travels with recovery state and separate export webviews. Bundle packing (including saved snapshots) writes only images referenced by current Markdown documents across the project. Packing does not mutate the live registry, so deleting, saving, undoing and saving again restores the image asset correctly; reopening a saved bundle does not retain unused images.

Native and reference bundle codecs move registry data into binary entries `assets/prose/image1.png` (or jpg/webp). Stored settings contain `actone-image:` pointers; unpacking restores the registry without putting bytes in Markdown. Missing assets or named references fail explicitly. Legacy inline data images remain readable; opening them in prose migrates their visible text to short references without an undo-history entry. Old canvas formats remain unchanged. Use the current application for prose-image projects.

Import accepts PNG/JPEG/WebP up to 40 MiB and 40 million pixels, validates signature and browser decoding, and refuses asynchronous insertion after document switching or editing. Optional optimization fits within 2400 px, encodes JPEG/WebP at quality 0.85, and keeps the original if the result is larger. PNG/WebP transparency is preserved; source files are never modified. Desktop native drops use the existing guarded binary-file service; clipboard and browser drops use the same import dialog.

`resolveProseImages(text, settings)` hydrates short references only at PDF preview/save and Classic pagination boundaries. Export window payloads already include the registry in `parsedDoc.settings`. Native Markdown export writes binary images into a unique sibling directory before publishing relative Markdown references. Browser Markdown export produces a ZIP with `document.md` and `images/imageN.ext`. Raw image bytes never appear in visible Markdown.

Visual table and image block decorations live in `src/editor/markdown/prose-media.ts`. A CodeMirror image-registry field updates image widgets without editing source text. Cell edits write Markdown transactions immediately so save shortcuts capture current text; DOM reuse preserves focus. Rendering uses DOM nodes rather than untrusted HTML. Row/column operations preserve alignment and participate in editor history.

### Canvas image optimization

`CanvasEditor` offers the shared raster optimizer for newly referenced PNG/JPEG/WebP files emitted by Excalidraw, including toolbar, paste and drop imports. Existing files are seeded from loaded scene data and never prompt on load or undo. New files queue for an explicit original/optimized choice. Accepting optimization creates a new binary file ID and uses `newElementWith` plus `CaptureUpdateAction.NEVER` to replace live references without changing element geometry. An old-to-optimized file-ID map remaps any old references emitted by undo/redo, so accepting optimization is not reversible through history. Original bytes may remain in Excalidraw memory but are no longer restored; its local serializer filters unused binary files from saved scenes, so optimized projects avoid storing both copies. Async results are discarded on unmount/document changes. Existing bundle asset packing is unchanged.

Prose optimized imports register only the accepted optimized bytes before creating the undoable Markdown insertion. The pre-optimization source is never an editor-history state. Undo can remove an insertion and redo can restore it, both using the same optimized registry asset.

### Packaged image loading policy

The shared Tauri CSP permits `img-src 'self' data: blob:` for all app windows on Windows and Linux. Canvas raster import and its cursor preview use `image-blob-reduce`, which decodes a temporary `URL.createObjectURL(blob)` through an image element before the ActOne optimization dialog appears. Both blob and data image sources must remain permitted. Prose widgets/import/optimization previews and X-Ray use data URLs; PDF preview renders bytes to canvas and uses the existing self/blob worker policy. No remote image sources or additional script sources are required. The Linux packaging overlay inherits this policy. `src/imageSecurity.test.ts` checks these cross-feature requirements. CSP changes require rebuilding/restarting the packaged app; frontend hot reload does not update the running webview policy.

## Revision engine contracts

MainLayout hosts RevisionControls outside the status bar. Command Palette actions call openRevisions with project and script IDs. The fixed Revision Options window uses an owned Tauri webview and a ready handshake. Only display options and pass metadata cross the window boundary. Each action is scoped to the active project and document. CodeMirror display effects and catalog loading refresh the panel independently of source edits. Browser previews use a non-modal panel. Pinning unmounts the webview bridge and renders the controls in the editor container. The same controller owns both views and restores the review step for commit. Status bar pause and resume commands use explicit target states so repeated requests are idempotent. Every confirmation captures the editor version and selection. Plan validation happens before optional duplication. The inactive copy holds a deep copy of the marks with tracking paused. An invalid target, a cancelled save or a failed duplicate stops application. Commit uses a full history inverse to restore the pass filters, dates and PDF choices alongside the writing. The text and revision record travel through the same pending editor flush.

Management summaries count distinct logical lines touched across the passes in the live editor. Approval sends the captured text, marks and requested operation to the native planner. The comparison entry currently opens a read-only project preview. The Phase 5 viewer will supply the unified comparison.

CodeMirror history uses inverted effects to restore the prior ranges, removal suggestions, anchors and dates with each edit. Grouped typing restores the oldest inverse. Metadata commands isolate history events. Tracking and visibility preferences survive replay. Dispatch configureRevisions for settings and revisionTransaction for planned edits. Annotate external hydration with hydrateText and disable history for that transaction.

For outline moves and scene reordering, attach the original-to-destination line map using the outline move annotation. Ordinary programmatic rewrites use local changed spans. FileContext routes open screenplay replacements to the registered editor. Background updates to inactive scripts use rewriteRecord. Keep text and ranges together when publishing edits.

The display plugin binary-searches sorted spans in CodeMirror visible ranges. Inline decorations only change paint. A separate CodeMirror layer measures wrapped rows in the view measurement cycle and draws the highest visible pass in the margin. The native generation catalog loads once per WebView. The cursor exposes the pass through aria-description. Store visibleGenerations with the script and global appearance preferences in local storage. Pagination consumes the original Fountain text.

The screenplay editor maps CodeMirror changes from right to left using the original transaction offsets. Tracking controls attribution of new edits. Existing ranges, suggestions and deletion anchors move even while paused. Hydration carries the hydrateText annotation. A deletion anchor uses doc.lineAt(anchor.from) in the resulting document, including the empty first line. Pending edits publish the original text, final text and marks together through DocumentTarget.revisionEdit. Manual selection commands check the open view, selection and document version after native planning. Removal decorations cover visible text and leave the Fountain source intact.

CodeMirror initializes revisionField from the selected screenplay when creating an editor state. Each fresh state receives a unique edit version, including when reopening the same document. Use revisionTransaction from src/editor/revisions/state.ts for manual and bulk plans. Dispatch its result immediately if defined. It checks the live target and resulting text before applying the native edits and marks together.

Use src/utils/revisionCore.ts to request the generation catalog and native plans. The Rust table in src-tauri/src/revisions.rs owns the ordering, names and symbols. Generation zero denotes the unmarked original. Valid marks use passes 1 through 8. Tracking activation records the local system time with its UTC offset. First use assigns the local calendar date to a pass. The writer can edit the production date (YYYY-MM-DD). Saved dates keep their original values when the project travels across time zones.

A plan reads a captured screenplay and returns its project ID, document ID, edit version, resulting text, state, edits, counts and navigation stops. The caller must supply a live identity callback and increment the edit version on text or revision changes. Discard the entire result on a mismatch, closed tab or stale selection. Recheck the target synchronously at application time. Apply the edits and metadata as a single transaction. The service returns errors to the caller for retry. Native commands perform no file writes.

### Mapping and validation

- Normalize CRLF to LF before measuring positions. Ranges use half-open UTF-16 coordinates in the original text. Validate disjoint edits from left to right and map marks from right to left. A batch uses original positions throughout. Reject reversed, out-of-bounds and surrogate-interior offsets. Identical replacements preserve ownership.
- Project visible Fountain runs independently using checked source boundaries and the rendered origin of each run. Round a highlight outward to grapheme boundaries within its retained run. The editor keeps precise source positions even when one grapheme occupies multiple code units.
- Resolve overlaps by preferring removal suggestions, then the highest generation within that style. Split at every boundary and merge adjacent spans of the same style and pass. A manual mark first clears the selected portion across styles. Clear and remove keep the words. Conversion can target a selection or a full pass.
- Insertions split pre-existing spans at the insertion point. Replacements mark the new text in the selected pass while tracking is enabled. While paused, the same edits move surviving spans and leave the inserted text plain.
- A deletion anchor stores its UTF-16 position, generation and affinity. Before stays left of an insertion and after moves right. Legacy anchors default to after. Deduplicate by all three fields. Deleting only a current-pass addition cancels that mark. Deleting existing content creates an anchor. An empty script accepts an anchor at zero.
- Navigation stops are ordered by source position. Anchors are zero-length stops. Count each touched source line once per generation, including suggestions and anchors. Next and previous wrap and optionally filter by pass.
- Downgrading from pass N removes lower pass marks and subtracts N minus one from the remaining IDs. Remap active pass, dates, display and PDF generation filters and the header pass. Commit deletes suggested passages using original coordinates, retains additions and resets tracking and pass metadata. Preserve unrelated preferences.

The editor mapper in src/editor/revisions/mapping.ts is a pure function for live transactions. Hydrate with normalizeMarks once, then use mapRevisionEdits for each ordered change set. Keep interactive mapping local. Use native plans for validation, inspection and management. Add a shared case to tests/fixtures/revisions/mapping.json for each change in mapping behavior and run both Rust and Vitest.

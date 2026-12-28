# Screenplay revisions

See the [writer workflow](19-help-guide.md#manage-revisions), [comparison and restore](06-scripts.md) and [print choices](05-export.md#revision-printing).

## Preserving a draft

Keep a duplicate of each circulated screenplay before starting the next pass. A pass identifies marks on the current text. Filtering Blue on a Pink rewrite still reads the latest wording. Editor and PDF margin symbols are visual annotations. Edits and omitting suggested text can move page breaks. Fountain scene numbers remain editable in the script.

## Project compatibility

The project ZIP stores format version 4 and revisionSchema 1 in `format.json`. The stable screenplay ID in `project.json` owns the optional `revisions/<id>.json` record. Its sourceCrc32 covers LF-normalized UTF-8 source and detects mismatched text. The data object carries version, tracking, activeGeneration, dates, visibleGenerations, pdfGenerations, pdfOptions, ranges, removals and anchors. Offsets are UTF-16 units with exclusive range ends. Only screenplays own these records.

Read legacy manifests through the normal bundle loader. Scripts without IDs get IDs on load, persisted on the next save. A duplicate has a new ID, independent marks and tracking paused. For a newer schema, invalid record, unexpected record or source mismatch, the compatibility path exposes readable scripts with recovered IDs and clears untrusted marks. Use Save As to preserve the original archive. Keep plain Fountain text and project metadata together when exchanging marked drafts. Older clients can drop revision data on save.

Keep the browser and desktop implementations aligned in `src/utils/bundleMetadata.ts` and `src-tauri/src/actone/revisions.rs`. Exercise both with the bundle metadata suite and native file-core tests.

## Baselines, Pinned Revisions, and Diff Viewer

- **Per-script baselines**: `ScriptRevisions` stores an optional `baselines` array (`{ id, name, text }[]`) inside `revisions/<id>.json`. Starting tracking or explicitly starting the next pass appends the pre-edit text when it differs from the latest baseline. New names use the outgoing pass and local date. Pause, resume and pass selection change settings only. Normalize the legacy baseline string when editing history. Manage Baselines uses revision settings for save, rename and confirmed deletion. Commit and revert retain the array. Capture any requested marked duplicate before dispatch and abort on failure.
- **Floating revision bar (`PinnedRevisions`)**: Renders only inside `.editor-container`, with **Hide** (collapses to a compact `Revisions` button), **Show this line in Diff Viewer** (`DiffViewerIcon`), **Revision Options**, and **Close** controls.
- **Diff Viewer (`DiffViewer`)**: Read-only comparison view with a **Baselines | Scripts** mode toggle and `?` help tooltip. **Baselines** compares the active script's saved baselines against the active script; **Scripts** compares any two project scripts or external drafts (**Original** / **Modified**). Double-clicking a change jumps to that position in the editor. Baseline copy and revert use the saved original in every reading mode. Scripts supports copying either full draft and generating marks on the active modified script. Resolve jumps from chunk offsets or cut starts. The normalized overview position is for scrolling only. The pinned viewer starts at the nearest change to the cursor. Each explicit comparison request increments the viewer session so a reused window resets its draft selection. Only Revision Options receives the baseline manager flag.

## Editor and native contracts

Suggested cut decisions update the editor and recompute the comparison automatically. Keep the last result visible while recomputing and update the existing CodeMirror view before paint. Block decisions until the new result arrives. Unchanged reference drafts retain their comparison versions across project saves, even when saving recreates script objects. Real source edits still invalidate the captured comparison. Accepted changes remain resolved for the current review session.

Revision Options uses a 432 × 638 logical-pixel window. The script title shares a row with the viewer, pin, settings and pass actions. The tracking switch and pass picker use the same field styling as the two Diff Viewer draft selectors. Keep the shared controls in `src/components/editor/RevisionHeader.css` and check the eight-pass layout with Commit All visible at default scaling.

- `revision_generations` returns pass IDs, names and symbols. `plan_revisions` takes a request with the target, source text, metadata and action. Rust returns a plan. The editor checks project ID, document ID and edit version before applying it. Capture the selection again if it changed during confirmation.
- CodeMirror maps ranges, suggested cuts and deletion anchors through edits. Pausing tracking still moves existing marks. History inversion restores marks alongside text. Full undo and redo retain the live baseline list, including an empty list after deletion. Configuration changes stay outside typing history. Use the revision transaction for a single undoable decision.
- `compare_screenplays` takes original, modified and formatting. It returns aligned chunks with source offsets. Preserve UTF-16 positions around hidden Fountain notes and production tags. The viewer is read-only. The owner rechecks the live drafts and recomputes the comparison before applying a decision. A committed cut can produce a deletion in the next alignment. Review receipts suppress resolved changes for that comparison session.
- Revision commands use project scripts or imported drafts. The local snapshot used to validate a pending operation is an editor state capture. The production revision and comparison modules have no Snapshot service dependency.
- Preview and export take a copy of the source and its print selections through `screenplaySource`. Native PDF preparation maps source offsets to rendered text and glyphs. Clean omission applies every suggested cut, marked omission applies selected passes. Keep preview navigation aligned to the editor source after omissions. Test both paper sizes and multibyte uppercase expansions.

### Automated evidence

Windows development workspace, ActOne 0.8.3. The locked native run passed 448 tests and ignored three including the separate timing run. Native file-core passed 61 tests. PDF layout passed 32 targeted and 320 boundary cases plus Letter and A4 revision checks. Run the revision PDF checker against the sample directory set with ACTONE_REVISION_SAMPLES during the native run.

The first frontend run failed two Canvas image dialog assertions. All 15 Canvas tests passed in isolation. The import helper now waits for the image choice before testing the buttons. The complete rerun passed 1,618 tests with two skipped. TypeScript and the production Vite build passed. ESLint reported 96 warnings and zero errors. Vite flagged chunks over 600 kB. Startup profiling is still pending.

The Original, Blue and Pink test in `src/utils/bundleMetadata.test.ts` covers packing, reopening, repacking and PDF job creation. FileContext tests cover unsaved marks across switches, damaged records and Save As. RevisionControls tests cover cancellation, failed backup, stale generation and switching scripts during native work. Desktop recovery and actual file picker behavior require the checks above.

### Performance samples

Run the editor benchmark with REVISION_BENCHMARK=1 and Vitest on `tests/performance/revisions.benchmark.test.ts` with --disableConsoleIntercept. Run the native fixture with `cargo test --manifest-path src-tauri/Cargo.toml --locked --test file_core_native revision_workload_timings -- --ignored --nocapture`. Use the same machine and build profile when comparing runs.

The Windows sample uses synthetic English and mixed Tamil/Japanese dialogue. CodeMirror runs in a test environment with 120 existing marks. Totals in milliseconds from one run cover state creation and transactions. Browser paint, physical keystrokes and desktop memory require separate measurement.

| Document | Tracking | 100 state loads | 500 edits |
| --- | --- | ---: | ---: |
| English | Paused | 31.58 | 9.01 |
| English | On | 27.64 | 10.59 |
| Multilingual | Paused | 24.71 | 2.86 |
| Multilingual | On | 20.99 | 3.51 |

The native debug fixture used 960 dialogue blocks per draft. English comparison took 52 ms and rendering took 4.66 seconds clean and 4.54 seconds marked. Mixed Tamil and Japanese comparison took 56 ms and rendering took 6.95 seconds clean and 7.15 seconds marked. These are individual samples.

The initial clean multilingual PDF failed during font subsetting. Japanese letters were treated as neutral in a Tamil paragraph. The renderer now recognizes Unicode letters and passes the shaped collection face to the subsetter. Both PDF variants passed on rerun. A new automated test covers this input. Inspect glyphs on both desktop builds because installed fonts vary.

### Remaining release evidence

The active Quick Guide, shortcut registry, help guide and local wiki Writing and Editing page cover the writer workflow. The wiki edit is local. The revision modules use the current editor state and project scripts. A source audit found no calls to Snapshot APIs.

Record Windows and Linux desktop results separately. The four open checks cover platform behavior, UI performance and memory, three-draft recovery, and cancellation or retry during real file operations. Keep release approval pending until these pass.

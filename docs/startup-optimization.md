# ActOne startup optimization plan

**Proposed goal** — Make Welcome interactive with less than 700 KB of JavaScript. Load CodeMirror when an editor window opens. Track time to first edit alongside launch time so writers benefit across the whole workflow.

## Starting point

An inspection of the existing Vite production build found 1,751,446 bytes of minified, uncompressed JavaScript across 14 files reachable through the entry and App chunks' static imports. Including MainLayout brought the total to 2,739,964 bytes across 22 files. Each total counts shared files once. Runtime imports, fonts, styles, images and native initialization require separate measurement.

| Welcome dependency | Approximate size | First investigation |
| --- | ---: | --- |
| CodeMirror vendor chunk | 586 KB | Move editor state and event handling into the editor window |
| MUI and Emotion | 415 KB | Inspect components grouped by the manual vendor rule |
| Entry chunk | 351 KB | Profile shared initialization, React and diagnostics |
| Icons | 180 KB | Trace which exports Welcome uses |
| SearchContext chunk | 112 KB | Trace bundled modules that depend on CodeMirror |
| App, Tauri and remaining chunks | 108 KB | Inspect providers and file handling |

Removing the CodeMirror chunk alone would leave about **1.17 MB**. Reaching 700 KB requires another **466 KB** of savings. Rebuild and measure after each step because Rollup can redistribute shared dependencies.

## 1. Establish a desktop baseline

- [ ] Build release packages for Windows with WebView2 and Linux with WebKitGTK. Record the revision, hardware, OS, WebView version, build flags, recent-file list and document fixtures.
- [ ] Measure cold starts after reboot and warm starts after fully quitting and relaunching. Record sample counts, median and p95 for each platform and scenario. Use the same machine and fixtures for each comparison.
- [ ] Time process start, native setup, WebView creation, first visible window, first meaningful paint, and recent files appearing. Mark Welcome interactive when New and Open respond to input.
- [ ] Measure New, Open Recent and direct launch of an .actone file. For each, time the initiating action through the first visible typed character. Include a large screenplay and a small one.
- [ ] Capture the production import graph and a WebView resource trace through startup and 30 seconds of idle time. Record JavaScript bytes, parse and execution time, idle CPU and memory across the app and its WebView processes.

Use the existing desktop benchmark as a starting point. Verify that timing begins before driver readiness so the measurements include native startup. [Desktop benchmark](../tests/desktop/benchmark.py)

## 2. Give Welcome its own entry point

The current bootstrap loads App for both Welcome and the editor. App mounts the shared provider tree before choosing a screen. Loading MainLayout lazily still leaves editor dependencies reachable from Welcome. [Window routing](../src/main.tsx) · [Application providers](../src/App.tsx)

| Window | Load on entry | Load on demand |
| --- | --- | --- |
| Welcome | Theme, window controls, recent files, New, Open and file-open events | Import parsers, template content, tutorials and advanced theme controls |
| Editor | Document state, CodeMirror, screenplay editing, navigation, undo, shortcuts and saving | AI, Canvas, PDF preview, revision comparison, X-Ray, breakdowns and statistics |
| Utility windows | Shared error handling, theme and the requested window | Dependencies specific to the selected operation |

- [ ] Select the application root in the bootstrap before importing editor providers. Route direct file launches straight to the editor. Preserve the browser workflow when Welcome transitions to editing in the same tab.
- [ ] Extract recent-file access and window handoff from the full file context. Keep file-open listeners ready during launch. Exercise New, Open, Import, templates, drag and drop, and returning to Welcome after closing the last document.
- [ ] Move search, document calculations, sprint state and editor event subscriptions into the editor root. Check shared context and hook re-exports for runtime dependencies.

## 3. Remove every CodeMirror load from Welcome

The inspected bundle contains a static path from App through the SearchContext chunk to the CodeMirror vendor chunk. A separate Tauri effect imports EditorView during listener setup. Both paths need coverage. [Search context](../src/context/SearchContext.tsx) · [Native listener setup](../src/App.tsx)

- [ ] Scope EditorContext and ScriptEditorContext to editing. Use type-only imports for types and keep runtime transactions and scrolling inside editor modules. [Editor context](../src/context/EditorContext.tsx) · [Script editor context](../src/context/ScriptEditorContext.tsx)
- [ ] Move EditorView-dependent handlers into the editor lifecycle. Register shared settings handlers independently so Welcome can still receive theme updates.
- [ ] Inspect the emitted module graph for CodeMirror and Lezer. Verify zero CodeMirror bytes in Welcome through idle, opening the file picker and cancelling it. Check both static imports and runtime requests.

## 4. Reduce shared UI and asset costs

- [ ] Audit the shared icon registry. Keep exports centralized, allow unused icons to be removed at build time and measure which icons ship with Welcome. [Icons](../src/components/Icons.tsx)
- [ ] Compare the current MUI and Emotion manual chunk rule with Vite's automatic splitting. Inspect Data Grid, chat, dialogs and advanced controls. Measure request count, duplicated modules and time to interactive for each build. [Vite configuration](../vite.config.ts)
- [ ] Load the chosen theme and essential UI font weights before first paint. Check actual font requests. Defer screenplay fonts, print styles and feature CSS to their consumers.
- [ ] Render recent-file names from stored metadata and load visible thumbnails asynchronously. Test missing files, slow storage and a long recent-file list.

## 5. Profile native startup and diagnostics

- [ ] Trace Tauri setup, plugin initialization, filesystem reads, system information requests and window visibility. Identify which operations delay the first usable frame. [Native application setup](../src-tauri/src/lib.rs)
- [ ] Batch requests where round trips dominate. Overlap independent reads and share process-wide work across windows where safe. Preserve licensing, pending panic recovery and file-open event ordering.
- [ ] Measure Sentry initialization and report flushing. Evaluate loading the SDK after first paint with early error buffering. Test an immediate startup failure, offline recovery and duplicate reporting across windows. [Sentry initialization](../src/utils/sentry.ts)
- [ ] Schedule update checks and optional diagnostics after Welcome accepts input. Check whether background work delays an immediate click on New or Open.

## 6. Protect time to first edit

The inspected MainLayout chunk accounts for about 910 KB. Start loading editor modules when the user commits to opening or creating a document. Overlap module loading with file reads where the window handoff permits it.

- [ ] Profile the first editable frame with optional panels closed and with a restored workspace. Load each optional feature when requested or required by restored state. [Main layout](../src/components/layout/MainLayout.tsx)
- [ ] Test immediate typing, undo, save, search, revision tracking and navigation. Confirm that a failed editor launch leaves the user able to retry from Welcome.
- [ ] Compare both median and p95 time to first edit against the baseline for each launch path. Investigate regressions before accepting a size reduction.

## Proposed budgets and regression checks

Use decimal KB and count each emitted JavaScript file once per window. Validate timing and memory goals on reference hardware before enforcing them in CI.

| Metric | Proposed target |
| --- | ---: |
| Welcome startup JavaScript | Under 700 KB, with 500 KB as a stretch goal |
| CodeMirror in Welcome through idle | 0 KB |
| Welcome icon code | Under 30 KB |
| Editor startup JavaScript including shared chunks | Under 1,800 KB |
| Median cold launch to interactive Welcome | Under 800 ms |
| Median warm launch to interactive Welcome | Under 400 ms |
| Idle Welcome memory across app and WebView processes | 40% below baseline |

Add a production build check that follows static imports from the bootstrap and Welcome entry, counts shared files once and reports the import path for any editor dependency. Add a runtime check for dynamic requests during idle, including CodeMirror, PDF rendering, Canvas and AI libraries. Test provider mounting and file handoff in the normal window flows.

Record the build revision, byte counts, launch timings and first-edit timings after each phase. Set platform-specific regression thresholds from repeated baseline runs. Publish the before-and-after results alongside this plan.

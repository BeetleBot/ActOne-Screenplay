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

### Windows results · 27 December 2026

Across 20 warm launches, the median time from starting ActOne to the first edit in a new screenplay was **1.77 seconds**. Welcome became ready for the New Project click after **818 ms**, about twice the proposed 400 ms warm-launch budget.

| Interval | Median | p95 | Range |
| --- | ---: | ---: | ---: |
| Process launch to clickable New Project | 818 ms | 883 ms | 795–1,018 ms |
| New Project click to first edit | 942 ms | 1,018 ms | 922–1,107 ms |
| Process launch to first edit | 1,768 ms | 1,905 ms | 1,718–1,968 ms |

Each row summarizes its own samples. The end-to-end measurement includes the automation between detecting Welcome and clicking New Project. The p95 is the 19th fastest observation out of 20.

| WebView2 measurement | JavaScript files | Decoded JavaScript bytes | Amount over proposed budget |
| --- | ---: | ---: | ---: |
| Welcome at New Project readiness | 14 | 1,751,446 | 1,051,446 bytes |
| Editor at first edit, including shared files | 25 | 2,822,199 | 1,022,199 bytes |

Welcome loaded **585,550 bytes of CodeMirror** on every measured launch, accounting for 33.4% of its JavaScript. The editor requested 11 additional files totaling 1,070,753 bytes. MainLayout alone accounted for 909,861 bytes. The first-edit trace exceeded the static MainLayout estimate by 82,235 bytes.

#### Test conditions and reproduction

- **Build** — Existing Windows x64 release executable, ActOne 0.8.3, 79,761,408 bytes. SHA-256 `C60A2F2C2119AAF72C21B51815FE68761BF64C54B17E392AF9998F34C8BF9AB5`. The checkout was at `1e6317c`. The binary's source revision and exact build flags are unverified. The executable and local dist directory had different chunk hashes, so the byte counts above use the running executable.
- **Host** — Windows 11 build 26300, AMD Ryzen 5 8400F, 31.6 GiB usable RAM, WebView2 159.0.4402.78.
- **Runs** — Use an isolated WebView2 profile with empty recents. Reuse it after a successful warm-up. Start the timer immediately before spawning the executable. End each run by terminating the benchmark process after the edit and wait 1.2 seconds before relaunching. Exclude setup probes and the warm-up from the timing samples.
- **Welcome** — Connect through the WebView2 DevTools protocol on a local ephemeral port. Poll at approximately 8 ms intervals until New Project is enabled and the center of the button passes a hit test. Click it immediately. This measures readiness for the tested action. The automation adds connection and polling overhead.
- **First edit** — Click New Screenplay, accept the default Untitled name with Enter, focus the editable CodeMirror surface and insert a single x. Verify that the editor contains the character and wait for two animation frames as a proxy for display. The interval includes window creation, document setup and automated interaction.
- **Size** — Sum decodedBodySize for JavaScript resources in each window's WebView2 Resource Timing entries. All 20 runs reported 14 Welcome files and 25 editor files. Separate resource probes captured byte sizes. Shared files count once within each window.

Cold launch after reboot, Open Recent, direct file launch and existing screenplay timings remain open. The Windows results cover warm relaunch into a new screenplay.

### Baseline checklist

- [x] Measure Windows warm launch, Welcome JavaScript, and time through first edit in a new screenplay.

- [ ] Build release packages for Windows with WebView2 and Linux with WebKitGTK. Record the revision, hardware, OS, WebView version, build flags, recent-file list and document fixtures.
- [ ] Measure cold starts after reboot and warm starts after fully quitting and relaunching. Record sample counts, median and p95 for each platform and scenario. Use the same machine and fixtures for each comparison.
- [ ] Time process start, native setup, WebView creation, first visible window, first meaningful paint, and recent files appearing. Mark Welcome interactive when New and Open respond to input.
- [ ] Measure New, Open Recent and direct launch of an .actone file. For each, time the initiating action through the first visible typed character. Include a large screenplay and a small one.
- [ ] Capture the production import graph and a WebView resource trace through startup and 30 seconds of idle time. Record JavaScript bytes, parse and execution time, idle CPU and memory across the app and its WebView processes.

Use the existing desktop benchmark as a starting point. Verify that timing begins before driver readiness so the measurements include native startup. [Desktop benchmark](../tests/desktop/benchmark.py)

### Implementation progress

- [x] Split the desktop Welcome root from editor providers and retain the shared theme and settings services.
- [x] Verify the production Welcome graph after splitting icons and removing the broad MUI vendor rule. The first build measured 644,511 bytes across 11 static JavaScript files, down 63.2% from the original Welcome trace. The graph excludes CodeMirror. Runtime measurements follow below.
- [x] Check the Welcome component and theme engine suites. The initial targeted run passed all Welcome and theme tests.

## 2. Give Welcome its own entry point

The current bootstrap loads App for both Welcome and the editor. App mounts the shared provider tree before choosing a screen. Loading MainLayout lazily still leaves editor dependencies reachable from Welcome. [Window routing](../src/main.tsx) · [Application providers](../src/App.tsx)

| Window | Load on entry | Load on demand |
| --- | --- | --- |
| Welcome | Theme, window controls, recent files, New, Open and file-open events | Import parsers, template content, tutorials and advanced theme controls |
| Editor | Document state, CodeMirror, screenplay editing, navigation, undo, shortcuts and saving | AI, Canvas, PDF preview, revision comparison, X-Ray, breakdowns and statistics |
| Utility windows | Shared error handling, theme and the requested window | Dependencies specific to the selected operation |

- [ ] Select the application root in the bootstrap before importing editor providers. Route direct file launches straight to the editor. Preserve the browser workflow when Welcome transitions to editing in the same tab.
- [ ] Extract recent-file access and window handoff from the full file context. Keep file-open listeners ready during launch. Exercise New, Open, Import, templates, drag and drop, and returning to Welcome after closing the last document.
- [x] Move search, document calculations, sprint state and editor event subscriptions into the editor root. Check shared context and hook re-exports for runtime dependencies.

## 3. Remove every CodeMirror load from Welcome

The inspected bundle contains a static path from App through the SearchContext chunk to the CodeMirror vendor chunk. A separate Tauri effect imports EditorView during listener setup. Both paths need coverage. [Search context](../src/context/SearchContext.tsx) · [Native listener setup](../src/App.tsx)

- [x] Scope EditorContext and ScriptEditorContext to editing. Use type-only imports for types and keep runtime transactions and scrolling inside editor modules. [Editor context](../src/context/EditorContext.tsx) · [Script editor context](../src/context/ScriptEditorContext.tsx)
- [x] Move EditorView-dependent handlers into the editor lifecycle. Register shared settings handlers independently so Welcome can still receive theme updates.
- [ ] Inspect the emitted module graph for CodeMirror and Lezer. Verify zero CodeMirror bytes in Welcome through idle, opening the file picker and cancelling it. Check both static imports and runtime requests.

## 4. Reduce shared UI and asset costs

- [x] Audit the shared icon registry. Keep exports centralized, allow unused icons to be removed at build time and measure which icons ship with Welcome. [Icons](../src/components/Icons.tsx)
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

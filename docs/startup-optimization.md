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
- [x] Verify the production Welcome graph after splitting icons and removing the broad MUI vendor rule. The first build measured 644,511 bytes across 11 static JavaScript files, down 63.2% from the original Welcome trace. The graph excludes CodeMirror. The Windows follow-up results appear below.
- [x] Check the Welcome component and theme engine suites. The initial targeted run passed all Welcome and theme tests.

## 2. Give Welcome its own entry point

The desktop bootstrap now selects WelcomeApp before importing the editor. Welcome mounts shared UI, theme and dialog providers. App owns document, search, sprint and CodeMirror state. Browser editing continues through App. [Window routing](../src/main.tsx) · [Application providers](../src/App.tsx)

| Window | Load on entry | Load on demand |
| --- | --- | --- |
| Welcome | Theme, window controls, recent files, New, Open and file-open events | Import parsers, template content, tutorials and advanced theme controls |
| Editor | Document state, CodeMirror, screenplay editing, navigation, undo, shortcuts and saving | AI, Canvas, PDF preview, revision comparison, X-Ray, breakdowns and statistics |
| Utility windows | Shared error handling, theme and the requested window | Dependencies specific to the selected operation |

- [ ] Select the application root in the bootstrap before importing editor providers. Route direct file launches straight to the editor. Preserve the browser workflow when Welcome transitions to editing in the same tab.
- [ ] Extract recent-file access and window handoff from the full file context. Keep file-open listeners ready during launch. Exercise New, Open, Import, templates, drag and drop, and returning to Welcome after closing the last document.
- [x] Move search, document calculations, sprint state and editor event subscriptions into the editor root. Check shared context and hook re-exports for runtime dependencies.

## 3. Remove every CodeMirror load from Welcome

The original bundle reached CodeMirror through App and SearchContext. Both that path and the EditorView-dependent listeners now live in the editor root. [Search context](../src/context/SearchContext.tsx) · [Native listener setup](../src/App.tsx)

- [x] Scope EditorContext and ScriptEditorContext to editing. Use type-only imports for types and keep runtime transactions and scrolling inside editor modules. [Editor context](../src/context/EditorContext.tsx) · [Script editor context](../src/context/ScriptEditorContext.tsx)
- [x] Move EditorView-dependent handlers into the editor lifecycle. Register shared settings handlers independently so Welcome can still receive theme updates.
- [ ] Inspect the emitted module graph for CodeMirror and Lezer. Verify zero CodeMirror bytes in Welcome through idle, opening the file picker and cancelling it. Check both static imports and runtime requests.

## 4. Reduce shared UI and asset costs

- [x] Audit the shared icon registry. Keep exports centralized, allow unused icons to be removed at build time and measure which icons ship with Welcome. [Icons](../src/components/Icons.tsx)
- [x] Compare the current MUI and Emotion manual chunk rule with Vite's automatic splitting. Inspect Data Grid, chat, dialogs and advanced controls. Measure request count, duplicated modules and time to interactive for each build. [Vite configuration](../vite.config.ts)
- [ ] Load the chosen theme and essential UI font weights before first paint. Check actual font requests. Defer screenplay fonts, print styles and feature CSS to their consumers.
- [x] Render recent-file names from stored metadata and load visible thumbnails asynchronously. Test missing files, slow storage and a long recent-file list.

## 5. Profile native startup and diagnostics

- [ ] Trace Tauri setup, plugin initialization, filesystem reads, system information requests and window visibility. Identify which operations delay the first usable frame. [Native application setup](../src-tauri/src/lib.rs)
- [x] Batch requests where round trips dominate. Overlap independent reads and share process-wide work across windows where safe. Preserve licensing, pending panic recovery and file-open event ordering.
- [x] Measure Sentry initialization and report flushing. Evaluate loading the SDK after first paint with early error buffering. Test an immediate startup failure, offline recovery and duplicate reporting across windows. [Sentry initialization](../src/utils/sentry.ts)
- [x] Schedule update checks and optional diagnostics after Welcome accepts input. Check whether background work delays an immediate click on New or Open.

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


## Windows follow-up results � 27 December 2026

The Windows desktop-test build loaded **645,013 bytes of Welcome JavaScript**, a **63.2% reduction** from the original 1,751,446-byte trace. First-edit JavaScript fell from 2,822,199 to **2,031,161 bytes**, a **28.0% reduction**. Welcome used 12 JavaScript files and the editor used 40, with shared files counted once per window.

A separate 30-second idle trace loaded **zero CodeMirror, PDF, Canvas, AI chat or Sentry JavaScript** on Welcome. It requested the four UI font faces used by the screen and deferred screenplay fonts. Native diagnostics refresh memory and CPU identity, and skip process enumeration. Recent-file validation is a single background native request. Thumbnails load asynchronously. Update checks wait 1.5 seconds.

### Timing comparison

The follow-up used the repository's isolated **debug desktop-test** executable with production Vite assets. The rebuilt unpackaged release executable stalled before the frontend loaded. The user approved provisional desktop-test timings. The installed Store package is version 0.8.2, while this checkout builds 0.8.3. The native Store license-check code matches the original baseline source. Successful startup of the licensed 0.8.3 release remains a verification requirement.

| Interval | Original release median / p95 | Desktop-test median / p95 |
| --- | ---: | ---: |
| Launch to New Project readiness | 818 / 883 ms | 887 / 925 ms |
| New Project to first edit | 942 / 1,018 ms | 1,045 / 1,082 ms |
| Launch to first edit | 1,768 / 1,905 ms | 1,949 / 1,993 ms |

Each follow-up figure summarizes 20 warm launches after a separate warm-up. Timers, polling and automated interactions follow the original methodology. The provisional timings increased by 8.3%, 10.9% and 10.2%, respectively. The native build modes differ, so release launch-time improvement remains unverified. Byte-size improvements are directly measured from each running WebView.

### Verification and budgets

- [x] Production build and TypeScript checks passed.
- [x] Native cargo check passed.
- [x] Lint completed with zero errors and existing warnings.
- [x] The full frontend suite passed 1,571 tests initially. Its two failures were subsequently covered by targeted runs after correcting asynchronous panel assertions and after concurrent revision files became available.
- [x] The affected Welcome, revision-controls, panel, theme and crash-report suites passed targeted checks.
- [x] Sentry and crash-report verification passed 15 tests, including one-time SDK initialization, original error frames, early queued reports, failed-send retry and storage-unavailable reporting.
- [x] Recent-file checks passed tests for immediate cached display, missing paths and unavailable drives.
- [x] Desktop smoke checks verified theme selection, a first typed character and undo. A final targeted verification passed 26 tests across five suites.
- [x] Normal npm builds now run a 700,000-byte Welcome budget check. It follows static imports and rejects CodeMirror, Lezer, PDF, Canvas, chat and Sentry dependencies. Run npm run build to regenerate the manifest and execute it.
- [ ] Verify the licensed release package on Windows and repeat the timing comparison with matching native build modes.
- [ ] Complete native dialog cancellation, all project handoff paths and custom-theme synchronization across every utility window.
- [ ] Measure existing small and large projects, restored workspaces, memory and CPU, and reboot-cold launch.
- [ ] Run Linux WebKitGTK benchmarks in a Linux environment.

The 700 KB Welcome budget passes. The 500 KB stretch goal, 30 KB icon goal, 1.8 MB editor goal, 400 ms warm-launch goal and 40% memory-reduction goal remain open. The measured Welcome icon chunk is about 47 KB. Further splitting requires checking the cost of additional requests against actual editor and Welcome timings.

### Window handoff

Editor readiness now follows its first committed project frame and explicitly shows the editor window before emitting editor:ready. Welcome can then close through its existing handoff listener. A follow-up desktop run verified the native main window is visible at the first-edit checkpoint. The timing table records the earlier isolated 20-run batch. The visibility verification overlapped a targeted test run, so its timings are excluded.


### Reproduction

Run npm run build for the production graph and budget check. Build the isolated Windows test application with npm run build:desktop-test, then run:

```powershell
node tests/desktop/startup.mjs 20 node_modules/.desktop-app/actone.exe
```

The benchmark opens and closes native windows. It uses a separate WebView2 profile under node_modules/startup-benchmark/profile, writes measurements.jsonl there, inserts one character in an unsaved screenplay and checks native editor visibility. Give the user advance notice before running it. Use matching native build modes and run without concurrent tests or builds for comparable timings.

Work stopped after the measured size improvement at the user's request. Open checkboxes describe the remaining release, platform and feature verification.

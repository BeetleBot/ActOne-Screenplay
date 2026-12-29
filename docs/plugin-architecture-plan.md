# ActOne plugin architecture and delivery plan

## Milestone A review — 29 December 2026

Phase 0–4 code and automated checks cover the bundled extractor. The desktop release gate requires measurements and manual checks on installed builds. See [Desktop plugins](developer-guide/plugins.md) for budgets and procedures.

| Phase | Implementation and evidence | Outstanding verification |
|---|---|---|
| 0 — Runtime | The [QuickJS worker](../src-tauri/src/plugins/runtime.rs) enforces a 16 MiB heap, 512 KiB JS stack and 250 ms execution slices. Loop, promise churn, memory pressure, cancellation and recovery tests pass. The locked rquickjs, core and sys 0.15.0 manifests and vendored engine license specify MIT. | Confirm license inclusion and dependencies in release artifacts. Compare size, launch, idle RSS and typing with a clean packaged build. |
| 1 — Packages | [Package validation](../src-tauri/src/plugins/package.rs) checks SemVer, API, scope and permissions. Restart tests cover changed source grants, downgrade and safe startup. | Local installation, updates and reload belong to phase 5. |
| 2 — Host | [Dispatcher](../src-tauri/src/plugins/mod.rs) supports bounded sequential calls, typed command errors and independent jobs across projects. Tests cover two registered jobs, selective disablement, stale instances, delayed replies and repeated extraction. | Verify process containment before enabling third-party code in phase 5. |
| 3 — Extraction | [Archive tests](../src-tauri/src/actone/extract_tests.rs) cover streaming, byte preservation, collisions, malformed entries, limits, cancellation and disk-full cleanup. | Verify publication through the Flatpak folder portal. |
| 4 — Desktop | A [palette integration test](../src/components/CommandPalette.test.tsx) exercises preparation, project switches, stale events, progress, overlapping projects and Open Folder through mocked IPC. The Rust integration test runs JavaScript and writes two copies of a real ZIP using a controlled picker. | Verify installed desktop workflows in the release checklist below. |
| 5 — Local authoring | [Local package scanning](../src-tauri/src/plugins/package.rs), [PluginStore](../src-tauri/src/plugins/runtime.rs), and [PluginManagerWindow.tsx](../src/plugins/PluginManagerWindow.tsx) add standalone `.actPlugin` import, reload, remove, open folder, preferences (64 KB), quota-limited storage (1 MB), bounded console logs (200 entries), SDK types, and [local-plugins.md](developer-guide/local-plugins.md). | Verify Exit gate B on packaged desktop builds. |
| 6 — Line identities | [lineIds.ts](../src/editor/lineIds.ts) and [useScriptCodeMirror.ts](../src/editor/useScriptCodeMirror.ts) maintain `lineIdsField` beside `lineTypesField` with structural sharing on same-line edits and generation resets on reload. | Run randomized edit/typing benchmarks on packaged builds. |
| 7 — Screenplay API | [screenplaySnapshot.ts](../src/plugins/screenplaySnapshot.ts), [ScriptEditor.tsx](../src/components/ScriptEditor.tsx), and [bridge.js](../src-tauri/src/plugins/bridge.js) expose `lines()`, `lineById()`, `scenes()`, `outline()`, `sections()`, `synopses()`, `characters()`, `dialogues()`, `currentLine()`, `currentScene()`, `selection()`, and `scriptId()` gated by `script.read`. | Verify rapid tab switches and slow-parse scenarios on packaged builds. |
| 8 — Live editor tools | [StatusBar.tsx](../src/components/layout/StatusBar.tsx), [registry.ts](../src/plugins/registry.ts), and [mod.rs](../src-tauri/src/plugins/mod.rs) add `ActOne.on(...)` event dispatch (`textChange`, `scriptChange`), `ActOne.ui.statusBar`, and `ActOne.ui.decorations` gated by `ui.statusBar` and `ui.decorations`. | Verify Exit gate C (slow subscriber, theme changes, typing latency). |

### Phase 8 stabilization — 29 December 2026

The automated Linux stabilization pass is complete. The maintainer verified the extractor, Daily Word Count and Script Stats on Windows and Flatpak across single and multiple tabs and restarts. These checks predate folder import. Phase 9A has not started.

| Area | Implementation | Automated evidence |
|---|---|---|
| 8A — Host and lifecycle | Staged local installs, per-activation processes, bounded IPC, execution watchdog, Linux seccomp and a Windows AppContainer launch path with no requested capabilities, an explicit handle list and Job Object limits. | [Rust tests](../src-tauri/src/plugins/tests.rs) exercise two exports through one real worker, timeout isolation, recovery, reload, disable and cancellation. Windows code has not been built or run here. |
| 8B — Active screenplay | An activation token binds commands and snapshots to the project and script. Sequence and revision checks reject late frames. An acknowledged body can be reused for cursor updates. A missed update requires a full frame. | 100 host activation cycles, stale commands and acknowledgements, cleared documents, mismatched bodies, resync delivery and [selection parity](../src/plugins/liveScript.test.ts) across Unicode and scene boundaries. |
| 8C — Editor contributions | [Scene Count](../test-plugins/SceneCount.actPlugin), disposable listeners, coalesced events, status visibility, diagnostic marks, shortcuts and slow handler logs. Idle residents block on a notification. | Four tools receive 100 queued updates per cycle. Three continue while the fourth times out. After replacing the faulty source and re-enabling it, all four report independent results. Stale marks and duplicate shortcuts have separate tests. |

#### Regression results

- Vitest passed 1,706 tests with four skipped. TypeScript and production build passed. The startup check measured 649,415 bytes across 13 files. ESLint reported 96 warnings and zero errors. The HTTP plugin now explicitly selects its previous default features except cookie persistence, matching the existing packaging assertion.
- The locked Rust suite passed 426 library tests with six ignored. Loopback permission was necessary for two local server tests. Integration targets passed 47 tests with one ignored and one failure. Seven documentation tests passed.
- The outstanding failure is `mixed_script_glyphs_survive_pdf_subsetting_with_and_without_marks` in `file_core_native`. The PDF engine reported a malformed font during subsetting. The same test failed with the same error in a pre-pass binary on this host. The PDF exporter was unchanged.

#### Linux development measurements

| Workload | p50 | p95 | p99 |
|---|---:|---:|---:|
| 5,000 lines, CodeMirror transaction with line IDs and plugin marks | 0.0036 ms | 0.0055 ms | 0.0116 ms |
| Same transaction without those fields | 0.0071 ms | 0.0143 ms | 0.0220 ms |
| Full screenplay snapshot and JSON encoding | 2.7877 ms | 3.3627 ms | 4.6735 ms |
| Cursor update and JSON encoding | 0.0057 ms | 0.0150 ms | 0.0245 ms |
| Four debug workers, serial round on an unchanged synthetic body | 1.240 ms | 1.554 ms | 3.152 ms |

The transaction samples cover 1,000 edits per configuration in a fixed order. Treat sub-millisecond differences as noise. These samples exclude parsing, painting and WebView IPC. The cursor fixture encoded 214 characters against 1,117,290 for the full body. Text edits still require a full snapshot after the debounce.

The resident fixture uses 5,000 synthetic line strings and 200 scenes, one initial round and 50 warm rounds. Caching the immutable parsed body reduced median round time from 75.71 ms to 1.24 ms and aggregate child CPU time including startup from 3.84 s to 0.13 s. Summed resident memory rose from 156,660 to 174,808 KiB. This sum counts shared pages in each process. Measure packaged private memory and real typing-to-paint latency separately.

Reproduce from the repository root.

```sh
ACTONE_PLUGIN_BENCH=1 npx vitest run src/plugins/liveScript.test.ts --silent=false --reporter=verbose
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib resident_resources -- --ignored --nocapture
```

#### Maintainer checks

- Windows — Build the packaged app, confirm the worker starts in AppContainer with no network capabilities, verify access restrictions and exercise extraction, cancellation and retry.
- Flatpak — Check worker launch, saved bundle access, destination portal grants, cleanup and Open Folder.
- Visual — Verify keyboard use, status visibility, theme changes, diagnostic tooltips and switching between screenplays, prose and canvas. Check that a slow tool leaves the editor responsive.

### Earlier milestone A verification evidence

- The locked Rust library run passed 414 tests with 4 ignored. The two manual plugin measurements passed separately. The focused Vitest suite passed 49 tests across four files. TypeScript and focused ESLint checks passed.
- Linux debug host benchmark, 100 samples. Disabled discovery and listing took 0.051/0.060/0.077 ms at p50/p95/p99. Cold async JS invocation took 0.712/0.837/0.938 ms.
- The large archive test extracted two 96 MiB assets in 1.05 seconds with a sampled peak test-process RSS of 38.4 MiB. The same test on an isolated 4 MiB tmpfs returned StorageFull and left the destination empty. Reproduce with the ignored `large_stream_and_full_destination` test. Set `ACTONE_LIMITED_TEST_PARENT` to a dedicated, size-limited scratch mount to exercise disk exhaustion.
- The [bridge](../src-tauri/src/plugins/bridge.js) supports up to 16 sequential native requests per command and rejects parallel requests within an invocation. Extraction is the only project operation in API 1. The editor tracks one job per project with four simultaneous jobs across the host. Each preparation reply carries a sequence number. Each published folder gets an independent Open Folder token.

### Desktop release checklist

Record package version, OS, destination and observed outcome for each run. Use a saved project containing screenplay and prose, enable the plugin, restart, launch from both tabs and verify progress, cancellation, source preservation, output bytes, Open Folder and command removal on disable.

- [ ] Windows installer — verify WebView2, native picker and numbered folder publication.
- [ ] Linux desktop package — verify WebKitGTK, picker cancellation and opening the published directory.
- [ ] Flatpak — select a source and a separate destination through the desktop portal. Verify creation, rename and reveal inside the selected parent.
- [ ] Compare packaged launch, memory, typing and size measurements with the phase 0 budgets on matching hardware.

## Delivery milestones

| Milestone | Phases | Writer or author outcome |
|---|---|---|
| A. First official plugin | 0–4 | Enable ActOne Bundle Extractor and extract a saved project from the Command Palette |
| B. Local authoring | 5 | Write a JavaScript command in a text editor, install it locally, inspect errors and reload it |
| C. Live screenplay tools | 6–8 | Read screenplay structure, follow the active script, update the status bar and annotate text |
| D. Custom interfaces and editing | 9–10 | Build HTML windows and make validated, undoable edits |
| E. Public API v1 | 11 | Ship a documented, tested API with compatibility and recovery guarantees |

Start with a complete command that works on both desktops. Phases 2 and 3 can proceed independently after the contracts in phase 1. Identity work can begin after A. Window prototypes can begin after phase 5, but live windows must pass the script-switch tests in phase 7. Editing depends on phases 6–8 and can be tested independently of custom windows.

## Ownership and boundaries

- Rust owns discovery, permissions, JavaScript execution, jobs, cancellation, storage and native operations. Put the host in `src-tauri/src/plugins/` and keep Tauri commands thin. Reuse the existing file core for archive conventions and limits.
- The trusted frontend in `src/plugins/` connects FileContext, narrow FileSubscriptions, CodeMirror and UI contributions to the host. Follow [shared document data](developer-guide/12-document-data.md). The editor remains authoritative for unsaved text, selection, history and revision tracking.
- Each plugin runs ordinary JavaScript in a separate runtime managed by Rust. A plugin gets an injected `ActOne` object. Native work is asynchronous. Read helpers can operate synchronously on an already delivered immutable snapshot. No Node.js, package manager, compilation or in-app editor required.
- Official and local plugins use the same versioned public API. The host determines provenance from the installation source. A name, author field or copied official ID grants no privilege.
- Default scope is the active screenplay. A project command may request a specific project operation while a screenplay, prose or canvas tab is active. Granting extraction does not expose project contents to JavaScript.

## Phase 0 — Prove the runtime and measure the baseline

1. Record clean launch time, idle memory, editor transaction latency and typing-to-paint p50/p95/p99 on representative Windows WebView2 and Linux WebKitGTK builds. Use the same fixtures and hardware for comparisons, including long scripts and a multi-script project.
2. Prototype QuickJS through rquickjs behind a Rust adapter. Check packaged builds, licenses, native dependencies, binary size, startup cost, promise handling, interrupt support, allocation limits and shutdown. Keep the engine choice provisional until this passes.
3. Run a sample async command on a dedicated worker. Test an infinite loop, a runaway promise chain, memory pressure and a cancelled native job. Apply deadlines to execution slices and separately cancel native work. Waiting for a user dialog must not consume the JavaScript CPU budget.
4. Document the trust model. A separate JS context does not contain a native engine crash. Evaluate a restricted helper process for local code. Require demonstrated containment and recovery before enabling third-party execution.

**Exit gate** — Record a runtime decision, threat model, platform results and numerical regression budgets. A hung command can be stopped while the editor remains usable. No plugin runtime starts for disabled plugins.

## Phase 1 — Define packages, contributions and document context

Support `Name.actPlugin` as plain JavaScript or a folder containing `Name.actPlugin` plus relative assets. Read a bounded metadata comment without executing the source. Validate a strict schema, unique IDs, supported API major, entry file, asset paths, sizes, permissions and contribution types. Reject ambiguous packages and report the offending file and field. Never auto-run code found inside a screenplay bundle.

The first official package is embedded at build time for offline use. See [BundleExtractor.actPlugin](../plugins/official/BundleExtractor.actPlugin).

```js
/* actone
{
  "id": "actone.bundle-extractor",
  "name": "ActOne Bundle Extractor",
  "description": "Extracts the currently active saved ActOne project into a folder you choose, preserving its files and folder structure.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "project",
  "permissions": ["project.extractSavedBundle"],
  "commands": [{ "id": "extract", "title": "Extract ActOne Bundle" }]
}
*/
ActOne.command("extract", async () => {
  await ActOne.project.extractSavedBundle()
})
```

The header makes the command discoverable without running the plugin. On invocation, load the script, dispatch its declared handler, await completion and dispose of the runtime. The host owns the picker, progress, cancellation and result notification. The permission authorizes this interactive operation only.

### Compatibility contract

- Require `version` for the plugin release, `minActOneVersion` for the oldest supported desktop release (inclusive), and `api` for the required plugin API major. The extractor currently declares ActOne 0.9.0. Confirm that minimum against the first shipping build and test each bundled package on that build.
- Rust reads the running application's packaged version. Parse full Semantic Versions and compare precedence numerically, including prerelease ordering and ignoring build metadata. Reject malformed or missing fields with a specific diagnostic. Both the app minimum and API compatibility must pass, and all required capabilities must exist.
- Check before executing any code at discovery, installation, update, reload, startup and activation. Keep incompatible packages visible with the installed and required versions, disable activation and omit contributions. Example message: “Requires ActOne 1.2.0 or later. You have 1.1.0.” Explain unsupported API versions separately.
- Keep a working installed version when an incompatible update is offered. After an app downgrade, suspend incompatible plugins. Recheck on upgrade and respect the user's prior enablement and grants. Never enable a previously disabled plugin automatically.
- Test below, equal and above minimum, 1.10.0 versus 1.9.0, prerelease versus stable, build metadata, invalid versions, unsupported API majors, upgrade and downgrade. Verify rejected packages run no JavaScript and register no commands.

Define a typed bridge with request ID, host-bound plugin instance, operation, project ID, optional script ID, activation generation and optional document revision. Never trust identity supplied by plugin code. Validate inputs, results, message sizes and permissions on each request. Distinguish cancellation, stale context, denied access, unsupported document, conflict and native failure.

**Exit gate** — Fixture tests cover single files, folders, duplicate IDs, malformed metadata, unsupported versions, missing assets and forged requests. Reordering tabs never changes the target script.

## Phase 2 — Build the Rust host

1. Implement discovery, registry, grant store, runtime adapter, job manager and dispatcher. Keep JavaScript values on their owning worker and communicate using bounded queues. Run blocking archive work outside both the UI and JS worker.
2. Model installed, enabled, running, suspended and faulted states separately. Enabling registers contributions. Command execution is lazy. Resident plugins start only when their activation conditions hold.
3. Track pending requests, timers, callbacks, windows and UI contributions by instance. Disable, reload, project close and app exit must cancel associated work and discard late replies. Rate-limit repeated failures and offer safe startup with plugins disabled.
4. Expose only registered host operations. No arbitrary Tauri invocation, shell, filesystem paths, network or ambient access to other plugins. Reserve additional capabilities for separately reviewed APIs.

**Exit gate** — Rust tests exercise permission denial, cancellation during execution, repeated enable/disable, stale replies after reload, failure recovery and shutdown. Two plugins cannot interfere with each other's registrations.

## Phase 3 — Implement saved bundle extraction in Rust

The existing [archive reader](../src-tauri/src/actone.rs) decodes entries in memory and reconstructs a project. Extraction needs the original bytes of every regular entry, including unknown files. Do not round-trip through the project model.

1. Resolve the saved file through trusted project state. A never-saved project offers Save As and resumes only after success. For unsaved changes, show the project name and offer **Extract Last Saved**, **Save and Extract** or **Cancel**. Wait for save completion and revalidate the project before opening the file. Defer in-memory repacking.
2. Ask for a parent folder with a native picker. Bind the job to a specific open source handle and destination. Cancel a stale picker if the active project changes. Once copying starts, keep the job pinned to the named source. Never retarget a running export.
3. Share archive limits and support leading ACT1, trailing ACT1 and legacy plain ZIP. Use a seekable bounded view of the payload and fixed-size buffers. Keep archive bytes out of frontend IPC and JavaScript.
4. Preflight entry paths and sizes. Reject absolute paths, traversal, drive or UNC paths, links, special files, platform-reserved names, conflicting files and directories, duplicate destinations and case collisions. Enforce containment during creation. Cap declared and actual decompressed bytes per entry and in total, plus entry count. Check integrity while streaming.
5. Preserve relative directories, empty folders and regular file contents. Write into a fresh private staging directory under the selected parent. Publish to a new project-named folder with no overwrite. Offer a unique suffix on collision. Clean up only the job's own staging output on failure or cancellation.
6. Throttle progress, allow cancellation between chunks, report extracted file count and offer **Open Folder** through a host-owned action. Never modify the source during extraction.

**Exit gate** — Compare entry paths and bytes against fixture archives including mixed scripts, prose, canvas, binary assets, Unicode names and unknown metadata. Test corrupt, oversized and unsafe archives, existing destinations, disk failures, cancellation and simultaneous jobs. Verify the source stays unchanged and memory does not scale with expanded payload size.

## Phase 4 — Ship ActOne Bundle Extractor

1. Add **Plugin Manager** to [CommandPalette.tsx](../src/components/CommandPalette.tsx). Build an accessible MUI manager following [DESIGN.md](DESIGN.md). Show source, version, description, permissions, enable switch, status and actionable errors. Persist enabled state per user. Start with explicit enablement.
2. Merge enabled commands into palette search using namespaced IDs. Show the plugin name and handle missing projects clearly. Prevent duplicate launches for the same project. Remove contributions immediately on disable.
3. Package the phase 1 script as the first official plugin. Keep the command registration in JavaScript and the extraction primitive in Rust. No hardcoded extractor branch in the palette or plugin manager.
4. Add writer help explaining saved versus unsaved content, destination naming and how to reveal files. Document package loading, command dispatch and native extraction for contributors.

**Exit gate A** — On packaged Windows and Linux builds, enable, restart, search, extract, open output, cancel and disable. Repeat from a prose tab. Verify a disabled plugin disappears and the saved file remains intact. Include Flatpak folder access in Linux checks.

## Phase 5 — Open local authoring

1. Add **Open Plugins Folder**, **Install Local Plugin**, **Reload**, **View Logs** and **Remove**. Keep author working copies outside installed storage intact. Bundled plugins can be disabled. Local packages cannot shadow official IDs.
2. Detect changed code and assets, validate a complete candidate before swapping versions, stop obsolete instances and request approval for expanded access. Keep invalid updates inactive with diagnostics. Bind grants to installation identity and reviewed package version or digest.
3. Provide plugin-scoped preferences and quota-limited storage, a bounded console with file and line information, sample source files and optional TypeScript declarations for autocomplete. Avoid collecting screenplay text in host logs. Add a local command tutorial using an external editor.
4. Complete the isolation decision from phase 0 before allowing local code. Test termination and restart of the runtime, blocked native access and malicious input. If containment fails, keep local execution off until resolved.

**Exit gate B** — An author can create a single file, enable it, run a command, diagnose a syntax error, correct it externally and reload without restarting ActOne. A broken local plugin cannot prevent normal startup.

## Phase 6 — Give screenplay lines stable identities

1. Audit consumers of [FountainParser.ts](../src/parser/FountainParser.ts) IDs, including scene links, selection, caches and persisted metadata. Introduce a separate runtime line identity during migration. Preserve existing file semantics and keep snapshot IDs distinct from line IDs.
2. Add a CodeMirror state field beside `lineTypesField` in [useScriptCodeMirror.ts](../src/editor/useScriptCodeMirror.ts). Initialize UUIDs once per open screenplay session. Preserve session state through tab changes. Use a structurally shared sequence for line identity and update only affected spans. Ordinary character edits must reuse the identity collection.
3. Preserve IDs for same-line edits. Give newly inserted lines fresh IDs. On an interior split retain the first fragment's ID, and on a normal merge keep the first surviving line. At column zero keep the existing text's identity when inserting whole lines before it. Invalidate deleted or ambiguous references. Preserve known moves only when the operation carries explicit identity information.
4. Pair immutable parse results and IDs from the same document revision, including background worker results. Reject stale parses. Define explicit handling for undo, redo, bulk replace, document reload and editor recreation. When continuity cannot be proven, reset the generation and refresh consumers. Avoid full lookup rebuilds on ordinary typing.

**Exit gate** — Test identity invariants with randomized edits, duplicate dialogue, multiline paste, split, merge, undo, redo, tab reorder and reload. Measure typing against phase 0. No per-keystroke UUID allocation for edits without line breaks. No saved-file migration required.

## Phase 7 — Publish a read-only screenplay API

1. Build a versioned adapter over existing parsed snapshots. Expose every parsed element in source order, raw and display text, stable runtime ID, element kind, UTF-16 range and line number. Specify zero-based offsets, one-based display lines and LF normalization.
2. Add `ActOne.lines()`, `lineById()`, `scenes()`, `outline()`, `sections()`, `synopses()`, `characters()`, `dialogues()`, `currentLine`, `currentScene` and selection helpers. Preserve arbitrary section depth, parent/child links, title page, notes, markers, omissions, dual dialogue and lines outside scenes. Document ambiguous associations and unknown element fallback.
3. Require active-script read permission. Deliver an initial snapshot on demand, then revision-tagged changes to subscribers. Share derived data, bound queues, coalesce pending updates and resynchronize after a missed revision. Avoid full text transfers on each keystroke.
4. On a script change, revoke old handles and pending requests before offering the new snapshot. Keep open tools visible. Pause on prose or canvas, clear old data and resume on screenplay activation. Clear data on project close. A switch from A to B and back to A still invalidates the original activation.

**Exit gate** — Compare plugin output with parser fixtures including deeply nested sections, Unicode and dual dialogue. Simulate stale async replies, slow parsing and rapid tab switches. No plugin receives data for a document outside its grant.

## Phase 8 — Add resident tools and editor contributions

1. Add activation hooks and disposable subscriptions for script, text, outline, selection, scene, save, theme and close events. Define ordering, coalescing, origin IDs and a resync signal. Never synchronously wait for JavaScript in a typing transaction.
2. Add host-rendered text, tooltips and command actions to [StatusBar.tsx](../src/components/layout/StatusBar.tsx). Provide overflow handling, accessibility labels and per-plugin visibility. Use a live scene count as a development fixture.
3. Support validated, revision-bound CodeMirror decorations and diagnostics. Add contextual actions and optional shortcuts with collision detection. Use theme tokens and respect existing layout conventions. Do not inject arbitrary plugin code or CSS into the main editor.
4. Limit update rates and per-plugin UI contributions. Remove timers, actions, marks and status items when their owner is disabled or suspended. Expose slow-plugin diagnostics and recovery.

**Exit gate C** — Multiple resident fixtures update independently while typing. Test a slow subscriber, repeated reloads, switches to prose, theme changes and keyboard navigation. Check latency and memory against phase 0 budgets.

## Phase 9 — Themed HTML, CSS and JavaScript windows

ActOne owns the window frame and supplies live theme defaults. Authors own the content layout and can use plain HTML, optional ActOne components or custom CSS and JavaScript together. No build tools or framework dependencies are required. The API names below are proposals until implemented and tested.

### Prerequisite — Import a plugin file or folder

**Implemented and tested on Linux.** Phase 9A remains separate. [Plugin Manager](../src/plugins/PluginManagerWindow.tsx) keeps the main **Import Plugin** action for files. Its arrow opens a keyboard-accessible menu with **Import Plugin File…** and **Import Plugin Folder…**.

- [plugin_install_local](../src-tauri/src/plugins/mod.rs) accepts an optional `kind` of `file` (default) or `folder`. The native picker filters files only. Cancellation preserves selection. The host reads the chosen source outside its registry lock.
- The [package reader](../src-tauri/src/plugins/package.rs) accepts one root `.actPlugin` or `.actplugin` entry and declared relative assets. It rejects links, unsafe or ambiguous paths, missing and undeclared files, multiple entries and oversized packages. Limits remain 128 files, 8 MiB total, 256 KiB per entry script and 8 KiB for its header.
- Installation checks compatibility and reserved IDs, stages validated bytes, verifies the digest and retains replacement rollback. Changes to code or assets invalidate the matching grant. New packages start disabled. Selecting an entry without required assets produces a folder-import hint. HTML rendering remains out of scope.
- [UI tests](../src/plugins/PluginManagerWindow.test.tsx) cover both choices, Escape, cancellation, errors, selection and disabled state. [Rust tests](../src-tauri/src/plugins/tests.rs) cover nested binary assets, lowercase entries, rejection of links and invalid layouts, failed updates, changed grants, reload, removal and the runnable sample. Focused checks passed 61 frontend tests (one skipped) and 29 Rust plugin tests (three ignored). TypeScript passed.

**Desktop follow-up** — In each packaged build select [hello-world](../plugins/examples/hello-world) itself through **Import Plugin Folder…**. Verify the copied nested asset, enable the plugin, run **Hello World: Log Greeting** from a project and check **View Logs**. Also cancel the native picker and verify the selection stays unchanged. See [local authoring](developer-guide/local-plugins.md).

### 9A — Trusted ActOne window

Create a reusable undecorated Tauri window shell using [TitleBar](../src/components/TitleBar.tsx), the existing modal wrapper and the window creation conventions in [useModalWindows](../src/hooks/useModalWindows.ts). ActOne controls dragging, window buttons, accessible title, focus, resize constraints and close handling. Keep the title bar outside the plugin content. A proposed `ui.window` grant allows `ActOne.ui.openWindow({ id, title, html, width, height, resizable })`. Validate all options in the host and scope window IDs to the owning plugin.

### 9B — Isolated content

Prototype a sandboxed iframe or equivalent isolated webview below the title bar. Verify isolation on WebView2 and WebKitGTK before shipping. Load only declared package-relative HTML, CSS, JavaScript, fonts and images through a restricted asset loader. Enforce a restrictive content policy. Block access to the parent DOM, application storage, credentials, other plugins, unrestricted Tauri calls, external navigation, downloads and network requests. Plugin styles cannot affect the frame or editor.

### 9C — Automatic theme synchronization

- Reuse [ThemeProvider](../src/context/ThemeContext.tsx) with `followTheme` and the resolved theme engine values. Apply an initial theme before showing content. Send subsequent changes through a host-owned channel, including custom theme edits, Live Theme, accent changes and adaptive system appearance.
- Publish a stable allowlist of semantic CSS variables for surfaces, text, contrast, borders, accent, focus, typography, radius and elevation. Supply bundled fonts and the correct color scheme inside the isolated document. Keep internal theme objects private.
- Update variables in place without reloading HTML, resetting form state or losing focus and scroll. Offer `ActOne.theme.current()` and a `themeChange` payload for canvas and chart rendering. Theme delivery must work without screenplay access.
- Require official plugins to pass theme and contrast review. Community authors may override content styling, so document how hardcoded colours bypass automatic adaptation. The frame always follows ActOne.

### 9D — Lightweight ActOne UI kit

Ship a default stylesheet for native controls, typography, lists, tables, scrollbars and focus states. Offer optional accessible components for toolbars, panels, tabs, actions, progress and tooltips, plus named icons from ActOne's icon set. Match the app's design tokens without requiring React, MUI, Node.js or npm in the package. Keep custom HTML, CSS, canvas and layouts available. Document CSS precedence and component APIs with plain-text-editor examples.

### 9E — Window and runtime messaging

Keep trusted theme delivery separate from plugin requests. Implement structured `send`, `on` and request/reply messages. Verify sender, package ownership, window instance, permissions, activation, size and schema. Bound queues, expire pending requests and reject stale replies. Treat screenplay text as data. Never interpolate it into executable code. Define how a window keeps its runtime available after the opening command returns.

### 9F — Lifecycle and active screenplay

Focus existing instances, persist geometry per plugin and window, and restore within visible display bounds. Keep windows open across tab switches. Clear obsolete data immediately, revoke old requests and attach to the new screenplay activation. Show an inactive state on prose, canvas or project close. Dispose listeners, handles and outstanding requests on close, disable, reload or failure. Reuse this model for docked panels only after standalone windows pass.

### 9G — Examples and verification

Ship a minimal plain HTML fixture and a read-only outline browser with nested assets, optional UI components and custom styling. Update SDK declarations, developer documentation and writer help. Test Unicode and markup-like text, blocked native calls, asset traversal, cross-plugin isolation, rapid switches, late replies, window close during work and repeated open/close cycles. Measure startup, memory, typing latency and theme propagation.

**Exit gate** — Verify both webview engines and Flatpak. Confirm that plugin CSS cannot alter the title bar, theme changes preserve partially completed input, and keyboard navigation, window controls and geometry restoration work. Verify two independent tools can follow the active screenplay and release resources on disable. Record automated and manual results separately before Phase 10.

## Phase 10 — Add validated screenplay editing

1. Separate navigation, selection and write permissions. Start with line selection, scrolling, replacement and batched edits. Resolve opaque handles against the active project, script, generation, ID and expected version at commit time.
2. Send edit proposals to the trusted editor. Reject invalid ranges, overlapping edits, stale content, read-only documents and closed targets. Return structured conflicts so authors can refresh. Never redirect an old edit to the current cursor or another script.
3. Apply a batch through one CodeMirror transaction with normal undo grouping, dirty state, revision tracking, autosave and parser updates. Tag the source plugin so listeners can suppress their own echoes. Bound recursive edit loops. Offer a preview for bulk changes.

**Exit gate D** — Test with a small line-editing fixture. One undo restores a batch. A stale operation cannot edit a different document, even after switching back. Verify revision tracking, read-only mode, concurrent typing, undo/redo and save/reopen.

## Phase 11 — Stabilize and release API v1

- Freeze documented API names, permission meanings, event ordering, error codes, schema versions and compatibility policy. Maintain an example suite and run it against every supported API major. Keep breaking changes behind a new major version.
- Run packaged Windows, Linux and Flatpak checks. Compare cold start, disabled overhead, JS heap, worker memory, long editing sessions, event backlog, archive throughput and cancellation against agreed budgets. Stress test repeated open/close and recovery after a faulty plugin.
- Add safe startup and grant reset instructions, developer reference, sample packages, migration notes and end-user help. Document when a plugin can read or modify writing. Update help and tests with each visible feature as it lands.
- Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` and `cargo test --manifest-path src-tauri/Cargo.toml --locked` for release candidates. Keep platform smoke checks separate from unit coverage.

**Exit gate E** — Publish the compatibility matrix and measured results. Verify clean install, upgrades, plugin disablement, local removal and recovery without opening a project or losing work.

## Phase 12 — Connect the official GitHub repository

After API v1, add the official repository to Plugin Manager as the final integration. Validate catalog metadata, provenance, package integrity, compatibility and changed permissions before activation. Keep working installations available offline and recover from interrupted updates. Verify incompatible releases cannot replace working versions.

## Deferred decisions

Dialogue Editor, a community marketplace, standalone prose APIs, access across all scripts, persistent line UUIDs in saved files, unrestricted external integrations and extraction of an unsaved in-memory bundle are outside the initial milestones. Revisit each separately after the underlying APIs are proven.

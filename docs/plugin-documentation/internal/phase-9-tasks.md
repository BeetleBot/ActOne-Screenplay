# Phase 9 task tracker

[Implementation plan](implementation-plan.md) · 30 December 2026

[~] In progress · [x] Implemented with automated coverage · [ ] Pending

### Set 1 — Native plugin UI
- [x] 9A — Asynchronous UI bridge, permissions and lifecycle
- [x] 9B — Alerts, confirmations, prompts and notifications
- [x] 9C — Shared native forms and selection dialogs
- [x] 9D — Plugin settings and preferences
- [x] 9E — Status bar background tasks
### Set 2 — Custom plugin interfaces
- [x] 9F — Trusted window shell and custom title bar
- [x] 9G — Isolated HTML, CSS and JavaScript
- [x] 9H — Automatic themes, typography, icons and UI kit
- [x] 9I — Bidirectional UI messaging
- [x] 9J — Window lifetime and active screenplay
### Set 3 — Right pane integration
- [x] 9K — Register right-pane tools
- [x] 9L — Command Palette activation
- [x] 9M — Dock and pop out
- [x] 9N — Pane visibility and restoration
### Set 4 — Deep editor integration
- [x] 9O — Advanced status items and anchored popovers
- [x] 9P — Context menus, dynamic commands and shortcuts
- [x] 9Q — Editor widgets, hover cards and gutter indicators
- [x] 9R — Toolbar contributions and autocomplete
### Set 5 — Stabilization and delivery
- [x] 9S — Accessibility and keyboard navigation
- [x] 9T — Performance and memory
- [x] 9U — Security and permission verification
- [x] 9V — Examples, documentation and final verification

## Work log

- Inspected the worker protocol, manifest validation, window permissions, theme provider and right pane. Starting 9A.
- Added permission checks, worker request/reply handling, cancellation, manifest settings and a digest-checked asset loader. The first bridge build passed 29 existing Rust plugin tests. Native UI and new tests are in progress. Agreed scope uses controlled HTML actions and QuickJS. Browser libraries and direct DOM scripts are deferred.
- Implemented the native form renderer, shared settings dialog, task state and controlled action dispatcher. Both Rust bridge builds passed existing tests. Connecting the editor, manager and pane now.
- Added the shared content renderer, sandboxed markup allowlist, trusted window shell, live style tokens, pane component and dock/pop-out transport. Wiring native requests and checking builds.
- Connected native prompts, settings, pickers, notifications, background tasks and surface actions to the main editor. Started compiler and regression checks.
- 9R has a toolbar and suggestion request path. Editor rendering in 9Q and performance measurements in 9T remain pending. Initial typecheck flagged a missing settings type.
- 31 Rust plugin tests passed, including worker wait and permissions. 62 frontend tests passed including typed forms, cancellation, parallel tasks and markup isolation. TypeScript passed. Starting editor extensions and timing checks.
- Wired revision-bound badges, highlights, hover hints, gutter indicators, a suggestion toolbar and dynamic command controls. Added pane, editor and command tests. The 5,000-line benchmark measured full snapshot p95 4.71 ms and cursor-only p95 0.015 ms.
- 70 frontend and 31 Rust plugin tests passed. TypeScript passed. Four-worker Linux debug probe passed with 8.98 ms p95 and 168,484 KiB summed RSS during concurrent checks. Pane activation, repeat open, removal, command filtering, badges and stale gutters are covered. Packaged timing remains separate.
- Created the UI Playground package with an importable dashboard and nested HTML/CSS, 50+ controls, guided checks, script reads, action callbacks and status tasks. Running it through the actual worker next.
- 32 Rust plugin tests passed including eight Playground actions. TypeScript and 34 focused tests passed including defaults, messaging and invalid requests.
- Production build and startup budget passed. Lint reported warnings only. Two Canvas Editor tests timed out during concurrent checks. Added keyboard navigation, window resizing and concurrent storage protection.
- All 18 Canvas Editor tests passed in isolation. Added nine single-purpose examples covering Sets 1–4 and a worker suite that loads each package.
- 34 Rust plugin tests passed, including all nine additional examples. 13 Phase 9 frontend tests passed, including shell reuse, docking, bounded resize, Unicode input, toolbar dispatch, progress labels and suggestions via keyboard.
- Full Rust library suite passed (436 passed, 6 ignored). Added per-item visibility, an overflow menu and owner checks for status actions.
- 64 frontend checks passed plus the tab-switch test. It verifies cancellation, clearing old inputs, rebinding the active script and rejecting stale answers. Added manual result totals and 14 Playground actions.
- Moved all four plugin documents to docs/plugin-documentation/ and updated relative paths. Added a regression test for manual report totals.
- Published the UI API guide and SDK declarations, updated Quick Guide and verified local Markdown links. Full frontend suite, build, startup budget and focused worker rerun passed.
- Separated internal architecture, plan and tracker from public guides. Adjusted existing links for the new directory depth.
- Implemented search and dependent choices, selection-anchored actions, task announcements and monitor-aware window recovery. Adding regression cases.
- 9S focus restoration and automatic prompt review tests passed. 9T now limits accumulated messages, skips unchanged windows, avoids resending assets, coalesces resize events and tests 1,000 panel and task cycles.
- 9S keyboard search, Escape, focus return and selection toolbar checks passed. 9T Linux debug p95 on 5,000 lines measured 0.0051 ms for editor transactions, 3.1604 ms for full snapshots and 0.0091 ms for cursor updates. Four workers measured 1.49 ms p95, 169,964 KiB summed RSS. Packaged checks remain separate.
- Added owner-scoped status actions, active project and script menus, outline actions and Playground buttons for search and selection tools. 101 frontend checks and 34 Rust plugin tests passed.
- All 77 Playground data-value controls executed in the worker with simulated host replies. Moved eleven fixture directories under test-plugins and updated source and documentation paths.
- 436 Rust tests passed after moving fixtures. Reopened 9V for final documentation, link verification and a frontend rerun after a Canvas Editor timeout.
- Separated public guides, API references, example links and internal contributor documents. Verified 114 local links. Frontend rerun passed after a Canvas Editor timeout during concurrent builds. TypeScript and lint passed.
- Fixed inactive plugin HTML controls on WebKitGTK: the sanitized iframe now allows scripts so parent-attached listeners can run, while the frame CSP still blocks package scripts with `script-src 'none'`. Added a regression assertion for the sandbox and CSP attributes.
- Reduced `test-plugins` to Daily Word Count and UI Playground. The official Bundle Extractor remains in `plugins/official`; Rust and Windows worker tests now use inline fixtures instead of removed example files.
- Moved Fix Formatting into the official Fountain Fix plugin and removed the built-in command/modal utility. Added validated whole-script replacement through `script.write` and `ActOne.replaceScript(text)` with revision, activation and read-only checks plus one undoable edit.

## Verification

- Frontend suite — 1,734 passed, 4 skipped. Rust library — 436 passed, 6 ignored. Latest plugin-only rerun — 35 passed, 3 ignored.
- Production TypeScript and Vite build passed. Welcome startup budget passed at 649,631 bytes. Lint reported 96 warnings and zero errors.
- [Desktop checklist](../guides/custom-interfaces.md#desktop-checks) — Visual, Windows and Flatpak checks remain with the maintainer. The window tests use a mocked desktop shell. Check focus, scaling, restored placement and screen-reader behavior on real desktops. Packaged latency and memory measurements remain open.
- [Playground](../../../test-plugins/ui-playground) — Import the folder and run **UI Playground: Open**. The worker suite covers 77 button values with simulated host replies. Daily Word Count remains the separate live-tool fixture. The dashboard still requires manual interaction checks.

## Scope still open against the original plan

The checks above cover implementation and automated verification. Desktop release checks remain with the maintainer. Browser libraries and direct DOM scripting are deferred by agreement. Pickers return only the name and kind. A reusable file access handle is outside the current filesystem API. The extraction command obtains its own destination.

### Linux debug benchmarks

Run the probes separately on an idle machine. These measurements cover transactions and workers. They do not measure packaged typing-to-paint latency.

| Probe | p95 |
| --- | --- |
| Disabled discovery and list | 0.073 ms |
| Cold JS invocation | 2.205 ms |
| Editor transaction, 5,000 lines, plugin fields enabled | 0.0051 ms |
| Editor transaction baseline | 0.0141 ms |
| Full snapshot | 3.1604 ms |
| Cursor update | 0.0091 ms |
| Four resident workers, 50 warm rounds | 1.493 ms |

Summed worker RSS was 169,964 KiB and can count shared pages multiple times. Compare like builds. Small transaction timing differences are sensitive to warmup.

```sh
ACTONE_PLUGIN_BENCH=1 npm test -- src/plugins/liveScript.test.ts --reporter=verbose
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::tests::runtime_baseline -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::helper::resident_resources -- --ignored --nocapture
```

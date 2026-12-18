# ActOne Motion implementation tracker

- [x] Phase 1 — Shared CSS and TypeScript tokens, MUI timings, system reduced-motion handling.
- [x] Phase 2 — Workspace pane timing, sidebar presence, Timeline reveal, Zen Mode chrome, Preview entrance.
- [x] Phase 3 — Dialog, menu and popup timing consolidation.
- [x] Phase 4 — Explicit control transitions, press feedback, list and editor timing cleanup.
- [x] Phase 5 — Shared startup/document breathing animation and progress timing.
- [x] Phase 6 — Automated test runs and documentation.
- [ ] Native WebView profiling and visual tuning on Windows and Linux.
- [ ] Further polish — shared moving selection indicators, full outgoing/incoming workspace crossfades, and an optional in-app motion preference.

Automated verification: TypeScript passes. Full Vitest run had 1,379 passing tests, two skipped, and one pre-existing version consistency failure. ESLint reports two pre-existing unused-assignment errors in ProjectSettingsDialog and FileContext, as well as warnings.

## Workspace visual verification

- [x] Left and right panes open and close smoothly.
- [x] Editor adjusts naturally and maintains its scroll position.
- [x] Sidebar switching and rapid pane toggling feel seamless.
- [ ] Retest Scene Navigator closing content after retaining fixed-width rows and clipping through the exit.
- [ ] Retest Scene Navigator resize dragging after preserving measured row heights across width changes.

The two fixes have automated regression coverage. Native visual confirmation remains pending.

## Mode switching and floating surfaces visual verification

- [x] Zen Mode, Timeline, document switching and editor focus passed.
- [x] Dialogs, menus, context menus, AI Model Palette, tooltips and all eight interactive control checks passed.
- [ ] Retest PDF Preview entrance and exit after moving native generation off the UI thread and deferring initial worker setup.
- [ ] Retest Command Palette opacity after removing its translucent backdrop.
- [ ] Retest single-Escape dismissal after adding immediate keyboard exits.

Keep these and the two Scene Navigator fixes pending until the final native visual verification round.

- [ ] Confirm entering Preview or Export closes an open left sidebar, and reopening the sidebar during Preview remains possible.

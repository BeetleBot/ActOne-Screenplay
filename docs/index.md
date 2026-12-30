# ActOne Documentation

Engineering reference for the desktop editor. See the [desktop wiki](https://github.com/BeetleBot/ActOne-Screenplay/wiki) for writing workflows and the [plugin wiki](https://github.com/BeetleBot/ActOnePlugins/wiki) for authoring guides.

> **Design System:** The warm **Arc / Craft** visual language is authoritative in [`DESIGN.md`](DESIGN.md) — 5 elevation levels, radius/shadow/motion tokens, and full shell/overlay/panel specifications (implemented in `src/index.css`, `src/constants.ts`, `src/theme/muiTheme.ts`).

---

## Developer Guide

Architecture, setup, and implementation details for developers working on ActOne.

### Getting Started

| Document | Description |
|----------|-------------|
| [Getting Started](developer-guide/01-getting-started.md) | Prerequisites, setup, dev server, build commands |
| [Architecture Overview](developer-guide/02-architecture.md) | High-level architecture, directory structure, multi-window design |

### Frontend

| Document | Description |
|----------|-------------|
| [Frontend Architecture](developer-guide/03-frontend.md) | Component tree, state management, import, spellcheck, and UI components |
| [Editor Integration](developer-guide/05-editor.md) | CodeMirror 6 setup, extensions, editor features |
| [Fountain Parser](developer-guide/06-fountain-parser.md) | Both frontend (TypeScript) and backend (Rust) parsers |
| [State Management](developer-guide/08-state-management.md) | All 7 React contexts, state, actions, persistence |
| [Shared Document Data](developer-guide/12-document-data.md) | Lazy calculations, cache identity, native request sharing, and benchmarks |
| [Theming System](developer-guide/11-theming.md) | 15 theme entries, adaptive and live synchronization, custom themes, color system, Craft design system (radii/shadows/motion) |

### Backend

| Document | Description |
|----------|-------------|
| [Rust Backend](developer-guide/04-backend.md) | Architecture, modules, current Tauri commands, spellcheck, and window state |
| [PDF Export Engine](developer-guide/07-pdf-export.md) | Page layout, font system, pagination algorithm, watermarks |

### Tauri API Reference

| Document | Description |
|----------|-------------|
| [Tauri API Overview](developer-guide/tauri-api/01-overview.md) | IPC, events, window management, capabilities |
| [File I/O Commands](developer-guide/tauri-api/02-file-commands.md) | Open/save/read/write/CLI commands |
| [Export Commands](developer-guide/tauri-api/03-export-commands.md) | PDF, FDX, FadeIn, and Fountain export |
| [Theme & Prefs Commands](developer-guide/tauri-api/04-theme-prefs-commands.md) | Theme state, app preferences |
| [Font Commands](developer-guide/tauri-api/05-font-commands.md) | System fonts, script detection, font recommendations |
| [Snapshot Commands](developer-guide/tauri-api/06-snapshot-commands.md) | File versioning system |
| [Structure Commands](developer-guide/tauri-api/07-structure-commands.md) | Story structure templates |
| [Licensing Commands](developer-guide/tauri-api/08-licensing-commands.md) | Microsoft Store license verification |
| [Spellcheck Commands](developer-guide/tauri-api/09-spellcheck-commands.md) | Native spellcheck, dictionaries, and custom words |

### CodeMirror API Reference

| Document | Description |
|----------|-------------|
| [CM6 Integration Overview](developer-guide/codemirror-api/01-overview.md) | Extension architecture, compartments, dependencies |
| [useCodeMirror Hook](developer-guide/codemirror-api/02-useCodeMirror-hook.md) | Editor lifecycle, smart quotes, typewriter mode |
| [Fountain Syntax Extension](developer-guide/codemirror-api/03-fountain-syntax.md) | StateField, 25+ line types, decoration system |
| [Inline Autocomplete](developer-guide/codemirror-api/04-inline-autocomplete.md) | Ghost text, sources, interaction |
| [Empty Line Selection](developer-guide/codemirror-api/05-empty-line-selection.md) | ViewPlugin for blank line interaction |
| [Keyboard Shortcuts](developer-guide/codemirror-api/06-keyboard-shortcuts.md) | All custom keybindings and global shortcuts |

### Testing & Deployment

| Document | Description |
|----------|-------------|
| [Testing](developer-guide/09-testing.md) | Vitest setup, test patterns, Rust tests |
| [Build & Deploy](developer-guide/10-build-deploy.md) | Build process, Linux/Windows packaging, CI/CD |

### Reliability

| Document | Description |
|----------|-------------|
| [Error Reporting](features/22-error-reporting.md) | Automatic Discord crash reports, severity-based recovery, compact crash window |

---

## API Reference

Frontend API and data format documentation.

| Document | Description |
|----------|-------------|
| [Frontend Hooks](api-reference/01-frontend-hooks.md) | useKeyboardShortcuts, useNativeAppBehavior, useModals, useModalWindows, useAIChat, usePromptConfig |
| [Frontend Contexts](api-reference/02-frontend-contexts.md) | All 7 React context APIs with state and actions |
| [.actone Bundle Format](api-reference/03-actone-bundle.md) | File structure, pack/unpack API, legacy compat |
| [Fountain Syntax Reference](api-reference/04-fountain-syntax.md) | Complete Fountain markup reference with ActOne extensions |

---

## Feature Documentation

Implementation details and expected behavior by subsystem.

| Document | Description |
|----------|-------------|
| [Plugin host](plugin-documentation/README.md) | Package parsing, authorization, worker isolation and editor integration |
| [Plugin Manager](features/25-plugins.md) | Catalog verification, updates, migration and recovery |
| [Canvas](features/24-canvas.md) | Canvas documents and persistence |
| [Timeline](features/24-timeline-view.md) | Timeline rendering and navigation |
| [Error reporting](features/22-error-reporting.md) | Diagnostics and reporting |
| [Editor](features/01-editor.md) | Core editing features, syntax highlighting, smart typing |
| [Autocomplete](features/02-autocomplete.md) | Ghost text suggestions for characters, transitions, etc. |
| [Sidebar Panels](features/03-sidebar.md) | 8 sidebar tabs (46px grouped dock, pill active) + Header pill tabs, Search/UrAI floating panes |
| [Export](features/05-export.md) | PDF, FDX, FadeIn, and Fountain export — pill nav + rounded modal |
| [Multi-Script Bundles](features/06-scripts.md) | Managing multiple scripts in .actone bundles (rounded cards, pill search) |
| [Parking](features/07-parking.md) | Temporary text storage (rounded cards) |
| [Sprint Tracking](features/08-sprint.md) | Countdown timer with presets, history & leaderboard (pill controls, 12px cards) |
| [Todos & Markers](features/09-todos-markers.md) | Task list and margin markers (rounded cards, pill filters) |
| [Character Management](features/10-characters.md) | Character list and gender tracking (X-Ray Characters mode) |
| [Snapshots](features/11-snapshots.md) | File versioning system (pill filters, two-tier cards, Browse… picker) |
| [Themes](features/12-themes.md) | Built-in and custom themes + Craft design system (radii/shadows) |
| [Command Palette](features/13-command-palette.md) | Fuzzy-search command launcher |
| [Structure Templates](features/14-structure-templates.md) | 8 story structure templates (rounded nav pills) |
| [Title Page Editor](features/15-title-page.md) | Title page metadata editing (pill tabs, 8px cards) |
| [X-Ray Analysis](features/17-xray.md) | Screenplay analysis dashboard (pill modes, transparent TitleBar) |
| [Settings](features/18-settings.md) | All configuration options — pill tabs, 8px cards, ambient removal |
| [Quick Guide and Wiki](features/19-help-guide.md) | Desktop reference and GitHub Wiki entry points |
| [Interactive Tutorials](features/20-onboarding-tutorials.md) | User onboarding and Fountain writing tours |
| [UrAI AI Assistant](features/21-urai.md) | AI screenwriting assistant — pill composer (v0.4.0+) |
| [Screenplay revisions](features/24-revisions.md) | Project records, tracking, comparison, PDF output and release verification |
| [Command Line Interface (CLI)](features/23-cli.md) | Linux terminal execution, file opening, and auto-import |

---

## Quick Links

- **Source:** `src/` — React/TypeScript frontend
- **Backend:** `src-tauri/src/` — Rust backend
- **Build scripts:** `Release/` — Linux and Windows packaging
- **Config:** `package.json`, `vite.config.ts`, `tsconfig.json`, `tauri.conf.json`

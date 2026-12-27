# Frontend Architecture

## Entry Point

**`src/main.tsx`** renders the appropriate root component based on URL query parameters:

| Param | Component |
|-------|-----------|
| Desktop, no action | `<WelcomeApp />` |
| Browser or editor action | `<App />` |
| `?modal=settings` | `<SettingsWindow />` |
| `?modal=theme-manager` | `<ThemeManagerWindow />` |
| `?modal=xray` | `<XrayWindow />` |
| `?modal=tutorials` | `<TutorialsWindow />` |
| `?modal=crash` | `<CrashScreen />` |

Global error handlers (`window.onerror`, `unhandledrejection`) are wired at startup. All windows share `index.css`. The editor imports prose styles separately. Welcome mounts UI, theme and custom-modal providers. Recent-file metadata and settings messages use shared hooks, while editor, document, search and sprint providers load with App. Crash reports persist before the Sentry module loads on demand.

## Component Tree (Editor Window)

```
App
  ErrorBoundary
    AppProviders (7 nested providers)
      ThemeProvider
        SprintProvider
          AppInner
            MainLayout
              HeaderBar (file tabs, window controls, update notification)
              ActivityBar (sidebar tabs, command palette, quick settings menu)
              Workspace
                SidebarViews (routes sidebar panels)
                FountainEditor (CodeMirror 6 container)
                SearchPanel / UrAIChatPane (right panes)
               StatusBar (file, save, document, sprint, spellcheck, AI, and scene information)
            ModalManager
              CommandPalette
              ExportModal
              StructureImportModal
              TitlePageEditorModal
            OnboardingTour (active tour overlay)
```

## State Management

ActOne uses **React Context** for application state. There are 7 providers in `AppProviders` plus `ThemeProvider` and `SprintProvider` around `AppInner`:

### AppProviders (nested in order)

| Context | File | Purpose |
|---------|------|---------|
| `UIProvider` | `UIContext.tsx` | View mode, zoom level, zen mode, font/paper/editor preferences, spellcheck state, icon style |
| `CustomModalProvider` | `CustomModalContext.tsx` | `confirm()`-style modal dialogs |
| `FileProvider` | `FileContext.tsx` | Multi-tab file open/save/close, CRLF normalization, script management |
| `SnapshotProvider` | `SnapshotContext.tsx` | Snapshot creation, listing, restoration |
| `EditorProvider` | `EditorContext.tsx` | CodeMirror editor state (view, line tracking, scene reordering) |
| `CursorProvider` | `CursorContext.tsx` | Active editor line and selected scene state |
| `ParkingProvider` | `ParkingContext.tsx` | Parking feature — stashing snippets |

### Wrapped outside AppProviders (in App.tsx)

| Context | File | Purpose |
|---------|------|---------|
| `ThemeProvider` | `ThemeContext.tsx` | Theme selection, mode toggling, custom theme CRUD |
| `SprintProvider` | `SprintContext.tsx` | Sprint tracking — timed writing sessions |

**Nesting order** (in `App.tsx`):
```
ErrorBoundary
  └── AppProviders
        └── ThemeProvider
              └── SprintProvider
                    └── AppInner
```

## Key Components

### Layout Shell

| Component | File | Purpose |
|-----------|------|---------|
| `MainLayout` | `layout/MainLayout.tsx` | Grid layout combining HeaderBar, ActivityBar, Workspace, StatusBar |
| `HeaderBar` | `layout/HeaderBar.tsx` | Multi-file tabs, window controls, themed context menu (close/close others/close all), update banner |
| `ActivityBar` | `layout/ActivityBar.tsx` | Slim 46px grouped dock (Content/Tools), 8 sidebar tabs in 38×38px 8px rounded items with pill active + hairline separator, quick settings + zen toggle; command palette trigger moved to header |
| `StatusBar` | `layout/StatusBar.tsx` | File and save status, word/character/page counts, sprint tracker, scene location, script switcher, AI status, X-Ray, and UrAI indicator |
| `Workspace` | `layout/Workspace.tsx` | Routes sidebar panels and editor, manages search and UrAI right panes |

### Sidebar Panels (8 tabs)

| Tab ID | Component | Purpose |
|--------|-----------|---------|
| `outline` | `OutlineView.tsx` | Scene/section tree with drag-reorder, colors, numbers |
| `scripts` | `ScriptsView.tsx` | Multi-script bundle management |
| `notepad` | Inline in `SidebarViews.tsx` | Document-wide scratchpad for notes |
| `markers` | `MarkerView.tsx` | Line markers list |
| `todo` | `TodoView.tsx` | To-do items |
| `snapshots` | `SnapshotsPanel.tsx` | File snapshots/versions |
| `sprint` | `SprintView.tsx` | Writing sprint tracker |
| `parking` | Inline in `SidebarViews.tsx` | Parked text snippets |

### Editor

| Component | File | Purpose |
|-----------|------|---------|
| `FountainEditor` | `FountainEditor.tsx` | Editor shell — themed context menus, drag-drop, right-click actions, tag/format/transform menus |
| `ContextMenu` | `ContextMenu.tsx` | Compact themed context-menu portal with hover/focus selection, submenus, viewport clamping, and keyboard navigation |
| `OutlineView` | `OutlineView.tsx` | Scene/section outline tree with drag-reorder, colors, numbers |
| `SearchPanel` | `SearchPanel.tsx` | Find/replace panel (Ctrl+F) — floating card `12px` radius, pill inputs/toggles, `8px` rows |

### Modals

| Component | File | Purpose |
|-----------|------|---------|
| `ExportModal` | `ExportModal.tsx` | PDF/FDX/FadeIn/Fountain export with watermark settings |
| `CommandPalette` | `CommandPalette.tsx` | Fuzzy-search command palette (Ctrl+K) |
| `StructureImportModal` | `StructureImportModal.tsx` | Import story structure templates |
| `TitlePageEditorModal` | `TitlePageEditorModal.tsx` | Edit title page fields |
| `ModalManager` | `ModalManager.tsx` | Coordinates modal rendering |

### Separate Windows (rendered standalone via `?modal=`)

| Window | File | Purpose |
|--------|------|---------|
| `SettingsWindow` | `SettingsWindow.tsx` | All app settings |
| `XrayWindow` | `XrayWindow.tsx` | Screenplay analysis dashboard |
| `TutorialsWindow` | `TutorialsWindow.tsx` | Interactive tutorial launcher |
| `ThemeManagerWindow` | `ThemeManagerWindow.tsx` | Custom theme editor |

### UrAI Panel

`UrAIChatPane.tsx` uses assistant-ui's external store runtime and connects `useAIChat()` to the active document identity in `FileContext`. The new pane starts in its own history namespace. See `URAI-CHAT-TASKS.md` at the project root for rollout status.

The panel provides:

- New conversation, history, and clear controls.
- Streaming chat with stop behavior.
- Per-file session history stored in localStorage.
- OpenAI-compatible and Ollama model selection.
- Active scene context display.
- Assistant Markdown and Fountain block rendering.
- Tool-step rendering for screenplay reads, analysis, drafts, metadata, and X-Ray actions.
- Pending scene replacement cards with an Apply action.

The composer is normal text input. It does not provide `@write-scene`, `@q`, `@lookup`, or `@synonyms` autocomplete. See `docs/features/21-urai.md` for the provider, tool, persistence, and privacy contract.

## Audio System (Removed)

Ambient sound was **completely removed** in v0.4.19 (commit `ed45a8b`). No audio engine, `AmbientPanel`, or ambient-related context state remains in the codebase. Historical references to ambient audio in older docs should be ignored.

## Spellcheck Integration

Spellcheck is disabled by default and can be enabled from Settings, the Command Palette, the status bar language menu, or an editor context menu. `FountainEditor` sends text ranges to the Rust spellcheck engine and renders persistent squiggly decorations for misspelled words. Suggestions, `Add to Dictionary`, and session-only `Ignore` actions are provided from the context menu.

The Settings window loads installed and available dictionaries through Tauri. English is bundled; other supported languages are downloaded and cached by the Rust backend. The active language and custom dictionary are persisted between sessions.

## Import Pipeline

The desktop Welcome screen uses the Android title and logo treatment above a compact row of project actions. The lower recent-files pane highlights the latest script with Continue Writing and reads an optional `thumbnailSrc` cached from the bundle setting `projectThumbnail`. The other recent metadata is cached from the bundle settings `projectGenre` and `projectLogline`. Project Settings uses a separate Tauri window with the same title bar and section styling as Settings, and sends Apply requests to its owning editor, which saves the bundle using the normal save queue. Welcome styles are bundled with the screen.

The Welcome screen, editor, and Command Palette share the same import path:

1. `import_script_dialog` opens a native picker, or the browser fallback creates a file input.
2. `.pdf` files are parsed natively via `parse_pdf_to_fountain`; `.docx` files are converted natively via `import_script_content`. The remaining formats use the existing text or archive import paths.
3. `parseScriptFileToFountain()` converts `.fdx`, `.fadein`, and Fountain text sources to Fountain.
4. `FileContext.importAsActoneProject()` creates a native `.actone` project and triggers the save workflow.

Supported extensions are `.pdf`, `.fdx`, `.fadein`, `.docx`, `.fountain`, and `.txt`.

## Window State

Desktop window size, position, and maximized state are persisted by the Tauri `window-state` plugin. This is backend-managed state, separate from React UI preferences and editor layout state.

## Find & Replace Optimization

To ensure a smooth user experience on low-spec computers when searching massive screenplay scripts, several key optimizations were introduced to `SearchPanel.tsx`:
- **Single-Pass Scene Context Tracking**: Rather than performing a nested backward-scan for every match to identify its parent scene heading (which is $O(M \times N)$ complexity), we maintain a forward-moving `headingCursor`. Since CodeMirror returns search matches sequentially in document order, we advance this cursor along with the matches, dropping the search complexity to $O(M + N)$.
- **Incremental DOM Rendering (Infinite Scroll)**: Rendering thousands of DOM nodes simultaneously freezes weaker systems. We implemented a lightweight Infinite Scroll mechanism inside the standard MUI `<List>` wrapper using React `useCallback` refs and an `IntersectionObserver`. It renders 50 items initially and loads 50 more as the user scrolls to the bottom or keyboard-navigates past the visible threshold, keeping memory usage low and rendering instant.

## Icon System (Phosphor Icons)

ActOne uses `@phosphor-icons/react` for all system icons, replacing the legacy hardcoded SVG path definitions.
- **Factory Wrapper (`createPhosphorIcon`)**: Defined in `src/components/Icons.tsx`. It bridges Phosphor icon components into Material UI's `SvgIcon` so they fully support MUI's `sx` styling prop (for dynamic sizing, theme-dependent colors, margins, etc.).
- **Dynamic Styling**: The wrapper queries `UIContext` (specifically the `iconStyle` state) to dynamically control the rendering style. The application supports three modes: `duotone` (Dual Tone), `fill` (Solid), and `regular` (Stroke).
- **Standalone Mode Resilience**: Since secondary windows (like `SettingsWindow` and `ThemeManagerWindow`) run in separate processes without a root React Context, calling `useUI()` directly would crash the DOM render. To prevent this, the wrapper catches context lookup errors and falls back to reading the icon weight directly from `localStorage`, ensuring robust standalone window rendering.

## Multi-Tab File Management

FileContext supports multiple open files simultaneously, each tracked by a unique `id`:
- Files are displayed as tabs in the `HeaderBar`
- Right-click tab context menu: Close, Close Others, Close All
- Middle-click to close a tab
- Tabs show a dirty indicator (small filled circle) when unsaved changes exist
- The `StatusBar` shows the active file name and save status ("Saving..."/"Saved")
- On close of the last editor tab: automatically reopens the welcome window
- On window close with dirty files: prompts Save & Exit / Close Anyway / Cancel

## Clipboards & Selection Core Fixes

To achieve a seamless native app writing experience, several core adjustments were made to CodeMirror event interceptors and layout coordinates. These fixes are documented in `05-editor.md`.

### Window startup

Window routes load on demand with an empty Suspense fallback, so opening a window does not flash unstyled loading text. The welcome route imports its visible components directly; editor layout, palettes, tours, and dialogs load only when rendered. Keep editor-only components out of the welcome route static imports. This reduces initial module work; it does not guarantee instant native WebView startup.

### Remembered document and editor position

Saved projects remember the last active document by its internal file name. Both file-dialog and direct-path opening select that document before parsing, including Markdown prose. Missing documents fall back to the first document.

`src/utils/editorPosition.ts` stores the active document and each document's selection and scroll offsets in localStorage under versioned, project-path-specific keys. Windows drive/UNC paths normalize separators and case; Linux paths retain case. Nothing is written to bundle settings or screenplay content, and navigation does not dirty the project. Position writes are throttled while editing/scrolling and synchronously flushed through pending-editor actions, document switches, unmount, page hide and window unload. Restored selections are clamped to the current document length. Unsaved projects have no persistent identity; a moved or externally renamed project starts fresh.

Viewport restoration runs through CodeMirror measurements during a bounded initial layout phase, rather than assuming two animation frames are sufficient. It reapplies saved offsets while font/pagination layout settles, preserves the requested offsets if the initial scroll range is too short, and suppresses parser viewport compensation during restoration. Wheel, pointer, touch, and keyboard navigation cancel restoration immediately; document cleanup cancels all pending restoration work.

### Page jumping and export completion

The status-bar page counter opens a compact keyboard-accessible page-number popover with a fixed label, inline page range, and Enter key hint. Enter submits a validated whole number within the displayed range; Escape dismisses it. Navigation uses the same 1-based page-break lines and title-page handling as the counter, falling back to 54 lines per screenplay page or 40 per estimated prose page. The target line is clamped to the live editor document and scrolled to the top without editing text.

A successful desktop export retains the returned file path and shows `ExportCompleteDialog` with Open file, Show in folder, and Done actions. The opener plugin uses the default associated application; reveal selects the exported item in the native file manager. File-open permissions are scoped to supported export extensions. Canceled exports retain options, and rejected export/open/reveal operations display an error. Browser downloads retain their download behavior and do not expose native file actions.

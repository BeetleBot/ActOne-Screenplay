# Editor

The core editing experience is powered by **CodeMirror 6** with custom Fountain screenplay extensions.

## Features

### Fountain Syntax Highlighting

Every line is classified in real-time into one of 25+ line types (Scene Heading, Character, Dialogue, Action, Transition, etc.) and color-coded according to the active theme.

### Automatic Screenplay Capitalization

`src/editor/autoUppercase.ts` normalizes typed, pasted, and explicitly formatted screenplay elements in the active CodeMirror transaction. Scene headings with a completed heading prefix, forced `@` character cues (including their extensions), and `!!` shots are stored in uppercase. Conventional transitions ending in `TO:` are recognized as they are completed. A forced `>` transition is finalized when it is unambiguous or the writer leaves that line, preserving mixed-case centered `>…<` text.

The filter examines edited lines only, leaves scene-number identifiers and Fountain notes/boneyards intact, and maps the caret and selections across Unicode case expansions. It uses the existing Fountain classifier, runs after smart-quote processing, and defers IME composition edits until the input commits. Normal typing and automatic capitalization share the same history transaction. Opening a document, undo/redo, and programmatic document updates do not trigger a screenplay-wide rewrite.

### Smart Line Type Cycling

Pressing **Tab** on any line cycles through Fountain prefixes:
- Empty → `INT.` → `EXT.` → `INT./EXT.` → `I.E.` → `EST.` → (back to empty)

### Smart Enter

- After a character name: automatically inserts `(V.O.)`-style parenthetical if the next line is empty
- In dialogue: continues as dialogue with appropriate indentation

### Smart Quotes

Straight quotes (`"` and `'`) are automatically converted to curly typographic quotes (`""` and `'`) as you type.

### Bold / Italic / Underline

| Shortcut | Effect |
|----------|--------|
| `Ctrl+B` | `**bold**` |
| `Ctrl+I` | `*italic*` |
| `Ctrl+U` | `_underline_` |

### Indic Script & Complex Typography Support

Integrated font fallback chain (`--font-editor-indic`) featuring bundled fonts for Malayalam (*Baloo Chettan 2*, *Mukta Malar*), Hindi/Marathi (*Mukta*), Telugu (*Hind Guntur*), Bengali (*Hind Siliguri*), Gujarati (*Hind Vadodara*), Kannada (*Baloo Tamma 2*), Punjabi (*Baloo Paaji 2*), and Odia (*Baloo Bhaina 2*). Includes descender underline spacing (`text-underline-offset: 3px`).

### Scrollbars & Chrome

Custom pill scrollbars are used app-wide — thin `6px` capsule thumbs with `9999px` radius, `scrollbar-width: thin`, and soft ambient hover. Papers, menus, and dialogs use the craft radius + shadow tokens from `DESIGN.md`.

### Right-Click Context Menu

Right-clicking opens a context menu (`8px` radius, ambient shadow) with options:

The menu is rendered inside the app so it follows the active ActOne theme while retaining compact native-style rows, keyboard navigation, hover selection, and submenu behavior.

**UrAI** (when text is selected):
- **Look up** / **Synonyms**
- **Rephrase** → configured rephrase presets
- **Translate** → configured languages

When no text is selected, **UrAI** provides **Translate Whole Script**.

**Clipboard Actions:**
- **Cut** / **Copy** / **Paste** — uses Tauri clipboard plugin (`@tauri-apps/plugin-clipboard-manager`)

**Copy Current Scene:**
- Available from the Command Palette and the Scene Navigator scene card's right-click menu.
- Copies the scene heading and its original Fountain text, stopping before the next scene or section/subsection heading and preserving formatting markup.


**Scene:**
- **Highlight Scene** → submenu with 8 scene colors (Red, Orange, Yellow, Green, Blue, Purple, Pink, Clear)

**Markers:**
- **Drop Marker** → submenu with 11 marker colors (Blue, Brown, Cyan, Green, Magenta, Orange, Pink, Purple, Red, Yellow, Default)

**Formatting:**
- **Format** → submenu: Bold (`**`), Italic (`*`), Underline (`_`)

**Text:**
- **Transform Case** → submenu: UPPERCASE, Title Case, lowercase
- **Look Up Word** — opens Google search in browser

**Tasks & Parking:**
- **Create Task** — create a to-do item from selected text
- **Park Selection** — stash selected text for later

### Zen Mode

`Ctrl+Alt+Enter` toggles a full-screen distraction-free mode. The activity bar, header bar, and status bar are hidden.

### Typewriter Mode

Keeps your editing line vertically centered on screen. As you type, the page scrolls around your cursor instead of allowing it to drift.

### Zoom

| Shortcut | Effect |
|----------|--------|
| `Ctrl+=` | Zoom in |
| `Ctrl+-` | Zoom out |
| `Ctrl+0` | Reset zoom |

### Find & Replace

`Ctrl+F` opens the floating search panel — a paper card (`12px` radius, ambient shadow) with pill inputs. Supports:
- **Fast, Optimized Searching**: Single-pass O(N) scene context lookup.
- **Incremental List Rendering**: Infinite scroll rendering 50 matches at a time.
- **Precise Scene Context**: Shows which Scene Heading each match belongs to, with scene-number pill (`6px`) and highlighted hit (`3px` radius).
- **Pill Refinement Toggles** (`20px` radius): Case-sensitive (`Aa`), whole-word (`\b`), and regex (`.*`) matching. Active toggles show a soft primary tint.
- **Flexible Replacing**: Replace single, replace selected (via `4px` checkboxes), or replace all — actions are pill buttons (`20px`): outlined for single/selected, contained for All.
- **Visuals**: Pill Find/Replace inputs (`20px` radius, paper bg), match-count pill chip, result rows as `8px` rounded items with subtle hover, draggable left edge with rounded hover glow to resize.


### Rename Character

The Command Palette (`Ctrl+K`, **Rename Character…**) opens a dedicated right pane with an empty character field. On character name lines, the editor context menu offers the same command with the speaker already selected. Other screenplay elements omit that context menu item. The character picker also accepts manually entered names for non-speaking characters. The pane lists exact speaker cues and whole-name mentions with scene, element, and line context, individual selection, and a live before/after preview. All occurrences are selected by default. It closes when the active document changes.

`src/document/characterRename.ts` indexes the current CodeMirror document using the Fountain editor's line classification. It splits source segments at notes and heading scene numbers, matches cue identities independently from their extensions, and accepts names with Unicode letters and multiple words. The desktop calls `find_character_rename_matches` in `src-tauri/src/character_rename.rs` for case-insensitive matching on a blocking worker and receives UTF-16 offsets. The browser uses the equivalent TypeScript matcher. Stale asynchronous results are discarded. Cue and heading replacements use uppercase, while other elements preserve the occurrence's case. Ordinary notes and production items are included, and cast tags match complete entries. Title-page credits and structural annotations are excluded.

`CharacterRenamePane` sends checked edits as a single isolated CodeMirror history transaction. `characterRenameHistory` records reversible per-script changes to character profiles, relationship names, gender data, legacy cast definitions and ranges, and the active timeline character filter. Excluding any speaker cues retains the source profile. A destination character collision requires explicit merge confirmation, with existing destination profile fields taking precedence. Source edits and metadata are restored by undo/redo during the editor session.

### Dual Dialogue Indentation

When a character name ends with `^`, the line and its associated dialogue block are classified as **dual dialogue** and indented further right (character at `3.5in`, parenthetical at `2.9in`, dialogue at `2.3in`) to visually distinguish the second speaker in a side-by-side pair. The first speaker uses standard indentation.

### Scene Navigation

- **Keyboard shortcuts**: `Alt+↑` / `Alt+PageUp` jumps to the previous scene heading; `Alt+↓` / `Alt+PageDown` jumps to the next scene heading
- **Outline view** in sidebar: click any scene to jump to it
- **Status bar**: shows current scene location
- **Drag-to-reorder** scenes in the outline view

### Landing Pad (Empty Project State)

When a project has no scripts open, the Fountain editor is replaced by the **Landing Pad** view:
- Displays a clean prompt: *"Act One, Scene One. / Every screenplay starts here. Create your first script to begin writing."*
- Features a **"Create a new script"** button that prompts for the script title and instantly opens the editor.
- The sidebar feature tabs and UrAI AI assistant are disabled until a script is created.

### Prose & Markdown Editor (Notepad & Scratchpad)

ActOne includes a rich Markdown & Prose editor with real-time inline decorations and smart typing mechanics:

- **Page breaks**. Right-click and choose **Insert Page Break** or press **Ctrl+Enter** (**Cmd+Enter** on Mac). The command places `===` between blank lines. The inline preview labels a top-level paragraph of three or more equals signs as **Page break**. Move the cursor onto the line to edit the marker. Directly below text, `===` keeps its Markdown heading meaning.
- **Visible Syntax Highlighting**: Formatting symbols (`#`, `**`, `*`, `~~`, `` ` ``, `[ ]()`) stay visible with syntax color styling.
- **Stepped Blockquote Rails**: Leading `>` characters render a solid, stepped colored indicator bar sized at `1ch` per depth level, with the `>` markers embedded inside the rail.
- **Smart Nesting**: Typing `>` on an empty blockquote line automatically collapses trailing whitespace to keep quote markers grouped (`>> `, `>>> `).
- **Tab / Shift-Tab Indentation**:
  - **Blockquotes**: Pressing `Tab` increases nesting depth (`>` → `>>`); `Shift-Tab` decreases depth.
  - **Lists**: Pressing `Tab` indents list items by 2 spaces and starts sub-items (resetting ordered sub-items to start at `1.`).
  - **Sequential Re-numbering**: Pressing `Shift-Tab` or `Enter` on an empty sub-item un-indents back to the parent level and restores continuous numbering (e.g. continuing from `2. Second item` to `3. Third item`).

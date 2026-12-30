# Command Palette

`Ctrl+K` opens the command palette — a fuzzy-searchable list of all available commands.

## Features

- **Fuzzy search**: Type any part of a command name to find it
- **Keyboard navigation**: Arrow keys to select, Enter to execute. Escape closes the palette from any search mode; Backspace in an empty sub-search returns to the main commands.
- **Category grouping**: Commands are logically grouped
- **Theming**: Follows the active theme

## Available Commands

The palette groups commands by category (defined in `src/components/CommandPalette.tsx`).

### File
- New Project
- Open Project...
- **Import Screenplay...** opens a single file picker for supported screenplay formats, including Word on desktop.
- Save Project
- Save Project As...
- Close Active Project
- Export...

### Edit
- Undo / Redo
- Cut / Copy / Paste
- Find in Screenplay
- Rename Character… (opens the screenplay-specific rename pane with an empty character field)
- Enable / Disable Spellcheck

### View & Navigation
- Jump to Scene... (`Ctrl+J`)
- Show / Hide Timeline View (`Alt+T`)
- Enable / Disable Typewriter Mode
- Enable / Disable Zen Mode
- Enable / Disable Focus Mode
- Zoom In / Zoom Out / Reset Editor Scale
- Show / Hide Fountain Markup
- Open X-Ray Analysis...
- **Open Breakdowns...** shows production reports for the current screenplay. Each report includes a reminder to check its results against the screenplay. The Time of Day report groups cues such as `CONTINUOUS`, `SAME TIME`, and `MOMENTS LATER` under the most recent stated time of day. A relative cue with no earlier time is listed as **Unspecified**. If a scene moves into a different time of day, write that time in its heading.
- Show Snapshots

### Format
- Edit Title Page...
- Import Structure Template...
- Renumber Scene Headings
- Clear Scene Numbers

### Settings

- **Plugin Manager** opens a separate desktop window with the same title bar as Settings. Select a plugin to read its description, source and permissions. The list shows its version and status. Switch a plugin on to add its commands to the palette. Switch it off to remove them. Use **Import Plugin** to select a trusted local `.actPlugin` file. For a multi-file plugin, use the arrow beside **Import Plugin**, choose **Import Plugin Folder…** and select the directory containing the entry file. Review its permissions before enabling it. Screenplay commands follow the active screenplay and are also available from its context menu.
- Open Settings...
- Open Spellcheck Settings...
- Set Font: Courier Prime / Courier Prime Sans
- Set Paper Size: US Letter / A4
- Open Theme Manager...

### Help
- About ActOne (opens a separate, resizable window with version details, support links, and searchable dependencies)
- Wiki (opens the GitHub Wiki in the default browser)
- Interactive Tutorial...
- Fountain Syntax Guide (fountain.io)
- Report a Bug (Discord)

### Plugins
See [Plugin Manager integration](25-plugins.md) for installation, settings and recovery behavior.

Press **Ctrl+K**, open **Plugin Manager → Discover**, install **ActOne Bundle Extractor** and enable it in **Installed**. Return to a screenplay, prose or canvas tab in the project and choose **Extract ActOne Bundle** from **Ctrl+K**. The operation covers every file in the saved project.

Enable **Fountain Fix** in Plugin Manager to clean screenplay layout from **Ctrl+K**. It collapses blank lines inside dialogue, normalizes spacing between elements, trims forced syntax prefixes and inline note spacing, and preserves action paragraphs and title-page metadata. Changes are applied as one undoable edit, then a result dialog reports lines removed, dialogue blank lines collapsed, syntax prefixes trimmed, and inline note spaces trimmed.

Enable **Every Line by a Character** and run it from **Ctrl+K** to open a separate, themed ActOne window with a searchable character picker populated from the active screenplay. Cue variants such as `@COOPER`, `COOPER (V.O.)` and `COOPER (ON PHONE)` are grouped under one character. Choose **Dialogue with scene headings** for the character’s cues, parentheticals and dialogue under numbered headings. Choose **Full scenes** to copy each scene where the character speaks once, preserving original headings, action, other speakers and formatting. A mention in action alone does not qualify. **Create Script** opens a new Fountain file ending in `_Dialogue` or `_Scenes`. Content after a `# Boneyard` section is excluded.

For a new project, choose **Save As** and finish saving first. If you have unsaved changes, **Extract Last Saved** uses the existing copy on disk. **Save and Extract** saves the project before copying. **Cancel** stops the operation.

Choose a parent folder. For example, extracting `Draft.actone` creates `Draft`, then `Draft (2)` if the first name is taken. Existing folders stay intact. Choose **Open Folder** after extraction to see the files. Once copying starts you can switch projects and start another extraction. Return to the original project to see its progress or cancel the copy.

## Canvas Mode

When a `.excalidraw` canvas script is active, the Command Palette filters out text-editor, screenplay, and prose-specific commands, showing only common workspace commands alongside canvas-specific actions:
- **Export image...** (`Ctrl+Shift+E`, dispatches `actone:canvas-export-image`)
- **Reset the canvas** (prompts for confirmation, then dispatches `actone:canvas-reset`)

## Implementation

The About command opens or focuses the `about` webview through `src/utils/aboutWindow.ts`. The `/?modal=about` entry in `src/main.tsx` mounts the About view without the editor. Its theme provider follows changes from the shared theme engine. Browser builds use a separate browser window. Vite reads the installed versions for the curated list of major dependencies in `scripts/about-dependencies.ts` from the npm and Cargo lockfiles. The About window searches library names, roles, package names, and versions locally. Copy support details uses the startup system diagnostics and includes the release channel, OS, and architecture.

Uses **fuse.js** for fuzzy string matching against a command definition list. Each command has:
- `id`: unique identifier
- `title`: display name
- `category`: grouping category
- `keywords`: additional search terms
- `action`: callback function
- `shortcut`: optional keyboard shortcut display

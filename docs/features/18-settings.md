# Settings

**Window:** `?modal=settings` (`src/components/SettingsWindow.tsx`)

The 740 × 640 Settings window uses searchable category navigation with a scrolling content pane and a fixed Close action. Enter opens the first matching category. At narrow widths categories move above the controls. General, Editor, Spellcheck, Snapshots and UrAI share the same section and row components.

## General

| Setting | Options | Description |
|---------|---------|-------------|
| Application Scale | Compact (80%), Small (90%), Standard (100%, default), Large (125%), Extra Large (150%) | The slider previews the size name while dragging and scales all windows on release, independently of Editor Zoom. Ctrl+Alt+= and Ctrl+Alt+− step through presets. Ctrl+Alt+0 resets to Standard. |
| Paper Size | `letter` / `a4` | Default paper size used by the editor and export pipeline |
| Auto-save | On or off | Automatically saves files with an existing path |
| Auto-save interval | 30 seconds, 1 minute, 2 minutes, or 5 minutes | Interval used when auto-save is enabled |
| Reset Settings | Action — outlined button (`6px` radius, error color) | Removes application settings and restores defaults |

## Editor

| Setting | Description |
|---------|-------------|
| Font Family | Courier Prime or Courier Prime Sans (with bundled Indic script font fallback) |
| Editor Zoom | 50%-400% in steps of 10 |
| Typewriter Mode | Keep the active line centered |
| Autocomplete | Toggle character, transition, and Fountain ghost-text suggestions |
| Smart Quotes | Auto-convert straight quotes while typing |
| Auto-match | Auto-close parentheses and related delimiters |
| Auto (CONT'D) | Automatically append virtual (CONT'D) tags when characters speak consecutively |
| Hide Markup | Hide Fountain markup on inactive lines |
| Line Focus | Dim lines other than the active line (labeled "Line Focus" in UI) |
| Syntax Colors | Enable or disable Fountain color decorations |

## Spellcheck

| Setting | Description |
|---------|-------------|
| Enable Spellcheck | Enables native Rust spellchecking; disabled by default  |
| Active Language | Dropdown of installed dictionaries (disabled until spellcheck is enabled) |
| Download More Languages | button  that opens the download dialog |
| Installed Languages | List of bundled (chip "Bundled") vs downloaded (chip + "Remove" button) |
| Personal Dictionary | Section showing word-count chip and **Clear Custom Words** button (replaces old "Custom Dictionary") |

## Snapshots

| Setting | Description |
|---------|-------------|
| Enable Automated Snapshots | Master toggle (label updated from "Enable Snapshots") |
| Save Location | Text field + **Browse…** folder picker (Tauri dialog) and **Reset to Default** button |
| Snapshot Info | Note that snapshots live in the project's `.snapshots/` folder + **Open Snapshots Folder** button  |
| Background | Periodic auto-snapshots and snapshot-on-save are configured separately; Max Retention (auto/on_save snapshots to keep) |

## UrAI

| Setting | Description |
|---------|-------------|
| Provider | `none`, `openai-compatible`, or `ollama` |
| Configure Providers | Nested dialog for named OpenAI-compatible API entries or Ollama connection settings |
| Model | Active OpenAI API entry or Ollama model |
| Chat Temperature | Slider 0.0-1.0, default 0.7 |
| Rephrase Temperature | Slider 0.0-1.0, default 0.1 |
| Translate Temperature | Slider 0.0-1.0, default 0.1 |
| Translate Languages | Languages shown in the editor Translate menu |
| Custom Instructions | General UrAI prompt, rephrase presets, and translation instructions |
| Fountain Rules | Read-only display of rules added to writing prompts |

The current chat composer is a docked input with a send button and streaming indicator. It does not provide `@write-scene`, `@q`, `@lookup`, or `@synonyms` command autocomplete. Users enter normal-language requests in UrAI chat.

### OpenAI-compatible entries

Each entry contains:

- Name
- Endpoint URL
- API key
- Model identifier

The endpoint is sent as entered. ActOne does not append `/chat/completions` automatically.

### Ollama connection

The default URL is `http://localhost:11434`. The Settings window checks Ollama availability and loads model names from the server.

See `features/21-urai.md` for provider behavior, chat sessions, tool execution, persistence, and privacy details.

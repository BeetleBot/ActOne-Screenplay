<div align="center">

<img src="https://iyal.ink/assets/ActOne_apptile.png" alt="ActOne" width="80" />

# **ActOne** Screenplay

**An open-source Fountain screenplay editor for Windows and Linux, created by a filmmaker for writers.**

<p>
  <a href="https://iyal.ink/actone/"><img src="https://img.shields.io/badge/Website-1F2328?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>&nbsp;
  <a href="https://iyal.ink/actone/downloads/"><img src="https://img.shields.io/badge/Downloads-2EA043?style=for-the-badge&logo=linux&logoColor=white" alt="Downloads" /></a>&nbsp;
  <a href="https://apps.microsoft.com/detail/9PJMKR0937KK"><img src="https://img.shields.io/badge/Microsoft%20Store-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Microsoft Store" /></a>&nbsp;
  <a href="https://flatpak.iyal.ink/actone.flatpakref"><img src="https://img.shields.io/badge/Flatpak-4A90D9?style=for-the-badge&logo=flatpak&logoColor=white" alt="Flatpak" /></a>
</p>

<p>
  <a href="https://buymeacoffee.com/beetlebot"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee" /></a>&nbsp;
  <a href="https://ko-fi.com/beetlebot"><img src="https://img.shields.io/badge/Ko--fi-F16061?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Ko-fi" /></a>&nbsp;
  <a href="https://paypal.me/nikara96"><img src="https://img.shields.io/badge/PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white" alt="PayPal" /></a>
</p>

</div>

ActOne provides a focused writing environment, uses plain-text Fountain files, and stores projects in portable `.actone` bundles.

Use **Continue Writing** in Recent files to reopen your latest script. Open **Project Settings** from the command palette to edit a saved .actone project’s genre, logline, and cover image. The cover travels with the project and appears in Recent Scripts and Continue Writing.

## Features

- Fountain editing with live syntax highlighting
- Character, scene, location, and transition autocomplete
- Keyboard-driven formatting and scene navigation
- Outline view with sections, synopses, scene colors, and storylines
- Multi-script `.actone` projects
- Local snapshots stored in each project's `.snapshots/` directory
- Optional offline spellcheck with downloadable dictionaries
- Import from PDF (`.pdf`), Final Draft (`.fdx`), Fade In (`.fadein`), Word (`.docx`), Markdown (`.md`), Fountain, and text
- Export to PDF, FDX, Fade In, and Fountain
- Title page editor and structure templates
- X-Ray screenplay analysis
- Writing sprints, tasks, markers, parking, and notepad tools
- Custom themes
- Optional UrAI AI support with AI Model Palette (Ollama or OpenAI-compatible)

## Screenshots

| | |
|---|---|
| ![Fountain Screenplay Editor](https://iyal.ink/actone/assets/screenshots-4k/A1-Editor.webp)<br>**Editor** – live Fountain formatting, autocomplete, and scene navigation | ![Outline Navigator](https://iyal.ink/actone/assets/screenshots-4k/A1-Navigator.webp)<br>**Outline Navigator** – sections, synopses, scene colors, and storylines |
| ![Canvas](https://iyal.ink/actone/assets/screenshots-4k/A1-Canvas.webp)<br>**Canvas** – visual beat board and story planning | ![Structure Lines](https://iyal.ink/actone/assets/screenshots-4k/A1-StructureLines.webp)<br>**Structure Lines** – track act structure and pacing |
| ![Multi Script Projects](https://iyal.ink/actone/assets/screenshots-4k/A1-Multi-Scripts.webp)<br>**Multi-Script Projects** – `.actone` bundles with notes, character lists, and progress | ![Snapshots](https://iyal.ink/actone/assets/demo/snapshots.png)<br>**Snapshots** – automatic version history with diffs and restore |
| ![Markers](https://iyal.ink/actone/assets/screenshots-4k/A1-Marker.webp)<br>**Markers** – flag scenes, notes, and revision points | ![Prose Mode](https://iyal.ink/actone/assets/screenshots-4k/A1-Prose.webp)<br>**Prose Mode** – distraction-free prose and treatment writing |
| ![X-Ray Analytics](https://iyal.ink/actone/assets/screenshots-4k/A1-Xray.webp)<br>**X-Ray** – screenplay analysis and statistics | ![UrAI AI Assistant](https://iyal.ink/actone/assets/screenshots-4k/A1-UrAI.webp)<br>**UrAI** – optional AI writing assistant (Ollama or OpenAI-compatible) |
| ![Export Dialog](https://iyal.ink/actone/assets/screenshots-4k/A1-Export.webp)<br>**Export** – PDF, Final Draft (FDX), Fade In, and Fountain | ![Themes](https://iyal.ink/actone/assets/screenshots-4k/Theme-Overview.webp)<br>**Custom Themes** – multiple curated light and dark themes |

## Download

Download the latest Windows and Linux builds from:

<https://iyal.ink/actone/downloads/>

## Documentation

- Open the Command Palette with **Ctrl+K** and choose **About ActOne** for the installed version, release notes, copyable support details, and a searchable list of the major libraries and what they do in a separate window.
- [Desktop user guide and contributor overview](https://github.com/BeetleBot/ActOne-Screenplay/wiki)
- [Developer documentation](docs/index.md)
- Fountain syntax: <https://fountain.io/>
- Press `F1` for the desktop Quick Guide, then select **Wiki** for the full manual.

## Installation

### Windows

Install ActOne directly from the **Microsoft Store**:

<https://apps.microsoft.com/detail/9PJMKR0937KK>

### Linux

#### Flatpak (recommended)

With Flatpak installed, download [Install ActOne Screenplay](https://flatpak.iyal.ink/actone.flatpakref) and open it with **KDE Discover** or **GNOME Software** with Flatpak support. Approve the ActOne repository and install the app directly from its installation page.

Or install from the terminal:

```bash
flatpak install --user https://flatpak.iyal.ink/actone.flatpakref
```

Future updates are available through your software manager or:

```bash
flatpak update --user ink.iyal.actone
```

To uninstall:

```bash
flatpak uninstall --user ink.iyal.actone
```

## Command Line Interface (CLI)

ActOne supports terminal execution on **Linux**.

For Flatpak installations, use `flatpak run ink.iyal.actone` in place of `actone` in the examples below.

### Opening Files from the Terminal

Launch ActOne with a file path to open or import it immediately:

```bash
actone path/to/screenplay.fountain
actone path/to/project.actone
actone path/to/draft.pdf
actone path/to/screenplay.fdx
actone path/to/project.fadein
actone path/to/treatment.md
```

- **Native formats** (`.actone`, `.fountain`, `.txt`) open directly in the editor.
- **Import formats** (`.pdf`, `.fdx`, `.fadein`, `.md`, `.markdown`) are automatically converted into Fountain/Markdown and opened in a ready-to-edit, unsaved project without prompting for a save dialog.
- Running without arguments opens the Welcome screen.

## Development

### Requirements

- Node.js
- Rust and Cargo
- Tauri prerequisites for your operating system

### Install dependencies

```bash
npm install
```

### Run the frontend

```bash
npm run dev
```

### Run the desktop application

```bash
npm run tauri dev
```

### Verify changes

```bash
npm run typecheck
npm test
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

### Build

```bash
npm run build
```

## Project Structure

```text
src/                 React and TypeScript frontend
src-tauri/           Rust backend and Tauri commands
docs/                Feature, developer, and API documentation
Release/             Packaging and release scripts
Test-Files/          Sample files and test projects
```

## File Formats

ActOne reads and writes Fountain text and `.actone` project bundles. An `.actone` file is a ZIP-based project archive containing screenplay text and project metadata. Keep regular backups of important work when experimenting with development builds.

## Contributing

Before opening an issue or pull request:

1. Search existing issues and documentation.
2. Reproduce the problem with the latest build.
3. Include the operating system, app version, reproduction steps, and relevant logs.
4. Run the frontend and Rust test commands listed above.

## AI Development Clarification

- **Was this app "Vibe Coded"?** No.
- **Was this app completely developed by AI?** No, but AI assistance was used to create it.
- **So what is it?** ActOne is developed by a full-time writer with working knowledge of Rust and TypeScript. As a writer, he cannot dedicate all his time to the app itself, so AI handled some of the mundane and fine-tuning tasks. The architecture of the app's backend is completely designed by him, and the core engine is written completely by him, with inspiration drawn from other projects and open-source work.
- **What did AI handle?** The documentation, some UI elements, comments across all the files, the changelog files, and some complicated pieces of code that he couldn't handle himself.

## Support

If ActOne Screenplay is useful to you, you can support ongoing development through:

- [Buy Me a Coffee](https://buymeacoffee.com/beetlebot)
- [Ko-fi](https://ko-fi.com/beetlebot)
- [PayPal.Me](https://paypal.me/nikara96)

## License

ActOne Screenplay is free and open-source software licensed under the [GNU General Public License v3.0](LICENSE).

Project website: <https://iyal.ink/actone/>

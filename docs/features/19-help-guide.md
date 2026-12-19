# Quick Guide and Wiki

The Quick Guide opens from the main window with **F1**. It renders the shortcut, quick action, and Fountain syntax registries from `src/constants/shortcuts.ts`. Update the registries when changing a command and update the corresponding Wiki reference when changing a writer-facing workflow.

The Quick Guide footer, Welcome screen, and Command Palette use `openWiki` from `src/utils/openWiki.ts`. The desktop app uses the Tauri opener plugin to open GitHub in the default browser. The Vite preview opens a browser tab.

Click Preview (the Eye button above Quick Settings) or select Preview in the command palette to see the printed pages of a screenplay or prose document directly in the editor. Preview opens in a continuous, vertically scrollable Page view with a Preview Options pane on the right. Use the Grid icon to browse numbered page thumbnails. Click a thumbnail to jump to that page in Page view. Scroll freely through the surrounding pages, or use Page Up and Page Down. In Overview, choose Small, Medium or Large to resize Grid thumbnails, or Fit Width and Fit Page in Page view. Choose from twenty pastel colors to highlight scene headers, action, all dialogue or lyrics throughout your screenplay in both views. Choose More to display the additional ten colors, or use Custom color to select your own. Use Remove Highlighting to clear a color. The highlights are for Preview only and do not appear in the saved PDF. Select Export PDF in the command palette or press Ctrl+P to open Preview with that pane already visible. Changes update the displayed pages automatically. Click Export PDF at the bottom of the settings pane to save a PDF using the current settings. Close export settings to return to the Preview Options pane.

Preview opens with the line containing your cursor centered on screen when possible. Click a scene or prose heading in the Outline navigator to scroll to it. Hover the pointer over a rendered text line to highlight all printed rows belonging to the same editor line, including wrapped dialogue and Tamil/other Indic text, and double-click that line to return to the corresponding text in the editor. Clicking the Eye again returns to the editor at the text nearest the center of the PDF viewport. Scroll through the document with the mouse wheel, use Ctrl+Scroll or Ctrl+Plus/Minus to zoom, Ctrl+0 to reset zoom, Ctrl+2 to fit the width, and Left/Right, Page Up/Down, Space, Home or End to change pages. Page view displays a complete sheet using high-resolution text rendering.

User documentation lives in the project's GitHub wiki repository, `ActOne-Screenplay.wiki`. The website and Flatpak help metadata point to the same wiki. Update the wiki and the desktop or website changes together when moving or renaming a documented feature. [ActOne desktop manual](https://github.com/BeetleBot/ActOne-Screenplay/wiki)

The guide also explains that ActOne follows the operating system’s reduced-motion accessibility preference. CSS and MUI motion use the shared tokens in [Animations.md](../Animations.md).

## Live Theme integration guide

The Quick Guide includes a Live Theme tab with setup steps for Matugen, Pywal/Pywal16, Windows Accent and external JSON files. The same guide is accessible from Theme Manager when Live Theme is selected.

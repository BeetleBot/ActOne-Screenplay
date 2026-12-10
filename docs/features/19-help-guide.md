# Quick Guide and Wiki

The Quick Guide opens from the main window with **F1**. It renders the shortcut, quick action, and Fountain syntax registries from `src/constants/shortcuts.ts`. Update the registries when changing a command and update the corresponding Wiki reference when changing a writer-facing workflow.

The Quick Guide footer, Welcome screen, and Command Palette use `openWiki` from `src/utils/openWiki.ts`. The desktop app uses the Tauri opener plugin to open GitHub in the default browser. The Vite preview opens a browser tab.

User documentation lives in the project's GitHub wiki repository, `ActOne-Screenplay.wiki`. The website and Flatpak help metadata point to the same wiki. Update the wiki and the desktop or website changes together when moving or renaming a documented feature. [ActOne desktop manual](https://github.com/BeetleBot/ActOne-Screenplay/wiki)

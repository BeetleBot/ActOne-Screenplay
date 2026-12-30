# Quick Guide and Wiki

In a screenplay, open the **Command Palette** and choose **Revision Options**. Switching scripts closes the window. Open Revision Options again to work on the new screenplay. Choose **Active Pass** to pick a color, then **Track revisions**. The status bar shows **Tracking Revision** with the active pass color. Turning off tracking stops adding new marks while keeping the existing marks with their words. You can still clear existing marks while paused.

**Show Marks** controls the entire display. Use the checkboxes beside each pass to hide or reveal individual passes. The right margin shows the highest visible pass on each wrapped line. Underlines and margin symbols start on. Colored text starts off. Undo and redo restore the edited words and their marks together. Display choices preserve line wrapping and printed page breaks.

While tracking revisions, select screenplay text and choose **Mark for Removal** from the right-click menu or Command Palette. The words stay in the screenplay with a red strikethrough until you commit the cut. To keep the words, select them and choose **Clear Selected Revisions** in the Command Palette. You can clear marks while tracking is paused. ActOne prompts you to save a standalone script as a project before keeping marks.

Choose **Minify and pin** to close Revision Options and keep a small toolbar in the upper right of the editor. It shows the pass color, tracking state and change count. The arrows follow visible changes or the active pass filter. **Commit** opens a review of all passes, including hidden marks. Cancel to return to the toolbar. Use the expand icon to reopen Revision Options or the × to dismiss the toolbar.

Click **Tracking Revision** in the status bar and choose **Pause tracking** to keep writing without adding marks. Click **Revision tracking paused** and choose **Resume tracking** to continue the same pass.

### Manage revisions

Duplicate the screenplay you distributed before editing. When you send Blue, save that copy and start Pink on a duplicate. Filtering for Blue shows Blue marks on the current wording. Read your saved Blue copy to see exactly what you sent.

Press **Ctrl+K** and choose **Revision Options**. Tracking records edits even while **Show Marks** is off. Delete cuts words immediately. To suggest a cut, turn tracking on, select the words and choose **Mark for Removal** from the right-click menu or Command Palette.

Choose **Review Suggested Cuts** in Pass actions or **Review Cuts** on the pinned toolbar. **Accept Cut** deletes the words. **Keep Text** removes the suggestion. Undo reverses the decision. In Preview choose which passes to show. Omitting suggested text applies to the selected passes on marked PDFs and all passes on clean PDFs. Margin symbols in the editor and PDF are visual guides. Editing the text can shift page breaks.

Open **Revision Options** and use **Pass actions** (…). Pick a pass and start tracking. The first time, ActOne offers to keep a duplicate in the same project. Give the copy a name or turn off **Keep a duplicate**. If you open a standalone screenplay, save it as a project first.

To switch from Blue to Pink, change **Active Pass**. Use **Start Next Pass** to save the current wording before changing colors. Starting tracking or starting a new pass adds a baseline when the wording differs from the latest one. Use **Manage Baselines** in Pass actions to save a named draft, rename it, compare it or confirm its deletion. Pausing keeps the current pass and every mark. Check individual colors to show or hide passes. The up and down arrows move between visible changes and wrap at either end. Under **Display settings**, **Active pass only** limits navigation to the chosen pass.

In **Revision Options**, check the screenplay name before confirming. The line count counts a line once per pass even when it contains several marks. Edit the date beside a pass to assign its production date. Convert moves marks to another pass. Remove Marks clears the selected marks and keeps the writing.

**Commit Revisions** applies the suggested cuts, keeps additions, clears marks and pauses tracking. Keep the suggested duplicate to preserve a marked version in Scripts. Undo and redo apply to the working screenplay. Open Diff Viewer to compare two drafts, navigate edits and decide suggested cuts. In **Baselines**, choose **Save Baseline as New Script** to keep the current draft open for future work or **Revert to Baseline** to replace its words and clear the marks. Keep the suggested backup. Both actions use the chosen baseline in every reading view.

In **Scripts**, put the earlier draft under Original and your active draft under Modified. **Generate Revisions** lets you choose a pass and review overlaps before applying marks. Double-click a change in the list to jump into the project script. Use the full text tabs to choose a draft for **Save Selected Draft as New Script**.

The Quick Guide opens from the main window with **F1**. It renders the shortcut, quick action, and Fountain syntax registries from `src/constants/shortcuts.ts`. Update the registries when changing a command and update the corresponding Wiki reference when changing a writer-facing workflow.

The Quick Guide footer, Welcome screen, and Command Palette use `openWiki` from `src/utils/openWiki.ts`. The desktop app uses the Tauri opener plugin to open GitHub in the default browser. The Vite preview opens a browser tab.

Click Preview (the Eye button above Quick Settings) or select Preview in the command palette to see the printed pages of a screenplay or prose document directly in the editor. Preview opens in a continuous, vertically scrollable Page view with a Preview Options pane on the right. Use the Grid icon to browse numbered page thumbnails. Click a thumbnail to jump to that page in Page view. Scroll freely through the surrounding pages, or use Page Up and Page Down. In Overview, choose Small, Medium or Large to resize Grid thumbnails, or Fit Width and Fit Page in Page view. Choose from twenty pastel colors to highlight scene headers, action, all dialogue or lyrics throughout your screenplay in both views. Choose More to display the additional ten colors, or use Custom color to select your own. Use Remove Highlighting to clear a color. The highlights are for Preview only and do not appear in the saved PDF. Select Export PDF in the command palette or press Ctrl+P to open Preview with that pane already visible. Changes update the displayed pages automatically. Click Export PDF at the bottom of the settings pane to save a PDF using the current settings. Close export settings to return to the Preview Options pane.

Preview opens with the line containing your cursor centered on screen when possible. Click a scene or prose heading in the Outline navigator to scroll to it. Hover the pointer over a rendered text line to highlight all printed rows belonging to the same editor line, including wrapped dialogue and Tamil/other Indic text, and double-click that line to return to the corresponding text in the editor. Clicking the Eye again returns to the editor at the text nearest the center of the PDF viewport. Scroll through the document with the mouse wheel, use Ctrl+Scroll or Ctrl+Plus/Minus to zoom, Ctrl+0 to reset zoom, Ctrl+2 to fit the width, and Left/Right, Page Up/Down, Space, Home or End to change pages. Page view displays a complete sheet using high-resolution text rendering.

User documentation lives in the project's GitHub wiki repository, `ActOne-Screenplay.wiki`. The website and Flatpak help metadata point to the same wiki. Update the wiki and the desktop or website changes together when moving or renaming a documented feature. [ActOne desktop manual](https://github.com/BeetleBot/ActOne-Screenplay/wiki)

The guide also explains that ActOne follows the operating system’s reduced-motion accessibility preference. CSS and MUI motion use the shared tokens in [Animations.md](../Animations.md).

## Plugin commands

The Quick Actions tab in [QuickGuideModal](../../src/components/QuickGuideModal.tsx) covers catalog installation, update checks, local imports, permissions, extraction and screenplay tools. Keep search terms synchronized with manager labels. See [Command Palette](13-command-palette.md#plugins).

## Live Theme integration guide

The Quick Guide includes a Live Theme tab with setup steps for Matugen, Pywal/Pywal16, Windows Accent and external JSON files. The same guide is accessible from Theme Manager when Live Theme is selected.

# Managing plugins

Open **Plugin Manager** in the welcome screen’s bottom bar, or press **Ctrl+K** in the editor and search for **Plugin Manager**. You can review plugins before opening a project.

## Enable and run a plugin

1. Select its name to read the description, source and permissions. Only enable plugins you trust.
2. Check its box. Open a screenplay for a writing tool, or a project for the bundle extractor.
3. Press **Ctrl+K** and search for the command by name. Some plugins also add a right-click command or an item in the status bar.

| Bundled tool | What it does |
| --- | --- |
| ActOne Bundle Extractor | Saves the project’s contents in a new folder under a destination you pick. The folder can contain private material from the entire project. |
| Fountain Fix | Formats the active screenplay. Undo reverses the change. |
| Every Line by a Character | Opens a separate searchable window. Choose **Dialogue with scene headings** or **Full scenes**, then **Create Script**. Both exclude the Boneyard. The original script stays intact. |

Full scenes include the other speakers and all action. A scene appears once even if the character speaks repeatedly. A mention in action alone does not count.

## Install a third-party plugin

- **One file** — Choose **Import Plugin** for a standalone `.actPlugin` file.
- **Folder** — Open the arrow next to **Import Plugin** and select **Import Plugin Folder…**. Select the folder directly containing the plugin file and its supporting files.

Read the third-party notice. **Continue** opens the picker. **Cancel** leaves your plugins unchanged. ActOne installs a copy. A new plugin starts disabled. To update it, import the revised copy, review its permissions and enable it again if prompted.

## Know what you are allowing

A plugin with read access can see the active screenplay, including notes, sections and dialogue, while you write. Switching scripts changes what it can read. A tool can scroll, select, edit or create scripts only with the corresponding permissions. Editing commands can make a single change without a preview. Review multiple proposed edits before applying them. One Undo reverses the batch.

## Customize or stop a plugin

- Select a plugin and open **Settings** when available. Shortcut and visibility changes apply immediately. Choose **Save** for preferences. **Back to plugins** leaves without saving preference edits.
- Use **Pop out** or **Dock** on tools supporting both locations. Click progress in the status bar to cancel supported tasks. Hiding a control leaves the plugin enabled.
- An automatic question offers **Review** or **Dismiss**. Switching scripts cancels outstanding questions for the old script.
- Uncheck a plugin to disable it and keep its settings. **Remove** deletes a local installation and its stored data. Keep your original package if you need to reinstall it.

## Recover without opening a project

1. From the welcome screen, open **Plugin Manager** and uncheck the suspected plugin.
2. If you are unsure which one is responsible, open the arrow beside **Import Plugin** and choose **Reset Plugin Permissions…**. Confirm **Disable all plugins**. This stops plugin tasks and keeps installations, preferences and projects.
3. Restart normally. Enable one trusted plugin at a time to isolate the problem.

If ActOne cannot start normally, quit it completely and launch the executable with `--disable-plugins`. This suspends plugins for that session. Reset permissions in Plugin Manager before restarting if you want them to stay disabled.

For plugin authors, see the [development guide](../plugin-documentation/README.md).

# Authoring Local Plugins

Start with the [working scene counter](guides/building-your-first-plugin.md). See [Plugin interfaces](guides/custom-interfaces.md) for dialogs, settings, windows and right panes.

ActOne supports local `.actPlugin` packages for rapid development in an external editor.

## 1. Create a plugin file

Create a folder (e.g. `my-tool/`) with a single `.actPlugin` file containing an `/* actone ... */` JSON manifest header:

- See [DailyWordCount](../../test-plugins/daily-word-count/Main.actPlugin) or [Playground.actPlugin](../../test-plugins/ui-playground/Playground.actPlugin) for working examples.
- Reference [actone-plugin.d.ts](../../plugins/sdk/actone-plugin.d.ts) in your editor for `ActOne` API autocomplete.
- Local plugin IDs cannot shadow official bundled plugin IDs (such as `actone.bundle-extractor`).

## 2. Import and enable

1. Open **Plugin Manager** in the welcome screen’s bottom bar or from Ctrl+K in the editor.
2. For one standalone file, click **Import Plugin**. For a package with supporting files, open the arrow beside it, choose **Import Plugin Folder…** and select the directory directly containing the entry. The menu also offers **Import Plugin File…**.
3. Choose **Continue** on the third-party notice to open the picker. Review the selected plugin's permissions and check its box to enable it. ActOne installs a copy, so editing or removing the installation leaves your original files alone.

Try the [UI Playground folder](../../test-plugins/ui-playground). Select the folder itself, enable **UI Playground**, open a screenplay and run **UI Playground: Open** in the Command Palette. In Plugin Manager, use **Open Plugins Folder** to check that its `ui/` assets were copied.

A package needs exactly one root `.actPlugin` entry (lowercase `.actplugin` also works). Declare every supporting file in the manifest, for example `"assets": ["assets/notes.txt"]`. Use forward slashes and match the file names exactly. Keep unrelated files, links and other plugins outside the selected folder. Limits are 128 files, 8 MiB total, 256 KiB for the entry and 8 KiB for its opening header. Asset installation does not run HTML or grant access to the filesystem.

## 3. Edit, diagnose, and reload

- Run your command from the Command Palette.
- Click **View Logs** in Plugin Manager to inspect `console.log`, `console.warn`, and `console.error` output with file and line numbers.
- Edit the installed copy via **Open Plugins Folder** (or re-import), then click **Reload** without restarting ActOne.
- If code or assets change, the plugin's grant is suspended until you re-enable it. Invalid updates remain inactive (`Faulted`) with diagnostics and will not block ActOne startup.

## Live screenplay tools

Import [Daily Word Count](../../test-plugins/daily-word-count) to try a live tool. Use script scope and request `script.read` to access the active screenplay. Script commands run in separate workers from subscriptions. Register listeners at the top level with `ActOne.on` and call the returned subscription's `dispose()` to unsubscribe. Activation precedes scriptChange. Repeated pending event names coalesce in first-seen order. Read the latest snapshot instead of counting changes. Close is best effort and has no live data or persistent effects.

- Request `ui.statusBar` for up to four items. A clickable item uses the full command key, such as `example.scene-count:count`.
- Request `ui.decorations` to call `ActOne.ui.decorations.set(ActOne.revision(), [{from: 0, to: 3, message: "Check spelling"}])` on a valid snapshot. Offsets use UTF-16 and an exclusive end. The editor considers the first 200 ranges per plugin. Messages produce a wavy underline with a plain-text tooltip. Marks clear on edits.
- Script commands appear in the editor context menu. Optional shortcuts use Ctrl+Alt+Shift and one uppercase letter. Duplicate bindings are suppressed. Editor handlers take precedence when they prevent the default action.
- Inspect logs for event handlers exceeding 100 ms. Disable and re-enable a faulted tool to retry after correcting it.

### Event ordering and resynchronization

Each screenplay activation gets a new token, including a return to the same tab. For subscribers with `script.read`, events provide `activation`, `sequence`, `revision` and `scriptId`. Several event names can share one sequence. A plugin text edit can carry `origin: "plugin"` and `pluginId`. Other events use `origin: "editor"`. Treat `resync` as a signal to discard derived state and reread the snapshot. Treat returned screenplay arrays and objects as read-only. Snapshot data is cached across selection changes.

The editor waits for 140 ms of quiet and matching parser text. A cursor-only frame requires an acknowledged full body for that activation and revision. The host rejects out-of-order frames and queues distinct pending event names for each resident. Workers collect updates over 60 ms and sleep when idle. A switch closes the old activation, cancels script jobs and clears contributions. A project extraction runs independently.

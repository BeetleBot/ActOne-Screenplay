# Authoring Local Plugins

ActOne supports local `.actPlugin` packages for rapid development in an external editor.

## 1. Create a plugin file

Create a folder (e.g. `hello-world/`) with a single `.actPlugin` file containing an `/* actone ... */` JSON manifest header:

- See [HelloWorld.actPlugin](../../plugins/examples/hello-world/HelloWorld.actPlugin) for a working example.
- Reference [actone-plugin.d.ts](../../plugins/sdk/actone-plugin.d.ts) in your editor for `ActOne` API autocomplete.
- Local plugin IDs cannot shadow official bundled plugin IDs (such as `actone.bundle-extractor`).

## 2. Import and enable

1. Open **Plugin Manager** in ActOne.
2. Click **Import Plugin** and select your .actPlugin file. Your original working copy outside ActOne's installed storage remains untouched.
3. Check the box next to the plugin to enable it.

## 3. Edit, diagnose, and reload

- Run your command from the Command Palette.
- Click **View Logs** in Plugin Manager to inspect `console.log`, `console.warn`, and `console.error` output with file and line numbers.
- Edit the installed copy via **Open Plugins Folder** (or re-import), then click **Reload** without restarting ActOne.
- If code or assets change, the plugin's grant is suspended until you re-enable it. Invalid updates remain inactive (`Faulted`) with diagnostics and will not block ActOne startup.

## Live screenplay tools

Import [Scene Count](../../test-plugins/SceneCount.actPlugin) to try a live tool. Use script scope and request `script.read` to access the active screenplay. Script commands run in separate workers from subscriptions. Register listeners at the top level with `ActOne.on` and call the returned subscription's `dispose()` to unsubscribe. Activation precedes scriptChange. Repeated pending event names coalesce in first-seen order. Read the latest snapshot instead of counting changes. Close is best effort and has no live data or persistent effects.

- Request `ui.statusBar` for up to four items. A clickable item uses the full command key, such as `example.scene-count:count`.
- Request `ui.decorations` to call `ActOne.ui.decorations.set(ActOne.revision(), [{from: 0, to: 3, message: "Check spelling"}])` on a valid snapshot. Offsets use UTF-16 and an exclusive end. The editor considers the first 200 ranges per plugin. Messages produce a wavy underline with a plain-text tooltip. Marks clear on edits.
- Script commands appear in the editor context menu. Optional shortcuts use Ctrl+Alt+Shift and one uppercase letter. Duplicate bindings are suppressed. Editor handlers take precedence when they prevent the default action.
- Inspect logs for event handlers exceeding 100 ms. Disable and re-enable a faulted tool to retry after correcting it.

### Event ordering and resynchronization

Each screenplay activation gets a new token, including a return to the same tab. For subscribers with `script.read`, events provide `activation`, `sequence`, `revision` and `scriptId`. Several event names can share one sequence. The current origin is `editor`. Treat `resync` as a signal to discard derived state and reread the snapshot. Treat returned screenplay arrays and objects as read-only. Snapshot data is cached across selection changes.

The editor waits for 140 ms of quiet and matching parser text. A cursor-only frame requires an acknowledged full body for that activation and revision. The host rejects out-of-order frames and queues distinct pending event names for each resident. Workers collect updates over 60 ms and sleep when idle. A switch closes the old activation, cancels script jobs and clears contributions. A project extraction runs independently.

# Authoring Local Plugins

ActOne supports local `.actPlugin` packages for rapid development in an external editor.

## 1. Create a plugin file

Create a folder (e.g. `hello-world/`) with a single `.actPlugin` file containing an `/* actone ... */` JSON manifest header:

- See [HelloWorld.actPlugin](../../plugins/examples/hello-world/HelloWorld.actPlugin) for a working example.
- Reference [actone-plugin.d.ts](../../plugins/sdk/actone-plugin.d.ts) in your editor for `ActOne` API autocomplete.
- Local plugin IDs cannot shadow official bundled plugin IDs (such as `actone.bundle-extractor`).

## 2. Import and enable

1. Open **Plugin Manager** in ActOne.
2. Click **Import Plugin** and select your plugin folder. Your original working copy outside ActOne's installed storage remains untouched.
3. Check the box next to the plugin to enable it.

## 3. Edit, diagnose, and reload

- Run your command from the Command Palette.
- Click **View Logs** in Plugin Manager to inspect `console.log`, `console.warn`, and `console.error` output with file and line numbers.
- Edit the installed copy via **Open Plugins Folder** (or re-import), then click **Reload** without restarting ActOne.
- If code or assets change, the plugin's grant is suspended until you re-enable it. Invalid updates remain inactive (`Faulted`) with diagnostics and will not block ActOne startup.

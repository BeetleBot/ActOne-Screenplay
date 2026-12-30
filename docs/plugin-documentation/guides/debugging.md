# Troubleshooting a plugin

Start in **Plugin Manager**. Select the package, read its status and choose **View Logs**. Log small diagnostic values such as counts and error codes. Avoid logging screenplay content.

| Symptom | Check | Next action |
| --- | --- | --- |
| Import fails | Folder layout, header JSON, undeclared files, links, duplicate IDs | Select the directory directly containing the entry file. Compare with the [manifest rules](../manifest.md). |
| Disabled after an update | Version, source or package bytes changed | Review the new permissions and enable it again. |
| Suspended | Minimum version, API major or safe startup | Check [compatibility](../api-v1.md). Restart normally if you used safe startup. |
| Faulted | Missing command registration, runtime error or repeated timeouts | Fix the installed copy, reload, then disable and re-enable if necessary. |
| Command missing | Wrong tab, hidden command, disabled package or mismatched registration | Open a screenplay for script scope. Match the command ID exactly. Check shortcuts separately. |
| Code changes do nothing | You edited the original after installing a copy | Reimport the original, or edit the installed copy through **Open Plugins Folder** and choose **Reload**. |
| Window empty or button inert | Missing HTML asset or callback | Match filename case. Declare and register the button’s command. Connect data with [controlled HTML](custom-interfaces.md#controlled-html). |
| Edit rejected | Changed script, cursor, revision or read-only mode | Look up the [result code](../api-v1.md#handle-failures-by-result). Discard the old target before trying again. |
| Status item missing | Hidden control, missing permission or no active screenplay | Check Settings, the status menu and the [editor guide](../api-reference/editor.md). |

## Isolate a startup failure

Quit all instances. Launch the executable with `--disable-plugins`. From the welcome screen open **Plugin Manager**. Use the arrow next to **Import Plugin** and choose **Reset Plugin Permissions…**. This keeps installed packages and their data. Restart without the flag and enable one tool at a time.

If Plugin Manager cannot open, quit ActOne and move `plugin-grants.json` out of the application configuration directory. Keep the backup separate. Leave the `plugins` directory and project files untouched. The configuration directory uses the app identifier `ink.iyal.actone`. On Linux check the app’s XDG configuration directory, including the sandbox-specific configuration directory for Flatpak. On Windows check the roaming application data directory.

# Debugging

1. Select the plugin in Plugin Manager. Check its status, minimum version, requested permissions and **View Logs**. Use `console.log`, `console.warn` or `console.error` with small diagnostic values. Avoid logging screenplay text.
2. For missing commands, compare manifest IDs with registrations. Check hidden flags, disabled commands and the active script. Check shortcut collisions separately.
3. For blank content, verify exact asset names and relative paths. Browser scripts are disabled. Connect a button with `data-command` and update a `data-text` element with `ActOne.ui.send`.
4. Edit the installed copy through **Open Plugins Folder** and reload, or import the changed package again. Review permissions and enable it again after a change.
5. To isolate startup problems launch ActOne with `--disable-plugins`. Compare with [a small test package](../examples/README.md).

# Build your first plugin

Save the following as `SceneTotal.actPlugin` in a text editor.

```js
/* actone
{
  "id": "example.scene-total",
  "name": "Scene Total",
  "description": "Count scenes in the active screenplay.",
  "version": "1.0.0",
  "minActOneVersion": "0.9.0",
  "api": 1,
  "scope": "script",
  "permissions": ["script.read", "ui.dialog"],
  "commands": [{"id":"count","title":"Count scenes"}]
}
*/
ActOne.command("count", async () => {
  await ActOne.ui.alert("Scenes in this script — " + ActOne.scenes().length)
})
```

Use **Plugin Manager → Import Plugin**, choose **Continue**, select the file and enable **Scene Total**. Open a screenplay and run **Count scenes** through Ctrl+K. Switch to a second screenplay and rerun the command. The count should reflect the new script. See [Debugging](debugging.md) if the command is missing.

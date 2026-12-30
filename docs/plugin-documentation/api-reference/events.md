# Events

Register listeners at the top level of a script plugin. A command has a separate worker.

```js
const changes = ActOne.on("textChange", event => {
  ActOne.ui.send("view", { count: ActOne.scenes().length })
})
// Call changes.dispose() when the listener is no longer needed.
```

The example needs `script.read` and a surface named view. Subscribe to `scriptChange` as well when following tabs. The runtime coalesces pending events. On resync, read the latest snapshot. Event metadata can include activation, sequence, revision and script ID.

See [PluginEventName](../../../plugins/sdk/actone-plugin.d.ts) for document, theme, window, panel, notification and project events. Automatic prompts require `ui.automatic` plus the operation grant. ActOne offers Review or Dismiss before showing the prompt.

Plugin edits report `origin: "plugin"` and `pluginId` on textChange. Compare the ID with your manifest ID to ignore your own updates. Other events use `origin: "editor"`.

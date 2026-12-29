# Building plugin interfaces

[Local installation](../getting-started.md) · [Host architecture](../internal/architecture.md) · [SDK declarations](../../../plugins/sdk/actone-plugin.d.ts) · [Examples](../../../test-plugins)

Use an external text editor. Start with [UI Playground](../../../test-plugins/ui-playground). Import the folder containing the entry file through **Plugin Manager → Import Plugin Folder…**. Enable it, open a screenplay, press Ctrl+K and choose **UI Playground: Open**. Use the dashboard search to find a check. Mark Pass or Fail after checking the result. The report contains action names and manual outcomes. Reset closes the dashboard and clears its test storage. Extraction always needs a separate confirmation.

## Manifest and permissions

Use API 1, a unique ID, a version, a minimum supported version in `minActOneVersion`, and `scope: "script"` for tools following the active screenplay. List every supporting file in `assets`. Declare every command with an ID and title. Commands may include `shortcut`, `category`, `keywords`, `when` and `hidden`. Hide callbacks used only by buttons. Register each command once.

See [permissions](../permissions.md) for the grant required by each operation.

## Native controls

Await a prompt before using its result. Cancellation normally returns null, or false for a dismissed confirmation. Treat a missing answer as cancellation. A form returns an object keyed by field ID. Use the SDK's PluginField types. A manifest `settings` array shares the form schema, except for file and folder fields. Use `ActOne.ui.openSettings()`, `ActOne.settings.get(key)`, `await ActOne.settings.set(key, value)` and the `settingsChange` event. Settings are global per plugin. See [Daily Word Count](../../../test-plugins/daily-word-count).

Use `await ActOne.ui.progress({id:"scan",title:"Scan",cancellable:true})` to get a task. Check `cancelled()` between chunks, call `update(percent, message)` and end with `complete(message)` or `close()`. Cancellation is cooperative. Status actions use fully qualified command IDs. Toolbar and suggestion items use local IDs. Suggestions dispatch commands without editing the document.

## Controlled HTML

Declare both commands below and add `ui/view.html` to assets. Request ui.panel and ui.window to allow docking.

```js
ActOne.command("open", () => ActOne.ui.openPanel({
  id: "view", html: "ui/view.html", allowedLocations: ["right", "window"]
}))
ActOne.command("greet", input => {
  ActOne.ui.send(input.id, { greeting: "Hello " + input.fields.name })
})
```

```html
<label>Name <input name="name"></label>
<actone-button data-command="greet" icon="check">Greet</actone-button>
<p data-text="greeting"></p>
```

The editor loads declared HTML and styles into a sandboxed frame whose content policy blocks package scripts. Use relative stylesheet links and local images. ActOne provides the title bar, focus styles and live CSS variables including `--bg-app`, `--text-main`, `--accent-color`, `--border-color` and `--font-ui`. Use `ActOne.theme.current()` in QuickJS. Inline handlers, navigation, DOM scripting and browser libraries are unavailable.

Button clicks pass the surface ID, named input strings and optional `data-value` to a fresh command. Use `data-text` for text, `data-list` for plain list entries and `data-options` on a `<select>` to populate choices from a string array. Data is never interpreted as HTML. Store persistent state through preferences or storage. Use `ActOne.ui.surface(id, action, options)` for close, hide, show, focus and resize. The latter four control native windows. Popovers can use cursor, selection, toolbar, pane or `statusBar:itemId` anchors.

## Lifecycle

Palette → worker → permission check → ActOne UI → answer → worker. The worker waits outside the editor thread. The host bounds each request to 64 KiB and waits up to five minutes. Keep event handlers short. Use `ActOne.on("scriptChange", refresh)` and `textChange` to send fresh data. Dispose subscriptions when finished. A tab change invalidates outstanding script prompts and clears prior script fields. The next activation rebinds open tools. Use revision-bound marks and refresh after document changes. See [UI Playground](../../../test-plugins/ui-playground) and [Daily Word Count](../../../test-plugins/daily-word-count).

## Desktop checks

1. Run the Playground with two screenplays. Switch tabs with a prompt open and verify the old answer cannot apply.
2. Open the test window tool, dock and pop out repeatedly, change themes and resize the window. Check keyboard navigation and display scaling.
3. Cancel one of two tasks, try the status menu, test shortcuts, edit under a marker and disable the plugin while open.
4. Check picker cancellation on Windows and Flatpak. Record startup, memory and typing latency separately on each packaged build.

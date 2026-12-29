# Editor contributions

Use `when` to place commands in context menus. Examples include selection, character and screenplay line types. Use scriptTab for the active screenplay, outlineItem for a scene, projectFile for the active project in project scope and statusItem for status actions. An outline callback can receive a lineNumber. Conditions control placement and grant no document access.

Use `ActOne.commands.update("inspect",{enabled:false})` to disable an action. Use local IDs in toolbar and suggestion items. A statusBar item uses the fully qualified plugin ID and command separated by a colon.

```js
await ActOne.ui.toolbar({anchor:"selection", items:[{label:"Inspect",command:"inspect"}]})
```

The floating toolbar requires selected text. Omit the anchor to use the status area. Use suggestions with the same items for cursor actions. Arrow keys navigate and Escape dismisses.

With ui.decorations, call `ActOne.ui.decorations.set(ActOne.revision(),ranges)`. Use highlight, diagnostic, hover, badge or gutter ranges with from, to and appropriate message or text. Limit submissions to 200 ranges and 32 KiB. Updates expire when the document changes. Call clear() to remove them early. Use `script.write` and `ActOne.replaceScript(text)` for a validated, undoable whole-script replacement.

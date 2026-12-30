# Windows

Call `await ActOne.ui.openWindow({id:"view",html:"ui/index.html",title:"Scenes",width:600,height:440})` with ui.window and a declared HTML asset. Reopening the ID reuses the window. ActOne owns the title bar and follows theme changes.

Use `ActOne.ui.surface("view","resize",{width:500,height:400})`. Other actions are show, hide, focus and close. Saved positions are checked against monitor work areas. When a display is missing, ActOne requests a centered window.

Use [controlled HTML](../guides/custom-interfaces.md#controlled-html) for callbacks. Keep merged data within 64 KiB. A false result from send can indicate a closed or inactive surface.

## ActOne picker windows

For a searchable single choice, use `ui.window` and a declared callback command. The host supplies the theme, title bar, search and buttons. Omit the HTML asset.

```js
await ActOne.ui.openWindow({
  id: "every-line", type: "picker", title: "Every Line by a Character",
  summary: ActOne.scriptName(), label: "Character", options: ["ALICE", "BOB"],
  command: "create", submitText: "Create Script",
  width: 440, height: 326, resizable: false, maximizable: false
})
```

Read the choice from `input.value` in the callback. Revalidate against the current script. Use `ActOne.ui.send("every-line", {status: "Choose another character."})` for inline feedback or close the surface when done. Script pickers close on activation changes. Fixed windows use declared dimensions instead of previously saved sizes.

Pickers may declare `modes: ["Dialogue with scene headings", "Full scenes"]`. ActOne renders the choices as radio buttons, selects the first by default and passes the chosen label in `input.fields.mode`. Supply 1–6 distinct labels up to 80 characters each.

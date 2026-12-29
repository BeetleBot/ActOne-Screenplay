# Windows

Call `await ActOne.ui.openWindow({id:"view",html:"ui/index.html",title:"Scenes",width:600,height:440})` with ui.window and a declared HTML asset. Reopening the ID reuses the window. ActOne owns the title bar and follows theme changes.

Use `ActOne.ui.surface("view","resize",{width:500,height:400})`. Other actions are show, hide, focus and close. Saved positions are checked against monitor work areas. When a display is missing, ActOne requests a centered window.

Use [controlled HTML](../guides/custom-interfaces.md#controlled-html) for callbacks. Keep merged data within 64 KiB. A false result from send can indicate a closed or inactive surface.

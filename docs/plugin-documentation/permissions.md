# Permissions

Declare the smallest set needed in the [manifest](manifest.md). Review changes before enabling a new build. Users can hide individual controls or disable the package.

| Permission | Operations on ActOne.ui |
| --- | --- |
| ui.dialog | alert, confirm, prompt, dialog, form, select, multiSelect |
| ui.notifications | notify with a message, type, optional ID, duration and local action command |
| ui.picker | openFile, chooseFolder, saveFile and picker fields |
| ui.statusBar | statusBar.set, statusBar.remove and progress |
| ui.window, ui.panel, ui.popover | openWindow, openPanel and popover respectively |
| ui.decorations | decorations.set, decorations.clear, toolbar and suggestions |
| ui.commands | ActOne.commands.update for the owner's commands |
| ui.automatic | Additional permission for event-triggered prompts, settings, pickers and surfaces |

Use `script.read` for screenplay data. Use `script.write` with a current revision to replace the active screenplay text through one undoable, validated edit. Use `script.create` with `ActOne.createScript(name, text)` to add a new Fountain script to the active project. Pickers return a display name and kind or null. They provide no path or reusable filesystem handle. The `project.extractSavedBundle` grant enables the separate saved-bundle operation with its own destination picker.


For the saved bundle operation use the exact permission and method name `project.extractSavedBundle` and call `await ActOne.project.extractSavedBundle()` from a command. The user selects the destination in ActOne.

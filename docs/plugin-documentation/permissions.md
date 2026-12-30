# Plugin permissions

Put the exact strings below in the manifest’s `permissions` array. ActOne checks the package when it loads and checks the relevant grant again when a command runs. Choose the smallest set that covers the workflow.

## Writing and projects

| Grant | What the plugin can do |
| --- | --- |
| `script.read` | Read the active screenplay snapshot, including dialogue, notes, sections, synopses and selection. |
| `script.navigate` | Scroll a line into view. Also needs script scope and read access. |
| `script.select` | Select a line in the editor. Also needs script scope and read access. |
| `script.write` | Replace text in the active screenplay. Use read access to identify the target and current revision. |
| `script.create` | Create a new Fountain script in the active project. |
| `project.extractSavedBundle` | Ask ActOne to extract a saved project into a user-selected folder. This can include files beyond the current script. |

A single replacement can apply immediately. Multiple edits require confirmation. Subscriptions cannot initiate editor changes. [Editing rules](api-reference/screenplay.md#editing-from-a-command) · [Extraction](api-reference/project.md)

## Interface

| Grant | Operations |
| --- | --- |
| `ui.dialog` | alert, confirm, prompt, dialog, form, select, multiSelect |
| `ui.notifications` | notify |
| `ui.picker` | openFile, chooseFolder, saveFile and form picker fields. Results contain a display name and kind, with no reusable path. |
| `ui.statusBar` | statusBar.set, statusBar.remove and progress |
| `ui.window` | openWindow, including the searchable picker window |
| `ui.panel` | openPanel in the editor’s right pane |
| `ui.popover` | popover |
| `ui.decorations` | decorations.set, decorations.clear, toolbar and suggestions |
| `ui.commands` | ActOne.commands.update for this plugin’s commands |
| `ui.automatic` | Additional permission for event-triggered prompts, settings, pickers and surfaces. The normal operation grant still applies. |

A dockable tool needs both window and panel grants. Hiding a control does not revoke package access. Disable the plugin to stop it.

## Common combinations

- **Show a scene count** — `["script.read","ui.dialog"]`
- **Live word count** — `["script.read","ui.statusBar"]`
- **Preview corrections** — `["script.read","script.write"]`. The host supplies the batch confirmation.
- **Create a dialogue script from a picker** — `["script.read","script.create","ui.window"]`. Add `ui.notifications` if you call notify.

Local import asks for confirmation before opening the file or folder picker. Confirmation alone does not enable a plugin. Changes to the grant identity require fresh approval. See [recovery and reset](../features/25-plugins.md#recover-without-opening-a-project).

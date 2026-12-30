# ActOne plugins · API v1

A plugin is a JavaScript file with a short JSON header. Write it in a text editor, import it into ActOne and run it from the Command Palette. The Rust host runs JavaScript in QuickJS and provides access to specific operations through `ActOne`.

| I want to… | Start here |
| --- | --- |
| Install, disable or recover a plugin | [Plugin Manager for writers](../features/25-plugins.md) |
| Build my first command | [Copy the working scene counter](guides/building-your-first-plugin.md) |
| Change a plugin and run it again | [Package, import and reload](getting-started.md) |
| Understand exactly what a plugin can do | [Permissions](permissions.md) and [API v1 compatibility](api-v1.md) |
| Start from working code | [Six example packages](examples/README.md) |
| Fix a missing command or blank window | [Troubleshooting](guides/debugging.md) |

## Author reference

Choose **script** scope for the active screenplay. Choose **project** scope for saved bundle extraction. A script tool follows the screenplay the writer is editing. It cannot use the screenplay API to enumerate another tab’s contents.

| Task | Guide |
| --- | --- |
| Declare a package, command or shortcut | [Manifest](manifest.md) · [Editor type declarations](../../plugins/sdk/actone-plugin.d.ts) |
| Find a character, read dialogue or edit text | [Screenplay access and edits](api-reference/screenplay.md) |
| Follow tab changes, typing and saving | [Events](api-reference/events.md) |
| Remember a preference or store data | [Settings and storage](api-reference/storage.md) |
| Ask a question, show results or track progress | [Dialogs and tasks](api-reference/dialogs.md) |
| Open a searchable picker or design custom HTML | [Windows](api-reference/windows.md) · [Custom interfaces](guides/custom-interfaces.md) |
| Dock a tool next to the editor | [Right panes](api-reference/panels.md) |
| Add a status item, annotation or contextual action | [Editor contributions](api-reference/editor.md) |
| Extract the saved project | [Bundle extraction](api-reference/project.md) |

## For ActOne maintainers

[Release checks and measurements](internal/api-v1-release.md) · [Architecture](internal/architecture.md) · [Implementation plan](internal/implementation-plan.md) · [Phase 11 tracker](internal/phase-11-tasks.md)

# ActOne plugin host · contributor guide

This directory documents the host implementation and the API v1 contract for ActOne contributors. Keep author tutorials in the [ActOnePlugins wiki](https://github.com/BeetleBot/ActOnePlugins/wiki) and everyday instructions in the [ActOne Screenplay wiki](https://github.com/BeetleBot/ActOne-Screenplay/wiki/Plugins).

## Where to make a change

| Concern | Start here |
| --- | --- |
| Package validation and installation | [Manifest parser](../../src-tauri/src/plugins/package.rs) · [Host lifecycle](../../src-tauri/src/plugins/mod.rs) |
| QuickJS methods and isolation | [Bridge](../../src-tauri/src/plugins/bridge.js) · [Runtime](../../src-tauri/src/plugins/runtime.rs) · [Worker](../../src-tauri/src/plugins/helper.rs) |
| Permission checks and UI dispatch | [Rust authorization](../../src-tauri/src/plugins/interface.rs) · [React dispatcher](../../src/plugins/PluginInterface.tsx) |
| Active script and transactions | [Snapshot](../../src/plugins/screenplaySnapshot.ts) · [Validated edits](../../src/plugins/scriptEdit.ts) |
| Manager and recovery | [Feature implementation](../features/25-plugins.md) · [Manager window](../../src/plugins/PluginManagerWindow.tsx) |
| Public contract | [API v1](api-v1.md) · [Manifest](manifest.md) · [Permissions](permissions.md) · [SDK](../../plugins/sdk/actone-plugin.d.ts) |

## Change checklist

1. Check compatibility before changing a method, payload or permission. Keep the Rust authorization check and frontend validation aligned.
2. Update the SDK and [reference examples](examples/README.md). The [scene counter fixture](guides/building-your-first-plugin.md) runs directly from its Markdown code block.
3. Exercise the relevant worker and frontend tests. Include denial, cancellation, tab-switch and recovery cases where applicable.
4. Update the appropriate wiki and in-app help for user-visible changes. Record release evidence separately from API guarantees.

## API reference for maintainers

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

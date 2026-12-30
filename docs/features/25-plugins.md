# Plugin Manager integration

[Host architecture](../plugin-documentation/internal/architecture.md) · [Permissions](../plugin-documentation/permissions.md) · [Recovery tests](../../src-tauri/src/plugins/tests.rs)

## Window lifecycle

The desktop [welcome screen](../../src/components/WelcomeScreen.tsx) and editor palette share the [modal window hook](../../src/hooks/useModalWindows.ts). Both open the `plugins` webview. The welcome path must work before project initialization. Reuse the existing window and preserve the current editor session.

## State transitions

| Action | Required behavior |
| --- | --- |
| Local file or folder import | Confirm before calling `plugin_install_local`. Cancellation preserves the current selection. Treat the installation as a copy. |
| Enable | Validate compatibility and persist the grant for the package identity and digest. |
| Disable | Stop resident work and withdraw contributions. Retain the installed package and preferences. |
| Configure | Keep shortcuts and visibility changes immediate. Save declared settings through `plugin_options`. |
| Reset all grants | Require confirmation. The manager calls `plugin_reset_grants` from the `plugins` window. Persist the empty grant set before stopping jobs. Preserve packages, plugin data and projects. |
| Remove | Restrict removal to managed local installations. Delete the local copy and plugin data. |
| Safe startup | The Rust host suspends plugins for the session when launched with `--disable-plugins`. Existing grants survive unless reset. |

## Verification

Run `npm test -- src/components/WelcomeScreen.test.tsx src/plugins/PluginManagerWindow.test.tsx` and `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::`. Check that a failed grant write leaves the previous in-memory state intact. Follow the [packaged checklist](../plugin-documentation/internal/api-v1-release.md#packaged-desktop-checklist) separately.

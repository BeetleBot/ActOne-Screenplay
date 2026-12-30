# Plugin Manager integration

[Host architecture](../plugin-documentation/README.md) · [Permissions](https://github.com/BeetleBot/ActOnePlugins/wiki/Permissions) · [Recovery tests](../../src-tauri/src/plugins/tests.rs)

## Plugin content themes

`Content` in `src/plugins/Surfaces.tsx` copies allowlisted CSS variables into the iframe on MUI theme changes before paint. CssBaseline updates stylesheet rules, so observing host attributes alone misses theme switches. Keep theme synchronization separate from content rendering to preserve input and scroll state.

The frame receives the 12 variables exported by `themeTokens()` in [uiState.ts](../../src/plugins/uiState.ts), the computed color scheme and a frame-only `--on-accent` derived from `--text-on-accent`. The layout effect handles MUI changes and the observer handles root and body attribute changes. The [right pane](../../src/components/RightPane.tsx) captures pointer drags and temporarily disables iframe hit testing. Release pointer state on completion, cancellation and teardown.

## Window lifecycle

The desktop [welcome screen](../../src/components/WelcomeScreen.tsx) and editor palette share the [modal window hook](../../src/hooks/useModalWindows.ts). Both open the `plugins` webview. The welcome path must work before project initialization. Reuse the existing window and preserve the current editor session.

## Catalog distribution

[ActOnePlugins](https://github.com/BeetleBot/ActOnePlugins) holds the sources. Its workflow publishes a signed JSON envelope and SHA-256 named ZIPs in the `Dist` directory on the `dist` branch. The raw GitHub endpoint is fixed in [catalog.rs](../../src-tauri/src/plugins/catalog.rs). Keep the Ed25519 verification key synchronized with the publisher. Never put the private key in client code.

`plugin_catalog` verifies the UTF-8 payload before reading metadata, rejects older serials and caches the verified envelope under `plugins/registry.json` in the app config directory. A failed refresh may show the cached catalog with a warning. At startup, check the local `plugin_list` first. Skip GitHub unless at least one entry has a manifest. Disabled plugins count, diagnostic rows do not. Only a successful startup check sets the 24-hour timer in local storage. Opening Plugin Manager, checking manually and reinstalling fetch the same public registry independently. Compare versions locally and keep request disclosures in [the privacy policy](../../PRIVACY.md#plugin-catalog-and-updates) current. A matching previous official grant permits downloading its exact package when Plugin Manager opens with a fresh catalog. Otherwise the writer installs from Discover. Automatic updates are opt-in.

`plugin_install_catalog` resolves an ID and digest against the verified catalog, checks the ZIP hash and parses bounded entries in memory. The package fingerprint uses sorted UTF-8 filenames, a zero byte, little-endian u64 data lengths and raw data. A different digest at equal version is an update. Reinstall downloads even an identical package. Older versions are blocked. Replacements use an atomic file swap under `plugins/catalog/<id>.plugin`. The file contains a compact signed envelope, newline and ZIP bytes, allowing offline verification on restart. Changed bytes invalidate authorization. Local imports continue to use `plugins/local`.

The registry response is bounded to 2 MiB and the ZIP download to 9 MiB. The installer compares the cached proof again after downloading, before committing. A concurrent refresh that changes the proof requires a retry. [Startup checks](../../src/plugins/catalog.ts) use `plugin.lastCheck` and `plugin.autoUpdate`. A saved-catalog warning skips startup downloads and migration. The [manager](../../src/plugins/PluginManagerWindow.tsx) restores matching missing official packages after a fresh check.

## State transitions

| Action | Required behavior |
| --- | --- |
| Local file or folder import | Confirm before calling `plugin_install_local`. Cancellation preserves the current selection. Treat the installation as a copy. |
| Enable | Validate compatibility and persist the grant for the package identity and digest. |
| Disable | Stop resident work and withdraw contributions. Retain the installed package and preferences. |
| Configure | Keep shortcuts and visibility changes immediate. Save declared settings through `plugin_options`. |
| Reset all grants | Require confirmation. The manager calls `plugin_reset_grants` from the `plugins` window. Persist the empty grant set before stopping jobs. Preserve packages, plugin data and projects. |
| Remove | Remove the installation and grant. Catalog removal keeps preferences. Local removal deletes local plugin data. |
| Safe startup | The Rust host suspends plugins for the session when launched with `--disable-plugins`. Existing grants survive unless reset. |

## Verification

Run `npm test -- src/components/WelcomeScreen.test.tsx src/plugins/PluginManagerWindow.test.tsx` and `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::`. Check that a failed grant write leaves the previous in-memory state intact. See [platform verification](../plugin-documentation/README.md#platform-verification).


For cross-repository tests on Linux, run from the app root with a sibling checkout and Python 3, Node and OpenSSL installed.

```sh
ACTONE_PLUGINS="$PWD/../ActOnePlugins" cargo test --manifest-path src-tauri/Cargo.toml --locked --features catalog-integration --lib plugins::
```

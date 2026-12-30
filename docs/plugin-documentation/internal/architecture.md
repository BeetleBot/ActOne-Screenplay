# Desktop plugins

See [Plugin interfaces](../guides/custom-interfaces.md) for Phase 9 APIs and limits.

## Enable and run

The desktop palette exposes **Plugin Manager** under Settings. The `plugins` webview uses the Settings frame, shared TitleBar and live theme. Its checkbox grants the listed operation and saves the decision in the app configuration directory. **Import Plugin** opens a file picker. Its adjacent menu also opens a native folder picker for a [local package](../getting-started.md). The writer workflow is in [Command Palette](../../features/13-command-palette.md#plugins).

Start with `--disable-plugins` to suspend all plugins for a session. Remove `plugin-grants.json` while ActOne is closed to clear the grants. Each grant binds the official installation, ID, release and source digest. A downgrade suspends an incompatible package. An upgrade restores an existing matching grant. A changed digest requires enabling the package again.

## Package loading

The Plugin Manager reads the selected package’s `description` field for its Description row. Write a short sentence about the result for the writer. The `commands[].title` fields supply the names shown in the Command Palette.

Use [the extractor source](https://github.com/BeetleBot/ActOnePlugins/blob/main/Plugins/Official/BundleExtractor/BundleExtractor.actPlugin) as the executable example. The [signed catalog](../../features/25-plugins.md) supplies official and community packages. Only the public verification key ships with the app. Project files never participate in discovery. Local imports use separate storage and cannot override installed catalog IDs or use the `actone.` namespace.

Pass a single regular file or a folder inventory to the same parser. One root entry ends in `.actPlugin`. Additional files must match the declared relative assets. The parser bounds the package to 128 files and 8 MiB, the entry to 256 KiB and its opening metadata comment to 8 KiB. Validate the manifest without evaluating JavaScript. Discovery rejects both sides of an ID collision. The running Tauri package version must meet the minimum by SemVer precedence. Check API major, scope and permissions separately at discovery, enablement and activation. The packaging test executes each declared handler with a controlled native reply.

## Invocation

1. The Rust registry publishes contributions for enabled, compatible packages. Both windows refresh after the `plugins-changed` event. Palette IDs use `plugin-id:command-id`.
2. The trusted editor binds an invocation to its request ID, project ID and activation generation. Project scope accepts screenplay, prose and canvas. Jobs are keyed by request and bound to a host instance. The host admits four jobs and one per project. Switching away invalidates preparation and folder selection. Copying uses the pinned file handle. Closing the project or disabling the plugin cancels the job.
3. Each command creates a QuickJS runtime in a child process. `bridge.js` registers declared handlers and exposes the bundle operation alongside the UI request bridge. A one-slot channel carries the Rust operation and a private reply channel. The dispatcher verifies instance, phase, target, manifest and grant. The child waits for an acknowledgement while a separate blocking task handles file operations. Await each native call before starting the next. Each invocation supports up to 16 sequential extraction requests. The host validates the preparation sequence on each reply. The promise resolves without returning any paths or bytes.
4. The trusted frontend flushes pending edits, uses the normal Save As or queued save path and checks the active file again. A failed save never satisfies the write acknowledgement. Rust opens the saved file before the native folder picker, then checks for cancellation and staleness again. A cancelled dialog reply is discarded. Each publication sends progress, counts and a one-use Open Folder token to the app. The editor queues completion dialogs across projects and shows progress for the active project.
5. `src-tauri/src/actone/extract.rs` shares the reader's limits. It bounds ZIP seeks between optional ACT1 markers, validates the directory and preflights normalized destinations and file types. It supports single-volume ZIP directories up to 16 MiB. Archive and expanded totals are capped at 512 MiB, individual entries at 128 MiB and count at 4,096. Reads use a 64 KiB buffer, enforce actual sizes and finish each CRC check. Empty directories and unknown assets survive. Each job owns a staging directory under the selected parent. Publication uses Linux rename with NOREPLACE or Windows directory rename. On collision the host retries with a numbered name. Cancellation and failure discard the staging directory.

## Runtime decision and measurements

Use rquickjs 0.15 for reviewed commands provisionally. The binding and vendored QuickJS engine use MIT licenses. The sys crate compiles C with the target toolchain. Check the QuickJS and binding licenses in the packaging inventory. No Node or system JavaScript runtime is needed by writers. The heap limit is 16 MiB, the JS stack limit is 512 KiB and commands get 2 seconds per uninterrupted execution slice. Resident background events retain a 250 ms slice. The deadline resets after a host wait. A separate 3-second worker watchdog allows for IPC and error reporting. Report timeouts, heap exhaustion, stack overflow and JavaScript failures separately without exposing exception text or script content. Three runtime failures suspend commands until the user toggles the plugin.

The runtime exposes no native modules, shell, webview, network or filesystem bindings. The host launches the executable with `--actone-plugin-worker` and exchanges bounded JSON frames on private pipes. The Linux x86-64 and AArch64 child sets resource limits and seccomp before reading source. Windows creates or reuses a per-user AppContainer profile, requests an AppContainer token with no capabilities, restricts inherited handles to the two pipes and applies Job Object limits before processing packages. Serialize profile setup across workers and reuse the profile after the first success. Concurrent creation can fail with 0x8000ffff at startup. Test by restarting with multiple script plugins enabled. Pass only LOCALAPPDATA in the Windows worker environment so AppContainer startup can redirect it. An empty environment causes Windows error 203. Launch failures have no unsandboxed fallback. Windows and Flatpak require packaged verification. The host watchdog terminates unresponsive processes and pauses its deadline during native requests.

Linux x86-64 debug, 100 samples with the manual runtime test, in milliseconds:

| Operation | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Disabled discovery and list | 0.051 | 0.060 | 0.077 |
| Cold async JavaScript command | 0.712 | 0.837 | 0.938 |

Reproduce with `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::tests::runtime_baseline -- --ignored --nocapture`. The JS measurement includes context construction and disposal. Measure clean launch separately. Startup parses metadata only. Invocation allocates the runtime.

## Desktop release checks

Provisional regression budgets against a clean build on the same hardware are +50 ms launch p95, +5 MiB idle RSS with plugins disabled, +1 ms editor transaction p95 and +1/2/4 ms typing-to-paint p50/p95/p99. Track packaged binary growth against 3 MiB per architecture. Record the median and tail with the same long and multi-script fixtures. The packaged Windows WebView2, Linux WebKitGTK and Flatpak runs, including binary size and editor measurements, remain pending.

Run `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib` and `npx vitest run src/plugins src/hooks/useModalWindows.test.ts src/components/CommandPalette.test.tsx`. The round-trip test substitutes a folder selection and uses a real saved archive, JavaScript worker and dispatch. For each desktop package, enable, restart, run from a screenplay and a prose tab, cancel during copy, open the completed folder, then disable and check palette removal. Verify the source bytes and a pre-existing folder. On Flatpak use separate portal grants for the saved file and the selected parent and check sibling publication and opening through the portal.

The DailyWordCount.actPlugin sample counts once per event sequence. Its Update command logs daily history on demand.

On Windows run `cargo test --manifest-path src-tauri/Cargo.toml --locked --test windows_plugins`. Three fresh host processes each launch two waves of four concurrent AppContainer workers. The test checks Script Stats on 2,000 lines, Scene Count across edits, and the extractor request and acknowledgement.

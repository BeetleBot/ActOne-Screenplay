# Error Reporting

ActOne uses Sentry for automatic crash reports and voluntary feedback. Runtime configuration lives in `src/utils/sentry.ts`. Release builds use `actone@<version>`. See [private source maps](../developer-guide/10-build-deploy.md#private-sentry-source-maps) for build credentials and verification.

## Severity model

Every report is tagged with a severity that determines how the app recovers:

- **`pane`** — a contained component failed (Outline, editor, sidebar, activity bar, status bar). The pane shows a compact inline error bar with a Retry action; the rest of the app keeps running. No window is opened and no restart happens. The report is still queued for Sentry automatically.
- **`window`** — the current window's root renderer failed. A compact separate crash window (540×480) opens with the error code, a **Reload Window** action, and an auto-sent report.
- **`app`** — the process is unusable (root boundary, Rust panic). The crash window opens with a **Restart App** action.

Recovery is chosen from the boundary placement and severity, not from the error type alone.

## Crash window

The crash window is a small standalone `WebviewWindow("crash-report")` opened at `/?modal=crash`. The report is handed off through the `CRASH_REPORT_WINDOW_KEY` localStorage entry. Inside Tauri it opens via `WebviewWindow`; in a plain browser it falls back to `window.open`. The window only shows recovery actions that match the severity (`Reload Window` for `window`, `Restart App` for `app`), otherwise just Dismiss and Copy.

## Reporting pipeline

- React boundaries, window errors and rejected promises call `captureError`. The early handler in `index.html` can queue errors before React mounts. The main window also reads pending Rust panics at startup. ActOne owns the global handlers, so Sentry's GlobalHandlers and BrowserApiErrors integrations are disabled.
- The first occurrence per window session and error signature enters the local queue. Later occurrences update local counts. The queue retains up to 50 reports, with a limit of 10 SDK handoffs per session. A sent-code list and temporary in-flight claims reduce duplicates across windows.
- Each queued report becomes one exception with the original name and stack, or one message when only text is available. The unique ACT code, component, severity, diagnostics, session uptime, script metrics and recent log entries travel as extras. Keep document text, secrets and file paths out of log messages.
- When a WebView supplies asset coordinates without a stack, the window handler can reconstruct a frame for a bundled JavaScript file. A handled parser worker failure falls back to synchronous parsing without opening a crash window.
- The main window drains pending reports on startup. A synchronous SDK failure leaves the report queued. SDK acceptance does not guarantee network delivery. When local storage is full, reporting attempts a direct handoff. Development builds suppress reporting.
- Automatic crash reports have no persistent user ID. Treat Sentry's zero-user counts as unknown. The Report a Bug form sends feedback separately using the description and optional contact fields.

## Recovery commands

- `reload_window(label)` reloads the selected webview. An empty label targets the main window.
- `restart_app()` restarts the process when the application is unusable.

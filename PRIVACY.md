# Privacy Policy

**Last updated:** December 30, 2026

**ActOne** is a cross-platform screenplay editor. This privacy policy explains how we handle your data.

## Data Collection

**ActOne does not collect, store, transmit, or share personal data except as described below.**

- ActOne does not require an account or registration and does not track user behavior.
- ActOne uses GitHub for [plugin catalog and update checks](#plugin-catalog-and-updates).
- ActOne includes automatic crash reporting described in the [Crash Reporting](#crash-reporting) section below.

## Local Storage

ActOne stores the following data **locally on your device** using your browser/WebView's built-in `localStorage`:

- **User preferences**: theme choice, font family, zoom level, paper size, autocomplete settings, and other editor preferences.
- **Application state**: recent file list, sprint tracking data, and window coordination flags.
- **Custom themes**: any themes you create.
- **UrAI state**: provider configuration (including any API key you enter), and per-file chat session history (`actone_ai_chat::<path>`).

This data is stored **solely on your local machine** and is never transmitted except as described under [UrAI Providers](#urai-providers) and [Crash Reporting](#crash-reporting) below.

## Files

- ActOne reads and writes `.fountain`, `.actone`, and `.fdx` files exclusively on your local filesystem.
- You choose where to save and open files. ActOne does not access your files without your explicit action.
- No file content is ever uploaded or transmitted unless you enable a UrAI provider (below).

## UrAI Providers

UrAI is an optional AI assistant. ActOne does **not** host a model or provide a default AI service. You must configure a provider yourself:

- **Ollama**: runs entirely on your machine if you use a local Ollama server. Requests are proxied through the app; no data leaves your device.
- **OpenAI-compatible endpoints**: when configured with a remote base URL, the endpoint and model you choose receive the chat messages and the approved screenplay excerpts or statistics UrAI retrieves for the request. A saved scene note is included when you choose to discuss it.

UrAI sends the screenplay material needed for the request. When you explicitly ask UrAI to read the whole screenplay and grant access, it sends scene text in parts to the selected provider. Generated scene summaries and the overview are saved locally to reuse completed work. Provider configuration and API keys are stored in localStorage and are sent to the configured provider endpoint when a request is made. Do not configure a remote provider if keeping screenplay content local is a requirement.

## Plugin Catalog and Updates

If you have no plugins installed, ActOne only contacts GitHub for plugins when you open or use Plugin Manager. If you have at least one plugin installed, even if disabled, ActOne also checks the public catalog for updates at startup. After a successful startup check, ActOne waits 24 hours before checking automatically again. If a check fails, ActOne may retry the next time you open the app. Opening Plugin Manager, choosing **Check for updates**, or reinstalling a plugin also refreshes the catalog.

ActOne downloads the same [catalog](https://raw.githubusercontent.com/BeetleBot/ActOnePlugins/dist/Dist/registry.json) for everyone and compares versions on your device. These requests do not send your installed plugin list, screenplay content, file paths, or settings. GitHub receives your IP address and the requested file path. When ActOne downloads a plugin, the package path can identify which plugin and version you requested.

Automatic update downloads are off by default. You can change this in Plugin Manager. Turning downloads off still allows catalog checks. If you previously enabled a bundled official plugin, ActOne may automatically download the identical version when you open Plugin Manager. ActOne stores the catalog, downloaded plugins, and update preferences locally. Installed plugins work offline.

## Third-Party Services

The only dependencies that interact with external resources are:

- **Tauri's `opener` plugin**: used to open files with your operating system's default application (e.g., opening a PDF in your PDF viewer). This is a purely local operation.
- **GitHub** hosts the [plugin catalog and downloads](#plugin-catalog-and-updates).
- **UrAI providers** you configure (see [UrAI Providers](#urai-providers)).
- **Crash reporting & User bug reporting** (see below).

## Crash Reporting

When the application crashes, ActOne automatically sends a report to the development team's Sentry project. Reports can include an error code, app version, error type, severity, component, operating system and version, architecture, processor, CPU count, memory totals, WebView details, locale, session uptime, network state, a stack trace, script metrics (mode, scene count, line count, estimated page count), and recent operational log events preceding the failure.

- ActOne queues reports locally before sending them and does not assign a persistent user ID for crash reporting.
- **No screenplay text, dialogue, character names, or story content is ever included in crash reports.**

## User-Initiated Bug Reporting

You can voluntarily submit bug reports using **Report a Bug** from the Command Palette (<kbd>Ctrl+K</kbd>).

- Sentry receives the description you submit and any name or email address you choose to include.
- ActOne does not attach your project file. Avoid including private writing or sensitive information in your description.

## Changes to This Policy

If this policy changes, the "Last updated" date at the top will be revised.

## Contact

For questions about this privacy policy, contact our team at:

Email us : actonesupport@iyal.ink



## UrAI Rust runtime

UrAI performs provider requests in the desktop Rust service. Approved live screenplay text is available locally for lookups. The configured model receives the passages and statistics used for a request, along with eligible recent messages and compact excerpts from the conversation. Switching providers or endpoints prevents earlier protected conversation content from being sent to the new destination. Revoking screenplay access prevents earlier screenplay-dependent messages from being sent until access is granted again. Inline writing actions offer selected-text-only or nearby-context sharing and preview changes before acceptance. Whole-document translation shares the chosen elements, speaker labels, and instructions with the selected endpoint.

API keys are saved through Windows Credential Manager or Linux Secret Service when available. Legacy credentials remain recoverable until migration succeeds. Conversation files and translation checkpoints are stored locally in the application data directory and contain writing text; they do not contain API keys. Older local browser-storage conversation copies are retained for compatibility. Endpoint operators control their own retention policies.

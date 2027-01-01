# Privacy Policy

**Last updated:** January 1, 2027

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
- **UrAI state**: provider settings, credentials, chat history, screenplay summaries and translation checkpoints. See [UrAI Rust runtime](#urai-rust-runtime) for storage details.

This data is stored **solely on your local machine** and is never transmitted except as described under [UrAI Providers](#urai-providers) and [Crash Reporting](#crash-reporting) below.

## Files

- ActOne reads and writes `.fountain`, `.actone`, and `.fdx` files exclusively on your local filesystem.
- You choose where to save and open files. ActOne does not access your files without your explicit action.
- No file content is ever uploaded or transmitted unless you enable a UrAI provider (below).

## UrAI Providers

UrAI is an optional AI assistant. ActOne does **not** host a model or provide a default AI service. You must configure a provider yourself:

- **Ollama**: ActOne sends requests to your configured Ollama server. Requests stay on your device when the server and model run entirely on that device. A remote server or cloud-backed model can receive your writing.
- **OpenAI-compatible endpoints**: when configured with a remote base URL, the endpoint and model you choose receive the chat messages and the approved screenplay excerpts or statistics UrAI retrieves for the request. Eligible supporting notes can be included in Auto or Entire project.

Opening chat builds a temporary search index on this device from project documents and unsaved editor text. It can read Fountain scenes, action, dialogue, markers and outlines, Markdown research, visible Canvas text, character profiles, scene notes, notepad entries, parking lot items and tasks. Binary attachments are excluded from text search. The index is released when you leave the project or close chat. Opening a project requires no generation.

Auto starts with the conversation’s original script and supporting notes. Explicit comparisons or mentions can include separate drafts or translations. Current script limits reading to that document. Entire project makes all supported documents eligible. Current scene uses the cursor in the original script. Selection uses the selected text. General uses the question and eligible General conversation without project retrieval. Chat asks for permission to share writing and confirms remote sends. Declining prevents generation. Revoke access from the conversation menu to end current sharing.

The chosen provider can receive the question, eligible conversation excerpts and pinned ideas, selected passages, source labels, statistics and coverage information. Exact local lookups can skip generation. Optional further lookups can make up to two more requests over approved passages. Deep review can send up to eight batches and a synthesis. A context error can trigger a smaller retry before an ordinary answer appears. Pinned ideas are stored with the transcript. Compact conversation excerpts and review summaries are assembled in memory. Older saved overview files can remain in application data. Exporting a chat creates a separate file at your chosen location.

Chat model choices and context overrides persist in local preferences. Ollama model discovery can query model names, versions and running settings. Check capacity can send the configured API key to the selected API’s model list endpoint. Capacity and usage calibration stay in memory. Provider operators control their own retention.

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

API keys are saved through Windows Credential Manager or Linux Secret Service when available. Older credentials may remain in local browser storage until migration succeeds. Chat history is grouped locally by project path or temporary file identity. It includes document names and IDs, titles, drafts, messages, pinned ideas, references and usage. Save As can copy local history to the new path. A deleted conversation is removed from the current store. Legacy browser, desktop and embedded project conversations are retained during migration, so deleting or clearing one copy does not erase those originals. The browser fallback uses site storage. Desktop history uses the application data folder. Clearing both stores removes those local copies, while embedded copies can be imported again. Conversation files and translation checkpoints are stored locally in the application data directory and contain writing text; they do not contain API keys. Older local browser-storage conversation copies are retained for compatibility. Endpoint operators control their own retention policies.

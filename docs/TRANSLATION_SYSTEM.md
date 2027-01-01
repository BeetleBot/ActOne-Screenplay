# Whole-document translation

## Window and job ownership

`TranslationController` runs with the main editor. It reads live script text, resolves model credentials, validates the setup and creates a duplicate. The original remains unchanged. It also owns the translation job while its window is closed.

`src/components/translation/TranslationWindow.tsx` opens a single Tauri webview named `document-translation`. Setup, progress and the outcome share one fixed 560 × 680 window. The desktop view uses the normal application scale and theme. The child subscribes to `translation-view`, sends `translation-ready`, and returns session-bound `translation-action` messages. The parent resolves model IDs locally. Do not send API credentials in view data. The non-Tauri rendering of the surface supports component testing.

Closing the window does not cancel a job. Scripts View shows the current percentage or outcome on the target copy. Use Show Progress or Translation details to reopen it. The Stop action aborts the native request and retains the checkpoint. Pause takes effect between requests.

## Source and work items

`document.ts` maps Fountain types to setup categories and derives the selected element and scene counts. Dialogue includes dual dialogue and lyrics. Action includes centered action, shots and synopses. Both parenthetical types are selected by default for new configurations. Existing remembered choices take precedence. Scene headings and transitions are opt-in. Production metadata at the end of a line is kept outside the text sent to the model.

`translationEngine.ts` separates prefixes, indentation and suffixes and assigns work UIDs. The native job owns the association between each UID and its original line. A scene may span several requests. The model receives text with short numbers for multi-element requests. Speaker and element labels are reference information, not translation targets.

## Reading during translation

The target stays read-only during translation. For an open copy, `applyTranslationUpdate` dispatches changed lines as `rewrite.translation` and preserves selection by line and column. Typewriter mode skips automatic centering for these transactions. The editor compensates for wrapping above the visible line only while the same document and scroll position are still current. A manual scroll takes priority.

## Progress and recovery

- The Rust loop in `src-tauri/src/urai/jobs.rs` submits up to four elements within one scene, bounded by the context budget. The transform engine reduces the request size after malformed or truncated output and retries a single passage once. Jobs commit the first successful group immediately. An exhausted individual passage remains in its original language and is recorded under its UID. Inline transformations still require an atomic result.
- Each successful group or isolated failure is saved before progress is emitted. Rate limits have bounded retries. Connection failures interrupt the job instead of marking untouched elements failed.
- Both surfaces use `translationPercent` from `translationProgress.ts`. The numerator is the number of completed UIDs. A scene is complete only if all its selected UIDs succeeded. The current scene is independent of those counts. Time estimates use new successes in the current run and exclude paused time.
- On completion or interruption the frontend compares parsed line kinds with a reconstructed source. Structural changes restore the affected source lines and flag their IDs for retry. A resume loads the original checkpoint, repeats that validation, verifies the current target against checkpoint text or recorded revisions, and passes rejected IDs back to Rust. Rust checks the destination and skips completed IDs. Checkpoints are plaintext under the application data directory in `urai-jobs`.
- The window lists failed passages one at a time. Opening a passage activates the copy and navigates to its zero-based document line. The displayed line number is one-based.

## Selective retries

The window stores kept line numbers with the active job. Keep original is reversible and does not count as a translation. Retry this line overrides that choice for the selected line alone. A batch retry skips all kept lines. The controller checks the checkpoint text and provider destination before submitting work. Since native resume clears every failed ID, selective retries seed a fresh checkpoint with the same work UIDs and completed results, retaining excluded IDs in the native failed set. Only IDs outside both sets are submitted. The previous checkpoint remains on disk. Outer lyric and emphasis delimiters move into the prefix and suffix when preparing a request, including retries of older jobs.

## Verification

Run `npm test -- TranslationController TranslationSurface translationJob translationEngine` and `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib urai::`. The opt-in `local_document_translation` test uses a synthetic two-scene Tamil translation with the locally installed Ollama model named by `URAI_EVAL_MODEL`. It checks coverage, markers and script, not linguistic quality.

Scripts hides inactive job details when `statusDismissed` is set. Dismiss preserves the copy and native checkpoint. A new translation run resets the flag.

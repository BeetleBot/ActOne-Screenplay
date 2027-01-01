# UrAI writing companion

The project chat entry point is `UrAIChatPane`. It combines `ChatView`, `useAIChat` and `useProjectHistory`. The pane uses the existing right pane animation and MUI theme. The composer and transcript keep independent state. A regeneration of a completed answer forks the thread. Stop persists the last partial answer and excludes it from memory.

`uraiProject.ts` stores one versioned envelope inside the existing native session array. Paths identify saved projects and temporary file IDs identify unsaved work. A first save or Save As can carry history forward to a fresh path. Legacy per-script and rewrite-v1 keys and embedded promptChats are imported locally. Source copies survive migration. Verify commits by reading the envelope back. Concurrent edits merge by session or create conflict copies.

`uraiIndex.ts` caches parsed documents and lexical records in pane memory. Scene positions and editor line IDs are revision-dependent. Navigation checks project, document, kind, heading and a content fingerprint again before revealing a unique match. Canvas text and supporting notes use a local excerpt. Unsupported attachments supply metadata only. Markdown documents serve as supporting research. Draft relationships are not inferred from names.

## Architecture

General uses the same native project chat route with no passages or selection. The hook sends coverage when available. Rust adds citation and analysis guidance only for turns with passages or a selection. Ask writers for scene names or excerpts when necessary. Source IDs are internal.

- `src-tauri/src/urai/mod.rs`: window-scoped commands, cancellation registry, bounded read-tool loop.
- `provider.rs`: shared HTTP client, Ollama NDJSON and compatible Chat Completions SSE, incremental UTF-8, terminal-state validation, provider usage and errors.
- `types.rs`: document context contracts, explicit scope enforcement and conservative token estimates.
- `transform.rs`: local UID mapping, adaptive transform requests, validated single-line results and bounded retries.
- `jobs.rs`: scene-based batches, rate-limit waits, pause/cancel, atomic checkpoints and original-source retries.
- `credentials.rs`: Windows Credential Manager / Linux Secret Service through keyring. Credentials are never saved in translation checkpoints.
- `storage.rs`: native conversation files keyed by project identity.
- `src/lib/urai.ts`: typed Tauri bridge; no browser inference fallback.
- `useAIChat.ts`: UI conversation state, legacy history import, destination/scope fingerprints, streaming and read-tool activity.
- `UrAITransform.tsx`: selected-text transformations with animated highlights and revision-safe preview or immediate application for screenplay/prose.
- `translationEngine.ts`: Fountain analysis and native-job UI projection. Native work-item IDs remain authoritative across retries.

## Context and privacy contract

The pane authorizes a destination and inventory before calling `retrieve`. Auto permits the anchor and matching Markdown or supporting notes. Explicit comparisons and mentions can expand the authorized inventory. Current script excludes supporting collections. Current scene and Selection require a matching live editor. General supplies no project passages. Entire project ranks across documents. Conversation memory is filtered by scope, anchor, model, endpoint and eligible file identities. A selection or scene fingerprint limits replay. Remote sends require confirmation each time.

`uraiRetrieval.ts` ranks and bounds passages before IPC. Explicit scene requests use the existing scene resolver with metadata only. Exact scene displays and simple counts are local. `project.rs` receives the approved passage set and the shared context budget through `projectChat`. Ordinary questions use one generation by default. The optional JSON protocol accepts only `search_project`, `read_passage` and `get_project_overview` with two extra rounds at most. Deep review batches up to eight calls plus synthesis. Coverage may be partial. The legacy overview path remains outside project chat.

The native live turn emits cumulative, sequenced snapshots. The request closure owns the project, thread and answer. React replaces the pending snapshot at most once per frame and flushes the terminal state immediately. Browser previews support local storage and deterministic lookups. Generation requires the desktop bridge.

## Provider contract

Commands: `urai_chat`, `urai_transform`, `urai_cancel`, `urai_run_job`, `urai_pause_job`, `urai_load_job`, `urai_load_sessions`, `urai_save_sessions`, `urai_store_secret`, `urai_read_secret`.

For writing actions, Ollama discovery posts the selected model name to `/api/show` once per selection or document job. Use advertised architecture context length capped at 8192, with an 8192 fallback. Send `think: false` only when thinking is advertised. Ollama generates via `/api/chat`. OpenAI-compatible endpoints use Chat Completions. HTTP 400/422 can trigger one retry without optional sampling or thinking controls. Provider selection remains explicit. The connection test uses a synthetic sentence and the default model.

Incomplete streams return an error. Cancellation drops the in-flight future, including connection and read waits. Events target the calling window and carry a request ID.

Estimates use UTF-8 length plus an allowance for non-ASCII characters. Provider-reported input/output usage replaces estimates when available. Recent history is bounded, with local extractive memory for longer conversations.

## Transformations

Screenplay and prose editors share the plugin `lineIdsField`. Store selected spans keyed by line ID, omit protected screenplay elements, notes, links and blank lines, and supply speaker labels for dialogue. Document jobs generate separate checkpoint-scoped work UIDs because a duplicated target may have no active editor. Existing checkpoints keep their original IDs.

The Rust transform pipeline uses plain text for one element and numbered lines for up to four. UIDs never enter the prompt. Estimate input, reserve headroom and allocate more output for translation. On truncation, empty output, invalid numbering, formatting changes or invalid Tamil script, shrink the batch. Retry a single element once with a larger allowance where possible. An incomplete selection never reaches the editor. The typed result still uses the original IDs.

Inline suggestions default to a preview with Try again, Accept and Discard. Cancel drops an in-flight request. Recheck the document, UID state and editability before dispatching isolated per-line changes in one transaction. Settings → UrAI controls preview and optional Ollama overrides scoped to the chosen server. The translation window can explicitly override its default model. Dialogue style and name preservation seed whole-document preferences and apply to inline translation. Saved document preferences take precedence for that window. Legacy sampling values are ignored for transforms. A matching legacy translation prompt is treated as empty, while custom instructions and styles are retained.

Document translation preserves duplication/name, model/language choice, element/tone selection, instructions, character-name preference, and saved preferences. Dual-dialogue lines are included when dialogue is selected. Native batches are limited by scene, element count and estimated token size. Each committed batch is checkpointed before its progress event. Retry/resume reads the saved original elements, skips completed IDs and verifies the endpoint. The frontend also rejects recovery when target text differs from the last checkpoint. The active translation target is read-only while running or paused.

Checkpoints and conversations are local plaintext application data. API secrets use the native credential store; existing encrypted entries migrate when successfully read/saved. On Linux, an unlocked Secret Service is required. Flatpak explicitly permits `org.freedesktop.secrets`. Existing archives load the previous chat entry; new archives use `urai.json`.

## Verification

Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, and `cargo test --manifest-path src-tauri/Cargo.toml --locked`. Tests cover native wire decoding, HTTP request/error handling, permissions, budgets, keyed results, checkpoint recovery, preview acceptance/stale revisions, bridge cleanup and archive compatibility.

Passing mock/fixture tests does not establish linguistic quality. No live model is bundled. Test with representative local and OpenAI models, and review Tamil/mixed-language samples with a fluent reader before asserting production translation quality.

## Local indexing

Opening the pane schedules lexical indexing after a 200 ms delay. A changed document reuses cached normalized terms for matching passages and refreshes positions. The active document reuses the parser snapshot when its text matches. Index work is cancelled on project changes. Whole-draft wording uses ranked sampling. Only the explicit deep review action enables generation in batches.

### Synthetic provider check

On January 1, 2027, local Qwen 2.5 3B used a 4,096-token window, temperature zero and a 128-token response cap. The fixtures used 55-line scene blocks as page proxies. The same question asked why Maya might hide a compass and requested its scene and hiding place. Each request supplied six scenes. Both orders returned scene 4 and the clock. Times measure first provider text and completion in seconds. This isolated comparison uses a warm local server and excludes retrieval, IPC and rendering.

| Approximate pages | Evidence order | Requests | Prompt tokens | First text | Complete |
| --- | --- | --- | --- | --- | --- |
| 20 | Opening order | 1 | 585 | 0.209 | 1.416 |
| 20 | Matching scene first | 1 | 585 | 0.156 | 1.294 |
| 200 | Opening order | 1 | 585 | 0.030 | 1.138 |
| 200 | Matching scene first | 1 | 585 | 0.042 | 1.097 |

## Translation setup

The [whole-document translation window](../TRANSLATION_SYSTEM.md) keeps setup, progress and results in the same Tauri webview. Requests stay within a scene and include at most four elements. Each validated group is checkpointed independently. Resume skips successful work, including successes in partially translated scenes.

## Chat context and provider metadata

The chat footer stores an Ollama model name or configured API entry ID independently of the writing tools. **Use default model** clears the chat choice. Settings → UrAI → Chat stores an optional context preference per provider, normalized endpoint and model. Auto uses the running Ollama context or a conservative 4,096-token estimate, bounded by known model capacity. Select 4K, 8K, 16K, 32K or Custom to request a specific size. Custom accepts whole tokens from 1,024 through the smaller of the advertised maximum and 1,048,576. A different loaded size may require Ollama to reload weights on send.

The desktop command `urai_chat_capacity` reads Ollama metadata from `/api/show`, `/api/ps` and `/api/tags` when the selection changes or the window regains focus. Match the selected model and digest before accepting a running context size. For compatible APIs only **Check capacity** requests the configured endpoint’s model list with its configured credentials. Accept a reported context field only from the exact model ID. Separate desktop windows share this result in native process memory. Metadata probes send no conversation text, request no completion and never increase the runtime allocation.

`src/lib/uraiBudget.ts` reserves one quarter of the limit for replies, capped at 2,048 tokens, and at least 256 tokens for safety. The remaining input budget covers the full framed prompt. Compare the final input estimate with available reported usage and smooth bounded ratios separately for ASCII and multilingual questions. Use the more conservative margin. Per-model corrections and explicit context overflow reductions live in memory, keyed by provider, endpoint and model version when available. An explicit context error is redacted to a fixed error string so the caller can replan before a retry. Output truncation and unrelated provider failures never count as context overflow.

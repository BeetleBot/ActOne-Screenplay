# API v1 release record

ActOne 0.9.0 · 30 December 2026 · Linux development checkout

The [v1 contract](../api-v1.md) is frozen. Packaged desktop acceptance and the full release gate remain open. This report distinguishes automated worker checks from desktop acceptance.

## Compatibility matrix

| Package | Version | API | Minimum ActOne | Automated coverage |
| --- | --- | --- | --- | --- |
| Bundle Extractor | 1.0.0 | 1 | 0.9.0 | Controlled destination, cancellation and archive round trip |
| Fountain Fix | 1.0.1 | 1 | 0.9.0 | Validated script replacement |
| Every Line by a Character | 1.3.0 | 1 | 0.9.0 | Picker callback, dialogue and full scenes |
| Daily Word Count | 1.0.0 | 1 | 0.9.0 | Entry and permissions |
| Line Editing | 1.0.0 | 1 | 0.9.0 | Active snapshot and editor operations |
| UI Playground | 1.1.0 | 1 | 0.9.0 | Dashboard callbacks and controlled actions |

All six packages parse under API 1. The suite rejects a synthetic API 2 manifest for each. The tutorial test executes the JavaScript block in the [first plugin guide](../guides/building-your-first-plugin.md). Additional tests exercise clean grants, digest changes, downgrades, restart, removal, safe mode and a failed reset write.

## Local measurements

Times are milliseconds unless specified. These are isolated development measurements. Do not substitute worker startup for desktop launch or editor transaction time for paint latency.

| Workload | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Disabled discovery and inventory, 100 runs | 0.676 | 0.743 | 0.828 |
| Cold JavaScript invocation, 100 runs | 2.329 | 2.391 | 2.490 |
| Four debug workers, 50 warm rounds | 1.231 | 2.048 | 3.312 |
| 5,000 lines, baseline transaction | 0.0065 | 0.0146 | 0.0249 |
| Same transaction with plugin fields | 0.0039 | 0.0052 | 0.0103 |
| Full snapshot and serialization | 2.967 | 4.277 | 4.748 |
| Selection update and serialization | 0.0056 | 0.0150 | 0.0225 |

- No observed transaction regression against the +1 ms p95 budget in this run. The baseline always runs first, so the small negative delta does not establish a speedup.
- The four workers summed to 164,436 KiB RSS including shared pages. The synthetic 5,000-line bridge retained 2,139,281 bytes after collection at both update 1 and update 100. This sample measures retained QuickJS heap, not peak process memory.
- Extraction processed 192 MiB in 1.056 seconds, about 182 MiB/s. Cancellation during a native wait took 40.45 ms median and 40.50 ms p95 over 20 samples. This does not measure cancellation of a running disk copy.
- Four rounds of 100 repeated text events kept the pending queue at two names or fewer per worker. The resident stress test also verifies recovery from a looping handler.
- The welcome JavaScript build used 650,104 bytes across 12 files and passed the project startup check. The earlier recorded host timings used a different package inventory. Compare matched builds before attributing a difference to the API.

## Reproduce from the repository root

```sh
npm test
npm run typecheck
npm run lint
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --locked
ACTONE_PLUGIN_BENCH=1 npm test -- src/plugins/liveScript.test.ts
for name in runtime_baseline resident_resources api_v1_resources large_stream_and_full_destination
do
  cargo test --manifest-path src-tauri/Cargo.toml --locked --lib "$name" -- --ignored --nocapture
done
```

## Packaged desktop checklist

Run on a scratch project using the same hardware, fixture and build profile for baseline and candidate. Record OS, package version, webview version, sample counts and median and tail timings.

| Build | Status |
| --- | --- |
| Windows / WebView2 | Awaiting maintainer verification |
| Linux / WebKitGTK | Awaiting maintainer verification |
| Flatpak / WebKitGTK | Awaiting maintainer verification |

1. Start with a clean profile. Check the welcome-screen Plugin Manager before opening a project. Confirm Installed is empty, then install from Discover and verify the plugin starts disabled.
2. Import a standalone file and a folder. Decline one warning and accept the other. Verify permission review, restart, update with changed bytes, reapproval and local removal.
3. Use two scripts and a prose tab. Switch during a preview. Confirm no cross-tab edit, then apply a batch, undo, redo, save and reopen.
4. Open, dock and close a tool repeatedly. Check the live theme, keyboard, picker and title bar. Edit for a sustained session with several plugins. Record memory, queued events and recovery after a plugin error.
5. Cancel an extraction. Verify no partial output. Complete another extraction and compare files. Check the portal on Flatpak.
6. Start with `--disable-plugins`, reset permissions without a project, restart and verify the original project and preferences remain intact.
7. Compare cold launch p95 (+50 ms), disabled idle RSS (+5 MiB), transaction p95 (+1 ms), typing-to-paint p50/p95/p99 (+1/+2/+4 ms) and binary growth (+3 MiB per architecture) against the matched baseline. Record exceptions before publication.

## Automated check results

- Rust plugin suite — 42 passed, 4 ignored in the normal run. The tutorial runs the documented command against a two-scene snapshot and checks its dialog result.
- The full locked Rust run passed its library tests. The integration test `file_core_native::mixed_script_glyphs_survive_pdf_subsetting_with_and_without_marks` failed twice with a malformed font during PDF subsetting. This failure also appears in the earlier [implementation log](implementation-plan.md). The PDF exporter is unchanged.
- Type checking, the production frontend build and startup budget passed. Lint completed with 96 warnings and zero errors.
- An unsigned development Debian package built during implementation. It predates the final welcome button and help changes. Build a fresh package from the final checkout for desktop acceptance.
- Frontend suite — 1,748 passed and 4 skipped on the final run with `npm test -- --maxWorkers=5`. Earlier concurrent runs had timing failures.

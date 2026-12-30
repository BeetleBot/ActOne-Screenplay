# Phase 11 — API v1 release readiness

- [x] Audit startup, grants, worker isolation, examples and performance gates.
- [x] Test the frozen API surface and compatibility of bundled plugins and local fixtures.
- [x] Verify grant reset, cancellation, safe mode, restart and retained user data.
- [x] Verify the Plugin Manager button in the welcome status bar.
- [x] Measure local host, workers, editor, extraction and cancellation. Run release checks.
- [x] Publish compatibility, migration, recovery and measured results.
- [ ] Packaged Windows, Linux and Flatpak checks on matched hardware. Release gate remains open.

## Evidence

- The welcome screen opens Plugin Manager without a project. Reset requires confirmation and applies to bundled and imported packages.
- All 42 active Rust plugin tests passed, including the exact code block from the first-plugin guide. Four tests were ignored in the normal plugin run.
- Checked 139 relative documentation links. See the [release record](api-v1-release.md) for compatibility, benchmark methods and desktop checks.
- The full Rust suite still reports the previously recorded mixed-script PDF font failure. Plugin tests are green. Release approval remains pending.
- Final frontend run passed 1,748 tests with four skipped using five workers.

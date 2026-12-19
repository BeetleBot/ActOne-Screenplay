# Build & Deployment

## Build Process

```bash
# Development
npm run dev           # Vite dev server (browser)
npm run tauri dev     # Tauri desktop + Vite

# Production
npm run tauri build   # Full build
```

The `prebuild` hook runs `sync-version.js`, which stamps the `package.json` version into `tauri.conf.json` and `Cargo.toml`.

## Private Sentry source maps

The production Vite build uses the [Sentry Vite plugin](https://docs.sentry.io/platforms/javascript/sourcemaps/uploading/vite/) for `iyalink/javascript-react` when the build process has a nonempty `SENTRY_AUTH_TOKEN`. Use an organization token with CI release upload access. Keep it in a secret store. Never add a `VITE_` prefix or put the token in application code. The runtime DSN and MCP sign-in do not authorize build uploads.

- The Linux tag workflow does not pass a Sentry token. It builds without source map uploads. Enabling them in a future release requires explicitly wiring a GitHub Actions secret into the build.
- The Windows packaging script runs the normal Tauri build without a token prompt. Vite skips uploads unless the build environment already provides the token.
- Without the variable, builds skip map generation and upload. With it, hidden maps and injected debug IDs link stack frames to `actone@<package version>`. The plugin removes maps from the packaged frontend. Check the upload summary and confirm that `dist` contains no `.map` files before publishing.
- Run `npm test -- scripts/sentry-build.test.ts` to verify debug ID injection and packaging offline. For end-to-end validation, check an event from that exact build for mapped TypeScript frames in Sentry. Rebuilding older tags may produce different hashes and cannot reliably repair historical events.

The Tauri application identifier is `ink.iyal.actone`, matching the Flatpak application ID. Keep the Flatpak manifest, desktop filename, icon name, and MetaInfo ID aligned. Tauri's application data directory depends on this identifier; installations using the previous identifier may retain preferences and other app data in their previous directory. This change does not migrate that data automatically.

## Chunk Splitting (Vite config)

The production build splits vendor code:

| Chunk | Contents |
|-------|----------|
| `vendor-mui` | MUI, emotion, material-color-utilities |
| `vendor-codemirror` | All CodeMirror 6 packages |
| `vendor-react` | React, ReactDOM |
| `vendor-tauri` | Tauri API packages |
| `vendor-core` | All other node_modules |

## Linux Build

**`Release/linux/build-tarball.sh`** (170 lines):

1. Detects Linux distro (Ubuntu/Fedora/Arch)
2. Installs system dependencies (apt/dnf/pacman)
3. Installs Rust and Node.js if missing
4. Runs `npm ci` + `npm run tauri build`
5. Packages into tar.gz with:
   - Desktop entry file (`.desktop`)
   - Application icons
   - Install/uninstall scripts
6. Output: `ActOne-Linux-x64-<version>.tar.gz` in `Release/artifacts/`

**Flatpak Bundle (`flatpak/ink.iyal.actone.yml`)**:

1. Built in CI via `flatpak-builder` container (`gnome-48` platform)
2. Packages metadata, icons, MIME database, and sandboxed binary
3. Generates offline single-file bundle: `ActOne-Screenplay-x86_64-<version>.flatpak`
4. Installer script: `scripts/install-flatpak.sh` dynamically queries GitHub releases API (with redirect fallback), downloads the latest `.flatpak` bundle, and installs or updates `ink.iyal.actone` for the current user (`flatpak install --user --or-update -y`).

### Signed Flatpak repository on Cloudflare R2

Linux has two workflows sharing the same binary build and packaging steps:

- **`build-linux.yml` — Build Linux (Flatpak):** starts automatically on `v*` tag pushes. It derives the version from the tag, builds the Flatpak bundle, uploads it to the GitHub release, and signs/publishes the Flatpak repository. Its final `publish-flatpak-repository` job downloads the successful Flatpak artifact and publishes to the `actone-flatpak` R2 bucket.
- **`test-linux.yml` — Test Linux Build (Artifacts Only):** manual only. Select a branch. It builds the latest pushed commit of that branch at dispatch time, with all checkout steps pinned to the same `github.sha`, and takes the version from that commit's `package.json`. Tag refs are skipped. The workflow has read-only repository permissions and contains no release-upload, signing, or repository-publication steps. Download the Flatpak artifact from the workflow run for up to 30 days. No release, tag, or published Flatpak repository is changed.

Each workflow compiles the shared binary once. Both workflows package Flatpak. The earlier format-specific standalone workflows remain removed. Changes to shared build/packaging steps should be kept in sync between these two workflows.

Repository secrets:

| Name | Value |
|------|-------|
| `R2_ACCESS_KEY_ID` | R2 S3 access key, scoped to the publishing bucket |
| `R2_SECRET_ACCESS_KEY` | Corresponding S3 secret |
| `FLATPAK_GPG_PRIVATE_KEY` | Armored, passphrase-protected private signing key |
| `FLATPAK_GPG_PASSPHRASE` | Signing key passphrase |

`scripts/sign-flatpak-repository.sh` imports the key into a temporary GnuPG home, presets its passphrase in gpg-agent, imports and signs the release commit, signs the AppStream branches and repository summary, and exports only the public key. It preserves the bundle's `master` branch and requires the `ink.iyal.actone/x86_64` application identity. An isolated OSTree client verifies the signed commit and summary before upload. Run `python3 scripts/test-flatpak-repository.py` to check this process offline using a disposable signing key and miniature Flatpak.

The R2 custom domain is `flatpak.iyal.ink`; repository files live under `/repo/`. Public installation files generated by `write-flatpak-reference.py` are `/actone.flatpakref`, `/actone.flatpakrepo`, `/actone.gpg`, and `/actone.png`. After the first successful publication, install with:

```bash
flatpak install --user https://flatpak.iyal.ink/actone.flatpakref
flatpak update --user ink.iyal.actone
```

The workflow restores the existing repository to preserve update history. The signing script recreates OSTree's empty working directories after restoration because R2 stores files only; the integration test covers publishing again after those directories are removed. It uploads objects before summaries and uses `Cache-Control: no-cache` to prevent stale metadata. It does not delete old remote objects; monitor R2 storage and operations as releases accumulate. Do not configure an age-based deletion lifecycle for repository objects: older objects can still belong to current app versions. The publication job is serialized, and it cleans up private signing material even on failure. Preserve an encrypted backup of the signing key and passphrase; changing the key requires a migration plan for installed clients. Installing an old standalone bundle does not automatically move its origin to the new remote.

### Discover listing and screenshots

Edit `flatpak/ink.iyal.actone.metainfo.xml` for the displayed publisher (`developer/name`, currently `iyal.ink`), summary, description, links, screenshot captions, and release notes. Keep the latest `releases/release` version and date aligned with `package.json` and `CHANGELOG.md`; Discover uses this metadata for the version shown on its app page.

Screenshot PNGs are tracked in `flatpak/screenshots/v0.5.7/`. Their public URLs are under `https://flatpak.iyal.ink/screenshots/v0.5.7/`, with actual pixel dimensions declared in MetaInfo. Exactly one screenshot is marked `type="default"`. The signing script stages these assets, and `build-linux.yml` uploads them to R2 before publishing repository metadata. For replacement screenshots, prefer a new versioned path so cached images remain consistent with their captions.

Use `test-linux.yml` for checking listing-only corrections before releasing. Publishing requires the tag-triggered `build-linux.yml` release process; the manual test workflow cannot replace GitHub release packages or update the signed repository. Discover may cache listing data; refresh it with `flatpak update --user --appstream actone`, then restart Discover if needed. `python3 scripts/test-flatpak-repository.py` validates publisher/version alignment, screenshot URLs and image dimensions, and screenshot staging alongside its signing integration test.

## Windows Build

**`Release/windows/build-msix.ps1`** (180 lines):

Supports three signing modes:
1. **Self-sign** (local testing) — generates self-signed cert
2. **PFX signing** — prompts for certificate path/password
3. **Skip signing** — unsigned MSIX

Build steps:
1. Reads version from `package.json`
2. Runs `npm run tauri build -- --no-bundle`
3. Creates MSIX layout with assets, icons, `AppxManifest.xml`
4. Stamps version into manifest
5. Runs `MakeAppx.exe` to create `.msix`
6. Signs the package (self-signed or Store-ready)
7. Outputs `.msix` to `Release/artifacts/` for Microsoft Store submission

## Bundle Targets

Configured in `tauri.conf.json`:

| Platform | Formats |
|----------|---------|
| Linux | `.deb`, `.rpm` |
| Windows | `.msi`, `.nsis` (.exe installer) |

## File Associations

| Extension | Description |
|-----------|-------------|
| `.actone` | ActOne Screenplay Bundle |
| `.fountain` | Fountain Screenplay |
| `.txt` | Plain text |

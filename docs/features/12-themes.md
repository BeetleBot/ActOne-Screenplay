# Themes & Appearance

## Built-in Themes

The theme picker offers 15 entries in three categories.

- Auto: Classic Auto, Pitch Auto, Live Theme.
- Classic: Classic Light, Classic Dark, Pitch Light, Pitch Dark.
- Editorial: Parchment, Sage, Porcelain, Espresso, Midnight, Noir.
- Solarized: Solarized Light, Solarized Dark.

Classic Auto and Pitch Auto follow system light/dark appearance. Older saved theme IDs still resolve for compatibility.

## Live Theme

Look for the multicolour spectrum swatch with a sparkle symbol in the welcome screen, Quick Settings and Theme Manager to identify Live Theme. Its actual workspace colours follow the selected source.

Select Auto → Live Theme in Quick Settings, then choose the colour source above the preview on the right in Theme Manager. The in-app Integration guide contains instructions for all supported sources. Choose Entire workspace, Interface only or Accent only to control the colours that follow the provider. The latter two modes retain the prior theme’s paper and writing ink. Accent only also retains its interface. The status reports whether the provider is connected, waiting or invalid. Reload requests an immediate read and Open theme folder opens the external palette directory.

The external palette is JSON stored at `~/.config/actone/live.actheme` on Linux and `%APPDATA%/actone/live.actheme` on Windows. A starter file is created when the external file provider is activated. It uses a versioned three-seed recipe.

```json
{
  "version": 1,
  "name": "Live Theme",
  "colors": {
    "interface": "#1c1b1f",
    "paper": "#242328",
    "accent": "#d0bcff"
  }
}
```

Optional `text` and `editorText` foregrounds can be supplied. The palette compiler derives all supporting roles. The same schema is supported by Theme Manager import.

### Matugen

1. Select External file in Theme Manager.
2. Create `~/.config/matugen/templates/actone.actheme`.

```json
{
  "version": 1,
  "name": "Matugen",
  "colors": {
    "interface": "{{colors.surface_container.default.hex}}",
    "paper": "{{colors.surface.default.hex}}",
    "accent": "{{colors.primary.default.hex}}"
  }
}
```

3. Add this template entry to Matugen's `config.toml`.

```toml
[templates.actone]
input_path = "~/.config/matugen/templates/actone.actheme"
output_path = "~/.config/actone/live.actheme"
```

4. Run `matugen image ~/Pictures/wallpaper.jpg`. ActOne refreshes after each successful write.

On Windows, use Matugen's Windows configuration directory and absolute paths to the template and the expanded `%APPDATA%/actone/live.actheme` output. Use forward slashes in TOML paths or escape backslashes. See [Matugen configuration](https://github.com/InioX/matugen/wiki/Configuration).

### Pywal and Pywal16

Select Pywal / Pywal16 in Theme Manager and run `wal -i ~/Pictures/wallpaper.jpg`. ActOne reads `$XDG_CACHE_HOME/wal/colors.json`, falling back to `~/.cache/wal/colors.json`. Background maps to the interface and a subtly separated paper, while color4 maps to accent. For a custom cache location, enter an absolute palette path in Theme Manager. Foregrounds are derived by the palette compiler. No Pywal hook is necessary. See [Pywal JSON format](https://github.com/dylanaraps/pywal/blob/master/pywal/templates/colors.json).

### Windows Accent

Live Theme defaults to Windows Accent on Windows and External file (Matugen) on Linux. ActOne remembers your source selection. Open Windows Settings → Personalization → Colors and choose a manual or automatic accent. The native UISettings background and accent colours provide the palette seeds. ActOne subscribes to Windows colour changes and periodically checks the values as a fallback. The interface is subtly tinted by the accent and all open windows update.

### Hot reload

The native monitor watches the relevant directory with notify, debounces file events and handles atomic file replacement. Missing or malformed files retain the last valid palette. The most recent valid palette is persisted with native theme state and broadcast through `theme:state-changed`. Selecting another theme stops watching the source.

## Custom Themes

Theme Manager opens at 1000 × 700, resizable and not maximized, with a 34/66 library/editor and preview split.

### Palette compiler

`src/theme/paletteEngine.ts` is a pure, deterministic compiler. Three validated hexadecimal seeds (`interface`, `accent`, `paper`) generate a complete `ThemeColors` palette. UI and writing ink are calculated independently. Automatic text, button text and selection text choose a foreground with at least 4.5:1 contrast against their generated background. Muted text, borders, field surfaces and selections are derived rather than user-configurable. Manual UI/writing foreground overrides are optional and intentionally take precedence over automatic contrast. Mode follows interface luminance; the page can independently be light or dark. Compilation performs no DOM or MUI work.

### Creation and preview

Create offers named palette presets rendered by `ThemePresetTile` as explicitly sized 40px mini workspaces (interface, paper, accent and sample lines), with a selected state, three colour controls, per-field resets and optional custom UI/writing text. Supporting colours are automatic. No scene-colour, breakdown or feedback settings, generators, shuffle controls or lock groups are exposed. Preview changes remain local until Save/Update; selecting a library theme applies it immediately. The preview retains Workspace, Prose & notes and UI elements tabs, real shared controls and app icons, and sample content without loading a project editor. Active and draft MUI themes are memoized; draft variables are scoped to the preview.

### Compatibility and rendering

Existing theme IDs, adaptive families and unversioned `.actheme` files remain supported. `completeCustomColors` completes legacy palettes while preserving validated known supporting roles. Exports retain all supported roles including generated selection colours, button text and independent editor ink. Legacy missing `app`/`editorText` roles retain their editor/text fallbacks. `getEditorVars` is the single CSS-variable mapping for MUI and explicit injection. MUI uses generated button foregrounds; generated primary buttons keep a flat background so gradients do not reduce text contrast. Print styles remain separate.

### Runtime synchronization

`ThemeEngine.ts` caches startup data, shares an initialization promise, subscribes before reading native state, and uses a revision counter to prevent delayed startup reads overriding newer changes. Changes publish immediately to local subscribers before native persistence. Identical native echoes do not notify again. Tauri calls are guarded; browser-only use works with local storage and memory. The existing native `theme:state-changed` protocol is retained.

## Design System — Rounded Craft

All theme surfaces adhere to the warm Craft radius + shadow scale from `DESIGN.md` §3–4: `4px` (chips), `6px` (buttons/inputs), `8px` (papers/menus), `12px` (panels/dialogs), `6px` scrollbar thumbs, and dual-layer ambient shadows.

## Fountain Syntax Colors

The theme also controls per-element syntax highlighting colors. When `fountainColorsEnabled` is toggled off, all text appears in the base text color (for a distraction-free writing experience).


## Shared control readability

`resolveUiColors` derives panel accent, secondary ink, menu ink and input focus colours from their actual surfaces. `opaqueColor` composites supported alpha literals before contrast checks. MUI primary controls (checkboxes, radios, selected chips and navigation indicators) pair the adapted accent with its own contrast foreground. Solid primary buttons preserve the chosen accent and choose readable ink separately. Tooltip backgrounds and text are paired explicitly. `getEditorVars` uses the same resolved muted/menu roles as MUI. Footer roles are calculated separately for footer chrome. Tests cover saturated-blue, grey, yellow, white and dark surfaces, alpha imports, menu toggles and selected chip/search states.

# ActOne Screenplay — Design System

Canvas documents embed the upstream hand-drawn editor in the existing workspace, using the product name Canvas. Keep its editing controls and drawing appearance; its toolbar, zoom, history and help controls use square corners; ActOne provides project save, import/export, offline fonts, and surrounding app chrome. The background grid is enabled when a canvas loads, beneath the drawing, and the Excalidraw context menu uses ActOne's dropdown surface, square corners, compact rows, accent hover and separators while retaining its native actions and shortcuts. AI generation tools are hidden. Canvas uses its own pan/zoom and omits screenplay timeline and page statistics.

> **For agents:** this is the canonical design reference. `src/theme/muiTheme.ts` + `src/index.css` are the runtime sources of truth; this doc is their human-readable synthesis. Keep them in sync.

## 1. Principles

- **Desktop-native, distraction-free.** No web-page chrome. Every window feels like a native app (`src/components/TitleBar.tsx:15`, `src/components/WelcomeScreen.tsx:384`).
- **Dock permanent tools.** Join adjoining regions with a single pixel boundary. Reserve elevation for temporary surfaces and keep the writing surface continuous.
- **Theme is a token swap.** Light/dark is not a separate stylesheet — it's a CSS-var / MUI palette swap (`src/theme/muiTheme.ts:77` `deriveAllColors`, `src/index.css:36` vars).
- **One radius/shadow/motion language.** All buttons, cards, dialogs, menus share the same tokens. Never invent a new radius.

## 2. Tokens

### Typography
- **UI:** `Inter` via `--font-ui` (`src/index.css:6`). All MUI, menus, sidebars, dialogs force `font-family: var(--font-ui)` (`src/index.css:116`).
- **Editor:** `Courier Prime` + `Courier Prime Sans` + Indic fallback stack `--font-editor-indic` (`src/index.css:7`, `src/fonts.css`). Map: `--font-editor: "Courier Prime", var(--font-editor-indic)` and `--font-editor-sans`.
- UI labels and menus use 12–13px. Panel and window titles use 13px at weight 600. Metadata and shortcuts use 11–12px. Keep case natural. Fountain capitalization is part of document formatting.

### Corners
Interface surfaces, buttons, inputs, tabs, menus, badges, and selection controls use square corners. Checkboxes and menu options use thin square outlines with a smaller inset square for selected items and a dash for mixed values. Toolbar buttons and segmented controls use a pressed fill. X-Ray charts and exported bars use straight ends. Activity bar hover surfaces and page-size buttons are square. Keep existing spacing and surface colors. Loading indicators retain their circular motion. Sliders use square thumbs and focus highlights, square-ended rails, and rectangular value labels.

### Shadows
`src/index.css:23`
- `xs 0 1px 2px rgba(0,0,0,0.04)` → `floating 0 20px 48px -8px rgba(0,0,0,0.14), 0 0 0 1px rgba(0,0,0,0.06)`
- Keep the rail, tabs, pane headers, Welcome and footer flat. Use the small shadow for menus and medium shadow for dialogs.

### Motion
- Dialogs enter in 120ms and exit in 80ms. Menus open in 80ms and close in 60ms. See [Animations.md](Animations.md).
- Use fills for hover, press and selection. Keep focus outlines visible and respect reduced motion. Sidebar switches and new chat messages appear in place.


- Document preparation uses an inline SVG ActOne logo (`public/window-loading.css`): a 48px logo with a 1.8s breathing cycle, centered in an overlay attached to the editor container, outside document scrolling. Reduced-motion preferences disable breathing. Project navigation remains available.

### Layout
- Main and tool window title bars share the 38px metric. Main caption controls are 40px wide and fill the title height.
- Page width `816px` / editor paper `8.5in` (`src/index.css:11`).

## Desktop component contracts

Use the named exports in [components/ui](../src/components/ui). Put a common dimension in [desktopMetrics.ts](../src/theme/desktopMetrics.ts), a semantic surface in [desktopSurfaces.ts](../src/theme/desktopSurfaces.ts) and recurring interactions in [desktopControls.ts](../src/theme/desktopControls.ts). The MUI factory applies defaults to library slots. Keep screen-specific data and behavior with the feature. A local override should express a real layout constraint, such as room for a close button.

### Geometry at 100% scale

| Region | Logical pixels | Alignment |
| --- | ---: | --- |
| Title and document tabs | 38 | Baseline of the logo button, tabs and window controls |
| Activity rail | 48 wide | Full-width square-edged hit areas, centered icons, no vertical gaps |
| Activity buttons, including Export PDF and Preview | 38 high | Draw dividers inside the box. Use bottom edges in the upper group and top edges in the lower group |
| Quick Settings and status bar | 26 high | One continuous top rule 26px from the bottom |
| Timeline without section lines | 38 high | Top rule aligns with Preview at 64px from the bottom |
| Timeline with section lines | 76 high | Top rule aligns with Export PDF at 102px from the bottom |
| Panel headers and toolbars | 36 minimum | 12px inline padding, center controls vertically |
| List rows and menu items | 28 minimum | Grow for wrapped labels and meaningful metadata |
| Tool buttons | 28 | Center 16px icons. The rail normally uses 20px icons |
| Left and right splitters | 1 visible, 7 target | Defaults 260 and 360. Keep drag handles continuous |

Treat the borders as part of each box. Align sibling surfaces using one shared measurement rather than positioning icons with offsets. Center the timeline tracks within their allocated height and preserve their horizontal time axis. Only render tracks backed by document data. Hide the timeline during preview, export, Zen mode, prose and Canvas editing.

### Spacing and hierarchy

Use a 4px rhythm. Leave 4px between related toolbar controls, 8px between icons and labels, 12px along pane edges, 16px around dialog content and 20px around the Settings detail pane. Use a 1px separator and 12–16px of space at a change of subject. Avoid nested outlines around a panel, every section and every row. A 1px input outline denotes an editable value. A full-width divider denotes a region. Space within one group is smaller than space between groups.

| Family | Use | Behavior |
| --- | --- | --- |
| WindowFrame, Panel | Tool-window root and docked containers | Flex column, minimum content size zero. Pin header and footer while the body scrolls |
| PanelHeader, PanelFooter | Section identity, contextual actions and confirmations | Left title, trailing actions, one shared rule. Allow room for the right-pane close action |
| Toolbar, ToolbarButton, ToolbarSeparator | Frequently used commands | Name icon buttons, keep glyphs centered and separate groups sparingly |
| ActivityButton, DocumentTab, StatusBarItem | Application navigation and document state | Use semantic selection and disabled states. Truncate long names with a full title. Use tabular numerals for changing values |
| ListRow, TreeRow | Flat tools and hierarchy | Keep row actions reachable by focus. Indent children, retain keyboard selection and show horizontal drop placement. No colored vertical accent strips |
| Splitter | Resizable panes | Drag, Left/Right by 10px, Home/End for limits, Enter or double-click to reset. Invert width direction on the right |
| SearchField, DesktopSelect | Filter input and bounded choices | Persistent label or accessible name. Support keyboard operation, long values and disabled states |
| FilterMenu | Outline and marker filtering | Label each group, align swatches, counts and square indicators. A second click clears that choice. Allow combinations across groups |
| SettingsSection, SettingsRow | Preferences and property panes | One heading per group, left label and right value. Keep dependent options next to their parent |
| EmptyState, DialogFooter | Missing content and dialog actions | Concise text, clear recovery, compact wrapping actions. Do not hide actions under scrolling content |

### Color roles and contrast

Derive chrome inside getEditorVars at the scope where the active palette is known. Root defaults can predate the theme installed on body. Do not compute chrome from unthemed root defaults. Resolve imported alpha colors before passing them to hex-only contrast helpers. Check foreground/background pairs when the editor and interface have opposite brightness.

| CSS roles | Purpose |
| --- | --- |
| --surface-titlebar, --surface-activitybar, --surface-panel-header | Sidebar-based tints of 5.5%, 7.5% and 3%. Fall back to the sidebar when a tint reduces label contrast below 4.5 |
| --separator-strong, --separator-subtle | Structural edges and group boundaries, 20% and 12% contrast ink blends |
| --bg-sidebar, --text-main, --text-muted | Persistent tools, normal labels and secondary information |
| --bg-dropdown, --dropdown-text, --menu-border | Resolved opaque popup surface, readable foreground and single perimeter |
| --menu-hover, --menu-selected | Transient hover and persistent selection. Retain checkmarks and swatches |
| --bg-editor-wrapper, --editor-text | Writing surface and document ink only |
| --status-ink, --status-accent, --status-success, --status-error | Footer state and readable feedback independent of writing colors |

Use shape and text alongside color for selection, errors, progress and revision status. Reserve saturated fills for the primary action, meaningful scene metadata and intentional theme previews. Use the existing bundled UI and editor fonts. Keep focus visible even when shadows are removed.

### Dropdowns, menus and palettes

Use DesktopSelect for a fixed choice. It accepts MUI Select props and an optional external caption. Associate existing labels via labelId or provide an accessible name. A 16px chevron is centered vertically, inset 8px from the right, with 32px reserved for the affordance. Avoid an OS select inside a styled field. Use Autocomplete for a searchable collection. Plugin-authored HTML inside isolated frames retains its own native controls.

Use Menu for actions and Popover for rich content such as color swatches, statistics and theme pickers. Apply popup styles through styleOverrides so local width and anchor slot props cannot drop the border or shadow. Menus have 3px vertical padding, 28px minimum rows, 12px horizontal inset and compact group headings. Keep disabled actions in place. Use dividers at functional boundaries. Submenus have a trailing chevron. Preserve Escape, arrow navigation, focus return and viewport clipping. CodeMirror completion, Canvas menus and custom context menus share popup colors while keeping their own event handling.

Ctrl+K opens the Command Palette. No application menu bar is required. Default to keyboard selection. Hide the cursor while typing or navigating. Mouse entry due to scrolling, reflow or filtering must leave selection alone. Resume pointer tracking on mouse movement. Keep ordinary clicks functional.

### Preferences and tool windows

Settings starts at 740 × 640 logical pixels before monitor fitting. Keep category search and selection visible while the detail pane scrolls. At 510px and below move navigation above the controls. Search matches category names and keywords. Enter chooses the first match. Escape clears the query. Keep Close at the bottom.

| Category | Order and conditional controls |
| --- | --- |
| General | Application scale, paper size, saving, optional interval, support and reset |
| Editor | Screenplay font, editor zoom, typing behavior and display. Align switches on the trailing edge |
| Spellcheck | Enable, active language, download, installed languages, personal dictionary. Separate bundled entries from removable dictionaries |
| Snapshots | Enable, location, folder actions, timed capture, save trigger and retention. Keep long paths inside the field |
| UrAI | Provider and data destination, chat context, writing models, translation options and custom instructions. Keep provider errors and model details readable |

PDF Preview and Export PDF share the inspector header and section rules. The right edge reaches the frame and the scrolling body owns its scrollbar. Export actions stay below the body. In Theme Manager separate library and preview with a single rule and stack them on narrow windows. Revision, translation, report, plugin and recovery windows keep their task-specific content and share frame, input and command conventions. Preserve chart geometry, screenplay pagination and third-party drawing controls.

### Keyboard and verification

F6 and Shift+F6 cycle available panes. Skip inert panes and leave modal focus alone. Ctrl+Tab cycles open projects. F2 renames a focused Project entry. Do not steal typing or editor cursor keys. Pane widths and last supported sidebar tool persist. Respect document-type restrictions and restore usable defaults for missing preferences.

Before merging a visual change, run typecheck, lint, Vitest and the production build. Review light, dark and custom palettes at 100% and 150% on Windows WebView2 and Linux WebKitGTK. Include narrow windows, long paths, disabled controls, keyboard-only operation, high contrast, reduced motion, drag cancellation and focus return. Compare the footer seams in both timeline modes. Confirm no change to transparent paper or exported pagination.

## 3. Color & Theme System

### Engine
`src/theme/muiTheme.ts:77` `deriveAllColors({editor, text, accent, sidebar, button}, isDark, overrides)` produces:
`editor/text/accent/sidebar/button/selectionText/selectionBg/dropdown/dropdownText/border/textSecondary`. Optional `app` separates UI background from `editor`; optional `editorText` separates writing foreground from UI `text`. Legacy themes fall back to the shared colours. Theme Manager uses three palette seeds (Interface, Accent, Writing paper), optional manual text overrides and a large interactive preview in a resizable 1000 × 700 window with a 34/66 split. The pure palette compiler derives supporting roles and independently readable UI/writing foregrounds; legacy palettes remain supported.

Default borders: dark `rgba(255,255,255,0.10)` / light `rgba(0,0,0,0.10)`; `textSecondary` dark `rgba(255,255,255,0.54)`.

### Site mapping (CSS vars in `src/index.css:36`)
`--bg-app/--bg-sidebar/--bg-editor-wrapper/--border-color/--text-main/--text-muted/--accent-color/--accent-rgb/--titlebar-bg`.

### Palettes (`src/theme/muiTheme.ts:101`)
| ID | Name | `editor` | `text` | `accent` | `sidebar` |
|---|---|---|---|---|---|
| `light` | Classic Light | `#EEEEEE` | `#101010` | `#555555` | `#EEEEEE` |
| `dark` | **Classic Dark** (site default) | `#101010` | `#CCCCCC` | `#555555` | `#101010` |
| Editorial and Solarized | See the theme registry in `muiTheme.ts` | | | | |

Auto is the first theme section and contains Classic Auto, Pitch Auto and Live Theme. Classic contains Classic Light/Dark and Pitch Light/Dark. Editorial and Solarized use the shared palette compiler.
Theme pickers and the Theme Manager share minimal colour compositions with a sidebar band, writing-paper surface and square accent for fixed and custom palettes, paired light/dark samples for system-controlled palettes, and a soft full-spectrum swatch with a sparkle icon for Live Theme. Compact pickers use 36 × 32px tiles with an accent outline for the selected theme. Hover and selection feedback use shared motion tokens.

> **Current site:** `iyal-ink/actone` is **Classic Dark only** — no toggle. Keep tokens ready for future multi-theme.

## 4. Layout Patterns

### Welcome screen

- Welcome uses a 38px title bar with the logo and product name at the left. Keep its drag area separate from window actions.
- The left column groups project actions, learning resources, Wiki, Discord, Support Us, desktop plugins, Theme and Settings. Place version and publisher at its foot. Scroll this column independently on short screens.
- Recent projects fill the remaining window. Use a searchable thumbnail grid with 190px rows and a 10px gap. Preserve image fallbacks, latest-project label, metadata and removal affordances. Arrow keys navigate the grid. Right-click opens project actions.

### About ActOne

- The compact desktop window borrows the Welcome screen’s solid logo badge and app name styling. The header displays the installed version and release channel.
- A scrollable dependency table and a narrow product-information panel use the active theme’s surfaces, text, and borders. The table gives each major library a readable name, a link, its role in ActOne, and a right-aligned version.

### MainLayout (`src/components/layout/MainLayout.tsx:36`)
- MainLayout places a full-height rail next to the tab bar, flexible work area and footer. Reserve the editor inset only during ordinary editing. Preview and Export PDF extend their tool panes to the edge.
- HeaderBar uses integrated DocumentTab controls, a new-project action, drag region and window controls. Active tabs use the panel fill. Keep the unsaved dot and middle-click close.
- The editor wrapper uses the writing colour. Keep .editor-paper transparent, borderless and shadowless. Preserve current zoom, margins, line wrapping and pagination.

### Empty project

LandingPad centers the logo, ActOne Screenplay heading and project prompt above four left-aligned rows for screenplay, prose, canvas and import. Keep the column at most 448px wide with subtle dividers and trailing format labels (.fountain, .md, .excalidraw). Hide labels at 340px and below to preserve the descriptions. Center the structure template action beneath the rows. Keep the container scrollable at high zoom. Both ends of the status bar have a 12px inset, including the empty state.

### Docked panes
- Splitter owns the full-height one-pixel seam and expands the pointer target by 3px on both sides. Never add a second border on a neighboring panel.
- Pane widths transition over 120ms on opening and 80ms on closing. Disable transitions during direct manipulation and when reduced motion is requested.
- Keep content at its measured width while the shell clips it during transitions. Make hidden controls inert. Release preview portals immediately.
- Main tools normally displace the opposite panel. Preview options can coexist with a reopened sidebar. At 720px and below the workspace stacks panels and hides horizontal resize controls.
- **Persistence:** Pane dimensions (`sidebarWidth` 180–800px, `rightPaneWidth` 240–700px) are persisted in `localStorage`.
- **Preview:** The Eye button opens vertically scrollable PDF pages in the editor area alongside the resizable, non-dismissible Preview Options pane. The Overview section uses a segmented size selector (Small, Medium, Large in Grid view; Fit Width, Fit Page in Page view) and compact square pastel color swatches for Scene Headers, Action, All Dialogue and Lyrics. Selecting one of twenty pastel swatches highlights rendered rows of the chosen screenplay element type in Page and Grid views. The picker initially displays ten swatches; More expands the remaining ten, and a native color picker allows a custom highlight color. Remove Highlighting clears that element’s color. Multiplicative color overlays preserve the visibility of printed text. The Overview card has icon buttons for Page and Grid views. Preview Options and Export PDF use shared `PdfPaneSections` for the scroll area, card borders and radii, uppercase section headings, accordion headers, checkbox rows, and form field styling. Grid displays numbered page thumbnails that scroll directly to the selected sheet in continuous Page view. The Ctrl+P and Export PDF command enter Preview with that pane already open. Entering Preview or Export PDF closes the left sidebar in the same state update. The writer can reopen it during Preview, where it can coexist with the right pane. Opening the separate script export window also closes the left sidebar. Navigable PDF text rows receive a restrained gray hover tint and a pointer cursor. Rows wrapped from the same source line highlight together with a single composited gray layer, using the shaped PDF row geometry; double-clicking returns to the corresponding source line.

### TitleBar (`src/components/TitleBar.tsx:103`)
Use the shared TitleBar for secondary windows. Keep controls flush with the outer edge and the title aligned to the content inset. Use the themed frame and a bottom divider.

### UrAI Chat

- Use the Find and Replace pane's 36px header and semibold title. Keep the History, New chat, and close controls on the same row.
- Style the assistant name as a compact rectangular tag. Use the shared hover surface for assistant bubbles and the shared selection fill for writer messages.
- Use an 8px composer with 28px controls and a compact model label. Keep the full model name available on the picker and open the model list above its trigger.

### Rename Character

- Uses the Find and Replace pane's 36px header, semibold title, square input fields with inline placeholders, action button, match-count chip, and square result rows. Results show the existing highlighted name followed by a theme-aware replacement preview, with a small vertical gap between the original and replacement and a compact checkbox on each match. The occurrence list is virtualized and scrolls independently of the controls. Mouse-wheel scrolling stays within the open character picker or occurrence list under the pointer.

## 5. Component Language (MUI overrides `src/theme/muiTheme.ts:509`)

### Scene Navigator

- Continuous, borderless scene rows use 6px vertical padding and 2px outer margins above and below. Avoid coloured header banners, attached sub-cards, vertical accent bars and divider lines above sections.
- Scene colours are confined to number badges. Headings use semibold UI text; synopses use regular secondary text. Storylines appear as compact rectangular tags with square corners, subtle theme border/fill and text at 11px or above.
- Sections and nested subsections use indentation and disclosure controls. Closing a parent hides its complete subtree and retains each child's disclosure state.
- Search and filter controls use square input and button corners. Selection uses the theme's full-row selection surface.
- Drag grips work on scenes and section groups. Horizontal insertion lines indicate before/after placement; a highlighted section indicates nesting. A temporary root drop target moves items outside all sections. No scene-number strip appears beneath this panel; the timeline shares the status-bar footer outside the editor container.
- Keep virtual row measurement caching and cursor-follow suppression during structure moves. Animate colour only; do not animate row heights or offsets.

### Timeline precision

- Scene, section and sequence segments use absolute start/end positions on the same source-line axis as markers and the playhead. Do not use flex shrink, physical borders or external segment margins to allocate space: these distort long timelines. Paint scene gutters, borders and tactile highlights inside a pseudo-element instead. The timeline uses subtle inset highlights and pressed feedback matching the status bar while preserving scene fills and text contrast.
- A click targets the segment's exact source heading. A drag maps the pointer against the full zoomed track rectangle. Playhead movement is immediate, without position easing. Navigator selection must not override the current editor scene.
- Map navigation and cursor positions between the parsed snapshot and the live editor document while parsing is pending.

- **Buttons:** `borderRadius 0`, `contained` solid chosen accent with automatically contrasting text, `outlined` `1px solid border`, `hover color-mix(accent 8%, transparent)`. Disable ripple (`MuiButtonBase:518`).
- **Dialogs** use a 1px theme border and the shared floating shadow. Use DialogTitle, DialogContent and DialogActions in that order. Confirmation, prompt and plugin forms use DialogContent with dividers, a contrasting body surface and a wrapping action row. Long filenames, plugin labels and report values wrap within the available width. Keep vertical scrolling in the body and avoid fixed minimum paper widths or reserved scrollbar gutters. See [MUI theme](../src/theme/muiTheme.ts).
- Menus and popup geometry follow the shared desktop controls below. Place permanent panes directly against the frame.
- **Form labels** — Never use floating, shrinking or notched labels on dropdowns, text inputs or other fields. Place persistent labels beside their controls at the normal UI text size, aligned in a common column. Associate each label using `htmlFor` or `labelId`. Optional placeholder hints need an accessible name. Do not use MUI’s outlined floating `InputLabel` or a floating `TextField` label.
- **Document translation** — Use one fixed 560 × 680 logical-pixel window for setup, progress and results. Keep the title bar and action row fixed. Fit the options without page scrolling and page through failed passages individually.
- **Inputs:** `bg dropdown` `1px solid border`, focus `1px inset accent`.
- **Tooltips:** App-rendered tooltip surfaces have square corners and use the theme tooltip colours. Native tooltips follow the host system appearance.

## 6. Editor Specifics

- Paper: `max 8.5in`, padding `60px 1.0in 60px 1.5in` (`src/index.css:211`), transparent, courier 14px 1.2 450.
- Fountain indents (`src/index.css:365`): heading uppercase bold, character `2.2in`, parenthetical `1.6in`, dialogue `1.0in`, transitions right/upper.
- Selection `rgba(accent-rgb,0.30)`, cursor `2.5px solid text-main` (`src/index.css:282`).

## 7. Usage Rules for Agents

- Use `derived ThemeConfig` — never hard-code a hex. For website, map to CSS vars, not raw hex.
- Keep radii/shadows from Section 2. No left accent bars (`AGENTS.md:8` forbids left bars on Outline items).
- Use shared transition timings, documented preview exceptions and the component contracts below.
- Icons are centralized (`src/components/Icons.tsx`). Fonts via `fonts.css`.
- Guard Tauri calls, normalize `\r\n`, use `e.key` — see `AGENTS.md`.

## 8. References

- Runtime: `src/theme/muiTheme.ts` (theme factory, MUI theme creation), `src/index.css` (tokens + editor styles), `src/components/WelcomeScreen.tsx`, `src/components/TitleBar.tsx`, `src/components/layout/MainLayout.tsx`, `src/components/layout/Workspace.tsx`, `src/fonts.css`, `src/prose-editor.css`.


### Window loading

All window startup and screen-loading states use `WindowLoading`, a centered transparent ActOne mark with no visible loading text. `public/window-loading.css` supplies the shared breathing animation (96px mark, 0.96–1.04 scale, 0.55–1 opacity) and theme colors. The same markup appears in `index.html` before React starts, in Suspense fallbacks, and in document handoffs such as Export and X-Ray. Reduced-motion preferences disable the pulse. Embedded loading regions use the same mark without covering their window chrome.

### Yellow scene and marker colors

Named yellow uses `#DBD600` in light themes and the existing luminous yellow in dark themes. It follows the same rendering rules as other scene colors: 35% navigator badge fills and solid timeline pill fills. Timeline numbers use automatically contrasting ink for each pill colour. Editor markers use colored text without a background highlight. There are no yellow-only text or selection overrides.

Switches use a slim 36 × 22px track, 16px thumb and 3px inset for both normal and small sizes; checked translation is 14px. Off tracks use a subtle muted fill and border; on tracks use the interface accent with a contrasting thumb. Keyboard focus uses a clear outline and disabled switches reduce opacity.

The timeline is interface chrome: its root explicitly uses `--bg-timeline` and `--timeline-ink`, independent of its writing-surface parent. The timeline is rendered in MainLayout’s footer above StatusBar, outside the editor container. Its surface derives from the sidebar independently of the status-bar tint, with independently contrasting lines and labels. Scene pills use opaque scene/accent fills with automatically contrasting numbers; filtered items use an opaque neutral fill. Paper colour changes must not recolour the timeline.

Status-bar controls use subtle square backgrounds, with a stronger tint on hover, keyboard focus and press. Status-bar labels and icons use `--status-ink`; accents and saved/error indicators use surface-adjusted status tokens with at least 4.5:1 contrast against footer chrome. Do not dim language controls using opacity or use raw accent/success colours for footer text. Menus and popovers retain their own surface palettes.

Shared interactive colours are surface-aware: MUI primary controls use a readable adaptation of the chosen accent against the panel surface; paired primary foregrounds are computed independently. The chosen accent is preserved for solid contained-button fills and editor syntax. Secondary UI labels and CSS muted tokens receive contrast correction, including legacy alpha colours composited against the actual surface. Menus/inputs resolve their own foreground and focus colour, and tooltips use an explicit foreground/background pair. Filter menus use square selection indicators, counts and optional swatches. Do not apply extra opacity to secondary labels or useful drag/add affordances.

Document tabs are flat: active and inactive tabs use no box shadow. Active tabs retain their square shape and theme surface highlight.

Switch root descendant rules explicitly fix thumb and switch-base dimensions for both sizes so MUI small-size defaults cannot enlarge the thumb beyond the track. The 22px switch base moves 14px inside a 36px root, leaving a consistent 3px thumb inset.

Timeline pills and playhead use neutral gray independently of the interface accent: dark gray (#595959) in light themes and light gray (#b8b8b8) in dark themes, with contrasting numbers. Assigned scene colors override the neutral fill when enabled. Filtered nonmatches remain subdued.

### X-Ray resizing

Dashboard panels measure their content width with ResizeObserver and pass that width to chart geometry, keeping SVG labels and row heights stable as plots resize. Paired panels stack below the medium breakpoint; summary tiles use two columns on small windows. Dashboard scroll children do not flex-shrink, so short windows scroll rather than compress the charts. PDF atlas rendering retains its explicit chart dimensions.

### Prose images and tables

Prose tables use a shaded semibold header, neutral one-pixel cell borders, square corners, wrapping content and a theme-accent focus outline. Wide grids scroll inside their block. Cell sources appear on focus; inactive cells display safe inline emphasis and links. Image blocks preserve proportions within the writing width, with compact description, replace and remove controls. The import dialog previews the picture and offers original quality or an explicitly selected optimized copy with size comparison.


### Screenplay structure in the editor

Acts (`#`) and sequences (`##`) are the two screenplay structure levels. With Structure Lines enabled they outdent 72px and 64px respectively, scaled by editor zoom. Scene text retains its standard margin. Act and sequence rails are 3.5px thick; scene rails are 3px thick. Hover uses a pointer cursor and widens only the hovered rail by 50% around its centre, without changing its length or document layout. Clicking a rail focuses the editor, places the cursor at the start of its heading and scrolls that heading into view near the top. The brief transition is disabled for reduced motion. Scope rails use zoom-scaled offsets of -96px (act), -88px (sequence), and -80px (scene). Fold chevrons occupy the margin without consuming heading text width. Hiding Structure Lines removes rails and outdents while retaining folding controls.

Scope rails are spaced 8px apart at 100% zoom. Act and sequence text begins 24px to the right of its matching rail. Fold controls sit to the left of scene numbers, using the actual label length to reserve space. Rails expose native hover tooltips: act/sequence names, or the scene number followed by its heading. Marker equality includes the label so heading edits refresh tooltip text even when geometry stays unchanged.

## Application scale

Every window installs `src/applicationScale.ts` from `src/main.tsx`. ThemeEngine distributes the percentage. Tauri applies it once through WebView2 or WebKitGTK zoom on top of the system DPI setting. Browser development uses CSS zoom. Keep editor zoom in the workspace and keep print dimensions independent of both settings.

Use percentage heights and let the shell reflow within the viewport. The native creation size must never determine the CSS minimum. Welcome reflows thumbnails beside a scrollable sidebar. Settings moves its navigation above the content on narrow screens. Check that the rightmost controls stay visible at Extra Large (150%) even if the window manager refuses a resize. Tool windows stack panels and scroll content locally. Use the five evenly spaced steps in `src/constants/interfaceSizes.ts`. The slider and assistive technology display names, and older percentages map to the nearest supported size. Fixed windows grow within the current monitor work area. Full-screen dialogs rendered in a portal need their own scroll container because they live outside the root.

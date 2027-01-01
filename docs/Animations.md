# ActOne Motion

ActOne uses restrained, responsive motion inspired by desktop operating systems. Writing, editing, and direct manipulation remain responsive throughout transitions. Motion is part of the design system alongside [DESIGN.md](DESIGN.md).

## Tokens

Startup and application CSS share `public/motion.css`. MUI's numeric transition lifecycle uses `src/theme/motion.ts`. A test enforces parity.

| Token | Duration | Usage |
|---|---:|---|
| instant | 40ms | Press feedback |
| fast | 60ms | Hover, focus, dismissal |
| normal | 80ms | Menus, content fade, pane exit |
| smooth | 120ms | Pane and dialog entrance |
| cinematic | 160ms | Focus mode |
| breathe | 1800ms | Indeterminate branded progress |
| spin | 800ms | Compact activity indicator |
| highlight | 3200ms | Temporary editor search highlight |

| Easing | Curve | Usage |
|---|---|---|
| Glide | cubic-bezier(0.22, 1, 0.36, 1) | Approach and settle |
| Flow | cubic-bezier(0.65, 0, 0.35, 1) | Coordinated movement |
| Release | cubic-bezier(0.4, 0, 1, 1) | Dismissal |
| Tactile | cubic-bezier(0.2, 0, 0, 1) | Small press feedback |

## Patterns

| Pattern | Behavior |
|---|---|
| Fade | Opacity entrance, 80ms |
| Rise | 6px vertical displacement plus fade |
| Reveal | Width or height expansion with clipped contents, 120ms enter and 80ms exit |
| Swap | Switch tools immediately and reserve fades for temporary surfaces |
| Float | Dialog entrance with subtle depth |
| Popover | MUI anchored menu entrance, 80ms |
| Morph | Interpolate position/size of a shared visual surface where appropriate |
| Press | Immediate pressed fill without resizing |
| Breathe | Logo scales 96–104% while opacity cycles 55–100% |
| Focus | Coordinate workspace chrome dimensions over 160ms |

## Implementation

Use `var(--motion-interactive)` for ordinary control state feedback and explicit properties when only one or two properties change. Use `actone-fade`, `actone-rise` and `actone-breathe` for common entrances and loading loops. Use `paneMotion.ts` for side panes and `useMotionPresence` for retaining exiting content. MUI handles menu, dialog and collapse lifecycle. Use numeric timing constants for MUI and CSS variables for stylesheet transitions.

Use transform and opacity where possible. Layout changes are limited to surfaces that affect available workspace space. Preserve virtualized row positioning, the editor's caret, and direct pointer tracking. Avoid transition-all, animating large filters, and re-rendering on every frame. Honor the system reduced-motion preference across CSS and MUI surfaces. Native window animations remain managed by the platform.

## Surface mapping

- Workspace uses Reveal for side panes and Timeline, Fade for sidebar content and Preview, and Focus for Zen Mode chrome.
- Rename Character shares Find and Replace's right-pane reveal and retained exit content. Match selection and scrolling remain direct, with shared control feedback for checkboxes and result rows.
- Dialogs and menus inherit timing from the MUI theme. Control feedback uses shared property transitions.
- Startup and document loading use one breathing ActOne mark, with 96px and 48px sizes respectively.
- UrAI progress indicators, translation progress, export preview and editor feedback use shared timings.
- Virtualized scene rows only transition visual feedback. Typing, selection and dragging remain direct.
- Theme Manager uses Fade to switch between the library and recipe editor and between preview tabs. Selection indicators retain their space and transition opacity. Live Theme settings use Rise on entry and the integration guide uses Fade in both Theme Manager and Quick Guide. Incoming palette changes update the mounted preview directly without replaying entrance animations.
- The welcome screen uses the shared popover timing for its theme picker. Pointer events from the picker and its backdrop must bypass native window dragging so mouse selection and outside dismissal work normally.

## Verification

Run `npm run typecheck`, `npm test`, and `npm run lint`. Check rapid reversal, reduced motion, keyboard focus, document switching, long screenplay scrolling and drag resizing in Windows WebView2 and Linux WebKitGTK. Profile frame time with a large screenplay before tuning timings further.

During sidebar resizing, the Scene Navigator keeps its last measured row heights until the ResizeObserver delivers updated measurements. The closing sidebar clips full-width content and retains it past the width transition to avoid a blank final frame.

PDF Preview starts its initial worker and generation after the 120ms workspace entrance when full motion is active; native PDF generation runs in the blocking worker pool. A fast close cancels the queued entrance work. Command Palette uses an opaque theme surface with a single fade. Escape immediately dismisses themed floating surfaces, while other dismissals retain their normal exit timing.

import { desktopControls } from "./desktopControls";
import { SelectionIndicator } from "../components/SelectionIndicator";
import { createElement } from 'react';
import { ChevronDown, CircleCheck, CircleClose, CircleInfo, CircleWarning, Close } from '@coolicons/react/bulk/sharp';
import { MotionFade } from "../components/MotionFade";
import { motion, surfaceTiming, popoverTiming } from "./motion";
import { compileTheme, themeIsDark, automaticInk, contrast, blend, contrastingLine, readableOn, resolveUiColors } from "./paletteEngine";
import { createTheme, type ThemeOptions } from '@mui/material/styles';

export type ThemeId = 'adaptive' | 'catppuccin-adaptive' | 'pitch-adaptive' | 'catppuccin-latte' | 'catppuccin-mocha' | 'light' | 'dark' | 'pitch-white' | 'pitch-black' | 'sunrise' | 'sunset' | 'mint' | 'forest' | 'rose' | 'berry' | 'ocean' | 'honey' | 'plum' | 'sky' | 'slate';

export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  buttonText?: string;
  app?: string;
  editorText?: string;
  editor: string;
  text: string;
  accent: string;
  sidebar: string;
  button: string;
  selectionText: string;
  selectionBg: string;
  dropdown: string;
  dropdownText: string;
  border: string;
  textSecondary: string;
}

export interface ThemeConfig {
  id: string;
  name: string;
  desc: string;
  isDark: boolean;
  colors: ThemeColors;
  category: "auto" | "classic" | "catppuccin" | "pitch" | "pastel" | "other" | "custom" | "editorial" | "solarized";
}

export interface ThemeCategory {
  label: string;
  category: string;
}

export const ADAPTIVE_THEME_META: Record<string, {
  label: string;
  splitLightBg: string;
  splitLightDot: string;
  splitDarkBg: string;
  splitDarkDot: string;
  swatchColors: [string, string, string, string];
}> = {
  adaptive: {
    label: "Classic Auto",
    splitLightBg: "#EEEEEE",
    splitLightDot: "#555555",
    splitDarkBg: "#101010",
    splitDarkDot: "#555555",
    swatchColors: ["#EEEEEE", "#101010", "#555555", "#555555"],
  },
  "catppuccin-adaptive": {
    label: "Catppuccin Adaptive",
    splitLightBg: "#e6e9ef",
    splitLightDot: "#8839ef",
    splitDarkBg: "#181825",
    splitDarkDot: "#cba6f7",
    swatchColors: ["#eff1f5", "#181825", "#8839ef", "#cba6f7"],
  },
  "pitch-adaptive": {
    label: "Pitch Auto",
    splitLightBg: "#ffffff",
    splitLightDot: "#000000",
    splitDarkBg: "#000000",
    splitDarkDot: "#9a9996",
    swatchColors: ["#ffffff", "#000000", "#000000", "#9a9996"],
  },
};

export const THEME_CATEGORIES: ThemeCategory[] = [
  { label: "AUTO", category: "auto" },
  { label: "CLASSIC", category: "classic" },
  { label: "EDITORIAL", category: "editorial" },
  { label: "SOLARIZED", category: "solarized" },
];

export function deriveAllColors(colors: {
  editor: string;
  text: string;
  accent: string;
  sidebar: string;
  button: string;
}, isDark: boolean, overrides?: Partial<Pick<ThemeColors, 'border' | 'textSecondary' | 'dropdown' | 'dropdownText' | 'selectionBg' | 'selectionText'>>): ThemeColors {
  return {
    editor: colors.editor,
    text: colors.text,
    accent: colors.accent,
    sidebar: colors.sidebar,
    button: colors.button,
    selectionText: overrides?.selectionText ?? colors.text,
    selectionBg: overrides?.selectionBg ?? (isDark
      ? `rgba(${hexToRgbStr(colors.accent)}, 0.25)`
      : `rgba(${hexToRgbStr(colors.accent)}, 0.20)`),
    dropdown: overrides?.dropdown ?? colors.sidebar,
    dropdownText: overrides?.dropdownText ?? colors.text,
    border: overrides?.border ?? (isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)'),
    textSecondary: overrides?.textSecondary ?? (isDark ? 'rgba(255,255,255,0.54)' : 'rgba(0,0,0,0.54)'),
  };
}

const legacyThemes: ThemeConfig[] = [
  {
    id: "light",
    name: "Classic Light",
    desc: "Clean light theme",
    isDark: false,
    category: "classic",
    colors: deriveAllColors({
      editor: "#EEEEEE",
      text: "#101010",
      accent: "#555555",
      sidebar: "#E2E4E8",
      button: "#555555",
    }, false),
  },
  {
    id: "dark",
    name: "Classic Dark",
    desc: "Clean dark theme",
    isDark: true,
    category: "classic",
    colors: deriveAllColors({
      editor: "#101010",
      text: "#CCCCCC",
      accent: "#555555",
      sidebar: "#161719",
      button: "#555555",
    }, true),
  },
  {
    id: "catppuccin-latte",
    name: "Catppuccin Latte",
    desc: "Soft light theme with purple accents",
    isDark: false,
    category: "catppuccin",
    colors: deriveAllColors({
      editor: "#eff1f5",
      text: "#4c4f69",
      accent: "#8839ef",
      sidebar: "#e6e9ef",
      button: "#8839ef",
    }, false, {
      border: "#bcc0cc",
      textSecondary: "#6c6f85",
    }),
  },
  {
    id: "catppuccin-mocha",
    name: "Catppuccin Mocha",
    desc: "Rich dark theme with purple accents",
    isDark: true,
    category: "catppuccin",
    colors: deriveAllColors({
      editor: "#11111b",
      text: "#cdd6f4",
      accent: "#cba6f7",
      sidebar: "#181825",
      button: "#cba6f7",
    }, true),
  },
  {
    id: "pitch-white",
    name: "Pitch Light",
    desc: "Pure white e-ink style, only black and white",
    isDark: false,
    category: "pitch",
    colors: deriveAllColors({
      editor: "#ffffff",
      text: "#000000",
      accent: "#000000",
      sidebar: "#ffffff",
      button: "#000000",
    }, false),
  },
  {
    id: "pitch-black",
    name: "Pitch Dark",
    desc: "Pure black background with grey tones",
    isDark: true,
    category: "pitch",
    colors: deriveAllColors({
      editor: "#000000",
      text: "#deddda",
      accent: "#9a9996",
      sidebar: "#000000",
      button: "#c3c3c3",
    }, true),
  },

  {
    id: "sunrise",
    name: "Sunrise",
    desc: "Warm pastel cream with soft coral accents",
    isDark: false,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#fffaf0",
      text: "#221510",
      accent: "#e88a6a",
      sidebar: "#fff5ee",
      button: "#e88a6a",
    }, false),
  },
  {
    id: "sunset",
    name: "Sunset",
    desc: "Deep warm brown with soft coral accents",
    isDark: true,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#1a1012",
      text: "#f7f0ea",
      accent: "#e88a6a",
      sidebar: "#24161a",
      button: "#e88a6a",
    }, true),
  },
  {
    id: "mint",
    name: "Mint",
    desc: "Pale mint pastel with soft green accents",
    isDark: false,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#f0faf2",
      text: "#16241c",
      accent: "#7ec89e",
      sidebar: "#eef8f2",
      button: "#7ec89e",
    }, false),
  },
  {
    id: "forest",
    name: "Forest",
    desc: "Deep forest green with soft green accents",
    isDark: true,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#101a14",
      text: "#f0faf4",
      accent: "#7ec89e",
      sidebar: "#16241e",
      button: "#7ec89e",
    }, true),
  },
  {
    id: "rose",
    name: "Rose",
    desc: "Soft blush pastel with rose accents",
    isDark: false,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#fdf0f4",
      text: "#24181a",
      accent: "#e89eb8",
      sidebar: "#faf0f2",
      button: "#e89eb8",
    }, false),
  },
  {
    id: "berry",
    name: "Berry",
    desc: "Deep berry with rose accents",
    isDark: true,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#1a1016",
      text: "#faf0f4",
      accent: "#e89eb8",
      sidebar: "#24161e",
      button: "#e89eb8",
    }, true),
  },
  {
    id: "ocean",
    name: "Ocean",
    desc: "Deep teal blue pastel",
    isDark: true,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#0e1a28",
      text: "#eaf4f8",
      accent: "#4ecdc4",
      sidebar: "#12202e",
      button: "#4ecdc4",
    }, true),
  },
  {
    id: "honey",
    name: "Honey",
    desc: "Warm golden cream pastel",
    isDark: false,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#fefaf0",
      text: "#241e14",
      accent: "#e8c87e",
      sidebar: "#fcf6ea",
      button: "#e8c87e",
    }, false),
  },
  {
    id: "plum",
    name: "Plum",
    desc: "Dark plum purple pastel",
    isDark: true,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#1e1428",
      text: "#f6eefc",
      accent: "#c89ed4",
      sidebar: "#261a32",
      button: "#c89ed4",
    }, true),
  },
  {
    id: "sky",
    name: "Sky",
    desc: "Light pastel blue",
    isDark: false,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#f0f6fe",
      text: "#141e2c",
      accent: "#7eace8",
      sidebar: "#eaf2fc",
      button: "#7eace8",
    }, false),
  },
  {
    id: "slate",
    name: "Slate",
    desc: "Dark blue-grey pastel",
    isDark: true,
    category: "pastel",
    colors: deriveAllColors({
      editor: "#12161e",
      text: "#ecf0f6",
      accent: "#8a9eb8",
      sidebar: "#181e28",
      button: "#8a9eb8",
    }, true),
  },
];

function paletteTheme(id: string, name: string, category: ThemeConfig["category"], surface: string, paper: string, accent: string): ThemeConfig {
  const colors = compileTheme({ interface: surface, paper, accent });
  return { id, name, category, colors, isDark: themeIsDark(colors), desc: name };
}

const classic = legacyThemes.filter(t => ["light", "dark", "pitch-white", "pitch-black"].includes(t.id)).map(t => ({ ...t, category: "classic" as const }));
export const themes: ThemeConfig[] = [
  classic[0], classic[1],
  { ...classic[0], id: "adaptive", name: "Classic Auto", category: "auto" },
  classic[2], classic[3],
  { ...classic[2], id: "pitch-adaptive", name: "Pitch Auto", category: "auto" },
  { ...classic[0], id: "live", name: "Live Theme", category: "auto", desc: "Follow external palette changes" },
  paletteTheme("parchment", "Parchment", "editorial", "#E5DCCD", "#F7F0E3", "#916C47"),
  paletteTheme("sage", "Sage", "editorial", "#DCE5DB", "#F2F5ED", "#52785C"),
  paletteTheme("porcelain", "Porcelain", "editorial", "#E1E7EC", "#F5F7FA", "#527394"),
  paletteTheme("espresso", "Espresso", "editorial", "#24201D", "#302923", "#C5A179"),
  paletteTheme("midnight", "Midnight", "editorial", "#151C29", "#1C2535", "#91A9CF"),
  paletteTheme("noir", "Noir", "editorial", "#252329", "#302D35", "#B5A0C5"),
  paletteTheme("solarized-light", "Solarized Light", "solarized", "#eee8d5", "#fdf6e3", "#268bd2"),
  paletteTheme("solarized-dark", "Solarized Dark", "solarized", "#002b36", "#073642", "#2aa198"),
];

export function findLegacyTheme(id: string): ThemeConfig | undefined {
  return legacyThemes.find(t => t.id === id);
}

const shared: ThemeOptions = {
  typography: {
    fontFamily: 'var(--font-ui, "Inter", sans-serif)',
    button: { textTransform: 'none', fontWeight: 500 },
  },
  components: {
    MuiTooltip: {
      defaultProps: {
        enterDelay: 1000,
        enterNextDelay: 1000,
        arrow: true,
      },
    },
  },
  shape: { borderRadius: 0 },
  transitions: {
    duration: { shortest: motion.duration.instant, shorter: motion.duration.fast, short: motion.duration.normal, standard: motion.duration.smooth, complex: motion.duration.cinematic, enteringScreen: motion.duration.smooth, leavingScreen: motion.duration.normal },
    easing: { easeInOut: motion.easing.flow, easeOut: motion.easing.glide, easeIn: motion.easing.release, sharp: motion.easing.glide },
  },
};

function hexToRgbStr(hex: string): string {
  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  }
  const num = parseInt(c, 16);
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

export function getThemeHighlightColors(t: ThemeConfig): { bg: string; text: string; bgStrong: string } {
  const isDark = t.isDark;
  const id = t.id;

  if (isDark) {
    switch (id) {
      case 'pitch-black':
      case 'pitch-adaptive':
        return { bg: '#ffd600', text: '#000000', bgStrong: '#ffea00' };

      case 'catppuccin-mocha':
      case 'catppuccin-adaptive':
        return { bg: '#f9e2af', text: '#11111b', bgStrong: '#f5c2e7' };

      case 'sunset':
        return { bg: '#fbbf24', text: '#1a1012', bgStrong: '#f59e0b' };

      case 'forest':
        return { bg: '#facc15', text: '#101a14', bgStrong: '#eab308' };

      case 'berry':
      case 'plum':
        return { bg: '#fde047', text: '#140c1e', bgStrong: '#facc15' };

      case 'ocean':
        return { bg: '#facc15', text: '#0b1622', bgStrong: '#eab308' };

      default:
        return { bg: '#facc15', text: '#111827', bgStrong: '#eab308' };
    }
  } else {
    // Light themes
    switch (id) {
      case 'pitch-white':
      case 'pitch-adaptive':
        return { bg: '#ffe600', text: '#000000', bgStrong: '#ffd600' };

      case 'sunrise':
      case 'honey':
        // Warm cream backgrounds where pale yellow looks shallow: rich amber gold
        return { bg: '#f59e0b', text: '#1a1012', bgStrong: '#d97706' };

      case 'mint':
        // Pale green tint: saturated bright canary yellow to contrast against mint
        return { bg: '#ffd600', text: '#16241c', bgStrong: '#facc15' };

      case 'rose':
        // Soft blush pink: warm marigold yellow
        return { bg: '#fbb03b', text: '#261218', bgStrong: '#f59e0b' };

      case 'sky':
      case 'slate':
        return { bg: '#facc15', text: '#111827', bgStrong: '#eab308' };

      case 'catppuccin-latte':
        return { bg: '#e5a50a', text: '#232634', bgStrong: '#df8e1d' };

      default:
        // Standard light (light, adaptive)
        return { bg: '#ffd600', text: '#111827', bgStrong: '#facc15' };
    }
  }
}

// Yellow is a surface color; use its separate dark ink token for text.
export function getSceneYellow(t: ThemeConfig): string {
  return t.isDark ? (t.id === 'catppuccin-mocha' ? '#f9e2af' : '#ffeb3b') : '#DBD600';
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
      case g: h = ((b - r) / d + 2) * 60; break;
      case b: h = ((r - g) / d + 4) * 60; break;
    }
  }
  return { h, s, l };
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return '#' + toHex(r) + toHex(g) + toHex(b);
}

export function getThemeStructureLines(t: ThemeConfig): { section: string; subsection: string; scene: string } {
  const c = t.colors;
  const isDark = t.isDark;
  const id = t.id;

  // Curated theme-specific palettes for popular presets
  if (id === 'catppuccin-latte') {
    return {
      section: '#8839ef', // Mauve
      subsection: '#fe640b', // Peach
      scene: 'color-mix(in srgb, #1e66f5 65%, transparent)', // Sapphire
    };
  }
  if (id === 'catppuccin-mocha' || id === 'catppuccin-adaptive') {
    return {
      section: '#cba6f7', // Mauve
      subsection: '#fab387', // Peach
      scene: 'color-mix(in srgb, #89b4fa 65%, transparent)', // Sapphire
    };
  }

  // Pure dynamic algorithmic generation for all custom and other themes:
  // Uses harmonic color theory (triadic 135° and 240° rotation) calibrated for paper contrast
  const accent = c.accent || '#3b82f6';
  const hsl = hexToHsl(accent);
  const isMonochrome = hsl.s < 0.12;

  const baseHue = isMonochrome ? (isDark ? 195 : 220) : hsl.h;
  const baseSat = isMonochrome ? 0.85 : Math.max(0.65, hsl.s);
  const secLight = isDark ? 0.60 : 0.42;

  const section = isMonochrome ? hslToHex(baseHue, baseSat, secLight) : accent;
  const subsection = hslToHex((baseHue + 135) % 360, Math.max(0.75, baseSat), isDark ? 0.58 : 0.42);
  const sceneRaw = hslToHex((baseHue + 240) % 360, Math.max(0.60, baseSat), isDark ? 0.62 : 0.44);
  const scene = `color-mix(in srgb, ${sceneRaw} 65%, transparent)`;

  return { section, subsection, scene };
}

export function getStructureSubsectionColor(accentHex: string, isLatte: boolean, isMocha: boolean, isDark: boolean): string {
  if (isLatte) return '#fe640b';
  if (isMocha) return '#fab387';
  const lines = getThemeStructureLines({ id: 'custom', name: '', desc: '', category: 'custom', isDark, colors: { accent: accentHex } as any });
  return lines.subsection;
}

export function getEditorVars(t: ThemeConfig, _appScale: number = 100, fountainColorsEnabled: boolean = false) {
  const c = t.colors;
  const timelineBackground = c.sidebar;
  const timelineInk = automaticInk(timelineBackground);
  const ui = resolveUiColors(c);
  const isPitchTheme = t.id === 'pitch-white' || t.id === 'pitch-black' || t.id === 'pitch-adaptive';
  // Compute at the active theme scope, including secondary windows and live previews.
  const chrome = (amount: number) => {
    if (isPitchTheme) return c.sidebar;
    const tint = blend(timelineInk, c.sidebar, amount);
    return [ui.ink, ui.secondary].every(ink => contrast(ink, tint) >= 4.5)
      ? tint : c.sidebar;
  };
  const editorMuted = c.editorText ? mixHex(c.editorText, c.editor, 0.65) : c.textSecondary;
  const isCatppuccinLatte = t.id === 'catppuccin-latte';
  const isCatppuccinMocha = t.id === 'catppuccin-mocha';
  const cursorColor = t.isDark ? "%23FFFFFF" : "%23000000";
  const mouseCursorSvg = `url('data:image/svg+xml;utf8,<svg width="22" height="22" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><path fill="${cursorColor}" d="M5 2a.5.5 0 0 1 .5-.5c.862 0 1.573.287 2.06.566.174.099.321.198.44.286.119-.088.266-.187.44-.286A4.165 4.165 0 0 1 10.5 1.5a.5.5 0 0 1 0 1c-.638 0-1.177.213-1.564.434a3.49 3.49 0 0 0-.436.294V7.5H9a.5.5 0 0 1 0 1h-.5v4.272c.1.08.248.187.436.294.387.221.926.434 1.564.434a.5.5 0 0 1 0 1 4.165 4.165 0 0 1-2.06-.566A4.561 4.561 0 0 1 8 13.65a4.561 4.561 0 0 1-.44.285 4.165 4.165 0 0 1-2.06.566.5.5 0 0 1 0-1c.638 0 1.177-.213 1.564-.434.188-.107.335-.214.436-.294V8.5H7a.5.5 0 0 1 0-1h.5V3.228a3.49 3.49 0 0 0-.436-.294A3.166 3.166 0 0 0 5.5 2.5.5.5 0 0 1 5 2zm3.352 1.355zm-.704 9.29z"/></svg>') 11 11, text`;
  const highlightColors = getThemeHighlightColors(t);
  const scenePalette: Record<string, string> = {
    blue: isCatppuccinLatte ? '#1e66f5' : isCatppuccinMocha ? '#89b4fa' : '#2196f3',
    brown: isCatppuccinLatte ? '#dd7878' : isCatppuccinMocha ? '#f2cdcd' : '#795548',
    cyan: isCatppuccinLatte ? '#04a5e5' : isCatppuccinMocha ? '#89dceb' : '#00bcd4',
    green: isCatppuccinLatte ? '#40a02b' : isCatppuccinMocha ? '#a6e3a1' : '#4caf50',
    magenta: isCatppuccinLatte ? '#ea76cb' : isCatppuccinMocha ? '#f5c2e7' : '#e91e63',
    orange: isCatppuccinLatte ? '#fe640b' : isCatppuccinMocha ? '#fab387' : '#ff9800',
    pink: isCatppuccinLatte ? '#ea76cb' : isCatppuccinMocha ? '#f5c2e7' : '#e91e63',
    purple: isCatppuccinLatte ? '#8839ef' : isCatppuccinMocha ? '#cba6f7' : '#9c27b0',
    red: isCatppuccinLatte ? '#d20f39' : isCatppuccinMocha ? '#f38ba8' : '#f44336',
    yellow: getSceneYellow(t),
  };
  const structureLines = getThemeStructureLines(t);
  const sceneVars = Object.fromEntries(Object.entries(scenePalette).flatMap(([name, color]) => [[`--scene-color-${name}`, color], [`--scene-ink-${name}`, automaticInk(color)]]));
  return {
    '--bg-app': c.app ?? c.editor,
    '--bg-sidebar': c.sidebar,
    '--surface-titlebar': chrome(0.055),
    '--surface-activitybar': chrome(0.075),
    '--surface-panel-header': chrome(0.03),
    '--separator-strong': blend(timelineInk, c.sidebar, 0.2),
    '--separator-subtle': blend(timelineInk, c.sidebar, 0.12),
    '--bg-timeline': timelineBackground,
    '--timeline-ink': timelineInk,
    '--status-ink': timelineInk,
    '--status-accent': readableOn(c.accent, timelineBackground),
    '--status-success': readableOn('#4caf50', timelineBackground),
    '--status-error': readableOn('#d32f2f', timelineBackground),
    '--timeline-scene': t.isDark ? '#b8b8b8' : '#595959',
    '--timeline-scene-ink': t.isDark ? '#171717' : '#ffffff',
    '--timeline-pill': blend(timelineInk, timelineBackground, 0.18),
    '--timeline-pill-ink': automaticInk(blend(timelineInk, timelineBackground, 0.18)),
    '--accent-ink': automaticInk(c.accent),
    '--timeline-line': contrastingLine(timelineBackground),
    '--timeline-line-active': blend(timelineInk, timelineBackground, 0.90),
    '--bg-editor-wrapper': c.editor,
    '--bg-editor': 'transparent',
    '--bg-dropdown': ui.menuSurface,
    '--menu-border': blend(ui.menuText, ui.menuSurface, 0.24),
    '--menu-hover': blend(ui.menuText, ui.menuSurface, 0.09),
    '--menu-selected': blend(ui.fieldAccent, ui.menuSurface, 0.16),
    '--border-color': c.border,
    '--button-color': c.button,
    '--text-main': c.text,
    '--text-muted': ui.secondary,
    '--text-secondary': ui.secondary,
    '--accent-color': c.accent,
    '--accent-rgb': hexToRgbStr(c.accent),
    '--selection-bg': c.selectionBg,
    '--selection-text': c.selectionText,
    '--dropdown-text': ui.menuText,
    '--titlebar-bg': c.sidebar,
    '--text-editor-heading': fountainColorsEnabled ? c.accent : (c.editorText ?? c.text),
    '--text-editor-character': fountainColorsEnabled ? `color-mix(in srgb, ${c.accent} 80%, ${c.editorText ?? c.text})` : (c.editorText ?? c.text),
    '--text-editor-dialogue': (c.editorText ?? c.text),
    '--text-editor-parenthetical': fountainColorsEnabled ? `color-mix(in srgb, ${c.accent} 55%, ${c.editorText ?? c.text})` : editorMuted,
    '--text-editor-action': (c.editorText ?? c.text),
    '--text-editor-transition': fountainColorsEnabled ? `color-mix(in srgb, ${c.accent} 90%, ${c.editorText ?? c.text})` : (c.editorText ?? c.text),
    '--text-editor-shot': fountainColorsEnabled ? `color-mix(in srgb, ${c.accent} 90%, ${c.editorText ?? c.text})` : (c.editorText ?? c.text),
    '--text-editor-meta': fountainColorsEnabled ? `color-mix(in srgb, ${c.accent} 45%, ${c.editorText ?? c.text})` : editorMuted,
    '--text-editor-section': fountainColorsEnabled ? c.accent : (c.editorText ?? c.text),
    '--structure-line-section': structureLines.section,
    '--structure-line-subsection': structureLines.subsection,
    '--structure-line-scene': structureLines.scene,
    '--editor-highlight-bg': highlightColors.bg,
    '--editor-highlight-bg-strong': highlightColors.bgStrong,
    '--editor-highlight-text': highlightColors.text,
    '--editor-muted': editorMuted,
    '--editor-text': c.editorText ?? c.text,
    '--editor-cursor': (c.editorText ?? c.text),
    '--editor-mouse-cursor': mouseCursorSvg,

    '--prose-editor-fg': (c.editorText ?? c.text),
    '--prose-editor-fg-muted': editorMuted,
    '--prose-editor-fg-faint': `color-mix(in srgb, ${c.editorText ?? c.text} 40%, transparent)`,
    '--prose-editor-border': c.border,
    '--prose-editor-accent': c.accent,
    '--prose-editor-accent-bright': c.accent,
    '--prose-editor-accent-soft': `color-mix(in srgb, ${c.accent} 40%, transparent)`,
    '--prose-editor-link': c.accent,
    '--prose-editor-link-hover': `color-mix(in srgb, ${c.accent} 80%, ${c.editorText ?? c.text})`,
    '--prose-editor-code-bg': `color-mix(in srgb, ${c.editorText ?? c.text} 6%, transparent)`,
    '--prose-editor-bg': 'transparent',
    '--prose-editor-bg-panel': c.editor,
    '--prose-editor-bg-surface': c.sidebar,
    '--prose-editor-selection-bg': c.selectionBg,

    ...sceneVars,

    '--cat-cast': isCatppuccinLatte ? '#04a5e5' : isCatppuccinMocha ? '#89dceb' : '#00bcd4',
    '--cat-prop': isCatppuccinLatte ? '#fe640b' : isCatppuccinMocha ? '#fab387' : '#ff9800',
    '--cat-vfx': isCatppuccinLatte ? '#8839ef' : isCatppuccinMocha ? '#cba6f7' : '#9c27b0',
    '--cat-sfx': isCatppuccinLatte ? '#dd7878' : isCatppuccinMocha ? '#f2cdcd' : '#795548',
    '--cat-camera': isCatppuccinLatte ? '#179299' : isCatppuccinMocha ? '#94e2d5' : '#00ffcc',
    '--cat-animal': isCatppuccinLatte ? '#df8e1d' : isCatppuccinMocha ? '#f9e2af' : '#ffeb3b',
    '--cat-extras': isCatppuccinLatte ? '#ea76cb' : isCatppuccinMocha ? '#f5c2e7' : '#e91e63',
    '--cat-vehicle': isCatppuccinLatte ? '#209fb5' : isCatppuccinMocha ? '#74c7ec' : '#008080',
    '--cat-costume': isCatppuccinLatte ? '#7287fd' : isCatppuccinMocha ? '#b4befe' : '#ffc0cb',
    '--cat-makeup': isCatppuccinLatte ? '#40a02b' : isCatppuccinMocha ? '#a6e3a1' : '#4caf50',
    '--cat-music': isCatppuccinLatte ? '#df8e1d' : isCatppuccinMocha ? '#f9e2af' : '#808000',
    '--cat-sound': isCatppuccinLatte ? '#d20f39' : isCatppuccinMocha ? '#f38ba8' : '#ff6666',
    '--cat-stunt': isCatppuccinLatte ? '#1e66f5' : isCatppuccinMocha ? '#89b4fa' : '#2196f3',
    '--cat-setDesign': isCatppuccinLatte ? '#fe640b' : isCatppuccinMocha ? '#fab387' : '#daa520',
    '--cat-other': isCatppuccinLatte ? '#9ca0b0' : isCatppuccinMocha ? '#9399b2' : '#9e9e9e',

    '--gender-male': isCatppuccinLatte ? '#1e66f5' : isCatppuccinMocha ? '#89b4fa' : '#0081ef',
    '--gender-female': isCatppuccinLatte ? '#ea76cb' : isCatppuccinMocha ? '#f5c2e7' : '#fa6fc1',
    '--gender-nonbinary': isCatppuccinLatte ? '#8839ef' : isCatppuccinMocha ? '#cba6f7' : '#b520da',
    '--gender-unknown': isCatppuccinLatte ? '#9ca0b0' : isCatppuccinMocha ? '#9399b2' : '#969696',
  };
}

function cssVarBlock(vars: Record<string, string>) {
  return Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n    ');
}

export function mixHex(color1: string, color2: string, weight: number): string {
  let h1 = color1.replace('#', '');
  let h2 = color2.replace('#', '');
  if (h1.length === 3) h1 = h1.split('').map(x => x + x).join('');
  if (h2.length === 3) h2 = h2.split('').map(x => x + x).join('');

  const r1 = parseInt(h1.substring(0, 2), 16);
  const g1 = parseInt(h1.substring(2, 4), 16);
  const b1 = parseInt(h1.substring(4, 6), 16);

  const r2 = parseInt(h2.substring(0, 2), 16);
  const g2 = parseInt(h2.substring(2, 4), 16);
  const b2 = parseInt(h2.substring(4, 6), 16);

  const r = Math.round(r1 * weight + r2 * (1 - weight));
  const g = Math.round(g1 * weight + g2 * (1 - weight));
  const b = Math.round(b1 * weight + b2 * (1 - weight));

  return `#${(1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1)}`;
}

export function deriveThemeBg(accent: string, isDark: boolean): string {
  return isDark ? mixHex(accent, "#000000", 0.08) : mixHex(accent, "#ffffff", 0.03);
}

export function createActOneTheme(t: ThemeConfig, appScale: number = 100, fountainColorsEnabled: boolean = false) {
  const c = t.colors;
  const editorVars = getEditorVars(t, appScale, fountainColorsEnabled);
  const { accent: uiAccent, ink: uiInk, secondary: uiMuted, menuText: menuInk, fieldAccent } = resolveUiColors(c);
  const tooltipBackground = uiInk;

  return createTheme({
    ...shared,
    motion: { reducedMotion: "system" },
    palette: {
      mode: t.isDark ? 'dark' : 'light',
      primary: { main: uiAccent, contrastText: automaticInk(uiAccent) },
      background: {
        default: c.app ?? c.editor,
        paper: c.sidebar,
      },
      text: {
        primary: c.text,
        secondary: uiMuted,
      },
      divider: c.border,
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: `
          body {
            ${cssVarBlock(editorVars)}
          }
        `,
      },
      MuiButtonBase: {
        styleOverrides: { root: { "&.Mui-focusVisible": { outline: `2px solid ${uiAccent}`, outlineOffset: 2 } } },
        defaultProps: {
          disableRipple: true,
          disableTouchRipple: true,
        },
      },
      MuiButton: {
        defaultProps: {
          disableRipple: true,
          disableTouchRipple: true,
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 0,
            textTransform: 'none',
            fontWeight: 600,
            transition: 'var(--motion-interactive)',
          },
          contained: {
            background: c.accent,
            border: 'none',
            boxShadow: 'none',
            color: automaticInk(c.accent),
            '&:hover': {
              background: c.accent,
              boxShadow: 'none',
            },
            '&:active': {
              background: c.accent,
              boxShadow: 'none',
              backgroundImage: 'linear-gradient(var(--control-pressed), var(--control-pressed))',
            },
            '&.MuiButton-colorInherit': {
              background: c.button,
              border: 'none',
              color: automaticInk(c.button),
              boxShadow: 'none',
              '&:hover': {
                background: c.button,
                boxShadow: 'none',
              },
            },
          },
          outlined: {
            backgroundColor: 'transparent',
            border: '1px solid',
            borderColor: c.border,
            color: c.text,
            boxShadow: 'none',
            '&:hover': {
              borderColor: c.accent,
              backgroundColor: `color-mix(in srgb, ${c.accent} 8%, transparent)`,
              color: c.text,
            },
          },
          text: {
            color: uiMuted,
            '&:hover': {
              backgroundColor: 'action.hover',
              color: c.text,
            },
          },
        },
      },
      MuiIconButton: {
        defaultProps: {
          disableRipple: true,
          disableTouchRipple: true,
        },
        styleOverrides: { root: { borderRadius: 0 } },
      },
      MuiChip: {
        defaultProps: { deleteIcon: createElement(Close, { size: "1em" }) },
        styleOverrides: { root: { borderRadius: 0 } },
      },
      MuiToggleButton: {
        defaultProps: {
          disableRipple: true,
          disableTouchRipple: true,
        },
      },
      MuiTextField: {
        defaultProps: {
          slotProps: {
            input: {
              autoComplete: "off"
            }
          }
        }
      },
      MuiDialog: {
        defaultProps: {
          transitionDuration: surfaceTiming,
          slots: { transition: MotionFade },
          slotProps: { transition: { easing: { enter: motion.easing.glide, exit: motion.easing.release } } },
        },
        styleOverrides: {
          paper: {
            animation: "actone-float var(--duration-smooth) var(--ease-glide) both",
            "@media (max-width: 480px), (max-height: 420px)": {
              "&:not(.MuiDialog-paperFullScreen)": {
                margin: 8, maxWidth: "calc(100% - 16px)", maxHeight: "calc(100% - 16px)", overflow: "auto",
              },
            },
            borderRadius: 0,
            outline: 'none',
            border: '1px solid',
            borderColor: c.border,
            boxShadow: 'var(--shadow-md)',
            '&:focus-visible': { outline: 'none' },
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: {
            padding: '14px 20px',
            fontSize: '0.95rem',
            fontWeight: 650,
            lineHeight: 1.4,
            overflowWrap: 'anywhere',
          },
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: {
            minWidth: 0,
            minHeight: 0,
            overflowWrap: 'anywhere',
            padding: '16px 20px',
            '.MuiDialogTitle-root + &:not(.MuiDialogContent-dividers):has(+ .MuiDialogActions-root)': {
              paddingTop: 16,
              borderTop: `1px solid ${c.border}`,
            },
            '.MuiDialogTitle-root + &': { backgroundColor: c.app ?? c.editor },
          },
        },
      },
      MuiDialogContentText: {
        styleOverrides: {
          root: { fontSize: '0.85rem', lineHeight: 1.55, whiteSpace: 'pre-line', color: c.text },
        },
      },
      MuiDialogActions: {
        defaultProps: { disableSpacing: true },
        styleOverrides: {
          root: {
            padding: '12px 20px',
            flexWrap: 'wrap',
            gap: 8,
            '.MuiDialogContent-root:not(.MuiDialogContent-dividers) + &': {
              borderTop: `1px solid ${c.border}`,
            },
            '& > .MuiButton-root': {
              maxWidth: '100%',
              minWidth: 'min(76px, 100%)',
              minHeight: 32,
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
              lineHeight: 1.4,
              fontSize: '0.8125rem',
            },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none', borderRadius: 0 },
        },
      },
      MuiPopover: {
        defaultProps: { transitionDuration: popoverTiming, slots: { transition: MotionFade } },
        styleOverrides: { paper: desktopControls.popup },
      },
      MuiTooltip: {
        defaultProps: { arrow: true, enterDelay: 0, leaveDelay: 0 },
        styleOverrides: { tooltip: { backgroundColor: tooltipBackground, color: automaticInk(tooltipBackground), borderRadius: 0 }, arrow: { color: tooltipBackground } },
      },
      MuiMenu: {
        defaultProps: { transitionDuration: popoverTiming, slots: { transition: MotionFade } },
        styleOverrides: {
          paper: { ...desktopControls.popup, padding: 0 },
          list: {
            padding: "3px 0",
            "& .MuiDivider-root": { marginBlock: 3, borderColor: "var(--menu-border)" },
            "& .MuiListSubheader-root": {
              color: "inherit", backgroundColor: "var(--bg-dropdown)", fontSize: 12, fontWeight: 600,
              paddingInline: 12, lineHeight: "26px", letterSpacing: 0,
            },
          },
        },
      },
      MuiMenuItem: {
        defaultProps: { disableRipple: true, disableTouchRipple: true },
        styleOverrides: {
          root: {
            ...desktopControls.option,
            margin: 0,
            "& .MuiListItemText-root": { margin: 0 },
            "& .MuiListItemText-primary, & .MuiTypography-body2": { fontSize: 13 },
            "& .MuiListItemText-secondary": { fontSize: 11, marginLeft: 8 },
            "& .MuiListItemIcon-root": { minWidth: 24, color: "inherit" },
            "& .MuiSvgIcon-root": { fontSize: 16 },
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: {
            fontSize: '12px',
            color: 'text.secondary',
            '&.Mui-focused': {
              color: 'primary.main',
            },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 0,
            backgroundColor: c.dropdown,
            color: menuInk,
            border: '1px solid',
            borderColor: c.border,
            transition: 'border-color var(--duration-fast) var(--ease-glide), background-color var(--duration-fast) var(--ease-glide), box-shadow var(--duration-fast) var(--ease-glide)',
            '& fieldset': { border: 'none' },
            '&:hover': { 
              backgroundColor: 'action.hover',
              borderColor: 'text.secondary',
            },
            '&.Mui-focused': {
              backgroundColor: c.dropdown,
              borderColor: fieldAccent,
              boxShadow: `0 0 0 1px ${fieldAccent} inset`,
            },
          },
          notchedOutline: {
            border: 'none',
          },
        },
      },
      MuiInput: {
        styleOverrides: {
          root: {
            '&:before, &:after': { display: 'none' },
          },
        },
      },
      MuiFilledInput: {
        styleOverrides: {
          root: {
            '&:before, &:after': { display: 'none' },
          },
        },
      },
      MuiCheckbox: {
        defaultProps: {
          icon: createElement(SelectionIndicator),
          checkedIcon: createElement(SelectionIndicator, { checked: true }),
          indeterminateIcon: createElement(SelectionIndicator, { indeterminate: true }),
        },
      },
      MuiSelect: {
        defaultProps: {
          IconComponent: ChevronDown,
          MenuProps: {
            slotProps: {
              paper: { sx: { mt: '2px', borderRadius: '0px' } },
            },
          },
        },
        styleOverrides: {
          root: {
            fontSize: '12px',
            borderRadius: 0,
            '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
            backgroundColor: c.dropdown,
            '&:hover': { backgroundColor: 'action.hover' },
            '&.Mui-focused': {
              backgroundColor: c.dropdown,
              boxShadow: `0 0 0 1px ${fieldAccent} inset`,
            },
          },
          select: {
            padding: '6px 10px',
            '&.MuiSelect-outlined': { paddingRight: 32 },
          },
          icon: {
            width: 16,
            height: 16,
            top: 'calc(50% - 8px)',
            right: 8,
            color: menuInk,
            opacity: 0.76,
            pointerEvents: 'none',
            '&.Mui-disabled': { opacity: 0.38 },
          },
        },
      },
      MuiAlert: {
        defaultProps: {
          iconMapping: {
            success: createElement(CircleCheck, { size: "1em" }),
            info: createElement(CircleInfo, { size: "1em" }),
            warning: createElement(CircleWarning, { size: "1em" }),
            error: createElement(CircleClose, { size: "1em" }),
          },
          slots: { closeIcon: Close },
        },
      },
      MuiAutocomplete: {
        defaultProps: {
          clearIcon: createElement(Close, { size: "1em" }),
          popupIcon: createElement(ChevronDown, { size: "1em" }),
        },
        styleOverrides: {
          paper: desktopControls.popup,
          listbox: { padding: "3px 0", "& .MuiAutocomplete-option": desktopControls.option },
          popupIndicator: { width: 24, height: 24, color: menuInk, "& svg": { width: 16, height: 16 } },
        },
      },
      MuiSlider: {
        styleOverrides: {
          root: {
            height: 2,
            padding: '13px 0',
            color: c.accent,
            borderRadius: 0,
          },
          rail: {
            opacity: 0.24,
            backgroundColor: c.border,
          },
          track: {
            height: 2,
            border: 'none',
          },
          thumb: {
            width: 12,
            height: 12,
            borderRadius: 0,
            boxShadow: 'none',
            border: '1.5px solid',
            borderColor: c.accent,
            backgroundColor: c.dropdown,
            transition: 'box-shadow var(--duration-fast)',
            '&::after': { borderRadius: 0 },
            '&:hover, &.Mui-focusVisible': {
              boxShadow: `0 0 0 6px color-mix(in srgb, ${c.accent} 16%, transparent)`,
            },
            '&.Mui-active': {
              boxShadow: `0 0 0 8px color-mix(in srgb, ${c.accent} 20%, transparent)`,
            },
          },
          valueLabel: {
            backgroundColor: c.dropdown,
            color: c.text,
            border: '1px solid',
            borderColor: c.border,
            borderRadius: 0,
            fontSize: '10px',
            padding: '2px 6px',
            boxShadow: 'none',
            '&::before': { display: 'none' },
          },
          mark: {
            backgroundColor: c.border,
            height: 6,
            width: 1,
          },
          markActive: {
            backgroundColor: c.accent,
            opacity: 0.6,
          },
        },
      },
      MuiRadio: {
        defaultProps: {
          icon: createElement(SelectionIndicator),
          checkedIcon: createElement(SelectionIndicator, { checked: true }),
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: {
            width: 36,
            height: 22,
            padding: 0,
            flexShrink: 0,
            margin: '4px 8px',
            '&.MuiSwitch-sizeSmall': { width: 36, height: 22, padding: 0 },
            '& .MuiSwitch-switchBase': { padding: 3, width: 22, height: 22, margin: 0, boxSizing: 'border-box' },
            '& .MuiSwitch-thumb': { width: 16, height: 16, borderRadius: 0, boxSizing: 'border-box' },
            '& .MuiSwitch-switchBase.Mui-checked': { transform: 'translateX(14px)' },
          },
          track: {
            borderRadius: 0,
            boxSizing: 'border-box',
            border: '1px solid',
            borderColor: c.border,
            backgroundColor: `color-mix(in srgb, ${uiMuted} 8%, transparent)`,
            opacity: 1,
          },
          thumb: {
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.16)',
            width: 16,
            height: 16,
            borderRadius: 0,
            backgroundColor: uiMuted,
            transition: 'background-color var(--duration-normal) var(--ease-glide)',
          },
          switchBase: {
            padding: 3,
            transition: 'transform var(--duration-normal) var(--ease-glide)',
            '&.Mui-disabled': { opacity: 0.45 },
            '&.Mui-checked': {
              transform: 'translateX(14px)',
              color: automaticInk(uiAccent),
              '& .MuiSwitch-thumb': { backgroundColor: automaticInk(uiAccent) },
              '& + .MuiSwitch-track': {
                backgroundColor: uiAccent,
                borderColor: uiAccent,
                opacity: 1,
              },
              '&.Mui-disabled + .MuiSwitch-track': {
                opacity: 0.5,
              },
            },
            '&.Mui-focusVisible .MuiSwitch-thumb': {
              outline: `2px solid ${uiAccent}`,
              outlineOffset: 3,
            },
          },
        },
      },
    },
  });
}

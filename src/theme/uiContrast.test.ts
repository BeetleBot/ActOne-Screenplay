import { expect, it } from "vitest";
import { compileTheme, contrast, automaticInk } from "./paletteEngine";
import { createActOneTheme, getEditorVars, themes } from "./muiTheme";

it("keeps shared accent controls and secondary labels visible on saturated surfaces", () => {
  for (const surface of ["#0055ff", "#777777", "#ffffff", "#111111", "#ffe600"]) {
    const colors = compileTheme({ interface: surface, accent: surface, paper: "#fff8e8" });
    const theme = createActOneTheme({ id: "test", name: "Test", desc: "", category: "custom", isDark: false, colors });
    expect(contrast(theme.palette.primary.main, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.palette.primary.contrastText, theme.palette.primary.main)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme.palette.text.secondary, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(automaticInk(colors.accent), colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(theme.palette.background.paper).toBe(colors.sidebar);
  }
});

it("composites imported alpha fields and resolves their labels without throwing", () => {
  const colors = { ...compileTheme({ interface: "#0055ff", accent: "#0055ff", paper: "#fff8e8" }), dropdown: "rgba(255,255,255,0.1)", dropdownText: "rgba(255,255,255,0.5)" };
  const theme = createActOneTheme({ id: "test", name: "Test", desc: "", category: "custom", isDark: false, colors });
  expect(() => getEditorVars({ id: "alpha", name: "Alpha", desc: "", category: "custom", isDark: false, colors: { ...colors, textSecondary: "rgba(255,255,255,0.54)" } })).not.toThrow();
  expect(theme.palette.primary.main).toMatch(/^#/);
  expect(theme.palette.text.secondary).toMatch(/^#/);
});

it("derives window chrome from the active interface independently of the paper", () => {
  for (const surface of ["#17181a", "#f7f7f7", "#777777", "#004455"]) {
    const colors = compileTheme({ interface: surface, accent: "#427cff", paper: "#fff8e8" });
    const vars = getEditorVars({ id: "test", name: "Test", desc: "", category: "custom", isDark: false, colors });
    for (const key of ["--surface-titlebar", "--surface-activitybar", "--surface-panel-header"] as const) {
      expect(contrast(vars["--status-ink"], vars[key])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.text, vars[key])).toBeGreaterThanOrEqual(4.5);
    }
    expect(vars["--bg-editor-wrapper"]).toBe("#fff8e8");
  }
});

it("can initialize every built-in window theme at startup", () => {
  for (const theme of themes) {
    const vars = getEditorVars(theme);
    expect(vars["--surface-titlebar"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(createActOneTheme(theme).components?.MuiCssBaseline?.styleOverrides).toContain("--surface-titlebar:");
  }
});

it("keeps pitch-white and pitch-black surfaces pure white and pure black", () => {
  for (const [id, expected] of [
    ["pitch-white", "#ffffff"],
    ["pitch-black", "#000000"],
    ["pitch-adaptive", "#ffffff"],
  ] as const) {
    const theme = themes.find(t => t.id === id);
    expect(theme).toBeDefined();
    expect(theme!.colors.editor).toBe(expected);
    expect(theme!.colors.sidebar).toBe(expected);
    expect(theme!.colors.dropdown).toBe(expected);

    const vars = getEditorVars(theme!);
    for (const key of [
      "--bg-app",
      "--bg-sidebar",
      "--bg-editor-wrapper",
      "--bg-dropdown",
      "--surface-titlebar",
      "--surface-activitybar",
      "--surface-panel-header",
      "--titlebar-bg",
    ] as const) {
      expect(vars[key], `${id} ${key}`).toBe(expected);
    }
    expect(contrast(vars["--status-ink"], vars["--surface-titlebar"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(theme!.colors.text, vars["--surface-titlebar"])).toBeGreaterThanOrEqual(4.5);
  }
});

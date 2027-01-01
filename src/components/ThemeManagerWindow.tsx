import { DesktopSelect } from "./ui/DesktopSelect";
import { WindowFrame } from "./ui/WindowFrame";
import { SelectionIndicator } from "./SelectionIndicator";
import { LiveThemeHelp } from "./LiveThemeHelp";
import React, { useState, useEffect, useMemo } from "react";
import { Box, ButtonBase, Typography, IconButton, Button, MenuItem, TextField } from "@mui/material";
import { ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { TitleBar } from "./TitleBar";
import { createActOneTheme, themes, THEME_CATEGORIES, type ThemeColors } from "../theme";
import { resolveThemeConfig } from "../theme/themeUtils";
import { defaultLiveSource, normalizeLiveIntensity, normalizeLiveSource, initThemeEngine, setThemeState as engineSetTheme, onThemeChanged, getInitialThemeId, getInitialCustomThemes, type LiveIntensity } from "../theme/ThemeEngine";
import { AddIcon, DeleteIcon, DownloadIcon, UploadIcon } from "./Icons";
import { invoke } from "@tauri-apps/api/core";
import { ThemePresetTile } from "./ThemePresetTile";
import { ThemeSwatch } from "./ThemeSwatch";
import { ThemeRecipeEditor } from "./ThemeRecipeEditor";
import { compileTheme, themeIsDark } from "../theme/paletteEngine";
import { ThemeManagerPreview } from "./ThemeManagerPreview";
import { WindowResizeHandles } from "./WindowResizeHandles";
import { completeCustomColors, exportTheme, importTheme } from "../theme/themeUtils";
import { confirmDialog } from "../utils/dialog";

const EMPTY_COLORS = compileTheme({ interface: "#f1f2f4", accent: "#7659a6", paper: "#fffcf5" });

interface CustomTheme {
  id: string; name: string; isDark: boolean; colors: ThemeColors;
}



export const ThemeManagerWindow: React.FC = () => {
  const isWindows = defaultLiveSource() === "windows";
  const [showLiveHelp, setShowLiveHelp] = useState(false);
  const [liveMode, setLiveMode] = useState("workspace");
  const [liveIntensity, setLiveIntensity] = useState<LiveIntensity>("balanced");
  const [liveStatus, setLiveStatus] = useState("waiting");
  const [pywalPath, setPywalPath] = useState("");
  const [liveSource, setLiveSource] = useState<string>(defaultLiveSource);
  const [themeId, setThemeId] = useState(() => getInitialThemeId());
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>(() => getInitialCustomThemes() as CustomTheme[]);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ThemeColors>({ ...EMPTY_COLORS });
  const [formName, setFormName] = useState("");
  const [formIsDark, setFormIsDark] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    void initThemeEngine();
    return onThemeChanged((state) => {
      setThemeId(state.themeId);
      setLiveSource(normalizeLiveSource(state.liveSource));
      setLiveMode(state.liveMode ?? "workspace");
      setLiveIntensity(normalizeLiveIntensity(state.liveIntensity));
      setLiveStatus(state.liveStatus ?? "waiting");
      setPywalPath(state.livePywalPath ?? "");
      try { setCustomThemes(JSON.parse(state.customThemes)); } catch { setCustomThemes([]); }
    });
  }, []);

  const setTheme = (id: string) => {
    setThemeId(id);
    engineSetTheme({ themeId: id });
  };

  const resetForm = () => {
    setForm({ ...EMPTY_COLORS });
    setFormName("");
    setFormIsDark(false);
    setEditingId(null);
    setShowForm(false);
  };

  const startCreate = () => {
    setForm({ ...EMPTY_COLORS });
    setFormName("");
    setFormIsDark(false);
    setEditingId(null);
    setShowForm(true);
  };

  const startEdit = (ct: CustomTheme) => {
    const full = completeCustomColors(ct.colors, ct.isDark);
    setFormName(ct.name);
    setFormIsDark(ct.isDark);
    setForm({ ...full, app: full.app ?? full.editor, editorText: full.editorText ?? full.text });
    setEditingId(ct.id);
    setShowForm(true);
  };

  const applyPreset = (preset: { name: string; colors: { sidebar: string; editor: string; accent: string } }) => {
    setFormName(preset.name);
    const colors = compileTheme({ interface: preset.colors.sidebar, accent: preset.colors.accent, paper: preset.colors.editor });
    setFormIsDark(themeIsDark(colors));
    setForm(colors);
  };

  const handleExportTheme = async (theme: CustomTheme) => {
    try {
      const payload = exportTheme(theme);

      if (!(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window)) return;
      await invoke("save_theme_dialog", {
        content: payload,
        defaultName: `${theme.name}.actheme`
      });
    } catch (err) {
      console.error("Failed to export theme", err);
      alert("Failed to export theme.");
    }
  };

  const handleImportTheme = async () => {
    try {
      if (!(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window)) return;
      const result = await invoke<{ path: string; content: string } | null>("import_theme_dialog");
      if (!result) return;

      const newTheme = importTheme(result.content);

      const updated = [...customThemes, newTheme];
      setCustomThemes(updated);
      engineSetTheme({ customThemes: JSON.stringify(updated) });
    } catch (err) {
      console.error("Theme import failed", err);
      alert("Failed to import theme.");
    }
  };

  const handleSave = () => {
    if (!formName.trim()) return;
    const full = completeCustomColors(form, formIsDark);
    let updated: CustomTheme[];
    if (editingId) {
      updated = customThemes.map(t => t.id === editingId ? { ...t, name: formName.trim(), isDark: formIsDark, colors: full } : t);
      if (themeId === editingId) setTheme(editingId);
    } else {
      const id = formName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now().toString(36);
      updated = [...customThemes, { id, name: formName.trim(), isDark: formIsDark, colors: full }];
    }
    setCustomThemes(updated);
    engineSetTheme({ customThemes: JSON.stringify(updated) });
    resetForm();
  };

  const handleDelete = async (id: string) => {
    const isConfirmed = await confirmDialog("Delete this custom theme? This cannot be undone.", { kind: "warning" });
    if (!isConfirmed) return;
    const updated = customThemes.filter(t => t.id !== id);
    setCustomThemes(updated);
    engineSetTheme({ customThemes: JSON.stringify(updated) });
    if (themeId === id) setTheme("light");
  };

  const currentThemeConfig = useMemo(() => resolveThemeConfig(themeId, customThemes, systemDark), [themeId, customThemes, systemDark]);
  const muiTheme = useMemo(() => createActOneTheme(currentThemeConfig, 100), [currentThemeConfig]);
  const previewConfig = useMemo(() => showForm ? { ...currentThemeConfig, name: formName, colors: form, isDark: formIsDark } : currentThemeConfig, [showForm, currentThemeConfig, formName, form, formIsDark]);

  const handleClose = async () => {
    try {
      if (!(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window)) { window.close(); return; }
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } catch { window.close(); }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <MuiThemeProvider theme={muiTheme}>
      <CssBaseline />
      <WindowFrame>
        <TitleBar title="Theme Manager" onClose={handleClose} />
        <WindowResizeHandles />
        <Box sx={{ flex: 1, display: "flex", gap: 0, p: 0, minHeight: 0, overflow: "auto",
          "@media (max-width: 680px)": {
            flexDirection: "column", p: 1,
            "& > div": { width: "100%", minWidth: 0, flex: "0 0 auto", height: "max(260px, 55%)" },
            "& > div:last-child": { height: "max(360px, 90%)" },
          } }}>
          {/* Left pane */}
          <Box sx={{
            width: "34%", flex: "0 0 34%", minWidth: 300, display: "flex", flexDirection: "column",
            borderRight: "1px solid var(--separator-strong)", p: 1.5, minHeight: 0, "@media (max-width: 680px)": { borderRight: 0, borderBottom: "1px solid var(--separator-strong)" },
          }}>
            {showForm ? (
              <Box sx={{ flex: 1, display: "flex", flexDirection: "column", overflow: "auto", animation: "actone-fade var(--duration-normal) var(--ease-glide) both" }}>
                <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", letterSpacing: 0.5, mb: 1.25, display: "block" }}>
                  {editingId ? "EDIT THEME" : "CREATE THEME"}
                </Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, mb: 1.5 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 11, color: "text.secondary" }}>THEME NAME</Typography>
                  <TextField size="small" fullWidth slotProps={{ htmlInput: { "aria-label": "Theme name" } }} value={formName} onChange={(e) => setFormName(e.target.value)}
                    sx={{ "& .MuiOutlinedInput-notchedOutline": { border: "none" }, bgcolor: "action.hover", "&:hover": { bgcolor: "action.selected" }, "& .MuiOutlinedInput-input": { py: 0.6, px: 1.25, fontSize: 12 } }}
                  />
                </Box>
                <Typography variant="caption" sx={{ display: "block", fontWeight: 600, mb: 1, color: "text.secondary", fontSize: "10px", letterSpacing: "0.05em" }}>PRESETS</Typography>
                <Box sx={{ display: "flex", gap: 0.75, mb: 2, flexWrap: "wrap" }}>
                  {themes.filter(t => t.category === "editorial" || t.category === "solarized").map(p => (
                    <ThemePresetTile key={p.name} name={p.name} colors={p.colors} selected={form.sidebar.toLowerCase() === p.colors.sidebar && form.editor.toLowerCase() === p.colors.editor && form.accent.toLowerCase() === p.colors.accent} onSelect={() => applyPreset(p)} />
                  ))}
                </Box>
                <ThemeRecipeEditor key={editingId ?? "new"} colors={form} onChange={colors => { setForm(colors); setFormIsDark(themeIsDark(colors)); }} />
                <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", mt: 2.5, position: "sticky", bottom: 0, bgcolor: "background.paper", py: 1 }}>
                  <Button size="small" variant="outlined" color="inherit" onClick={resetForm} sx={{ fontSize: 11 }}>Cancel</Button>
                  <Button size="small" variant="contained" color="primary" onClick={handleSave} disabled={!formName.trim()} sx={{ fontSize: 11 }}>{editingId ? "Update" : "Save"}</Button>
                </Box>
              </Box>
            ) : (
              <Box component="nav" aria-label="Theme library" sx={{ flex: 1, overflow: "auto", pr: 0.5, animation: "actone-fade var(--duration-normal) var(--ease-glide) both" }}>
                {THEME_CATEGORIES.map(cat => {
                  const catThemes = themes.filter(t => t.category === cat.category);
                  return (
                    <Box key={cat.label} sx={{ mb: 1.5 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", letterSpacing: 0.5, mb: 0.75, display: "block" }}>{cat.label}</Typography>
                      {catThemes.map(t => {
                        const selected = themeId === t.id;
                        const colors = t.id === "live" ? customThemes.find(item => item.id === "live")?.colors ?? t.colors : t.colors;
                        return (
                          <ButtonBase key={t.id} aria-pressed={selected} onClick={() => setTheme(t.id)}
                            sx={{ width: "100%", justifyContent: "flex-start", gap: 1.5, px: 1.25, py: 0.875, mb: 0.25,
                              bgcolor: selected ? "action.selected" : "transparent",
                              "&:hover": { bgcolor: selected ? "action.selected" : "action.hover" },
                              "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
                              transition: "var(--motion-interactive)" }}>
                            <Box sx={{ width: 42, height: 32, p: "2px", flexShrink: 0, border: "1px solid", borderColor: "divider", boxSizing: "border-box" }}>
                              <ThemeSwatch themeId={t.id} colors={colors} />
                            </Box>
                            <Typography sx={{ flex: 1, textAlign: "left", fontWeight: selected ? 650 : 500, fontSize: 13 }}>{t.name}</Typography>
                            <SelectionIndicator checked={selected} fontSize="small" />
                          </ButtonBase>
                        );
                      })}
                    </Box>
                  );
                })}
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mt: 2, mb: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10, color: "text.secondary", letterSpacing: 0.5, display: "block" }}>CUSTOM THEMES</Typography>
                  <Box sx={{ display: "flex", gap: 0.5 }}>
                    <Button size="small" startIcon={<UploadIcon sx={{ fontSize: 14 }} />} onClick={handleImportTheme} sx={{ fontSize: 11 }}>Import</Button>
                    <Button size="small" startIcon={<AddIcon sx={{ fontSize: 14 }} />} onClick={startCreate} sx={{ fontSize: 11 }}>Create</Button>
                  </Box>
                </Box>
                {!customThemes.some(t => t.id !== "live") && (
                  <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", py: 2, fontSize: "0.8rem", fontStyle: "italic" }}>No custom themes yet.</Typography>
                )}
                {customThemes.filter(t => t.id !== "live").map(ct => {
                  const isActive = themeId === ct.id;
                  return (
                    <Box key={ct.id} sx={{ display: "flex", alignItems: "center", gap: 1, p: 1, mb: 0.5, cursor: "pointer", border: "2px solid", borderColor: isActive ? "primary.main" : "transparent", bgcolor: isActive ? "action.selected" : "transparent", "&:hover": { bgcolor: "action.hover" }, transition: "var(--motion-interactive)" }} onClick={() => setTheme(ct.id)}>
                      <Box sx={{ width: 42, height: 32, p: "2px", flexShrink: 0, border: "1px solid", borderColor: "divider", boxSizing: "border-box" }}>
                        <ThemeSwatch themeId={ct.id} colors={ct.colors} />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 0.5, fontSize: 12 }}>
                          <SelectionIndicator checked={isActive} fontSize="small" />{ct.name}
                        </Typography>
                      </Box>
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleExportTheme(ct); }} title="Export Theme (.actheme)" sx={{ color: "text.secondary"}}>
                        <DownloadIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); startEdit(ct); }} sx={{ color: "text.secondary"}}>
                        <Typography variant="caption" sx={{ fontWeight: 700, fontSize: "0.65rem" }}>EDIT</Typography>
                      </IconButton>
                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDelete(ct.id); }} sx={{ color: "text.secondary"}}>
                        <DeleteIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Box>
                  );
                })}
              </Box>
            )}
          </Box>
          {/* Right pane: preview */}
          <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", p: 1.5, minHeight: 0 }}>
            {!showForm && themeId === "live" && (
              <Box component="section" aria-label="Live Theme settings" sx={{ flexShrink: 0, maxHeight: "55%", overflow: "auto",
                p: 1.5, mb: 1.5, bgcolor: "action.hover" }}>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography variant="subtitle2">Live Theme</Typography>
                    {isWindows && (
                      <Typography variant="caption" sx={{ px: 0.75, py: 0.25, border: "1px solid", borderColor: "divider", color: "text.secondary" }}>
                        Windows Accent
                      </Typography>
                    )}
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }} aria-label="Live palette colours">
                      {([
                        ["Interface", currentThemeConfig.colors.sidebar],
                        ["Paper", currentThemeConfig.colors.editor],
                        ["Accent", currentThemeConfig.colors.accent],
                      ] as const).map(([label, color]) => (
                        <Box key={label} title={`${label}: ${color}`} sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                          <Box sx={{ width: 12, height: 12, bgcolor: color, border: "1px solid", borderColor: "divider" }} />
                          <Typography variant="caption" sx={{ fontSize: 10, fontFamily: "monospace", color: "text.secondary" }}>{label}</Typography>
                        </Box>
                      ))}
                    </Box>
                    <Typography role="status" variant="caption" color="text.secondary">
                      {liveStatus === "connected" ? "Connected" : liveStatus === "invalid" ? "Invalid palette · keeping last colours" : "Waiting for palette"}
                    </Typography>
                  </Box>
                </Box>
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(175px, 100%), 1fr))", gap: 1.5 }}>
                    {!isWindows && (
                      <DesktopSelect fullWidth caption="Live Theme source" value={liveSource}
                        onChange={e => { setLiveSource(e.target.value); void engineSetTheme({ liveSource: e.target.value }); }}>
                        <MenuItem value="file">Matugen</MenuItem>
                        <MenuItem value="pywal">Pywal / Pywal16</MenuItem>
                      </DesktopSelect>
                    )}
                    {!isWindows && liveSource === "pywal" && (
                      <TextField fullWidth size="small" label="Pywal palette path" value={pywalPath}
                        placeholder="Default: ~/.cache/wal/colors.json" sx={{ gridColumn: "1 / -1", order: 1 }}
                        onChange={e => setPywalPath(e.target.value)}
                        onBlur={() => void engineSetTheme({ livePywalPath: pywalPath.trim() })}
                        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.querySelector("input")?.blur(); }}
                        helperText="Optional absolute path to colors.json" />
                    )}
                    <DesktopSelect fullWidth caption="Synchronize" value={liveMode}
                      onChange={e => { setLiveMode(e.target.value); void engineSetTheme({ liveMode: e.target.value }); }}>
                      <MenuItem value="workspace">Entire workspace</MenuItem>
                      <MenuItem value="interface">Interface only</MenuItem>
                      <MenuItem value="accent">Accent only</MenuItem>
                    </DesktopSelect>
                    {isWindows && (
                      <DesktopSelect fullWidth caption="Intensity" value={liveIntensity}
                        onChange={e => { const val = normalizeLiveIntensity(e.target.value); setLiveIntensity(val); void engineSetTheme({ liveIntensity: val }); }}>
                        <MenuItem value="subtle">Subtle</MenuItem>
                        <MenuItem value="balanced">Balanced</MenuItem>
                        <MenuItem value="vivid">Vivid</MenuItem>
                      </DesktopSelect>
                    )}
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 1 }}>
                    {typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && (
                      <Box sx={{ display: "contents" }}>
                        <Button size="small" onClick={() => void invoke("reload_live_theme").catch(console.error)}>Reload</Button>
                        {!isWindows && liveSource === "file" && (
                          <Button size="small" onClick={() => void invoke<string>("live_theme_folder").then(path => invoke("open_folder", { path })).catch(console.error)}>Open theme folder</Button>
                        )}
                      </Box>
                    )}
                    <Button size="small" aria-expanded={showLiveHelp} onClick={() => setShowLiveHelp(v => !v)}>{showLiveHelp ? "Hide integration guide" : "Integration guide"}</Button>
                </Box>
                {showLiveHelp && <Box sx={{ mt: 1, animation: "actone-fade var(--duration-normal) var(--ease-glide)" }}><LiveThemeHelp platform={isWindows ? "windows" : "linux"} /></Box>}
              </Box>
            )}
            <Box sx={{ flex: 1, minHeight: 0 }}>
              <ThemeManagerPreview config={previewConfig} draft={showForm} />
            </Box>
          </Box>
        </Box>
      </WindowFrame>
    </MuiThemeProvider>
  );
};

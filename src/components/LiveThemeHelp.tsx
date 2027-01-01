import { Box, Typography } from "@mui/material";
import { defaultLiveSource } from "../theme/ThemeEngine";

const template = `{
  "version": 1,
  "name": "Matugen",
  "colors": {
    "interface": "{{colors.surface_container.default.hex}}",
    "paper": "{{colors.surface.default.hex}}",
    "accent": "{{colors.primary.default.hex}}"
  }
}`;

const config = `[templates.actone]
input_path = "~/.config/matugen/templates/actone.actheme"
output_path = "~/.config/actone/live.actheme"`;

export function LiveThemeHelp({ platform }: { platform?: "windows" | "linux" }) {
  const isWindows = (platform ?? (defaultLiveSource() === "windows" ? "windows" : "linux")) === "windows";
  return (
    <Box sx={{ display: "grid", gap: 1.5, overflowWrap: "anywhere" }}>
      <Typography variant="subtitle2">Connect Live Theme</Typography>
      <Typography variant="body2">Choose Auto → Live Theme, then open Theme Manager and adjust Live Theme controls above the preview on the right. Changes apply to all open windows as soon as the palette is ready.</Typography>
      {isWindows ? (
        <>
          <Typography variant="subtitle2">Windows Accent</Typography>
          <Typography variant="body2">On Windows, Live Theme uses your Windows Accent colour and light or dark mode automatically. Open Windows Settings → Personalization → Colors to choose appearance and an accent colour. Automatic wallpaper accents also refresh ActOne when Windows updates them. Use Intensity to control how strongly the accent tints surfaces, or Synchronize to keep your previous paper or interface.</Typography>
        </>
      ) : (
        <>
          <Typography variant="subtitle2">Matugen</Typography>
          <Typography variant="body2">Select Matugen. Create ~/.config/matugen/templates/actone.actheme with the following content.</Typography>
          <Box component="pre" sx={{ whiteSpace: "pre-wrap", m: 0, p: 1, bgcolor: "action.hover"}}>{template}</Box>
          <Typography variant="body2">Add this section to Matugen's config.toml.</Typography>
          <Box component="pre" sx={{ whiteSpace: "pre-wrap", m: 0, p: 1, bgcolor: "action.hover"}}>{config}</Box>
          <Typography variant="body2">Run matugen image ~/Pictures/wallpaper.jpg whenever your wallpaper changes.</Typography>
          <Typography variant="subtitle2">Pywal / Pywal16</Typography>
          <Typography variant="body2">Select Pywal / Pywal16 in Theme Manager. Run wal -i ~/Pictures/wallpaper.jpg. ActOne reads ~/.cache/wal/colors.json (or $XDG_CACHE_HOME/wal/colors.json) automatically. For a nonstandard cache directory, enter the absolute path to colors.json in Theme Manager. Background supplies the workspace and paper, with subtle separation, and color4 supplies the accent.</Typography>
        </>
      )}
    </Box>
  );
}

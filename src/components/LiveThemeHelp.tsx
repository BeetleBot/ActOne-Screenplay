import { Box, Typography } from "@mui/material";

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

export function LiveThemeHelp() {
  return (
    <Box sx={{ display: "grid", gap: 1.5, overflowWrap: "anywhere" }}>
      <Typography variant="subtitle2">Connect Live Theme</Typography>
      <Typography variant="body2">Choose Classic → Live Theme, then open Theme Manager and select your colour source above the preview on the right. Changes apply to all open windows as soon as the palette is ready.</Typography>
      <Typography variant="subtitle2">Matugen (Linux and Windows)</Typography>
      <Typography variant="body2">Select External file. On Linux, create the file ~/.config/matugen/templates/actone.actheme with the following content.</Typography>
      <Box component="pre" sx={{ whiteSpace: "pre-wrap", m: 0, p: 1, bgcolor: "action.hover", borderRadius: 1 }}>{template}</Box>
      <Typography variant="body2">Add this section to Matugen's config.toml. On Windows, use absolute paths for the template and %APPDATA%/actone/live.actheme.</Typography>
      <Box component="pre" sx={{ whiteSpace: "pre-wrap", m: 0, p: 1, bgcolor: "action.hover", borderRadius: 1 }}>{config}</Box>
      <Typography variant="body2">Run matugen image ~/Pictures/wallpaper.jpg on Linux, or use your wallpaper's Windows path. Repeat whenever your wallpaper changes.</Typography>
      <Typography variant="subtitle2">Pywal / Pywal16</Typography>
      <Typography variant="body2">Select Pywal / Pywal16 in Theme Manager. Run wal -i ~/Pictures/wallpaper.jpg. ActOne reads ~/.cache/wal/colors.json (or $XDG_CACHE_HOME/wal/colors.json) automatically. For a nonstandard cache directory, enter the absolute path to colors.json in Theme Manager. Background supplies the workspace and paper, with subtle separation, and color4 supplies the accent.</Typography>
      <Typography variant="subtitle2">Windows Accent</Typography>
      <Typography variant="body2">Live Theme defaults to Windows Accent on Windows and External file (Matugen) on Linux. ActOne remembers your source selection. Open Windows Settings → Personalization → Colors to choose light or dark appearance and an accent colour. Automatic wallpaper accents also refresh ActOne when Windows updates them. Choose Interface only to retain your previous writing paper, or Accent only to retain both paper and interface.</Typography>
      <Typography variant="subtitle2">External scripts</Typography>
      <Typography variant="body2">Write a JSON palette with version 1, a name, and interface, paper and accent hex colours inside colors. Save it as ~/.config/actone/live.actheme on Linux or %APPDATA%/actone/live.actheme on Windows. Missing or incomplete palettes keep the last valid colours until the next successful save.</Typography>
    </Box>
  );
}

import { Box, ButtonBase, Typography } from "@mui/material";
import { ThemeSwatch } from "./ThemeSwatch";

export interface ThemePresetTileProps {
  name: string;
  colors: { sidebar: string; editor: string; accent: string };
  selected: boolean;
  onSelect: () => void;
}

export function ThemePresetTile({ name, colors, selected, onSelect }: ThemePresetTileProps) {
  return <ButtonBase aria-label={`Use ${name} preset`} aria-pressed={selected} onClick={onSelect} sx={{ width: 56, flexShrink: 0, borderRadius: "8px", border: "1px solid", borderColor: selected ? "primary.main" : "divider", display: "flex", flexDirection: "column", overflow: "hidden", "&:hover": { borderColor: "primary.main", transform: "translateY(-1px)" }, "&:active": { transform: "scale(.97)" }, transition: "var(--motion-interactive)" }}>
    <Box role="img" aria-label={`${name} palette preview`} sx={{ width: "100%", height: 40, flexShrink: 0, bgcolor: colors.sidebar, p: "2px", boxSizing: "border-box" }}>
      <ThemeSwatch themeId={`preset-${name}`} colors={colors} />
    </Box>
    <Typography sx={{ fontSize: 10, py: 0.5, bgcolor: "background.paper", color: "text.primary", width: "100%" }}>{name}</Typography>
  </ButtonBase>;
}

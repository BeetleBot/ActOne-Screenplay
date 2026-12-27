import { Box, ButtonBase, Tooltip } from "@mui/material";
import { ADAPTIVE_THEME_META, type ThemeColors } from "../theme";
import { automaticInk } from "../theme/paletteEngine";
import { AutoAwesomeIcon } from "./WelcomeIcons";

interface ThemeSwatchProps {
  themeId: string;
  colors: Pick<ThemeColors, "sidebar" | "editor" | "accent">;
}

interface ThemeSwatchButtonProps extends ThemeSwatchProps {
  name: string;
  selected: boolean;
  onSelect: () => void;
}

export function ThemeSwatch({ themeId, colors }: ThemeSwatchProps) {
  const adaptive = ADAPTIVE_THEME_META[themeId];
  const frame = {
    display: "block", width: "100%", height: "100%", position: "relative",
    overflow: "hidden", borderRadius: "6px", boxSizing: "border-box",
    boxShadow: "inset 0 0 0 1px rgba(127,127,127,.22)",
  } as const;

  if (themeId === "live") {
    return <Box component="span" aria-hidden data-theme-swatch="live" sx={{
      ...frame,
      display: "grid", placeItems: "center",
      backgroundImage: "linear-gradient(145deg, #f3a67d 0%, #efd37a 20%, #79cf9e 38%, #67c5db 54%, #7989e4 70%, #b98cdb 85%, #e991b6 100%)",
    }}>
      <Box component="span" sx={{
        display: "grid", placeItems: "center", width: 18, height: 18, borderRadius: "50%",
        color: "#292638", bgcolor: "rgba(255,255,255,.78)", boxShadow: "0 1px 3px rgba(0,0,0,.16)",
      }}>
        <AutoAwesomeIcon sx={{ fontSize: 12 }} />
      </Box>
    </Box>;
  }

  if (adaptive) {
    return <Box component="span" aria-hidden data-theme-swatch={themeId} sx={{
      ...frame, display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr",
    }}>
      {[[adaptive.splitLightBg, adaptive.splitLightDot], [adaptive.splitDarkBg, adaptive.splitDarkDot]].map(([background, accent], index) => (
        <Box component="span" key={index} sx={{ bgcolor: background, display: "grid", placeItems: "center" }}>
          <Box component="span" sx={{
            width: 8, height: 8, borderRadius: "50%", bgcolor: accent,
            boxShadow: `0 0 0 1px color-mix(in srgb, ${automaticInk(background)} 25%, transparent)`,
          }} />
        </Box>
      ))}
    </Box>;
  }

  return <Box component="span" aria-hidden data-theme-swatch={themeId} sx={{
    ...frame, bgcolor: colors.editor,
  }}>
    <Box component="span" sx={{
      position: "absolute", inset: "0 auto 0 0", width: "35%", bgcolor: colors.sidebar,
      boxShadow: "1px 0 0 rgba(127,127,127,.18)",
    }} />
    <Box component="span" sx={{
      position: "absolute", left: "67.5%", top: "50%", transform: "translate(-50%, -50%)",
      width: "36%", aspectRatio: "1", maxHeight: "65%", borderRadius: "50%", bgcolor: colors.accent,
      boxShadow: `0 0 0 1px color-mix(in srgb, ${automaticInk(colors.editor)} 16%, transparent)`,
    }} />
  </Box>;
}

export function ThemeSwatchButton({ name, themeId, colors, selected, onSelect }: ThemeSwatchButtonProps) {
  return <Tooltip title={name} placement="top">
    <ButtonBase aria-label={name} aria-pressed={selected} onClick={onSelect} sx={{
      position: "relative", width: 36, height: 32, flex: "0 0 36px", p: "2px", boxSizing: "border-box",
      borderRadius: "8px", border: "1px solid", borderColor: selected ? "primary.main" : "divider",
      bgcolor: selected ? "action.selected" : "background.paper",
      boxShadow: (theme) => selected ? `0 0 0 1px ${theme.palette.primary.main}` : "0 1px 2px rgba(0,0,0,.06)",
      "&:hover": { borderColor: "primary.main", transform: "translateY(-1px)" },
      "&:active": { transform: "scale(.97)" },
      "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
      transition: "var(--motion-interactive)",
    }}>
      <ThemeSwatch themeId={themeId} colors={colors} />
    </ButtonBase>
  </Tooltip>;
}

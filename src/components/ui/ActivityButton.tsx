import { ButtonBase, styled } from "@mui/material";
import { desktopMetrics } from "../../theme/desktopMetrics";
import { desktopSurfaces } from "../../theme/desktopSurfaces";

export const ActivityButton = styled(ButtonBase)(({ theme }) => ({
  boxSizing: "border-box",
  width: "100%",
  height: desktopMetrics.title,
  flexShrink: 0,
  padding: 0,
  borderRadius: 0,
  borderBottom: desktopSurfaces.divider,
  cursor: "default",
  color: theme.palette.text.secondary,
  "&:hover": { color: theme.palette.text.primary, backgroundColor: theme.palette.action.hover },
  "&[aria-pressed=true], &[aria-expanded=true]": {
    color: theme.palette.text.primary,
    backgroundColor: theme.palette.action.selected,
  },
  "&.Mui-disabled": { color: theme.palette.text.disabled },
  "&.Mui-focusVisible": { outlineOffset: -3 },
}));

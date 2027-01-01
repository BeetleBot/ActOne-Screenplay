import { Box, styled } from "@mui/material";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";

export const SettingsSection = styled(Box)({
  minWidth: 0,
  paddingBlock: 14,
  "& + &": { borderTop: surface.divider },
  "& > h3, & > div > h3": {
    fontSize: 13,
    fontWeight: 600,
    margin: "0 0 8px",
    lineHeight: "20px",
  },
  "& .MuiFormControlLabel-root": {
    display: "flex",
    margin: 0,
    minWidth: 0,
    minHeight: 32,
    gap: 8,
    flexDirection: "row-reverse",
    justifyContent: "space-between",
  },
  "& .MuiFormControlLabel-label, & .MuiTypography-body2": { fontSize: 13, lineHeight: 1.45 },
  "& .MuiButton-root": { fontSize: 12, minHeight: 28 },
  "& .MuiSelect-select": { fontSize: 13, minWidth: 0 },
  "& .MuiSlider-root": { display: "block", width: "calc(100% - 16px)", marginInline: 8 },
  "& .MuiSwitch-root": { flexShrink: 0 },
  "& .MuiTypography-root": { overflowWrap: "anywhere" },
});

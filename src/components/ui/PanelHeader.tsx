import { Box, styled } from "@mui/material";
import { desktopControls as controls } from "../../theme/desktopControls";

export const PanelHeader = styled(Box)({
  ...controls.bar,
  justifyContent: "space-between",
  "& > .MuiTypography-root:first-of-type": { fontSize: 13, fontWeight: 600, letterSpacing: 0, textTransform: "none" },
});

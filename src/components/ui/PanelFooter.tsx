import { Box, styled } from "@mui/material";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";
import { desktopControls as controls } from "../../theme/desktopControls";

export const PanelFooter = styled(Box)({
  ...controls.bar,
  borderBottom: 0,
  borderTop: surface.divider,
  justifyContent: "flex-end",
  paddingBlock: 6,
});

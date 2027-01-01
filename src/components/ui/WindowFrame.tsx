import { Box, styled } from "@mui/material";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";

export const WindowFrame = styled(Box)({
  display: "flex",
  flexDirection: "column",
  height: "100%",
  overflow: "hidden",
  backgroundColor: surface.panel,
});

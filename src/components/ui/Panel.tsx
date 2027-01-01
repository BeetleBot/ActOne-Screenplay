import { Paper, styled } from "@mui/material";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";

export const Panel = styled(Paper)({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
  minHeight: 0,
  overflow: "hidden",
  backgroundColor: surface.panel,
  boxShadow: "none",
});

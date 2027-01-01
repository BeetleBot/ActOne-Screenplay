import { DialogActions, styled } from "@mui/material";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";

export const DialogFooter = styled(DialogActions)({
  borderTop: surface.divider,
  padding: "8px 16px",
  backgroundColor: surface.header,
});

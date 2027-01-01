import { ListItemButton, styled } from "@mui/material";
import { desktopControls as controls } from "../../theme/desktopControls";

export const TreeRow = styled(ListItemButton)({
  ...controls.row,
  alignItems: "flex-start",
  paddingInline: 8,
});

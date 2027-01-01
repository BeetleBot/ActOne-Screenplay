import { ListItemButton, styled } from "@mui/material";
import { desktopControls as controls } from "../../theme/desktopControls";

export const ListRow = styled(ListItemButton)({
  ...controls.row,
});

import { ButtonBase, styled } from "@mui/material";
import { desktopMetrics as size } from "../../theme/desktopMetrics";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";

export const StatusBarItem = styled(ButtonBase)({
  height: size.status - 2,
  cursor: "default",
  fontVariantNumeric: "tabular-nums",
  gap: 4,
  paddingInline: 6,
  "& + &": { borderInlineStart: surface.divider },
});

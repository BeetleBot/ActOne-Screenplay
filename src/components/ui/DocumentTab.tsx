import { Box, styled } from "@mui/material";
import { desktopMetrics as size } from "../../theme/desktopMetrics";
import { desktopSurfaces as surface } from "../../theme/desktopSurfaces";

export const DocumentTab = styled(Box)({
  display: "flex",
  alignItems: "center",
  height: size.title,
  paddingInline: 12,
  gap: 8,
  flexShrink: 0,
  minWidth: 116,
  maxWidth: 220,
  cursor: "default",
  fontSize: 13,
  boxShadow: "none",
  borderRight: surface.divider,
  color: "var(--text-muted)",
  "&:hover": { backgroundColor: surface.header },
  "&.active": { backgroundColor: surface.panel, color: "var(--text-main)" },
  "&:not(:hover):not(:focus-within):not(.active) .tab-close": { opacity: 0.45 },
});

import { Box, styled } from "@mui/material";
import { desktopMetrics as size } from "../../theme/desktopMetrics";

export const SettingsRow = styled(Box)({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  flexWrap: "wrap",
  minHeight: size.control,
  "& > .MuiInputBase-root": { flex: "0 1 220px", minWidth: 0, maxWidth: "100%" },
});

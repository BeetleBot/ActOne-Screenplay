import { Box, styled } from "@mui/material";

export const EmptyState = styled(Box)({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  padding: 16,
  color: "var(--text-muted)",
  textAlign: "center",
});

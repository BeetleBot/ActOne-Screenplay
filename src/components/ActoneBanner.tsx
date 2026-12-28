import React from "react";
import { Alert, AlertTitle, Button } from "@mui/material";

interface ActoneBannerProps {
  message?: string;
  saveFileAs?: () => Promise<string | null>;
}

export const ActoneBanner: React.FC<ActoneBannerProps> = ({ message, saveFileAs }) => (
  <Alert
    severity="warning"
    sx={{ mb: 2}}
    action={
      saveFileAs && (
        <Button
          color="warning"
          size="small"
          variant="contained"
          onClick={() => saveFileAs()}
          sx={{ fontWeight: 600, textTransform: "none" }}
        >
          Save as .actone
        </Button>
      )
    }
  >
    <AlertTitle sx={{ fontWeight: 700 }}>Only available on .actone</AlertTitle>
    {message || "This feature requires saving the screenplay as an ActOne Bundle (.actone)."}
  </Alert>
);
import { useEffect, useState } from "react";
import { Snackbar } from "@mui/material";
import { checkStartup } from "./catalog";
import { desktop } from "./registry";

let checking: Promise<string> | undefined;
export function PluginUpdateNotice() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!desktop()) return;
    checking ??= checkStartup()
      .catch(() => "")
      .finally(() => {
        checking = undefined;
      });
    void checking.then(setMessage);
  }, []);
  return <Snackbar open={!!message} message={message} autoHideDuration={8000} onClose={() => setMessage("")} />;
}

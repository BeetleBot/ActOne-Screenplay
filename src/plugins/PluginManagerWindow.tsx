import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CssBaseline,
  Checkbox,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { invoke } from "@tauri-apps/api/core";
import { FolderSimplePlusIcon } from "../components/Icons";
import { TitleBar } from "../components/TitleBar";
import { desktop, usePluginList } from "./registry";

const permissionNames: Record<string, string> = {
  "project.extractSavedBundle": "Extract the saved project into a folder you choose",
};

async function close() {
  if (desktop()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().close();
  } else window.close();
}

export function PluginManagerWindow() {
  const { plugins, error, setError, refresh } = usePluginList();
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const selected = plugins.find((plugin) => plugin.id === selectedId) ?? plugins[0];
  const details = selected?.manifest;

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") void close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  async function toggle(id: string, enabled: boolean) {
    if (!desktop()) return;
    setSelectedId(id);
    setBusy(true);
    setError("");

    try {
      await invoke("plugin_enable", { id, enabled });
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
      <CssBaseline />
      <TitleBar title="Plugin Manager" onClose={close} />
      <Box
        component="main"
        sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, px: 2, pb: 1.5, gap: 1.5 }}
      >
        {error && (
          <Alert severity="error" onClose={() => setError("")}>
            {error}
          </Alert>
        )}
        <Box
          sx={{
            flex: 1,
            minHeight: 78,
            overflow: "auto",
            border: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Table
            stickyHeader
            size="small"
            aria-label="Installed plugins"
            sx={{
              tableLayout: "fixed",
              "& .MuiTableCell-root": { fontSize: 12, py: 0, px: 1.25, height: 32, borderColor: "divider" },
              "& .MuiTableCell-head": {
                height: 26,
                fontSize: 11,
                fontWeight: 600,
                color: "text.secondary",
                bgcolor: "background.default",
                "& + th": { borderLeft: 1, borderColor: "divider" },
              },
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell>Plugin</TableCell>
                <TableCell sx={{ width: 80 }}>Version</TableCell>
                <TableCell sx={{ width: 92 }}>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {plugins.map(({ id, manifest, enabled, status }) => (
                <TableRow
                  key={id}
                  hover
                  selected={selected?.id === id}
                  onClick={() => setSelectedId(id)}
                  sx={{
                    cursor: "default",
                    "&:focus-within": { outline: "1px solid", outlineColor: "primary.main", outlineOffset: -1 },
                  }}
                >
                  <TableCell>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <Checkbox
                        size="small"
                        sx={{ p: 0.75, ml: -0.75 }}
                        checked={enabled}
                        disabled={!manifest || busy || status === "Suspended"}
                        slotProps={{ input: { "aria-label": "Enable " + (manifest?.name ?? id) } }}
                        onChange={(_, checked) => void toggle(id, checked)}
                      />
                      <Box
                        component="button"
                        type="button"
                        aria-pressed={selected?.id === id}
                        aria-controls="plugin-details"
                        title={manifest?.name ?? id}
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          height: 31,
                          textAlign: "left",
                          p: 0,
                          border: 0,
                          background: "transparent",
                          color: "inherit",
                          font: "inherit",
                          fontWeight: 600,
                          overflow: "hidden",
                          whiteSpace: "nowrap",
                          textOverflow: "ellipsis",
                          cursor: "default",
                        }}
                      >
                        {manifest?.name ?? id}
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell>{manifest?.version ?? "—"}</TableCell>
                  <TableCell sx={{ color: enabled ? "text.primary" : "text.secondary" }}>{status}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!plugins.length && !error && (
            <Typography role="status" sx={{ p: 1, fontSize: 12 }}>
              Loading plugins…
            </Typography>
          )}
        </Box>
        <Box
          component="section"
          id="plugin-details"
          aria-label="Plugin details"
          sx={{ overflow: "auto", minHeight: 0, maxHeight: "55%", fontSize: 12, lineHeight: 1.5 }}
        >
          {details && (
            <>
              <Box
                component="dl"
                sx={{
                  display: "grid",
                  gridTemplateColumns: "max-content 1fr",
                  gap: "4px 16px",
                  m: 0,
                  "& dt": { color: "text.secondary" },
                  "& dd": { m: 0, overflowWrap: "anywhere" },
                }}
              >
                <dt>Description</dt>
                <dd>{details.description || "No description provided"}</dd>
                <dt>Source</dt>
                <dd>{selected.source}</dd>
                <dt>Permissions</dt>
                <dd>{details.permissions.map((p) => permissionNames[p] ?? p).join(", ") || "None"}</dd>
              </Box>
            </>
          )}
          {selected?.error && (
            <Alert severity="warning" sx={{ mt: 1, fontSize: 12, py: 0 }}>
              {selected.error}
            </Alert>
          )}
        </Box>
      </Box>
      <Box
        component="footer"
        sx={{ px: 2, py: 1.25, borderTop: 1, borderColor: "divider", display: "flex", justifyContent: "flex-end" }}
      >
        <Button
          disabled
          size="small"
          variant="outlined"
          sx={{ fontSize: 12, height: 28 }}
          startIcon={<FolderSimplePlusIcon sx={{ fontSize: 14 }} />}
        >
          Import Plugin
        </Button>
      </Box>
    </Box>
  );
}

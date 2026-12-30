import { PluginForm } from "./fields";
import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonGroup,
  Menu,
  MenuItem,
  CssBaseline,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { emit } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { FolderSimplePlusIcon, KeyboardArrowDownIcon } from "../components/Icons";
import { TitleBar } from "../components/TitleBar";
import { desktop, usePluginList } from "./registry";

interface LogEntry {
  level: string;
  file: string;
  line: number;
  message: string;
  timestampMs: number;
}

const permissionNames: Record<string, string> = {
  "ui.dialog": "Ask questions and show forms",
  "ui.automatic": "Open prompts and surfaces in response to events",
  "ui.window": "Open plugin windows",
  "ui.panel": "Use the right pane",
  "ui.notifications": "Show notifications",
  "ui.picker": "Ask you to choose files or folders",
  "ui.popover": "Show floating controls",
  "ui.commands": "Change command availability",
  "script.read": "Read the active screenplay and selection",
  "script.navigate": "Scroll to screenplay lines",
  "script.select": "Select screenplay lines",
  "script.write": "Edit or replace the active screenplay text",
  "script.create": "Create new screenplay files in the project",
  "ui.statusBar": "Show items on the status bar",
  "ui.decorations": "Underline text and show hints in the editor",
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
  const [importAnchor, setImportAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<{ id: string; values: Record<string, unknown> } | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [resetting, setResetting] = useState(false);
  const [pendingImport, setPendingImport] = useState<"file" | "folder" | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const selected = plugins.find((plugin) => plugin.id === selectedId) ?? plugins[0];
  const details = selected?.manifest;
  const isLocal = selected?.source.startsWith("Local");

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !importAnchor &&
        !logsOpen &&
        !pendingImport &&
        !resetting
      ) {
        if (settings) setSettings(null);
        else void close();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [importAnchor, logsOpen, settings, pendingImport, resetting]);
  async function runAction(action: () => Promise<void>) {
    if (!desktop()) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function importPlugin(kind: "file" | "folder") {
    setImportAnchor(null);
    setPendingImport(kind);
  }
  function installLocal(kind: "file" | "folder") {
    void runAction(async () => {
      const id = await invoke<string | null>("plugin_install_local", { kind });
      if (id) setSelectedId(id);
    });
  }

  async function openLogs() {
    if (!desktop() || !selected) return;
    try {
      const entries = await invoke<LogEntry[]>("plugin_logs", { id: selected.id });
      setLogs(entries);
      setLogsOpen(true);
    } catch (e) {
      setError(String(e));
    }
  }

  async function clearLogs() {
    if (!desktop() || !selected) return;
    await invoke("plugin_clear_logs", { id: selected.id });
    setLogs([]);
  }

  if (settings && selected?.id === settings.id && details)
    return (
      <Box sx={{ display: "flex", flexDirection: "column", height: "100vh" }}>
        <CssBaseline />
        <TitleBar title="Plugin Manager" onClose={close} />
        <Stack component="main" spacing={2} sx={{ p: 2, overflow: "auto" }}>
          <Button size="small" sx={{ alignSelf: "flex-start" }} onClick={() => setSettings(null)}>
            Back to plugins
          </Button>
          <Typography variant="h6">{details.name} settings</Typography>
          <Typography variant="body2" color="text.secondary">
            Shortcut and visibility changes apply immediately.
          </Typography>
          {details.scope === "script" &&
            details.commands
              .filter((c) => !c.hidden)
              .map((c) => {
                const key = "plugin.shortcut." + selected.id + ":" + c.id;
                return (
                  <TextField
                    key={key}
                    select
                    size="small"
                    label={c.title + " shortcut"}
                    defaultValue={localStorage.getItem(key) ?? c.shortcut ?? ""}
                    onChange={(e) => {
                      localStorage.setItem(key, e.target.value);
                      if (desktop()) void emit("plugins-changed");
                    }}
                  >
                    <MenuItem value="">None</MenuItem>
                    {Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (letter) => (
                      <MenuItem key={letter} value={"Ctrl+Alt+Shift+" + letter}>
                        Ctrl+Alt+Shift+{letter}
                      </MenuItem>
                    ))}
                  </TextField>
                );
              })}
          {details.permissions
            .filter((p) => p.startsWith("ui.") && p !== "ui.statusBar")
            .map((p) => (
              <label key={selected.id + p}>
                <Checkbox
                  size="small"
                  defaultChecked={localStorage.getItem("plugin.mute." + selected.id + "." + p) !== "1"}
                  onChange={(_, on) => {
                    localStorage.setItem("plugin.mute." + selected.id + "." + p, on ? "0" : "1");
                    if (desktop()) void emit("plugins-changed");
                  }}
                />
                {permissionNames[p] || p}
              </label>
            ))}
          {details.permissions.includes("ui.statusBar") && (
            <label key={selected.id}>
              <Checkbox
                size="small"
                defaultChecked={localStorage.getItem("plugin.hidden." + selected.id) !== "1"}
                onChange={(_, checked) => {
                  localStorage.setItem("plugin.hidden." + selected.id, checked ? "0" : "1");
                  if (desktop()) {
                    void emit("plugin-ui-changed");
                    void emit("plugins-changed");
                  }
                }}
              />{" "}
              Show on status bar
            </label>
          )}

          {!!details.settings?.length && (
            <>
              <Typography variant="subtitle2">Preferences</Typography>
              <PluginForm
                inline
                initial={settings.values}
                request={{
                  owner: selected.id,
                  name: details.name,
                  op: "openSettings",
                  options: { fields: details.settings },
                  activation: null,
                  automatic: false,
                  token: 0,
                }}
                finish={() => setSettings(null)}
              />
            </>
          )}
        </Stack>
      </Box>
    );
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
                        onChange={(_, checked) =>
                          void runAction(async () => {
                            setSelectedId(id);
                            await invoke("plugin_enable", { id, enabled: checked });
                          })
                        }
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
              {details.settings?.length ||
              details.permissions.some((p) => p.startsWith("ui.")) ||
              (details.scope === "script" && details.commands.some((c) => !c.hidden)) ? (
                <Button
                  size="small"
                  variant="outlined"
                  sx={{ mt: 1 }}
                  disabled={busy}
                  onClick={async () => {
                    try {
                      const values = details.settings?.length
                        ? await invoke<Record<string, unknown>>("plugin_options", { id: selected.id })
                        : {};
                      setSettings({ id: selected.id, values });
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  Settings
                </Button>
              ) : null}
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
        sx={{
          px: 2,
          py: 1.25,
          borderTop: 1,
          borderColor: "divider",
          display: "flex",
          justifyContent: "space-between",
          gap: 1,
          flexWrap: "wrap",
        }}
      >
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button
            size="small"
            variant="text"
            disabled={busy}
            sx={{ fontSize: 12, height: 28 }}
            onClick={() => void runAction(() => invoke("plugin_open_folder"))}
          >
            Open Plugins Folder
          </Button>
          <Button
            size="small"
            variant="text"
            disabled={busy}
            sx={{ fontSize: 12, height: 28 }}
            onClick={() => void runAction(() => invoke("plugin_reload", { id: null }))}
          >
            Reload
          </Button>
          <Button
            size="small"
            variant="text"
            disabled={busy || !selected}
            sx={{ fontSize: 12, height: 28 }}
            onClick={() => void openLogs()}
          >
            View Logs
          </Button>
          {isLocal && (
            <Button
              size="small"
              color="error"
              variant="text"
              disabled={busy}
              sx={{ fontSize: 12, height: 28 }}
              onClick={() => void runAction(() => invoke("plugin_remove", { id: selected.id }))}
            >
              Remove
            </Button>
          )}
        </Stack>
        <ButtonGroup
          size="small"
          variant="outlined"
          disabled={busy}
          aria-label="Plugin import"
          sx={{ "& .MuiButton-root": { fontSize: 12, height: 28 } }}
        >
          <Button startIcon={<FolderSimplePlusIcon sx={{ fontSize: 14 }} />} onClick={() => importPlugin("file")}>
            Import Plugin
          </Button>
          <Button
            aria-label="Plugin import options"
            title="Import a plugin file or folder"
            aria-haspopup="menu"
            aria-expanded={Boolean(importAnchor)}
            aria-controls={importAnchor ? "plugin-import-menu" : undefined}
            onClick={(event) => setImportAnchor(event.currentTarget)}
            sx={{ "&&": { minWidth: 28, px: 0.5 } }}
          >
            <KeyboardArrowDownIcon sx={{ fontSize: 16 }} />
          </Button>
        </ButtonGroup>
        <Menu
          id="plugin-import-menu"
          anchorEl={importAnchor}
          open={Boolean(importAnchor)}
          onClose={() => setImportAnchor(null)}
          anchorOrigin={{ vertical: "top", horizontal: "right" }}
          transformOrigin={{ vertical: "bottom", horizontal: "right" }}
        >
          <MenuItem onClick={() => importPlugin("file")}>Import Plugin File…</MenuItem>
          <MenuItem onClick={() => importPlugin("folder")}>Import Plugin Folder…</MenuItem>
          <MenuItem
            sx={{ borderTop: 1, borderColor: "divider" }}
            onClick={() => {
              setImportAnchor(null);
              setResetting(true);
            }}
          >
            Reset Plugin Permissions…
          </MenuItem>
        </Menu>
      </Box>
      {resetting && (
        <PluginForm
          request={{
            op: "confirm",
            owner: "actone",
            name: "Reset plugin permissions?",
            token: 0,
            activation: null,
            automatic: false,
            options: {
              message:
                "This stops running plugin tasks and disables every plugin. Your projects, installed plugins and preferences are kept.",
              summary: "Enable the plugins you trust again when you’re ready.",
              confirmText: "Disable all plugins",
            },
          }}
          finish={(approved) => {
            setResetting(false);
            if (approved === true) void runAction(() => invoke("plugin_reset_grants"));
          }}
        />
      )}
      {pendingImport && (
        <PluginForm
          request={{
            op: "confirm",
            owner: "actone",
            name: "Import third-party plugin?",
            token: 0,
            activation: null,
            automatic: false,
            options: {
              message:
                "This plugin comes from a third party. Its creator is solely responsible for how it works and for providing support.",
              summary: "Only continue if you trust the creator.",
              confirmText: "Continue",
            },
          }}
          finish={(approved) => {
            setPendingImport(null);
            if (approved === true) installLocal(pendingImport);
          }}
        />
      )}
      <Dialog open={logsOpen} onClose={() => setLogsOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontSize: 14, py: 1.5 }}>Logs — {details?.name ?? selected?.id}</DialogTitle>
        <DialogContent dividers sx={{ p: 1.5, maxHeight: 320 }}>
          {logs.length === 0 ? (
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>No console output recorded.</Typography>
          ) : (
            <Box
              component="pre"
              sx={{
                m: 0,
                fontSize: 11,
                fontFamily: "monospace",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}
            >
              {logs.map((entry) => `[${entry.level}] ${entry.file}:${entry.line} — ${entry.message}`).join("\n")}
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1 }}>
          <Button size="small" onClick={() => void clearLogs()} disabled={logs.length === 0}>
            Clear
          </Button>
          <Button size="small" onClick={() => setLogsOpen(false)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

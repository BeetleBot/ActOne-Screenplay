import { DesktopSelect } from "../components/ui/DesktopSelect";
import { WindowFrame } from "../components/ui/WindowFrame";
import { DialogFooter } from "../components/ui/DialogFooter";
import { PluginForm } from "./fields";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Tabs,
  Tab,
  FormControlLabel,
  Switch,
  Box,
  Button,
  ButtonGroup,
  Menu,
  MenuItem,
  CssBaseline,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  Stack,
  Typography,
} from "@mui/material";
import { emit } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { ArrowBackIcon, FolderSimplePlusIcon, KeyboardArrowDownIcon } from "../components/Icons";
import { TitleBar } from "../components/TitleBar";
import { desktop, usePluginList } from "./registry";

import { autoUpdateKey, fetchCatalog, installCatalog, type CatalogItem } from "./catalog";

type View = "Installed" | "Discover" | "Updates";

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
  const [view, setView] = useState<View>("Installed");
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [checking, setChecking] = useState(true);
  const [warning, setWarning] = useState("");
  const [auto, setAuto] = useState(() => localStorage.getItem(autoUpdateKey) === "1");
  const check = useCallback(async () => {
    if (!desktop()) return;
    setChecking(true);
    try {
      const result = await fetchCatalog();
      setItems(result.plugins);
      setWarning(result.warning ?? "");
      if (!result.warning) {
        for (const item of result.plugins) {
          if (item.migrate) await installCatalog(item);
        }
      }
    } catch (e) {
      setWarning(String(e));
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    void check();
  }, [check]);

  const updates = items.filter(
    (item) => item.update && plugins.some((p) => p.id === item.manifest.id && p.digest !== item.digest),
  );
  const browsing = view !== "Installed";
  const rows = browsing
    ? (view === "Updates" ? updates : items).map((item) => ({
        id: item.manifest.id,
        manifest: item.manifest,
        source: item.source,
        enabled: false,
        error: item.error,
        status: plugins.some((p) => p.id === item.manifest.id) ? "Installed" : "Available",
      }))
    : plugins;
  const selected = rows.find((plugin) => plugin.id === selectedId) ?? rows[0];
  const details = selected?.manifest;
  const remote = items.find((item) => item.manifest.id === selected?.id);
  const installed = plugins.find((p) => p.id === selected?.id);
  const hasUpdate = updates.some((item) => item === remote);
  function install(batch: CatalogItem[], reinstall = false) {
    void runAction(async () => {
      if (reinstall) {
        const result = await fetchCatalog();
        setItems(result.plugins);
        setWarning(result.warning ?? "");
        if (result.warning) throw Error("Reconnect to reinstall the latest copy.");
        const latest = result.plugins.find((item) => item.manifest.id === batch[0].manifest.id);
        if (!latest) throw Error("This plugin is no longer available.");
        if (latest.error) throw Error(latest.error);
        await installCatalog(latest);
      } else {
        for (const item of batch) await installCatalog(item);
      }
      setSelectedId(batch[0].manifest.id);
      setView("Installed");
    });
  }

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

  const isViewingSettings = Boolean(settings && selected?.id === settings.id && details);
  const hasSettings =
    !!details &&
    (!!details.settings?.length ||
      details.permissions.some((p) => p.startsWith("ui.")) ||
      (details.scope === "script" && details.commands.some((c) => !c.hidden)));

  return (
    <WindowFrame>
      <CssBaseline />
      <TitleBar title="Plugin Manager" onClose={close} />
      <Stack direction="row" sx={{ alignItems: "center", px: 1, gap: 1, flexWrap: "wrap" }}>
        <Tabs variant="scrollable" allowScrollButtonsMobile sx={{ maxWidth: "100%" }}
          value={view}
          onChange={(_, next: View) => {
            setView(next);
            setSettings(null);
          }}
        >
          <Tab value="Installed" label="Installed" />
          <Tab value="Discover" label="Discover" />
          <Tab value="Updates" label={updates.length ? "Updates (" + updates.length + ")" : "Updates"} />
        </Tabs>
        <Box sx={{ flex: 1 }} />
        {view === "Updates" && updates.length > 1 && (
          <Button disabled={busy || checking} onClick={() => install(updates)}>
            Update all
          </Button>
        )}
        <Button size="small" disabled={busy || checking} onClick={() => void check()}>
          {checking ? "Checking…" : "Check for updates"}
        </Button>
      </Stack>
      {view === "Updates" && (
        <FormControlLabel
          sx={{ mx: 2, mb: 1 }}
          control={
            <Switch
              size="small"
              checked={auto}
              onChange={(_, on) => {
                setAuto(on);
                localStorage.setItem(autoUpdateKey, on ? "1" : "0");
              }}
            />
          }
          label="Download updates automatically at startup. Review changes before enabling."
        />
      )}
      {warning && (
        <Alert severity="warning" onClose={() => setWarning("")}>
          {warning}
        </Alert>
      )}
      {error && (
        <Alert severity="error" onClose={() => setError("")} sx={{ mx: 2, mt: 1, mb: 0.5 }}>
          {error}
        </Alert>
      )}
      <Box
        component="main"
        sx={{
          display: "flex",
          flex: 1,
          minHeight: 0,
          overflow: "auto",
          "@media (max-width: 650px)": {
            flexDirection: "column",
            "& > :first-child": { width: "100%", flex: "0 0 max(180px, 45%)" },
            "& > #plugin-details": { flex: "1 0 max(320px, 80%)", overflow: "auto" },
          },
          borderTop: 1,
          borderColor: "divider",
        }}
      >
        {/* Left pane: scrollable plugin list + import button at bottom */}
        <Box
          sx={{
            width: 302,
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            borderRight: 1,
            borderColor: "divider",
            bgcolor: "background.default",
          }}
        >
          <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
            <List dense disablePadding aria-label={view + " plugins"}>
              {rows.map(({ id, manifest, enabled, status }) => {
                const isSelected = selected?.id === id;
                return (
                  <ListItem
                    key={id}
                    disablePadding
                    onClick={() => {
                      setSelectedId(id);
                      if (settings && settings.id !== id) setSettings(null);
                    }}
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderBottom: 1,
                      borderColor: "divider",
                      bgcolor: isSelected ? "action.selected" : undefined,
                      cursor: "default",
                      "&:hover": { bgcolor: isSelected ? "action.selected" : "action.hover" },
                      "&:focus-within": { outline: "1px solid", outlineColor: "primary.main", outlineOffset: -1 },
                    }}
                  >
                    {!browsing && (
                      <Checkbox
                        size="small"
                        sx={{ p: 0.5, mr: 0.5 }}
                        checked={enabled}
                        disabled={!manifest || busy || status === "Suspended"}
                        slotProps={{ input: { "aria-label": "Enable " + (manifest?.name ?? id) } }}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(_, checked) =>
                          void runAction(async () => {
                            setSelectedId(id);
                            await invoke("plugin_enable", { id, enabled: checked });
                          })
                        }
                      />
                    )}
                    <Box
                      component="button"
                      type="button"
                      aria-pressed={isSelected}
                      aria-controls="plugin-details"
                      title={manifest?.name ?? id}
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        height: 30,
                        textAlign: "left",
                        p: 0,
                        border: 0,
                        background: "transparent",
                        color: enabled ? "text.primary" : "text.secondary",
                        font: "inherit",
                        fontSize: 12,
                        fontWeight: isSelected ? 600 : 500,
                        overflow: "hidden",
                        whiteSpace: "nowrap",
                        textOverflow: "ellipsis",
                        cursor: "default",
                      }}
                    >
                      {manifest?.name ?? id}
                    </Box>
                  </ListItem>
                );
              })}
            </List>
            {!rows.length && !error && (
              <Typography role="status" sx={{ p: 1.5, fontSize: 12, color: "text.secondary" }}>
                {browsing
                  ? checking
                    ? "Checking…"
                    : warning
                      ? "Catalog unavailable"
                      : view === "Updates"
                        ? "No updates available"
                        : "No plugins available"
                  : "No plugins installed. Open Discover to get started."}
              </Typography>
            )}
          </Box>
          <Box
            sx={{
              p: 1.25,
              borderTop: 1,
              borderColor: "divider",
              bgcolor: "background.default",
              display: "flex",
              alignItems: "center", flexWrap: "wrap",
              gap: 1,
            }}
          >
            <Button
              size="small"
              variant="text"
              disabled={busy}
              aria-label="Open Plugins Folder"
              title="Open Plugins Folder"
              sx={{ fontSize: 12, height: 28, whiteSpace: "nowrap", flexShrink: 0 }}
              onClick={() => void runAction(() => invoke("plugin_open_folder"))}
            >
              Open Folder
            </Button>
            <ButtonGroup
              size="small"
              variant="outlined"
              disabled={busy}
              aria-label="Plugin import"
              sx={{ flex: "1 0 158px", minWidth: 0, "& .MuiButton-root": { fontSize: 12, height: 28 } }}
            >
              <Button
                startIcon={<FolderSimplePlusIcon sx={{ fontSize: 14 }} />}
                onClick={() => importPlugin("file")}
                sx={{ flex: 1, minWidth: "max-content", whiteSpace: "nowrap", textTransform: "none" }}
              >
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
        </Box>

        {/* Right pane: plugin details (or settings) + action buttons */}
        <Box
          component="section"
          id="plugin-details"
          aria-label="Plugin details"
          sx={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            bgcolor: "background.paper",
          }}
        >
          {isViewingSettings && details ? (
            <Stack spacing={1.5} sx={{ flex: 1, minHeight: 0, overflow: "auto", p: 2 }}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
                <IconButton
                  size="small"
                  aria-label="Back to plugin details"
                  title="Back to plugin details"
                  onClick={() => setSettings(null)}
                  sx={{ ml: -0.75 }}
                >
                  <ArrowBackIcon sx={{ fontSize: 16 }} />
                </IconButton>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, fontSize: 15 }}>
                  {details.name} settings
                </Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12 }}>
                Shortcut and visibility changes apply immediately.
              </Typography>
              {details.scope === "script" &&
                details.commands
                  .filter((c) => !c.hidden)
                  .map((c) => {
                    const key = "plugin.shortcut." + selected.id + ":" + c.id;
                    return (
                      <DesktopSelect
                        key={key} size="small"
                        caption={c.title + " shortcut"}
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
                      </DesktopSelect>
                    );
                  })}
              {details.permissions
                .filter((p) => p.startsWith("ui.") && p !== "ui.statusBar")
                .map((p) => (
                  <Box
                    component="label"
                    key={selected.id + p}
                    sx={{ display: "flex", alignItems: "center", fontSize: 12 }}
                  >
                    <Checkbox
                      size="small"
                      defaultChecked={localStorage.getItem("plugin.mute." + selected.id + "." + p) !== "1"}
                      onChange={(_, on) => {
                        localStorage.setItem("plugin.mute." + selected.id + "." + p, on ? "0" : "1");
                        if (desktop()) void emit("plugins-changed");
                      }}
                    />
                    {permissionNames[p] || p}
                  </Box>
                ))}
              {details.permissions.includes("ui.statusBar") && (
                <Box component="label" key={selected.id} sx={{ display: "flex", alignItems: "center", fontSize: 12 }}>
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
                  />
                  Show on status bar
                </Box>
              )}

              {!!details.settings?.length && settings && (
                <>
                  <Typography variant="subtitle2" sx={{ fontSize: 12, fontWeight: 600 }}>
                    Preferences
                  </Typography>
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
          ) : (
            <>
              <Box sx={{ flex: 1, minHeight: 0, overflow: "auto", p: 2, fontSize: 12, lineHeight: 1.5 }}>
                {selected ? (
                  <>
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, fontSize: 15, mb: 1.25 }}>
                      {details?.name ?? selected.id}
                    </Typography>
                    {details && (
                      <Box
                        component="dl"
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "max-content 1fr",
                          gap: "6px 16px",
                          m: 0,
                          "& dt": { color: "text.secondary" },
                          "& dd": { m: 0, overflowWrap: "anywhere" },
                        }}
                      >
                        <dt>Description</dt>
                        <dd>{details.description || "No description provided"}</dd>
                        <dt>Version</dt>
                        <dd>{details.version || "—"}</dd>
                        <dt>Status</dt>
                        <Box component="dd" sx={{ color: selected.enabled ? "text.primary" : "text.secondary" }}>
                          {selected.status}
                        </Box>
                        <dt>Source</dt>
                        <dd>
                          {selected.source}
                          {remote && !selected.source.startsWith("Local") && " · " + remote.author}
                        </dd>
                        {hasUpdate && remote && (
                          <>
                            <dt>Update</dt>
                            <dd>
                              {installed?.manifest?.version === remote.manifest.version
                                ? "Code changed at the same version"
                                : installed?.manifest?.version + " → " + remote.manifest.version}
                            </dd>
                          </>
                        )}
                        <dt>Permissions</dt>
                        <dd>{details.permissions.map((p) => permissionNames[p] ?? p).join(", ") || "None"}</dd>
                      </Box>
                    )}
                    {remote && !installed?.source.startsWith("Local") && (
                      <Stack direction="row" sx={{ mt: 2, gap: 1 }}>
                        {(!installed || hasUpdate) && (
                          <Button
                            variant="contained"
                            disabled={busy || checking || !!remote.error}
                            onClick={() => install([remote])}
                          >
                            {installed ? "Update" : "Install"}
                          </Button>
                        )}
                        {installed && (
                          <Button
                            variant="outlined"
                            disabled={busy || checking || !!remote.error}
                            onClick={() => install([remote], true)}
                          >
                            Reinstall
                          </Button>
                        )}
                      </Stack>
                    )}
                    {remote?.error && !browsing && <Alert severity="warning">{remote.error}</Alert>}
                    {remote && !selected.enabled && !selected.error && (
                      <Typography sx={{ mt: 1, fontSize: 12 }}>
                        Review permissions and enable the plugin in Installed after downloading.
                      </Typography>
                    )}
                    {selected.error && (
                      <Alert severity="warning" sx={{ mt: 1.5, fontSize: 12, py: 0 }}>
                        {selected.error}
                      </Alert>
                    )}
                  </>
                ) : (
                  <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                    Select a plugin to view its details.
                  </Typography>
                )}
              </Box>
              {!browsing && (
                <Box
                  component="footer"
                  sx={{
                    px: 2,
                    py: 1.25,
                    borderTop: 1,
                    borderColor: "divider",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 1,
                    flexWrap: "wrap",
                  }}
                >
                  <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                    {hasSettings && (
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={busy}
                        sx={{ fontSize: 12, height: 28 }}
                        onClick={async () => {
                          try {
                            const values = details?.settings?.length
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
                    )}
                    <Button
                      size="small"
                      variant="text"
                      disabled={busy || !selected}
                      sx={{ fontSize: 12, height: 28 }}
                      onClick={() => void openLogs()}
                    >
                      View Logs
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
                  </Stack>
                  {selected?.manifest && (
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
                </Box>
              )}
            </>
          )}
        </Box>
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
        <DialogFooter sx={{ px: 2, py: 1 }}>
          <Button size="small" onClick={() => void clearLogs()} disabled={logs.length === 0}>
            Clear
          </Button>
          <Button size="small" onClick={() => setLogsOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </Dialog>
    </WindowFrame>
  );
}

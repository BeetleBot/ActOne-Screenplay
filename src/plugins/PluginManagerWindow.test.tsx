vi.mock("./catalog", async (original) => ({
  ...(await original<typeof import("./catalog")>()),
  fetchCatalog: vi.fn(async () => ({ plugins: [], warning: null })),
}));
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PluginManagerWindow } from "./PluginManagerWindow";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("../components/TitleBar", () => ({ TitleBar: ({ title }: { title: string }) => <h1>{title}</h1> }));

const plugin = {
  id: "example.plugin",
  source: "Official",
  status: "Disabled",
  enabled: false,
  manifest: {
    name: "Demo Plugin",
    version: "1.1.0",
    description: "Copies a saved project.",
    commands: [{ id: "demo", title: "Run Demo" }],
    permissions: ["project.extractSavedBundle"],
  },
};

beforeEach(() => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  vi.mocked(invoke).mockReset();
});
afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

it("shows metadata, permissions, import controls and a working checkbox", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce([plugin])
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce([{ ...plugin, enabled: true, status: "Enabled" }]);
  render(<PluginManagerWindow />);
  expect(screen.getByRole("heading", { name: "Plugin Manager" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Import Plugin" })).toBeEnabled();
  expect(screen.getByText("Import Plugin", { selector: "button" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  const control = await screen.findByLabelText("Enable Demo Plugin");
  expect(control).not.toBeChecked();
  expect(screen.getByText(plugin.source)).toBeInTheDocument();
  expect(screen.getByText("1.1.0")).toBeVisible();
  expect(screen.getByText("Description")).toBeVisible();
  expect(screen.getByText(plugin.manifest.description)).toBeVisible();
  expect(screen.queryByText("Run Demo")).toBeNull();
  expect(screen.getByText(/Extract the saved project/)).toBeInTheDocument();
  fireEvent.click(control);
  await waitFor(() => expect(control).toBeChecked());
  expect(invoke).toHaveBeenCalledWith("plugin_enable", { id: plugin.id, enabled: true });
});
it("explains unavailable contributions and prevents activation", async () => {
  vi.mocked(invoke).mockResolvedValue([{ ...plugin, status: "Suspended", error: "Requires ActOne 1.0.0 or later." }]);
  render(<PluginManagerWindow />);
  expect(await screen.findByLabelText("Enable Demo Plugin")).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("Requires ActOne 1.0.0 or later.");
});

it("changes details without granting access when another row is selected", async () => {
  vi.mocked(invoke).mockResolvedValue([
    plugin,
    {
      ...plugin,
      id: "other.plugin",
      manifest: { ...plugin.manifest, name: "Other Plugin", description: "Other description" },
    },
  ]);
  render(<PluginManagerWindow />);
  const other = await screen.findByRole("button", { name: "Other Plugin" });
  fireEvent.click(other);
  expect(other).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("region", { name: "Plugin details" })).toHaveTextContent("Other description");
  expect(screen.getByLabelText("Enable Other Plugin")).not.toBeChecked();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it.each([
  ["main", "file"],
  ["Import Plugin File…", "file"],
  ["Import Plugin Folder…", "folder"],
])("imports through %s, selects the new plugin and leaves it disabled", async (action, kind) => {
  const added = {
    ...plugin,
    id: "new.plugin",
    source: "Local · Author",
    manifest: { ...plugin.manifest, name: "New Tool" },
  };
  vi.mocked(invoke).mockResolvedValueOnce([plugin]).mockResolvedValueOnce(added.id).mockResolvedValue([plugin, added]);
  render(<PluginManagerWindow />);
  await screen.findByLabelText("Enable Demo Plugin");
  if (action === "main") {
    fireEvent.click(screen.getByRole("button", { name: "Import Plugin" }));
  } else {
    fireEvent.click(screen.getByRole("button", { name: "Plugin import options" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: action }));
  }
  expect(await screen.findByRole("dialog", { name: "Import third-party plugin?" })).toHaveTextContent(
    "solely responsible",
  );
  expect(invoke).not.toHaveBeenCalledWith("plugin_install_local", expect.anything());
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByRole("button", { name: "New Tool" })).toHaveAttribute("aria-pressed", "true");
  expect(invoke).toHaveBeenCalledWith("plugin_install_local", { kind });
  expect(screen.getByLabelText("Enable New Tool")).not.toBeChecked();
  expect(invoke).not.toHaveBeenCalledWith("plugin_enable", expect.anything());
});

it("keeps the selected plugin when the folder picker is cancelled", async () => {
  const other = { ...plugin, id: "other", manifest: { ...plugin.manifest, name: "Other" } };
  vi.mocked(invoke).mockImplementation(async (command) => (command === "plugin_list" ? [plugin, other] : null));
  render(<PluginManagerWindow />);
  fireEvent.click(await screen.findByRole("button", { name: "Other" }));
  fireEvent.click(screen.getByRole("button", { name: "Plugin import options" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Folder/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3));
  expect(await screen.findByRole("button", { name: "Other" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("dismisses the options with Escape and displays picker errors without changing the selection", async () => {
  vi.mocked(invoke).mockResolvedValueOnce([plugin]).mockRejectedValueOnce("Missing ui/index.html");
  render(<PluginManagerWindow />);
  await screen.findByLabelText("Enable Demo Plugin");
  const button = screen.getByRole("button", { name: "Plugin import options" });
  fireEvent.click(button);
  fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(invoke).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("menuitem", { name: /Folder/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Missing ui/index.html");
  expect(screen.getByRole("button", { name: "Import Plugin" })).toBeEnabled();
  expect(screen.getByText("Import Plugin", { selector: "button" })).toBeVisible();
});

it("shows settings in the right pane with a back arrow and saves preferences", async () => {
  const demo = {
    ...plugin,
    manifest: {
      ...plugin.manifest,
      scope: "script",
      permissions: ["ui.statusBar"],
      settings: [{ id: "goal", type: "text", label: "Goal" }],
    },
  };
  vi.mocked(invoke).mockResolvedValueOnce([demo]).mockResolvedValueOnce({ goal: "20" }).mockResolvedValueOnce(null);
  render(<PluginManagerWindow />);
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  expect(await screen.findByText("Demo Plugin settings")).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Installed plugins" })).toBeInTheDocument();
  expect(screen.queryByText("Description")).toBeNull();
  expect(screen.getByText("Show on status bar")).toBeInTheDocument();
  fireEvent.change(screen.getByDisplayValue("20"), { target: { value: "30" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Description")).toBeInTheDocument();
  expect(invoke).toHaveBeenCalledWith("plugin_options", { id: plugin.id, values: { goal: "30" } });
  expect(screen.queryByText("Show on status bar")).toBeNull();

  // Back arrow returns to plugin details without saving
  vi.mocked(invoke).mockResolvedValueOnce({ goal: "30" });
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  expect(await screen.findByText("Demo Plugin settings")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back to plugin details" }));
  expect(await screen.findByText("Description")).toBeInTheDocument();
});

it("cancels third-party import before opening the file picker", async () => {
  vi.mocked(invoke).mockResolvedValue([plugin]);
  render(<PluginManagerWindow />);
  await screen.findByLabelText("Enable Demo Plugin");
  fireEvent.click(screen.getByRole("button", { name: "Import Plugin" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("requires confirmation before resetting permissions for every plugin", async () => {
  vi.mocked(invoke).mockResolvedValue([plugin]);
  render(<PluginManagerWindow />);
  await screen.findByLabelText("Enable Demo Plugin");
  for (const choice of ["Cancel", "Disable all plugins"]) {
    fireEvent.click(screen.getByRole("button", { name: "Plugin import options" }));
    fireEvent.click(await screen.findByText("Reset Plugin Permissions…"));
    expect(invoke).not.toHaveBeenCalledWith("plugin_reset_grants");
    fireEvent.click(await screen.findByRole("button", { name: choice }));
  }
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_reset_grants"));
});

it("triggers logs, reload, open folder, and remove actions from the details pane", async () => {
  const localPlugin = { ...plugin, id: "local.plugin", source: "Local · Author" };
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "plugin_list") return [localPlugin];
    if (command === "plugin_logs") {
      return [{ level: "info", file: "index.js", line: 3, message: "Plugin ready", timestampMs: 1 }];
    }
    return null;
  });
  render(<PluginManagerWindow />);
  await screen.findByLabelText("Enable Demo Plugin");

  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_reload", { id: null }));

  fireEvent.click(screen.getByRole("button", { name: "Open Plugins Folder" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_open_folder"));

  fireEvent.click(screen.getByRole("button", { name: "View Logs" }));
  expect(await screen.findByRole("dialog", { name: "Logs — Demo Plugin" })).toHaveTextContent("Plugin ready");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_remove", { id: localPlugin.id }));
});

import { fetchCatalog, type CatalogItem } from "./catalog";

const remote: CatalogItem = {
  manifest: { ...plugin.manifest, id: plugin.id },
  author: "Test writer",
  source: "Community",
  digest: "new",
  error: null,
  update: false,
  migrate: false,
};

it("restores a matching previously bundled plugin when the manager opens", async () => {
  vi.mocked(fetchCatalog).mockResolvedValueOnce({ plugins: [{ ...remote, migrate: true }], warning: null });
  vi.mocked(invoke).mockResolvedValue([]);
  render(<PluginManagerWindow />);
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_install_catalog", { id: plugin.id, digest: "new" }));
});

it("installs from Discover without granting permissions", async () => {
  vi.mocked(fetchCatalog).mockResolvedValueOnce({ plugins: [remote], warning: null });
  vi.mocked(invoke).mockResolvedValue([]);
  render(<PluginManagerWindow />);
  fireEvent.click(screen.getByRole("tab", { name: "Discover" }));
  fireEvent.click(await screen.findByRole("button", { name: "Install" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_install_catalog", { id: plugin.id, digest: "new" }));
  expect(invoke).not.toHaveBeenCalledWith("plugin_enable", expect.anything());
});

it("offers update and reinstall for a changed package at the same version", async () => {
  vi.mocked(fetchCatalog).mockResolvedValueOnce({ plugins: [{ ...remote, update: true }], warning: null });
  vi.mocked(invoke).mockResolvedValue([{ ...plugin, digest: "old" }]);
  render(<PluginManagerWindow />);
  fireEvent.click(await screen.findByRole("tab", { name: "Updates (1)" }));
  expect(screen.getByText(/Code changed at the same version/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Reinstall" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Update" }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("plugin_install_catalog", { id: plugin.id, digest: "new" }));
});

it("reinstalls identical bytes and reports a failed download", async () => {
  vi.mocked(fetchCatalog)
    .mockResolvedValueOnce({ plugins: [remote], warning: null })
    .mockResolvedValueOnce({ plugins: [remote], warning: null });
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "plugin_install_catalog") throw Error("Download failed");
    return [{ ...plugin, digest: "new" }];
  });
  render(<PluginManagerWindow />);
  fireEvent.click(await screen.findByRole("button", { name: "Reinstall" }));
  expect(await screen.findByText(/Download failed/)).toBeVisible();
  expect(screen.getByLabelText("Enable Demo Plugin")).toBeEnabled();
});

it("checks again after an offline launch and blocks incompatible installs", async () => {
  vi.mocked(fetchCatalog)
    .mockRejectedValueOnce(Error("Offline"))
    .mockResolvedValueOnce({ plugins: [{ ...remote, error: "Requires ActOne 2" }], warning: null });
  vi.mocked(invoke).mockResolvedValue([]);
  render(<PluginManagerWindow />);
  await screen.findByText(/Offline/);
  fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
  fireEvent.click(screen.getByRole("tab", { name: "Discover" }));
  expect(await screen.findByRole("button", { name: "Install" })).toBeDisabled();
  expect(screen.getByText("Requires ActOne 2")).toBeVisible();
});

it("refreshes the digest before reinstalling from an open manager", async () => {
  vi.mocked(fetchCatalog)
    .mockResolvedValueOnce({ plugins: [remote], warning: null })
    .mockResolvedValueOnce({ plugins: [{ ...remote, digest: "later" }], warning: null });
  vi.mocked(invoke).mockResolvedValue([{ ...plugin, digest: "new" }]);
  render(<PluginManagerWindow />);
  fireEvent.click(await screen.findByRole("button", { name: "Reinstall" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("plugin_install_catalog", { id: plugin.id, digest: "later" }),
  );
});

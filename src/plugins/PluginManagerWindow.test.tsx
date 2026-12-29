import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PluginManagerWindow } from "./PluginManagerWindow";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("../components/TitleBar", () => ({ TitleBar: ({ title }: { title: string }) => <h1>{title}</h1> }));

const plugin = {
  id: "example.plugin",
  source: "Official · Bundled",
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

it("shows metadata, permissions, a placeholder and a working checkbox", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce([plugin])
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce([{ ...plugin, enabled: true, status: "Enabled" }]);
  render(<PluginManagerWindow />);
  expect(screen.getByRole("heading", { name: "Plugin Manager" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Import Plugin" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  const control = await screen.findByLabelText("Enable Demo Plugin");
  expect(control).not.toBeChecked();
  expect(screen.getByText(plugin.source)).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "1.1.0" })).toBeVisible();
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

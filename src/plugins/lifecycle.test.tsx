import { it, vi, expect, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { PluginInterface } from "./PluginInterface";
import { currentUI, updateUI, clearUI, type Surface } from "./uiState";
import { nextActivation, acknowledge } from "./liveScript";
import type { RequestUI } from "./fields";
const { invoke, handlers, addScript } = vi.hoisted(() => ({
  invoke: vi.fn(async (..._args: unknown[]) => null),
  handlers: new Map<string, (e: { payload: RequestUI }) => void>(),
  addScript: vi.fn(async () => "ALICE - Every Line"),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, fn: (e: { payload: RequestUI }) => void) => {
    handlers.set(name, fn);
    return () => handlers.delete(name);
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../context", () => ({
  useUI: () => ({ activeRightPane: null }),
  useWorkspaceMetadata: () => ({ activeFileId: "project" }),
  useFileActions: () => ({ addScript }),
}));
afterEach(() => {
  cleanup();
  clearUI("test");
  vi.unstubAllGlobals();
});
it("creates a new fountain script through a plugin request", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  render(<PluginInterface />);
  await act(async () =>
    handlers.get("plugin-ui-request")!({
      payload: {
        op: "createScript",
        owner: "test",
        token: 31,
        automatic: false,
        name: "Every Line by a Character",
        activation: null,
        options: { name: "ALICE - Every Line", text: "INT. ROOM - DAY #1#\n\nALICE\nHello.\n" },
      },
    }),
  );
  expect(addScript).toHaveBeenCalledWith("ALICE - Every Line", "fountain", "INT. ROOM - DAY #1#\n\nALICE\nHello.\n");
  expect(invoke).toHaveBeenCalledWith("plugin_ui_reply", { token: 31, value: "ALICE - Every Line" });
});

it("cancels a prompt on tab switch, empties the old pane and ignores stale input", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  const activation = nextActivation();
  acknowledge(activation, "one");
  const pane: Surface = {
    op: "openPanel",
    token: 1,
    owner: "test",
    automatic: false,
    name: "Test",
    activation,
    options: { data: { secret: "old" } },
    key: "test:browser",
    fields: { filter: "old" },
    assets: {},
    location: "right",
  };
  updateUI({ panels: [pane] });
  render(<PluginInterface />);
  const prompt = { ...pane, op: "confirm", options: { message: "Proceed?" }, token: 10 };
  const send = (payload: RequestUI) => handlers.get("plugin-ui-request")!({ payload });
  await act(async () => send(prompt));
  expect(screen.getByText("Proceed?")).toBeVisible();
  let next = 0;
  act(() => {
    next = nextActivation();
  });
  expect(invoke).toHaveBeenCalledWith("plugin_ui_reply", { token: 10, value: null });
  expect(currentUI().panels[0]).toMatchObject({ inactive: true, fields: {}, options: { data: {} } });
  expect(currentUI().panels[0].fields.filter).toBeUndefined();
  act(() => {
    acknowledge(next, "two");
    send({ ...prompt, token: 11 });
  });
  expect(currentUI().panels[0].activation).toBe(next);
  expect(invoke).toHaveBeenCalledWith("plugin_ui_reply", { token: 11, value: null });
});

it("announces event prompts without interrupting typing and restores focus after Escape", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  render(
    <>
      <input aria-label="Script" />
      <PluginInterface />
    </>,
  );
  const editor = screen.getByLabelText("Script");
  editor.focus();
  await act(async () =>
    handlers.get("plugin-ui-request")!({
      payload: {
        op: "alert",
        owner: "test",
        token: 91,
        automatic: true,
        name: "Demo",
        activation: null,
        options: { title: "Saved" },
      },
    }),
  );
  expect(editor).toHaveFocus();
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => screen.getByText("Review").click());
  const dialog = screen.getByRole("dialog", { name: "Demo · Saved" });
  await act(async () => {
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(invoke).toHaveBeenCalledWith("plugin_ui_reply", { token: 91, value: null });
  expect(editor).toHaveFocus();
});

it("bounds accumulated surface data even when individual messages fit", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  const pane: Surface = {
    op: "openPanel",
    token: 1,
    owner: "test",
    automatic: false,
    name: "Test",
    activation: null,
    options: { data: { first: "x".repeat(40000) } },
    key: "test:browser",
    fields: {},
    assets: {},
    location: "right",
  };
  updateUI({ panels: [pane] });
  render(<PluginInterface />);
  await act(async () =>
    handlers.get("plugin-ui-request")!({
      payload: { ...pane, op: "send", token: 99, options: { id: "browser", data: { second: "y".repeat(40000) } } },
    }),
  );
  expect(invoke).toHaveBeenCalledWith("plugin_ui_reply", { token: 99, value: false });
  expect(currentUI().panels[0].options.data?.second).toBeUndefined();
});

import { registerPluginEditHandler } from "./scriptEdit";
it("rechecks a batch after review and returns cancellation without writing", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  const activation = nextActivation();
  acknowledge(activation, "draft");
  const commit = vi.fn();
  const off = registerPluginEditHandler((request) => {
    if (request.preview) return { ok: true, preview: [{ line: 1, before: "Original", after: "First change" }] };
    commit();
    return { ok: false, code: "stale", error: "Changed" };
  });
  try {
    render(<PluginInterface />);
    for (const token of [300, 301]) {
      await act(async () =>
        handlers.get("plugin-ui-request")!({
          payload: {
            token,
            owner: "test",
            name: "Tool",
            activation,
            automatic: false,
            op: "editRanges",
            options: {
              scriptId: "draft",
              expectedActivation: activation,
              generation: 1,
              revision: 0,
              edits: [
                { from: 0, to: 1, text: "Y" },
                { from: 2, to: 3, text: "Z" },
              ],
            },
          },
        }),
      );
      expect(screen.getByText("Original")).toBeVisible();
      expect(screen.getByText("Line 1")).toBeVisible();
      expect(screen.getByText("First change")).toBeVisible();
      await act(async () => screen.getByText(token === 300 ? "Cancel" : "Apply edits").click());
      expect(invoke).toHaveBeenCalledWith("plugin_ui_reply", {
        token,
        value: expect.objectContaining({ code: token === 300 ? "cancelled" : "stale" }),
      });
    }
    expect(commit).toHaveBeenCalledOnce();
  } finally {
    off();
  }
});

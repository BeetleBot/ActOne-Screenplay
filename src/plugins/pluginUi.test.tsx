import { it, expect, vi, afterEach } from "vitest";
import { act, waitFor, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PluginForm, validFields, defaults, type RequestUI } from "./fields";
import { currentUI, task, clearUI, type Surface } from "./uiState";
import { renderContent, displayData } from "./Surfaces";
const r: RequestUI = {
  owner: "demo",
  name: "Demo",
  automatic: false,
  token: 1,
  activation: null,
  op: "form",
  options: {
    fields: [
      { id: "goal", label: "Goal", type: "number", min: 1, default: 25 },
      { id: "enabled", label: "Show", type: "switch", default: true },
    ],
  },
};
afterEach(() => {
  cleanup();
  clearUI("demo");
});
it("validates schema and preserves typed form answers", () => {
  expect(validFields(r.options.fields!)).toBe(true);
  expect(validFields([{ id: "__proto__", type: "text" }])).toBe(false);
  expect(validFields([...r.options.fields!, ...r.options.fields!])).toBe(false);
  expect(defaults(r.options.fields!)).toEqual({ goal: 25, enabled: true });
  const finish = vi.fn();
  render(<PluginForm request={r} finish={finish} />);
  fireEvent.change(screen.getByLabelText("Goal"), { target: { value: "42" } });
  fireEvent.click(screen.getByLabelText("Show"));
  fireEvent.click(screen.getByText("OK"));
  expect(finish).toHaveBeenCalledWith({ goal: 42, enabled: false });
});
it("populates and preserves dynamic select options", () => {
  const doc = document.implementation.createHTMLDocument();
  const surface: Surface = {
    ...r,
    key: "demo:list",
    location: "window",
    fields: {},
    options: { html: "ui/list.html" },
    assets: { "ui/list.html": '<select name="character" size="6" data-options="characters"></select>' },
  };
  renderContent(doc, { ...surface, options: { ...surface.options, data: { characters: ["ALICE", "BOB"] } } });
  displayData(doc, { characters: ["ALICE", "BOB"] });
  const select = doc.querySelector("select")!;
  expect(Array.from(select.options, (o) => o.value)).toEqual(["ALICE", "BOB"]);
  expect(select.value).toBe("ALICE");
  select.value = "BOB";
  displayData(doc, { characters: ["ALICE", "BOB", "CAROL"] });
  expect(select.value).toBe("BOB");
  expect(select.options).toHaveLength(3);
});
it("renders structured alert summaries and detail rows", () => {
  render(
    <PluginForm
      request={{
        ...r,
        op: "alert",
        options: {
          title: "Result",
          message: "Format Cleaned & Fixed",
          summary: "3 total adjustments applied.",
          details: [
            { label: "Lines Removed", value: 1 },
            { label: "Syntax Prefixes Trimmed", value: 0 },
          ],
        },
      }}
      finish={vi.fn()}
    />,
  );
  expect(screen.getByText("Format Cleaned & Fixed")).toBeVisible();
  expect(screen.getByText("3 total adjustments applied.")).toBeVisible();
  expect(screen.getByText("Lines Removed")).toBeVisible();
  expect(screen.getByText("1")).toBeVisible();
  expect(screen.getByText("Syntax Prefixes Trimmed")).toBeVisible();
  expect(screen.getByText("0")).toBeVisible();
});
it("distinguishes cancelled prompts from a submitted string", () => {
  const finish = vi.fn();
  render(<PluginForm request={{ ...r, op: "prompt", options: { label: "Name" } }} finish={finish} />);
  fireEvent.click(screen.getByText("Cancel"));
  expect(finish).toHaveBeenCalledWith(null);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Alice" } });
  fireEvent.click(screen.getByText("OK"));
  expect(finish).toHaveBeenCalledWith("Alice");
});
it("isolates simultaneous tasks and remembers cancellation", () => {
  const run = (id: string, action: string) => task({ ...r, options: { id, action } });
  run("one", "start");
  run("two", "start");
  run("one", "cancel");
  expect(run("one", "check")).toBe(true);
  expect(run("two", "check")).toBe(false);
  expect(currentUI().tasks).toHaveLength(1);
  run("two", "complete");
  expect(currentUI().tasks).toHaveLength(0);
});
it("renders only controlled markup and treats screenplay values as text", () => {
  const doc = document.implementation.createHTMLDocument();
  const s: Surface = {
    ...r,
    key: "demo:ui",
    location: "right",
    fields: { name: "Draft" },
    options: { html: "ui/index.html" },
    assets: {
      "ui/index.html":
        '<script>alert(1)</script><input name="name"><button onclick="bad()" data-command="go">Run</button><a href="https://example.com">link</a><iframe></iframe><img src="https://example.com"><p data-text="text"></p><ul data-list="list"></ul>',
    },
  };
  renderContent(doc, s);
  displayData(doc, { text: "<b>🎬</b>", list: ["தமிழ்", "<script>"] });
  expect(doc.querySelector("input")?.value).toBe("Draft");
  expect(doc.querySelector("button")?.dataset.command).toBe("go");
  expect(doc.querySelector("script,iframe,a,[onclick],[src],b")).toBeNull();
  expect(doc.querySelector("p")?.textContent).toBe("<b>🎬</b>");
  expect(doc.querySelectorAll("li")).toHaveLength(2);
});

import { EditorState } from "@codemirror/state";
import { indicatorRanges } from "./editorTools";
import { marks, scriptActions } from "./contributions";
import { present, removePanel } from "./Surfaces";
it("scopes badges, hovers and gutter indicators to a revision", () => {
  const items = [
    {
      revision: 1,
      rangesJson: JSON.stringify([
        { kind: "gutter", from: 3 },
        { kind: "badge", from: 1, text: "Hello" },
        { kind: "hover", from: 0, to: 2, message: "Tip" },
      ]),
    },
  ];
  const state = EditorState.create({ doc: "Hi\nThere" });
  expect(indicatorRanges(items, 1, state).size).toBe(1);
  expect(indicatorRanges(items, 2, state).size).toBe(0);
  expect(marks(items, 1, 8).size).toBe(2);
  expect(marks(items, 2, 8).size).toBe(0);
});
it("activates a single pane and preserves it on repeated open", async () => {
  const pane: Surface = { ...r, key: "demo:panel", location: "right", assets: {}, fields: { name: "A" } };
  const onPane = vi.fn();
  window.addEventListener("plugin-pane", onPane);
  await present(pane);
  await present(pane);
  expect(currentUI().panels).toHaveLength(1);
  expect(onPane).toHaveBeenCalledTimes(2);
  removePanel(pane.key);
  expect(currentUI().panels).toHaveLength(0);
  window.removeEventListener("plugin-pane", onPane);
});
it("applies dynamic labels and excludes hidden or disabled commands", () => {
  const plugin = {
    id: "demo",
    name: "demo",
    enabled: true,
    status: "Enabled",
    source: "Local",
    error: null,
    manifest: {
      name: "Demo",
      version: "1",
      description: "",
      permissions: [],
      scope: "script",
      commands: [
        { id: "one", title: "One" },
        { id: "two", title: "Two", hidden: true },
      ],
    },
  };
  expect(scriptActions([plugin], { "demo:one": { title: "New" } }).map((a) => a.label)).toEqual(["New"]);
  expect(scriptActions([plugin], { "demo:one": { enabled: false } })).toHaveLength(0);
});

import { SettingsButton } from "./fields";
import { validateRequest } from "./PluginInterface";
import { themeTokens } from "./uiState";
it("rejects malformed prompts and oversized messages", () => {
  expect(validateRequest(r)).toBe(true);
  expect(validateRequest({ ...r, options: { message: "x".repeat(70000) } })).toBe(false);
  expect(validateRequest({ ...r, options: { fields: [{ id: "bad", type: "html" }] } })).toBe(false);
  expect(validateRequest({ ...r, options: { title: {} as string } })).toBe(false);
});
it("validates and routes revision-bound script replacement requests", async () => {
  expect(
    validateRequest({
      ...r,
      op: "replaceScript",
      options: { text: "x".repeat(70000), scriptId: '["p","s"]', revision: 4 },
    }),
  ).toBe(true);
  expect(validateRequest({ ...r, op: "replaceScript", options: { text: "x", scriptId: "s" } })).toBe(false);
  expect(validateRequest({ ...r, op: "replaceScript", options: { text: "x", scriptId: "s", revision: 1 } })).toBe(true);
  expect(validateRequest({ ...r, op: "createScript", options: { name: "New Script", text: "x".repeat(70000) } })).toBe(
    true,
  );
  expect(validateRequest({ ...r, op: "createScript", options: { name: "New Script" } })).toBe(false);
  const { applyPluginEdit, registerPluginEditHandler } = await import("./scriptEdit");
  const seen: unknown[] = [];
  const unregister = registerPluginEditHandler((request) => {
    seen.push(request);
    return { ok: true };
  });
  try {
    expect(await applyPluginEdit({ owner: "demo", activation: 3, scriptId: "s", revision: 4, text: "Hello" })).toEqual({
      ok: true,
    });
    expect(seen).toHaveLength(1);
  } finally {
    unregister();
  }
  expect(await applyPluginEdit({ owner: "demo", activation: 3, scriptId: "s", revision: 4, text: "Hello" })).toEqual({
    ok: false,
    error: "No active screenplay editor.",
  });
});
it("exports only the theme token allowlist and follows changes", () => {
  const style = document.documentElement.style;
  style.setProperty("--private", "secret");
  style.setProperty("--accent-color", "#123456");
  expect(themeTokens()["--accent-color"]).toBe("#123456");
  expect(themeTokens()["--private"]).toBeUndefined();
  style.setProperty("--accent-color", "#654321");
  expect(themeTokens()["--accent-color"]).toBe("#654321");
  style.removeProperty("--accent-color");
  style.removeProperty("--private");
});
it("offers settings and restores native form defaults before submission", () => {
  render(<SettingsButton owner="demo" name="Demo" fields={r.options.fields!} />);
  expect(screen.getByRole("button", { name: "Settings…" })).toBeEnabled();
  render(<PluginForm request={{ ...r, op: "openSettings" }} initial={{ goal: 97, enabled: true }} finish={vi.fn()} />);
  expect(screen.getByLabelText("Goal")).toHaveValue(97);
  fireEvent.click(screen.getByText("Restore Defaults"));
  expect(screen.getByLabelText("Goal")).toHaveValue(25);
});

import { TaskIndicator } from "./TaskIndicator";
import { updateUI } from "./uiState";
import { useSuggestions } from "./editorTools";
import type { EditorView } from "@codemirror/view";
import { surfaceAction } from "./Surfaces";
const native = vi.hoisted(() => ({
  create: vi.fn(),
  show: vi.fn(async () => {}),
  setFocus: vi.fn(async () => {}),
  setSize: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
  hide: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: () => ({ label: native.create.mock.calls.at(-1)?.[0], onMoved: async () => () => {} }),
  WebviewWindow: class {
    constructor(label: string, opts: unknown) {
      native.create(label, opts);
      Object.assign(this, native);
    }
    once(event: string, callback: () => void) {
      if (event === "tauri://created") queueMicrotask(callback);
      return Promise.resolve();
    }
  },
}));
it("reuses a frameless shell and preserves input and preferred location across docking", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke: async () => null });
  const w: Surface = {
    ...r,
    key: "demo:test",
    location: "window",
    assets: {},
    fields: { filter: "தமிழ்" },
    options: { allowedLocations: ["window", "right"], width: 50000 },
  };
  try {
    await present(w);
    await present(w);
    expect(native.create).toHaveBeenCalledTimes(1);
    expect(native.create).toHaveBeenCalledWith(
      expect.stringMatching(/^plugin-ui-/),
      expect.objectContaining({ decorations: false, width: 1600 }),
    );
    expect(native.setFocus).toHaveBeenCalledTimes(1);
    await surfaceAction(w.key, "hide");
    expect(native.hide).toHaveBeenCalled();
    await surfaceAction(w.key, "resize", { width: 1, height: 9000 });
    expect(native.setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 280, height: 1100 }));
    await present({ ...w, location: "right" });
    expect(native.close).toHaveBeenCalled();
    expect(currentUI().panels[0].fields.filter).toBe("தமிழ்");
    expect(localStorage.getItem("plugin-location:demo:test")).toBe("right");
  } finally {
    removePanel(w.key);
    vi.unstubAllGlobals();
  }
});
it("keeps toolbar clicks owner scoped and exposes accessible progress", () => {
  updateUI({ tools: [{ ...r, op: "toolbar", options: { items: [{ label: "Inspect", command: "inspect" }] } }] });
  task({ ...r, options: { title: "Counting", action: "start", value: 48, cancellable: true } });
  const listener = vi.fn();
  window.addEventListener("plugin-command", listener);
  render(<TaskIndicator />);
  expect(screen.getByRole("progressbar", { name: "Counting" })).toHaveAttribute("aria-valuenow", "48");
  fireEvent.click(screen.getByRole("button", { name: "Inspect" }));
  expect(listener.mock.calls[0][0].detail).toBe("demo:inspect");
  window.removeEventListener("plugin-command", listener);
});
it("moves suggestion focus with arrow keys and dismisses without changing the script", () => {
  const focus = vi.fn();
  const ref = {
    current: {
      hasFocus: true,
      focus,
      scrollDOM: document.createElement("div"),
      state: EditorState.create(),
      coordsAtPos: () => ({ left: 42, bottom: 24 }),
    } as unknown as EditorView,
  };
  function Menu() {
    useSuggestions(ref);
    return null;
  }
  updateUI({
    tools: [
      {
        ...r,
        op: "suggestions",
        options: {
          items: [
            { label: "Scene", command: "scene" },
            { label: "Action", command: "action" },
          ],
        },
      },
    ],
  });
  render(<Menu />);
  fireEvent.keyDown(window, { key: "ArrowDown" });
  expect(screen.getByText("Scene")).toHaveFocus();
  fireEvent.keyDown(window, { key: "ArrowUp" });
  expect(screen.getByText("Action")).toHaveFocus();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(focus).toHaveBeenCalled();
  expect(screen.queryByRole("toolbar")).toBeNull();
});

import { PluginStatusItems } from "./TaskIndicator";
it("bounds status overflow, blocks foreign commands and lets users hide individual items", () => {
  const items = [1, 2, 3, 4].map((id) => ({
    id: String(id),
    pluginId: "demo",
    text: "Item " + id,
    tooltip: "Run " + id,
    command: "foreign:action",
  }));
  const onClick = vi.fn();
  window.addEventListener("plugin-command", onClick);
  render(<PluginStatusItems items={items} />);
  fireEvent.click(screen.getByText("Item 1"));
  expect(onClick).not.toHaveBeenCalled();
  expect(screen.queryByText("Item 4")).toBeNull();
  expect(screen.queryByLabelText("Plugin status items")).toBeNull();
  fireEvent.contextMenu(screen.getByText("Item 1"));
  fireEvent.click(screen.getByText("Show Item 1"));
  expect(screen.getByText("Item 4")).toBeVisible();
  window.removeEventListener("plugin-command", onClick);
  localStorage.removeItem("plugin.status.hidden");
});

it("counts manual results without treating untested buttons as successes", () => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML =
    '<main data-checks><section><h2>Tools</h2><button data-value="one">One</button><button data-value="two">Two</button></section></main>';
  displayData(doc, { checks: { one: "pass" } });
  expect(doc.querySelector("small")?.textContent).toContain("1 passed, 0 failed, 1 untested");
});

import { restorePosition } from "./Surfaces";
it("clamps restored windows on scaled and negative displays, centering after disconnection", () => {
  const monitors = [
    { scaleFactor: 2, workArea: { position: { x: -1800, y: 0 }, size: { width: 1800, height: 1200 } } },
  ];
  expect(restorePosition("-50,980", 500, 400, monitors)).toEqual({ x: -500, y: 200, width: 500, height: 400 });
  expect(restorePosition("-50,980", 500, 400, [])).toEqual({ center: true });
  expect(restorePosition("bad", 500, 400, monitors)).toEqual({ center: true });
});
it("filters dependent options by keyboard and returns the current selection", () => {
  const finish = vi.fn();
  render(
    <PluginForm
      request={{
        ...r,
        options: {
          fields: [
            { id: "type", type: "checkbox", label: "Scenes" },
            {
              id: "item",
              type: "select",
              label: "Pick",
              optionsBy: { field: "type", choices: { false: ["Alice"], true: ["Beach", "Home"] } },
            },
          ],
        },
      }}
      finish={finish}
    />,
  );
  fireEvent.click(screen.getByLabelText("Scenes"));
  const input = screen.getByRole("combobox", { name: "Pick" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "Bea" } });
  expect(screen.getByRole("option")).toHaveTextContent("Beach");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(screen.getByText("OK"));
  expect(finish).toHaveBeenCalledWith({ type: true, item: "Beach" });
});
it("opens a floating selection toolbar and leaves unrelated keyboard input alone", () => {
  const ref = {
    current: {
      hasFocus: false,
      scrollDOM: document.createElement("div"),
      state: EditorState.create({ doc: "scene", selection: { anchor: 0, head: 5 } }),
      coordsAtPos: () => ({ left: 4, top: 70, bottom: 88 }),
    } as unknown as EditorView,
  };
  function Menu() {
    useSuggestions(ref);
    return null;
  }
  updateUI({
    tools: [
      { ...r, op: "toolbar", options: { anchor: "selection", items: [{ label: "Inspect", command: "inspect" }] } },
    ],
  });
  render(<Menu />);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.getByRole("toolbar", { name: "Selection actions" })).toBeVisible();
  fireEvent.click(screen.getByText("Inspect"));
  expect(screen.queryByRole("toolbar")).toBeNull();
});
it("releases panels and tasks across 1000 open and close cycles", async () => {
  for (let i = 0; i < 1000; i++) {
    const key = "demo:" + i;
    await present({ ...r, key, location: "right", assets: {}, fields: {} });
    task({ ...r, options: { id: String(i), action: "start" } });
    task({ ...r, options: { id: String(i), action: "cancel" } });
    removePanel(key);
  }
  expect(currentUI().panels).toHaveLength(0);
  expect(currentUI().tasks).toHaveLength(0);
  expect(currentUI().cancelled.length).toBeLessThanOrEqual(64);
});

import { contextActions } from "./menuActions";
it("scopes menu actions to the source, owner and enabled commands", () => {
  const plugin = {
    id: "demo",
    enabled: true,
    status: "Enabled",
    source: "Local",
    error: null,
    manifest: {
      name: "Demo",
      version: "1",
      description: "",
      permissions: [],
      scope: "script",
      commands: ["scriptTab", "outlineItem", "projectFile", "statusItem"].map((when) => ({
        id: when.toLowerCase(),
        title: when,
        when,
      })),
    },
  };
  expect(contextActions([plugin], {}, "scriptTab")).toHaveLength(1);
  expect(contextActions([plugin], {}, "projectFile")).toHaveLength(0);
  expect(
    contextActions([{ ...plugin, manifest: { ...plugin.manifest, scope: "project" } }], {}, "projectFile"),
  ).toHaveLength(1);
  expect(contextActions([plugin], {}, "statusItem", "another")).toHaveLength(0);
  expect(contextActions([plugin], { "demo:scripttab": { enabled: false } }, "scriptTab")).toHaveLength(0);
  const listener = vi.fn();
  window.addEventListener("plugin-command", listener);
  contextActions([plugin], {}, "outlineItem", undefined, 21)[0].action();
  expect(listener.mock.calls[0][0].detail.input.lineNumber).toBe(21);
  window.removeEventListener("plugin-command", listener);
});

import { createTheme, ThemeProvider } from "@mui/material/styles";
import { createActOneTheme, themes } from "../theme/muiTheme";

it("wraps third-party dialog content and returns the full custom button label", () => {
  const finish = vi.fn();
  const message = "A_long_filename_".repeat(12);
  const label = "Create_another_copy_".repeat(5);
  render(
    <ThemeProvider theme={createActOneTheme(themes[0])}>
      <PluginForm request={{ ...r, op: "dialog", options: { message, buttons: [label] } }} finish={finish} />
    </ThemeProvider>,
  );
  const body = screen.getByText(message).closest(".MuiDialogContent-root");
  expect(body).toHaveClass("MuiDialogContent-dividers");
  expect(body).toHaveStyle({ overflowWrap: "anywhere" });
  const action = screen.getByRole("button", { name: label });
  expect(action.parentElement).toHaveStyle({ flexWrap: "wrap" });
  expect(action).toHaveStyle({ overflowWrap: "anywhere" });
  fireEvent.click(action);
  expect(finish).toHaveBeenCalledWith(label);
});
import { PluginPane, PluginWindow, syncWindows } from "./Surfaces";
import playground from "../../test-plugins/ui-playground/ui/index.html?raw";

it("updates Playground colors on a stylesheet-only theme switch without replacing the search field", () => {
  const key = "demo:playground";
  const style = document.createElement("style");
  document.head.append(style);
  const pane = (color: string) => (
    <ThemeProvider theme={createTheme({ palette: { primary: { main: color } } })}>
      <PluginPane id={key} />
    </ThemeProvider>
  );
  try {
    updateUI({ panels: [{
      ...r, key, location: "right", fields: {}, assets: { "ui/index.html": playground },
      options: { title: "Playground", html: "ui/index.html" },
    }] });
    style.textContent = "body { --bg-sidebar: #073642; }";
    const view = render(pane("#073642"));
    const frame = screen.getByTitle("Playground") as HTMLIFrameElement;
    fireEvent.load(frame);
    const doc = frame.contentDocument!;
    const search = doc.querySelector<HTMLInputElement>("[data-filter]")!;
    search.value = "Dialogs";
    expect(doc.documentElement.style.getPropertyValue("--bg-sidebar")).toBe("#073642");
    style.textContent = "body { --bg-sidebar: #29272c; }";
    view.rerender(pane("#29272c"));
    expect(doc.documentElement.style.getPropertyValue("--bg-sidebar")).toBe("#29272c");
    expect(frame.contentDocument?.querySelector("[data-filter]")).toBe(search);
    expect(search.value).toBe("Dialogs");
  } finally {
    cleanup();
    style.remove();
    removePanel(key);
  }
});

vi.mock("../components/TitleBar", () => ({ TitleBar: () => null }));
it("delivers a floating Playground click and returns the result through the window channel", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke: async () => null });
  native.create.mockClear();
  const key = "demo:dashboard";
  const receive = vi.fn((e: Event) => {
    const detail = (e as CustomEvent).detail;
    const complete = detail.accept();
    const panels = currentUI().panels.map((p) => ({
      ...p,
      options: { ...p.options, data: { result: "Theme received" } },
    }));
    updateUI({ panels });
    syncWindows();
    complete();
  });
  window.addEventListener("plugin-command", receive);
  try {
    await present({
      ...r,
      key,
      location: "window",
      assets: { "ui/index.html": playground },
      fields: {},
      options: { title: "Dashboard", html: "ui/index.html", id: "dashboard" },
    });
    render(<PluginWindow />);
    const frame = (await screen.findByTitle("Dashboard")) as HTMLIFrameElement;
    fireEvent.load(frame);
    const doc = frame.contentDocument!;
    await act(async () => {
      fireEvent.click(doc.querySelector('[data-value="theme"]')!);
    });
    await waitFor(() => expect(receive).toHaveBeenCalledTimes(1));
    expect((receive.mock.calls[0][0] as CustomEvent).detail.input.value).toEqual("theme");
    await waitFor(() => expect(doc.querySelector('[data-text="result"]')?.textContent).toBe("Theme received"));
  } finally {
    window.removeEventListener("plugin-command", receive);
    cleanup();
    removePanel(key);
    vi.unstubAllGlobals();
  }
});

import { PickerWindowContent } from "./Surfaces";
it("searches a separate ActOne picker and submits only a chosen character", async () => {
  const act = vi.fn();
  const surface: Surface = {
    ...r,
    key: "demo:choose",
    location: "window",
    assets: {},
    fields: {},
    op: "openWindow",
    options: {
      id: "choose",
      type: "picker",
      label: "Character",
      options: ["ALICE", "BOB"],
      command: "create",
      submitText: "Create Script",
    },
  };
  render(<PickerWindowContent surface={surface} act={act} busy={false} />);
  const input = screen.getByRole("combobox", { name: "Character" });
  const submit = screen.getByRole("button", { name: "Create Script" });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: "ali" } });
  expect(submit).toBeDisabled();
  fireEvent.click(await screen.findByRole("option", { name: "ALICE" }));
  fireEvent.click(submit);
  expect(act).toHaveBeenCalledWith({ kind: "command", command: "create", value: "ALICE" });
  fireEvent.click(screen.getByText("Cancel"));
  expect(act).toHaveBeenLastCalledWith({ kind: "close" });
});
it("closes a shared confirmation without approving it", () => {
  const finish = vi.fn();
  render(<PluginForm request={{ ...r, op: "confirm", options: { message: "Proceed?" } }} finish={finish} />);
  fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
  expect(finish).toHaveBeenCalledWith(false);
});

it("delivers the character picker to the separate window without an HTML frame", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke: async () => null });
  native.create.mockClear();
  const key = "demo:every-line";
  const receive = vi.fn((e: Event) => {
    (e as CustomEvent).detail.accept()();
  });
  window.addEventListener("plugin-command", receive);
  try {
    localStorage.setItem("plugin-size:" + key, "644,460");
    await present({
      ...r,
      op: "openWindow",
      key,
      location: "window",
      assets: {},
      fields: {},
      options: {
        type: "picker",
        modes: ["Dialogue with scene headings", "Full scenes"],
        title: "Every Line by a Character",
        summary: "Interstellar",
        id: "every-line",
        options: ["ALICE", "BOB"],
        label: "Character",
        command: "create",
        submitText: "Create Script",
        resizable: false,
        width: 440,
        height: 326,
      },
    });
    expect(native.create.mock.calls.at(-1)?.[1]).toMatchObject({ width: 440, height: 326 });
    render(<PluginWindow />);
    const picker = await screen.findByRole("combobox", { name: "Character" });
    expect(screen.getByText("Interstellar")).toBeVisible();
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.change(picker, { target: { value: "bob" } });
    fireEvent.click(await screen.findByRole("option", { name: "BOB" }));
    expect(screen.getByLabelText("Dialogue with scene headings")).toBeChecked();
    fireEvent.click(screen.getByLabelText("Full scenes"));
    fireEvent.click(screen.getByRole("button", { name: "Create Script" }));
    await waitFor(() => expect(receive).toHaveBeenCalledTimes(1));
    expect((receive.mock.calls[0][0] as CustomEvent).detail.input).toMatchObject({
      value: "BOB",
      fields: { mode: "Full scenes" },
    });
  } finally {
    localStorage.removeItem("plugin-size:" + key);
    window.removeEventListener("plugin-command", receive);
    cleanup();
    removePanel(key);
    vi.unstubAllGlobals();
  }
});

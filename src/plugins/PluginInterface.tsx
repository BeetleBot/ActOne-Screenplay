import { useEffect, useRef, useState } from "react";
import { Alert, Button, Popover, Snackbar } from "@mui/material";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useFileActions, useUI, useWorkspaceMetadata } from "../context";
import { desktop, type Plugin } from "./registry";
import { activePluginTarget } from "./liveScript";
import { PluginForm, pick, validFields, flatten, type RequestUI } from "./fields";
import { clearUI, currentUI, eventUI, firePlugin, keyOf, task, themeTokens, updateUI, usePluginUI } from "./uiState";
import { FloatingContent, present, removePanel, surfaceAction, syncWindows } from "./Surfaces";
import { applyPluginEdit } from "./scriptEdit";
interface Prompt {
  preview?: import("./scriptEdit").EditPreview[];
  approve?: () => void;
  r: RequestUI;
  initial?: Record<string, unknown>;
}
function active(r: RequestUI) {
  return r.activation == null || JSON.parse(activePluginTarget() || "[0]")[0] === r.activation;
}
function answer(r: RequestUI, value: unknown) {
  if (desktop()) void invoke("plugin_ui_reply", { token: r.token, value: active(r) ? value : null }).catch(() => {});
}
const grants: Record<string, string> = {
  progress: "ui.statusBar",
  notify: "ui.notifications",
  openPanel: "ui.panel",
  openWindow: "ui.window",
  popover: "ui.popover",
  openFile: "ui.picker",
  saveFile: "ui.picker",
  chooseFolder: "ui.picker",
  commandState: "ui.commands",
  toolbar: "ui.decorations",
  suggestions: "ui.decorations",
  scrollLine: "script.navigate",
  selectLine: "script.select",
  editRanges: "script.write",
  replaceScript: "script.write",
  createScript: "script.create",
};
export function muted(owner: string, p: string) {
  return p === "ui.statusBar"
    ? localStorage.getItem("plugin.hidden." + owner) === "1"
    : localStorage.getItem("plugin.mute." + owner + "." + p) === "1";
}
export function validateRequest(r: RequestUI) {
  const o = r.options;
  const limit = r.op === "replaceScript" || r.op === "createScript" ? 1024 * 1024 : 65536;
  if (!o || typeof o !== "object" || Array.isArray(o) || JSON.stringify(o).length > limit) return false;
  for (const k of [
    "title",
    "message",
    "id",
    "command",
    "key",
    "action",
    "html",
    "label",
    "placeholder",
    "type",
    "submitText",
    "confirmText",
    "cancelText",
    "anchor",
    "suggestedName",
    "text",
    "scriptId",
    "summary",
    "name",
  ] as const)
    if (o[k] != null && typeof o[k] !== "string") return false;
  if (
    o.details &&
    (!Array.isArray(o.details) ||
      o.details.length > 12 ||
      !o.details.every(
        (item) =>
          item &&
          typeof item.label === "string" &&
          item.label.length <= 120 &&
          (typeof item.value === "string" || typeof item.value === "number"),
      ))
  )
    return false;
  for (const items of [o.buttons, o.options, o.extensions, o.allowedLocations])
    if (items && (!Array.isArray(items) || !items.every((x) => typeof x === "string"))) return false;
  for (const k of ["duration", "width", "height", "revision"] as const)
    if (o[k] != null && typeof o[k] !== "number") return false;
  for (const k of ["resizable", "maximizable", "alwaysOnTop"] as const)
    if (o[k] != null && typeof o[k] !== "boolean") return false;
  if (
    r.op === "replaceScript" &&
    (typeof o.text !== "string" || typeof o.scriptId !== "string" || typeof o.revision !== "number")
  )
    return false;
  if (r.op === "createScript" && (typeof o.text !== "string" || typeof o.name !== "string")) return false;
  if (
    o.items &&
    (!Array.isArray(o.items) ||
      o.items.length > 12 ||
      !o.items.every((x) => typeof x?.label === "string" && typeof x.command === "string"))
  )
    return false;
  if (
    o.type === "picker" &&
    (!o.id ||
      r.op !== "openWindow" ||
      o.html != null ||
      !o.options?.length ||
      !o.command ||
      !/^[a-z][a-z0-9.-]*$/.test(o.command))
  )
    return false;
  if (
    o.modes !== undefined &&
    (o.type !== "picker" ||
      !Array.isArray(o.modes) ||
      !o.modes.length ||
      o.modes.length > 6 ||
      new Set(o.modes).size !== o.modes.length ||
      !o.modes.every((m) => typeof m === "string" && m.trim() && m.length <= 80))
  )
    return false;
  if (o.id && !/^[a-zA-Z0-9.-]{1,96}$/.test(o.id)) return false;
  if (o.fields && !validFields(o.fields)) return false;
  if (o.fields && r.op !== "form") return false;
  if (o.value != null && typeof o.value === "object" && !Array.isArray(o.value) && r.op !== "settings") return false;
  return true;
}
function anchor(r: RequestUI) {
  const name = r.options.anchor || "";
  if (name.startsWith("statusBar:"))
    return Array.from(document.querySelectorAll<HTMLElement>("[data-plugin-status]")).find(
      (n) => n.dataset.pluginStatus === r.owner + ":" + name.slice(10),
    );
  return document.querySelector<HTMLElement>(
    name === "toolbar"
      ? "[role=toolbar]"
      : name === "pane"
        ? "[data-plugin-pane]"
        : ".cm-cursor, .cm-selectionBackground, .cm-activeLine",
  );
}
export function PluginInterface() {
  const { activeRightPane, setActiveRightPane } = useUI();
  const { activeFileId } = useWorkspaceMetadata();
  const fileActions = useFileActions();
  const [reviewed, review] = useState<number>();
  const [prompts, set] = useState<Prompt[]>([]);
  const [toasts, toast] = useState<RequestUI[]>([]);
  const ui = usePluginUI();
  const live = useRef(new Map<number, RequestUI>());
  const recent = useRef(new Map<string, number>());
  const pop = ui.panels.find((p) => p.location === "popover");
  function finish(r: RequestUI, value: unknown) {
    live.current.delete(r.token);
    set((q) => q.filter((x) => x.r.token !== r.token));
    answer(r, value);
  }
  useEffect(() => {
    if (
      activeRightPane?.startsWith("plugin:") &&
      !ui.panels.some((p) => p.location === "right" && "plugin:" + p.key === activeRightPane)
    )
      setActiveRightPane(null);
  }, [ui.panels, activeRightPane, setActiveRightPane]);
  useEffect(() => {
    if (!desktop()) return;
    if (activeFileId) eventUI("projectOpen");
    return () => {
      if (activeFileId) eventUI("projectClose");
      for (const p of currentUI().panels) removePanel(p.key);
    };
  }, [activeFileId]);
  useEffect(() => {
    if (!desktop()) return;
    let stopped = false;
    const pending = live.current;
    function addToast(r: RequestUI) {
      toast((q) => [...q.filter((t) => keyOf(t) !== keyOf(r)).slice(-7), r]);
    }
    function revoke() {
      for (const r of pending.values()) if (r.activation != null) finish(r, null);
      toast((q) => q.filter((r) => r.activation == null));
      for (const panel of currentUI().panels) {
        if (panel.activation != null && panel.options.type === "picker") removePanel(panel.key);
      }
      const u = currentUI();
      updateUI({
        commands: {},
        tools: u.tools.filter((r) => r.activation == null),
        tasks: u.tasks.filter((r) => r.activation == null),
        panels: u.panels
          .filter((p) => p.location !== "popover")
          .map((p) =>
            p.activation == null
              ? p
              : { ...p, inactive: true, fields: {}, scrollTop: 0, options: { ...p.options, data: {} } },
          ),
      });
      syncWindows();
    }
    function resume() {
      const activation = JSON.parse(activePluginTarget() || "[0]")[0];
      updateUI({ panels: currentUI().panels.map((p) => (p.inactive ? { ...p, inactive: false, activation } : p)) });
      syncWindows();
    }
    async function sweep() {
      const plugins = await invoke<Plugin[]>("plugin_list");
      if (stopped) return;
      const u = currentUI();
      const ok = (r: RequestUI) =>
        plugins.some((p) => p.id === r.owner && ["Enabled", "Running"].includes(p.status)) &&
        !muted(r.owner, grants[r.op] || "ui.dialog");
      for (const r of pending.values()) if (!ok(r)) finish(r, null);
      const valid = new Set(plugins.filter((p) => ["Enabled", "Running"].includes(p.status)).map((p) => p.id));
      updateUI({
        panels: u.panels.filter(ok),
        tasks: u.tasks.filter(ok),
        tools: u.tools.filter(ok),
        commands: Object.fromEntries(Object.entries(u.commands).filter(([k]) => valid.has(k.split(":")[0]))),
      });
      toast((q) => q.filter(ok));
      syncWindows();
    }
    async function handle(r: RequestUI) {
      const { op, owner, options: o } = r;
      if (stopped || !validateRequest(r) || !active(r)) return answer(r, null);
      const grant = grants[op] || "ui.dialog";
      if (
        muted(owner, grant) ||
        (r.automatic &&
          muted(owner, "ui.automatic") &&
          ["ui.dialog", "ui.window", "ui.picker", "ui.panel", "ui.popover"].includes(grant))
      )
        return answer(r, null);
      pending.set(r.token, r);
      const done = (v: unknown = null) => {
        if (pending.delete(r.token)) answer(r, v);
      };
      try {
        const key = keyOf(r);
        if (op === "theme") return done(themeTokens());
        if (op === "settings") {
          const values = await invoke<Record<string, unknown>>("plugin_options", {
            id: owner,
            values: o.key && o.value !== undefined ? { [o.key]: o.value } : null,
          });
          return done(o.key ? (values[o.key] ?? null) : values);
        }
        if (op === "reset") {
          clearUI(owner);
          syncWindows();
          toast((q) => q.filter((t) => t.owner !== owner));
          return done(true);
        }
        if (op === "scrollLine" || op === "selectLine" || op === "editRanges") {
          const request = {
            owner,
            activation: r.activation,
            scriptId: o.scriptId || "",
            revision: o.revision ?? -1,
            generation: o.generation,
            expectedActivation: o.expectedActivation,
            op,
            lineId: o.lineId,
            edits: o.edits,
          } as const;
          const commit = async () => {
            if (!pending.has(r.token) || !active(r)) return done();
            return done(await applyPluginEdit(request));
          };
          if (op === "editRanges" && (o.preview || (o.edits?.length ?? 0) > 1)) {
            const result = await applyPluginEdit({ ...request, preview: true });
            if (!result.ok) return done(result);
            if (!pending.has(r.token) || !active(r)) return done();
            const dialog = {
              ...r,
              op: "confirm",
              options: { title: "Review screenplay edits", confirmText: "Apply edits" },
            };
            set((q) => [
              ...q,
              {
                r: dialog,
                preview: result.preview,
                approve: () => {
                  set((list) => list.filter((p) => p.r.token !== r.token));
                  void commit();
                },
              },
            ]);
            return;
          }
          return commit();
        }
        if (op === "replaceScript") {
          const result = await applyPluginEdit({
            owner,
            activation: r.activation,
            scriptId: o.scriptId || "",
            revision: o.revision ?? -1,
            text: o.text || "",
          });
          return done(result);
        }
        if (op === "createScript") {
          const name = (o.name || "").trim();
          if (!name || name.length > 120 || typeof o.text !== "string" || o.text.length > 1024 * 1024)
            return done(null);
          return done(await fileActions.addScript(name, "fountain", o.text));
        }
        if (op === "notify") {
          if (o.action === "dismiss") toast((q) => q.filter((t) => keyOf(t) !== key));
          else addToast(r);
          return done(true);
        }
        if (op === "progress") {
          const result = task(r);
          if (o.action === "complete" && o.message) addToast(r);
          return done(result);
        }
        if (op === "commandState") {
          const commands = currentUI().commands;
          if (
            !Object.hasOwn(commands, key) &&
            Object.keys(commands).filter((k) => k.startsWith(owner + ":")).length >= 32
          )
            return done(false);
          updateUI({
            commands: {
              ...commands,
              [key]: { title: o.title?.slice(0, 120), enabled: o.enabled, shortcut: o.shortcut?.slice(0, 32) },
            },
          });
          return done(true);
        }
        if (op === "toolbar" || op === "suggestions") {
          updateUI({ tools: [...currentUI().tools.filter((t) => t.owner !== owner || t.op !== op), r] });
          return done(true);
        }
        if (op === "surface") {
          await surfaceAction(key, o.action || "", o);
          return done(true);
        }
        if (op === "send") {
          const u = currentUI();
          const found = u.panels.find((p) => p.key === key);
          if (!found || found.inactive) return done(false);
          const data = { ...found.options.data, ...o.data };
          if (new TextEncoder().encode(JSON.stringify(data)).length > 65536) return done(false);
          updateUI({
            panels: u.panels.map((p) => (p !== found ? p : { ...p, options: { ...p.options, data } })),
          });
          syncWindows();
          return done(true);
        }
        if (["openWindow", "openPanel", "popover"].includes(op)) {
          const picker = o.type === "picker";
          const assets = picker ? {} : await invoke<Record<string, string>>("plugin_ui_assets", { id: owner });
          const plugin = (await invoke<Plugin[]>("plugin_list")).find((p) => p.id === owner);
          if (
            stopped ||
            !pending.has(r.token) ||
            !active(r) ||
            !plugin?.enabled ||
            (picker
              ? !plugin.manifest?.commands.some((c) => c.id === o.command)
              : !o.html?.endsWith(".html") || !Object.hasOwn(assets, o.html))
          )
            return done(false);
          const permissions = plugin.manifest?.permissions || [];
          const movable =
            !picker &&
            permissions.includes("ui.panel") &&
            permissions.includes("ui.window") &&
            !muted(owner, "ui.panel") &&
            !muted(owner, "ui.window") &&
            o.allowedLocations?.includes("right") &&
            o.allowedLocations.includes("window");
          const old = currentUI().panels.find((p) => p.key === key);
          if (!old && currentUI().panels.length >= 12) return done(false);
          if (op === "popover")
            for (const p of currentUI().panels.filter((p) => p.location === "popover")) removePanel(p.key);
          const preferred = movable && localStorage.getItem("plugin-location:" + key);
          const location =
            op === "popover"
              ? "popover"
              : preferred === "right" || (!preferred && op === "openPanel")
                ? "right"
                : "window";
          await present({
            ...r,
            options: { ...o, allowedLocations: movable ? ["right", "window"] : [] },
            key,
            assets,
            fields: old?.fields || {},
            location,
          });
          if (!pending.has(r.token) || !active(r)) removePanel(key);
          return done(true);
        }
        if (r.automatic) {
          const now = Date.now();
          if (now - (recent.current.get(owner) || 0) < 2000) return done();
          recent.current.set(owner, now);
        }
        if (["openFile", "chooseFolder", "saveFile"].includes(op)) {
          if (r.automatic) {
            set((q) => [...q, { r }]);
            return;
          }
          return done(await pick(op, o));
        }
        if (op === "form" && flatten(o.fields || []).some((f) => ["file", "folder"].includes(f.type))) {
          const p = (await invoke<Plugin[]>("plugin_list")).find((p) => p.id === owner);
          if (!p?.manifest?.permissions.includes("ui.picker") || muted(owner, "ui.picker")) return done();
        }
        let initial: Record<string, unknown> | undefined;
        if (op === "openSettings") {
          const plugin = (await invoke<Plugin[]>("plugin_list")).find((p) => p.id === owner);
          o.fields = plugin?.manifest?.settings || [];
          initial = await invoke<Record<string, unknown>>("plugin_options", { id: owner });
        }
        if (!pending.has(r.token) || !active(r) || !validFields(o.fields || [])) return done();
        if (!r.automatic)
          void import("@tauri-apps/api/window").then((m) => m.getCurrentWindow().setFocus()).catch(() => {});
        set((q) => [...q, { r, initial }]);
      } catch (e) {
        done();
        if (!stopped) addToast({ ...r, options: { type: "error", message: String(e) } });
      }
    }
    window.addEventListener("plugin-revoke", revoke);
    window.addEventListener("plugin-activated", resume);
    const listeners = [
      listen<RequestUI>("plugin-ui-request", (e) => {
        if (!stopped) void handle(e.payload);
      }),
      listen<number>("plugin-ui-dismiss", (e) => {
        pending.delete(e.payload);
        set((q) => q.filter((p) => p.r.token !== e.payload));
      }),
      listen("plugins-changed", () => void sweep().catch(() => {})),
    ];
    return () => {
      stopped = true;
      window.removeEventListener("plugin-revoke", revoke);
      window.removeEventListener("plugin-activated", resume);
      listeners.forEach((l) => void l.then((f) => f()).catch(() => {}));
      for (const r of pending.values()) answer(r, null);
      pending.clear();
    };
  }, []);
  useEffect(() => {
    if (!pop) return;
    const close = () => removePanel(pop.key);
    const target = anchor(pop);
    const observer =
      target && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entries) => {
            if (entries.some((e) => !e.isIntersecting)) close();
          })
        : null;
    if (target) observer?.observe(target);
    const onScroll = (e: Event) => {
      if ((e.target as Element)?.closest?.(".cm-scroller")) close();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [pop]);
  async function reviewPrompt(r: RequestUI) {
    if (!active(r) || !live.current.has(r.token)) return;
    if (["openFile", "chooseFolder", "saveFile"].includes(r.op)) {
      if (muted(r.owner, "ui.picker") || muted(r.owner, "ui.automatic")) return finish(r, null);
      set((q) => q.filter((p) => p.r.token !== r.token));
      const value = await pick(r.op, r.options).catch(() => null);
      if (live.current.has(r.token)) finish(r, value);
      return;
    }
    review(r.token);
  }
  const first = prompts[0],
    t = toasts[0],
    dismiss = () => toast((q) => q.slice(1));
  return (
    <>
      {first?.r.automatic && reviewed !== first.r.token ? (
        <Snackbar
          open
          anchorOrigin={{ vertical: "top", horizontal: "center" }}
          message={first.r.name + " has a question"}
          action={
            <>
              <Button onClick={() => void reviewPrompt(first.r)}>Review</Button>
              <Button onClick={() => finish(first.r, null)}>Dismiss</Button>
            </>
          }
        />
      ) : (
        first && (
          <PluginForm
            key={first.r.token}
            request={first.r}
            initial={first.initial}
            preview={first.preview}
            finish={(v) =>
              first.approve && v === true
                ? first.approve()
                : finish(first.r, first.approve ? { ok: false, code: "cancelled", error: "Edit cancelled." } : v)
            }
          />
        )
      )}
      {t && (
        <Snackbar
          open
          key={t.token}
          autoHideDuration={t.options.duration === 0 ? null : t.options.duration || 4500}
          onClose={dismiss}
        >
          <Alert
            onClose={dismiss}
            severity={
              t.options.type === "error"
                ? "error"
                : t.options.type === "success"
                  ? "success"
                  : t.options.type === "warning"
                    ? "warning"
                    : "info"
            }
          >
            {t.name} · {t.options.message || t.options.title}
            {t.options.command && (
              <Button
                onClick={() => {
                  eventUI("notificationClick");
                  firePlugin(t.owner, t.options.command!);
                  dismiss();
                }}
              >
                {t.options.label || "Open"}
              </Button>
            )}
          </Alert>
        </Snackbar>
      )}
      {pop && (
        <Popover
          open
          anchorEl={anchor(pop) || document.body}
          onClose={() => removePanel(pop.key)}
          slotProps={{
            paper: {
              role: "dialog",
              "aria-label": pop.options.title || pop.name,
              sx: {
                display: "flex",
                flexDirection: "column",
                maxWidth: "calc(100vw - 32px)",
                maxHeight: "calc(100vh - 32px)",
                width: pop.options.width || 320,
                height: pop.options.height || 230,
              },
            },
          }}
        >
          <FloatingContent s={pop} />
        </Popover>
      )}
    </>
  );
}

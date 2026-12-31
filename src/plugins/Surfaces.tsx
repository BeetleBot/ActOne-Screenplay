import { useTheme } from "@mui/material/styles";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PersonIcon } from "../components/Icons";
import { RadioGroup, Radio, FormControlLabel, Autocomplete, TextField, Box, Button, Typography } from "@mui/material";
import { WebviewWindow, getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { TitleBar } from "../components/TitleBar";
import { desktop } from "./registry";
import { currentUI, eventUI, firePlugin, themeTokens, updateUI, usePluginUI, type Surface } from "./uiState";
const tags = new Set(
  "main section article aside nav header footer details summary div span p pre code h1 h2 h3 h4 h5 h6 b em strong i small label input textarea button select option table thead tbody tr td th ol ul li hr br progress meter img fieldset legend output actone-toolbar actone-button actone-panel actone-tabs actone-tooltip".split(
    " ",
  ),
);
const attrs = new Set(
  "class id type placeholder value name min max step rows cols size title disabled checked selected alt role aria-label data-checks data-filter data-command data-text data-list data-options data-icon icon data-action data-value aria-expanded".split(
    " ",
  ),
);
const baseStyle = `
*{box-sizing:border-box}html{color-scheme:light dark}button,input,select,textarea{min-height:28px}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid var(--text-main);outline-offset:2px}@media(forced-colors:active){button:focus-visible{outline:2px solid Highlight}}body{background:var(--bg-app);color:var(--text-main);font:13px/1.5 var(--font-ui);margin:14px;overflow-wrap:anywhere}input,button,textarea,select{font:inherit;color:inherit;background:var(--bg-sidebar);border:1px solid var(--border-color);border-radius:var(--radius);padding:5px 9px;margin:3px;max-width:100%;accent-color:var(--accent-color)}button{cursor:pointer}button:hover,button.primary{background:var(--accent-color);color:var(--on-accent)}:focus-visible{outline:2px solid var(--accent-color);outline-offset:1px}table{width:100%;border-collapse:collapse}th,td{padding:6px;text-align:left;border-bottom:1px solid var(--border-color)}small{color:var(--text-muted)}actone-toolbar,actone-tabs{display:flex;gap:4px;flex-wrap:wrap}actone-panel,section{display:block;padding:10px;background:var(--bg-sidebar);margin:8px 0;border:1px solid var(--border-color)}img{max-width:100%}pre{white-space:pre-wrap}*{scrollbar-color:var(--text-muted) transparent}@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`;
const icons: Record<string, string> = { refresh: "↻", download: "↓", search: "⌕", check: "✓", close: "×", add: "+" };
function asset(s: Surface, path: string) {
  if (!path || /[:\\?#]/.test(path)) return "";
  const parts = s.options.html!.split("/").slice(0, -1);
  for (const name of path.split("/")) {
    if (name === "..") {
      if (!parts.length) return "";
      parts.pop();
    } else if (name && name !== ".") parts.push(name);
  }
  return s.assets[parts.join("/")] || "";
}
// Parse into inert template content, then construct an allowlisted tree. No package
// script, event attribute, URL or form submission enters the editor document.
export function renderContent(doc: Document, s: Surface) {
  const template = doc.createElement("template");
  template.innerHTML = s.assets[s.options.html!] || "";
  let count = 0;
  const styles = [baseStyle];
  function copy(from: Node, to: Node, depth: number) {
    if (depth > 32) return;
    for (const node of Array.from(from.childNodes)) {
      if (++count > 5000) return;
      if (node.nodeType === 3) {
        to.appendChild(doc.createTextNode(node.textContent || ""));
        continue;
      }
      const e = node as Element,
        name = e.localName;
      if (name === "style" || name === "link") {
        const css = name === "style" ? e.textContent || "" : asset(s, e.getAttribute("href") || "");
        if (!/@import/i.test(css))
          styles.push(
            css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/gi, (_, p) => {
              const a = asset(s, p);
              return a.startsWith("data:") ? 'url("' + a + '")' : "none";
            }),
          );
        continue;
      }
      if (!tags.has(name)) continue;
      const child = doc.createElement(name === "actone-button" ? "button" : name);
      if (child.localName === "button") child.setAttribute("type", "button");
      for (const attr of Array.from(e.attributes)) {
        if (!attrs.has(attr.name)) continue;
        if (
          attr.name === "type" &&
          !/^(text|search|number|range|checkbox|radio|color|date|time|button)$/.test(attr.value)
        )
          continue;
        child.setAttribute(attr.name, attr.value);
      }
      if (name === "img") {
        const data = asset(s, e.getAttribute("src") || "");
        if (data.startsWith("data:image/")) child.setAttribute("src", data);
      }
      const icon = e.getAttribute("icon");
      if (icon && Object.hasOwn(icons, icon)) child.append(icons[icon] + " ");
      copy(e, child, depth + 1);
      to.appendChild(child);
    }
  }
  doc.body.replaceChildren();
  copy(template.content, doc.body, 0);
  const report = doc.querySelector<HTMLElement>('[data-text="report"]');
  if (report && doc.querySelector('[data-action="report"]')) report.hidden = true;
  const style = doc.createElement("style");
  style.textContent = styles.join("\n");
  doc.head.appendChild(style);
  syncSelectOptions(doc, s.options.data || {});
  for (const input of doc.querySelectorAll<HTMLInputElement>("input[name],select[name],textarea[name]")) {
    if (Object.hasOwn(s.fields, input.name)) {
      if (input.type === "checkbox") input.checked = s.fields[input.name] === "true";
      else input.value = s.fields[input.name];
    }
  }
}
function syncSelectOptions(doc: Document, data: Record<string, unknown>) {
  for (const select of doc.querySelectorAll<HTMLSelectElement>("select[data-options]")) {
    const key = select.dataset.options || "";
    if (!Object.hasOwn(data, key) || !Array.isArray(data[key])) continue;
    const previous = select.value;
    const values = (data[key] as unknown[]).filter((value): value is string => typeof value === "string").slice(0, 500);
    select.replaceChildren(
      ...values.map((value) => {
        const option = doc.createElement("option");
        option.value = value;
        option.textContent = value;
        return option;
      }),
    );
    if (values.includes(previous)) select.value = previous;
    else if (values.length) select.selectedIndex = 0;
  }
}
export function displayData(doc: Document, data: Record<string, unknown>) {
  if (doc.querySelector("[data-checks]") && data.checks && typeof data.checks === "object") {
    const checks = data.checks as Record<string, unknown>;
    for (const section of doc.querySelectorAll("section")) {
      const items = Array.from(section.querySelectorAll<HTMLElement>("button[data-value]"));
      const heading = section.querySelector("h2");
      if (!heading || !items.length) continue;
      let passed = 0,
        failed = 0;
      for (const button of items) {
        const status = checks[button.dataset.value!];
        if (status === "pass") passed++;
        if (status === "fail") failed++;
        button.dataset.result = status === "pass" ? "pass" : status === "fail" ? "fail" : "untested";
        button.title = button.dataset.result;
      }
      let summary = heading.querySelector("small");
      if (!summary) {
        summary = doc.createElement("small");
        heading.appendChild(summary);
      }
      summary.textContent =
        " · " + passed + " passed, " + failed + " failed, " + (items.length - passed - failed) + " untested";
    }
  }
  syncSelectOptions(doc, data);
  for (const node of doc.querySelectorAll<HTMLElement>("[data-text],[data-list]")) {
    const key = node.dataset.text || node.dataset.list || "";
    if (!Object.hasOwn(data, key)) continue;
    const value = data[key];
    if (node.dataset.list && Array.isArray(value))
      node.replaceChildren(
        ...value.slice(0, 500).map((x) => {
          const li = doc.createElement("li");
          li.textContent = String(x);
          return li;
        }),
      );
    else node.textContent = typeof value === "string" ? value : JSON.stringify(value);
  }
}
interface Action {
  kind: string;
  command?: string;
  fields?: Record<string, string>;
  scrollTop?: number;
  value?: string;
  request?: string;
}
function Content({ surface: s, act }: { surface: Surface; act: (a: Action) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, set] = useState<Document | null>(null);
  const handler = useRef(act);
  handler.current = act;
  const theme = useTheme();
  // CssBaseline changes the host stylesheet without mutating body attributes.
  useLayoutEffect(() => {
    if (!doc) return;
    const sync = () => {
      const root = getComputedStyle(document.body || document.documentElement);
      for (const [name, value] of Object.entries(themeTokens())) doc.documentElement.style.setProperty(name, value);
      doc.documentElement.style.colorScheme = root.colorScheme;
      doc.documentElement.style.setProperty(
        "--on-accent",
        root.getPropertyValue("--text-on-accent") || "#fff",
      );
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true });
    if (document.body) observer.observe(document.body, { attributes: true });
    return () => observer.disconnect();
  }, [doc, theme]);

  useEffect(() => {
    if (!doc) return;
    renderContent(doc, s);
    if (s.location === "popover" && !s.automatic)
      doc.querySelector<HTMLElement>("button:not([disabled]),input:not([disabled]),select,textarea")?.focus();
    doc.documentElement.scrollTop = s.scrollTop ?? 0;
    const scroll = () => handler.current({ kind: "state", scrollTop: doc.documentElement.scrollTop });
    doc.addEventListener("scroll", scroll);
    const fields = () =>
      Object.fromEntries(
        Array.from(doc.querySelectorAll<HTMLInputElement>("input[name],select[name],textarea[name]"))
          .slice(0, 64)
          .map((i) => [i.name, i.type === "checkbox" ? String(i.checked) : i.value.slice(0, 4096)]),
      );
    const input = () => {
      const search = doc.querySelector<HTMLInputElement>("[data-filter]")?.value.toLowerCase() || "";
      for (const group of doc.querySelectorAll("section")) {
        const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>("button[data-command]"));
        for (const b of buttons)
          b.hidden =
            !!search && !(b.textContent + " " + group.querySelector("h2")?.textContent).toLowerCase().includes(search);
        if (buttons.length) group.hidden = buttons.every((b) => b.hidden);
      }
      handler.current({ kind: "state", fields: fields() });
    };
    const click = (e: MouseEvent) => {
      const item = e.currentTarget as HTMLElement;
      e.stopPropagation();
      e.preventDefault();
      if (item.dataset.action === "report") {
        const report = doc.querySelector<HTMLElement>('[data-text="report"]');
        if (report) {
          report.hidden = !report.hidden;
          item.setAttribute("aria-expanded", String(!report.hidden));
          if (!report.hidden) report.scrollIntoView?.({ block: "nearest" });
        }
        return;
      }
      if (item.dataset.action === "copy") {
        const report = doc.querySelector('[data-text="report"]')?.textContent;
        if (!report || !navigator.clipboard?.writeText) {
          item.textContent = "Select the report to copy";
          return;
        }
        if (e.isTrusted)
          void navigator.clipboard
            ?.writeText(report)
            .then(() => (item.textContent = "Copied"))
            .catch(() => (item.textContent = "Copy unavailable"));
        return;
      }
      const output = doc.querySelector<HTMLElement>('[data-text="result"]');
      if (output) output.textContent = "Running " + (item.textContent?.trim() || item.dataset.command) + "…";
      handler.current({
        kind: item.dataset.action || "command",
        fields: fields(),
        command: item.dataset.command,
        value: item.dataset.value,
      });
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape" && s.location === "popover") handler.current({ kind: "close" });
    };
    doc.addEventListener("keydown", keyboard);
    // Bind to the trusted controls as they are mounted, including controls inside nested markup.
    const controls = Array.from(doc.querySelectorAll<HTMLElement>("[data-command],[data-action]"));
    for (const control of controls) control.addEventListener("click", click);
    doc.addEventListener("input", input);
    return () => {
      doc.removeEventListener("scroll", scroll);
      doc.removeEventListener("keydown", keyboard);
      for (const control of controls) control.removeEventListener("click", click);
      doc.removeEventListener("input", input);
    };
  }, [doc, s.key, s.assets[s.options.html!]]);
  useEffect(() => {
    if (doc) displayData(doc, s.options.data || {});
  }, [doc, s.options.data]);
  return (
    <iframe
      ref={ref}
      title={s.options.title || s.name}
      // WebKitGTK suppresses listeners attached by the parent unless the frame
      // permits scripts. The iframe contains only markup sanitized by
      // renderContent and CSP script-src 'none' blocks package scripts.
      sandbox="allow-same-origin allow-scripts"
      style={{ border: 0, width: "100%", flex: 1, minHeight: 0 }}
      srcDoc={`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'none';style-src 'unsafe-inline';img-src data:;font-src data:;form-action 'none';base-uri 'none'"><body></body>`}
      onLoad={() => set(ref.current?.contentDocument ?? null)}
    />
  );
}
const windows = new Map<
  string,
  { channel: BroadcastChannel; win: WebviewWindow; send: (s: Surface) => void; close: () => void }
>();
const canMove = (s: Surface) =>
  s.options.allowedLocations?.includes("right") && s.options.allowedLocations.includes("window");
export function removePanel(key: string) {
  windows.get(key)?.close();
  updateUI({ panels: currentUI().panels.filter((p) => p.key !== key) });
}
function action(key: string, a: Action) {
  const s = currentUI().panels.find((p) => p.key === key);
  if (!s || s.inactive) return;
  if (a.scrollTop != null && Number.isFinite(a.scrollTop)) s.scrollTop = a.scrollTop;
  if (a.fields) s.fields = a.fields;
  if (a.kind === "command" && a.command)
    firePlugin(s.owner, a.command, { id: s.options.id, fields: s.fields, value: a.value }, (error) => {
      const current = currentUI().panels.find((p) => p.key === key);
      if (current?.token !== s.token || current?.activation !== s.activation) return;
      const message = error || "";
      if (a.request) windows.get(key)?.channel.postMessage({ feedback: message, request: a.request });
      if (error) {
        updateUI({
          panels: currentUI().panels.map((p) =>
            p !== current ? p : { ...p, options: { ...p.options, data: { ...p.options.data, result: message } } },
          ),
        });
        syncWindows();
      }
    });
  if (a.kind === "close") removePanel(key);
  if (canMove(s) && a.kind === "dock") void present({ ...s, location: "right" });
  if (canMove(s) && a.kind === "float") void present({ ...s, location: "window" });
}
export function syncWindows() {
  for (const [key, w] of windows) {
    const s = currentUI().panels.find((p) => p.key === key && p.location === "window");
    if (s) w.send(s);
    else w.close();
  }
}
interface DisplayArea {
  scaleFactor: number;
  workArea: { position: { x: number; y: number }; size: { width: number; height: number } };
}
export function restorePosition(saved: string | null, width: number, height: number, monitors: DisplayArea[]) {
  if (!saved) return { center: true };
  const [x, y] = saved.split(",").map(Number);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { center: true };
  for (const {
    workArea: { position: p, size },
    scaleFactor: scale,
  } of monitors) {
    if (x < p.x || y < p.y || x >= p.x + size.width || y >= p.y + size.height) continue;
    const w = Math.min(width, Math.floor(size.width / scale)),
      h = Math.min(height, Math.floor(size.height / scale));
    return {
      x: Math.min(x, p.x + size.width - w * scale) / scale,
      y: Math.min(y, p.y + size.height - h * scale) / scale,
      width: w,
      height: h,
    };
  }
  return { center: true };
}
export async function present(s: Surface) {
  const key = s.key;
  if (s.location === "window" && desktop()) {
    const existing = windows.get(key);
    if (existing) {
      if (!s.automatic) {
        await existing.win.show();
        await existing.win.setFocus();
      }
    } else {
      const label = "plugin-ui-" + crypto.randomUUID();
      const channel = new BroadcastChannel(label);
      const o = s.options;
      const clamp = (n: unknown, min: number, max: number, fallback: number) =>
        typeof n === "number" ? Math.max(min, Math.min(n, max)) : fallback;
      const pref =
        o.resizable === false
          ? undefined
          : localStorage
              .getItem("plugin-size:" + key)
              ?.split(",")
              .map(Number);
      const width = clamp(pref?.[0] || o.width, 280, 1600, 680),
        height = clamp(pref?.[1] || o.height, 220, 1100, 520);
      const saved = localStorage.getItem("plugin-position:" + key);
      const monitors = saved
        ? await import("@tauri-apps/api/window").then((m) => m.availableMonitors()).catch(() => [])
        : [];
      const win = new WebviewWindow(label, {
        url: "/?modal=plugin-ui",
        title: o.title || s.name,
        width,
        height,
        resizable: o.resizable !== false,
        maximizable: o.maximizable !== false,
        alwaysOnTop: o.alwaysOnTop === true,
        decorations: false,
        focus: !s.automatic,
        ...restorePosition(saved, width, height, monitors || []),
      });
      const close = () => {
        windows.delete(key);
        channel.close();
        void win.close().catch(() => {});
      };
      let last: Surface | undefined;
      const send = (surface: Surface) => {
        if (last === surface) return;
        if (last?.assets === surface.assets) {
          const patch = { ...surface, assets: undefined };
          channel.postMessage({ patch });
        } else channel.postMessage({ surface });
        last = surface;
      };
      windows.set(key, { channel, win, send, close });
      channel.onmessage = ({ data }) => {
        if (data.kind === "ready") {
          last = undefined;
          send(currentUI().panels.find((x) => x.key === key) || s);
          return;
        }
        if (data.kind === "event") {
          eventUI(data.event);
          return;
        }
        const current = currentUI().panels.find((p) => p.key === key);
        if (current && current.activation === data.activation && current.token === data.token) action(key, data);
      };
      void win.once("tauri://destroyed", () => {
        if (windows.get(key)?.win === win) {
          windows.delete(key);
          channel.close();
          removePanel(key);
          eventUI("windowClose");
        }
      });
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(Error("Window setup timed out")), 10000);
        void win.once("tauri://created", () => {
          clearTimeout(t);
          resolve();
        });
        void win.once("tauri://error", (e) => {
          clearTimeout(t);
          reject(Error(String(e.payload)));
        });
      }).catch((e) => {
        close();
        throw e;
      });
      eventUI("windowOpen");
    }
  }
  updateUI({ panels: [...currentUI().panels.filter((p) => p.key !== key), s] });
  if (canMove(s)) localStorage.setItem("plugin-location:" + key, s.location);
  syncWindows();
  if (s.location === "right") window.dispatchEvent(new CustomEvent("plugin-pane", { detail: key }));
}
export function surfaceAction(key: string, op: string, options: Surface["options"] = {}) {
  const win = windows.get(key)?.win;
  if (op === "close") removePanel(key);
  else if (op === "resize" && win && typeof options.width === "number" && typeof options.height === "number")
    return win.setSize(
      new LogicalSize(Math.min(1600, Math.max(280, options.width)), Math.min(1100, Math.max(220, options.height))),
    );
  else if (op === "hide") return win?.hide();
  else if (op === "focus" || op === "show") return win?.show().then(() => win.setFocus());
}
export function PluginPane({ id }: { id: string }) {
  const s = usePluginUI().panels.find((p) => p.key === id && p.location === "right");
  useEffect(() => {
    eventUI("panelShow");
    return () => eventUI("panelHide");
  }, [id]);
  if (!s) return null;
  return (
    <Box
      role="region"
      aria-label={s.options.title || s.name}
      data-plugin-pane
      sx={{ display: "flex", flexDirection: "column", height: "100%" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", pr: 4, p: 1 }}>
        <Typography sx={{ flex: 1 }}>{s.options.title || s.name}</Typography>
        {canMove(s) && <Button onClick={() => action(id, { kind: "float" })}>Pop out</Button>}
      </Box>
      {s.inactive ? (
        <p>Open a screenplay to continue.</p>
      ) : (
        <Content key={s.key} surface={s} act={(a) => action(id, a)} />
      )}
    </Box>
  );
}
export function PickerWindowContent({
  surface,
  act,
  busy,
}: {
  surface: Surface;
  act: (a: Action) => void;
  busy: boolean;
}) {
  const o = surface.options;
  const choices = o.options || [];
  const [value, select] = useState<string | null>(choices.length === 1 ? choices[0] : null);
  const [mode, setMode] = useState(o.modes?.[0]);
  const [query, search] = useState(value ?? "");
  const ready = !busy && value !== null && query === value && choices.includes(value);
  const status = o.data?.status;
  const cancel = () => act({ kind: "close" });
  return (
    <Box
      component="form"
      sx={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
        bgcolor: "background.default",
        color: "text.primary",
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) cancel();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) act({ kind: "command", command: o.command, value, ...(mode ? { fields: { mode } } : {}) });
      }}
    >
      <Box sx={{ px: 2.5, py: 2, flex: 1, overflow: "auto" }}>
        {o.summary && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
            <PersonIcon sx={{ fontSize: 18, color: "primary.main" }} />
            <Typography noWrap title={o.summary} sx={{ fontWeight: 700, fontSize: 14 }}>
              {o.summary}
            </Typography>
          </Box>
        )}
        <Typography sx={{ fontSize: 13, color: "text.secondary", lineHeight: 1.5, mb: 2 }}>{o.message}</Typography>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", mb: 0.75 }}>
          <Typography component="label" htmlFor="plugin-picker" sx={{ fontSize: 12, fontWeight: 600 }}>
            {o.label || "Select"}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {choices.length} available
          </Typography>
        </Box>
        <Autocomplete
          id="plugin-picker"
          size="small"
          options={choices}
          value={value}
          inputValue={query}
          onChange={(_, v) => select(v)}
          onInputChange={(_, v) => search(v)}
          disabled={busy}
          noOptionsText="No matches"
          slotProps={{ listbox: { sx: { maxHeight: "34vh", fontSize: 13, py: 0.5 } } }}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              placeholder={o.placeholder}
              sx={{ "& .MuiInputBase-root": { fontSize: 13, bgcolor: "background.paper" } }}
            />
          )}
        />
        {o.modes && (
          <Box sx={{ mt: 2 }}>
            <Typography id="picker-mode" sx={{ fontSize: 12, fontWeight: 600, mb: 0.5 }}>
              Include
            </Typography>
            <RadioGroup aria-labelledby="picker-mode" value={mode} onChange={(_, v) => setMode(v)}>
              {o.modes.map((m) => (
                <FormControlLabel
                  key={m}
                  disabled={busy}
                  value={m}
                  control={<Radio size="small" sx={{ py: 0.5 }} />}
                  label={m}
                  sx={{ ml: -1, "& .MuiFormControlLabel-label": { fontSize: 13 } }}
                />
              ))}
            </RadioGroup>
          </Box>
        )}
        {typeof status === "string" && (
          <Typography role="status" sx={{ mt: 1, fontSize: 12, color: "text.secondary" }}>
            {status}
          </Typography>
        )}
      </Box>
      <Box
        sx={{
          display: "flex",
          gap: 1,
          justifyContent: "flex-end",
          borderTop: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
          px: 2.5,
          py: 1.5,
        }}
      >
        <Button size="small" color="inherit" onClick={cancel}>
          Cancel
        </Button>
        <Button size="small" variant="contained" disableElevation type="submit" disabled={!ready}>
          {o.submitText || "Select"}
        </Button>
      </Box>
    </Box>
  );
}

export function PluginWindow() {
  const [s, set] = useState<Surface>();
  const channel = useRef<BroadcastChannel | null>(null);
  const latest = useRef<string | undefined>(undefined);
  const [feedback, showFeedback] = useState("");
  useEffect(() => {
    if (!desktop()) return;
    const win = getCurrentWebviewWindow();
    if (!win.label.startsWith("plugin-ui-")) return;
    const c = new BroadcastChannel(win.label);
    channel.current = c;
    c.onmessage = (e) => {
      if (e.data.request && e.data.request === latest.current) {
        setBusy(false);
        showFeedback(e.data.feedback);
        return;
      }
      if (e.data.surface) {
        setBusy(false);
        showFeedback("");
        latest.current = undefined;
      }
      set(
        (prev) => e.data.surface ?? (prev && e.data.patch ? { ...prev, ...e.data.patch, assets: prev.assets } : prev),
      );
    };
    c.postMessage({ kind: "ready" });
    const lifecycle = (e: Event) =>
      c.postMessage({
        kind: "event",
        event: e.type === "focus" ? "windowFocus" : e.type === "blur" ? "windowBlur" : "windowResize",
      });
    let frame = 0;
    const resized = (e: Event) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => lifecycle(e));
    };
    window.addEventListener("resize", resized);
    const types = ["focus", "blur"];
    types.forEach((t) => window.addEventListener(t, lifecycle));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resized);
      types.forEach((t) => window.removeEventListener(t, lifecycle));
      c.close();
    };
  }, []);
  useEffect(() => {
    if (!s) return;
    const save = () => localStorage.setItem("plugin-size:" + s.key, [innerWidth, innerHeight].join(","));
    window.addEventListener("resize", save);
    const off = desktop()
      ? getCurrentWebviewWindow()
          .onMoved(({ payload }) => {
            localStorage.setItem("plugin-position:" + s.key, [payload.x, payload.y].join(","));
          })
          .catch(() => undefined)
      : undefined;
    return () => {
      window.removeEventListener("resize", save);
      void off?.then((fn) => fn?.());
    };
  }, [s?.key]);
  const [busy, setBusy] = useState(false);
  function dispatch(a: Action) {
    if (!s) return;
    const request = a.kind === "command" ? crypto.randomUUID() : undefined;
    if (request) {
      latest.current = request;
      setBusy(true);
      showFeedback(s.options.type === "picker" ? "" : "Running " + (a.value || a.command) + "…");
    }
    channel.current?.postMessage({ ...a, request, token: s.token, activation: s.activation });
  }
  return (
    <Box
      sx={{
        display: "flex",
        height: "100%",
        overflow: "auto",
        flexDirection: "column",
        bgcolor: "background.default",
        color: "text.primary",
      }}
    >
      <TitleBar
        title={s?.options.title || s?.name || "ActOne"}
        hideMaximize={s?.options.resizable === false || s?.options.maximizable === false}
        onClose={() => {
          if (desktop()) void getCurrentWebviewWindow().close();
        }}
      />
      {!s && (
        <Typography role="status" sx={{ p: 2, fontSize: 13 }}>
          Loading plugin…
        </Typography>
      )}
      {feedback && (
        <Typography role="status" sx={{ px: 2, py: 1 }}>
          {feedback}
        </Typography>
      )}
      {s && canMove(s) && (
        <Button
          onClick={() => channel.current?.postMessage({ kind: "dock", token: s.token, activation: s.activation })}
        >
          Dock
        </Button>
      )}
      {s &&
        (s.inactive ? (
          <p>Open a screenplay to continue.</p>
        ) : s.options.type === "picker" ? (
          <PickerWindowContent key={s.token} surface={s} act={dispatch} busy={busy} />
        ) : !s.options.html ? (
          <Typography role="alert" sx={{ p: 2 }}>
            This window could not load. Close it and reopen the plugin.
          </Typography>
        ) : (
          <Content key={s.key} surface={s} act={dispatch} />
        ))}
    </Box>
  );
}
export function FloatingContent({ s }: { s: Surface }) {
  return <Content surface={s} act={(a) => action(s.key, a)} />;
}

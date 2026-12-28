import { WindowResizeHandles } from "../WindowResizeHandles";
import { DiffViewer } from "./DiffViewer";
import "./RevisionHeader.css";
import type { Comparison, ViewerAction } from "../../editor/revisions/comparison";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { PassLabel } from "./PassLabel";
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogTitle, DialogContent, DialogActions, Alert, Box, Button, ButtonBase, Checkbox, FormControlLabel, IconButton, Menu, MenuItem, Paper, Stack, Switch, Select, TextField, Tooltip, Typography } from "@mui/material";
import { TitleBar } from "../TitleBar";
import { DescriptionIcon, PinRevisionWindowIcon, CheckIcon, OpenInNewIcon, ArrowUpwardIcon, ArrowDownwardIcon, MoreHorizIcon, SettingsIcon } from "../Icons";
import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { emitTo } from "@tauri-apps/api/event";
import type { RevisionGeneration } from "../../utils/revisionCore";
import { type Display } from "../../editor/revisions/display";

export type Operation = "start" | "convert" | "remove" | "commit";
export interface ReviewSettings {
  pass: number; destination: number; scope: boolean; copy: boolean; copyName: string;
}
export interface OptionsState {
  baselines?: { id: string; name: string }[];
  script: string;
  dates: Record<string, string>;
  counts: number[];
  total: number;
  cuts: number;
  position: number;
  stops: number;
  manage?: boolean;
  activated: boolean;
  operation?: Operation;
  hasSelection: boolean;
  selectedCounts?: number[];
  allCounts?: number[];
  comparison?: Comparison & { scriptCompare?: boolean };
  session: string;
  title: string;
  tracking: boolean;
  active: number;
  passes: RevisionGeneration[];
  visible: number[];
  display: Display;
  single: boolean;
  busy: boolean;
  error: string;
}
export type OptionsAction = "cuts" | "manage" | "pin" | "expand" | "track" | "next" | "previous" | "back" | "compare" | "close" | "retry" |
  { baseline: "save" | "rename" | "delete" | "compare"; id: string; name: string } | { operation: Operation } | ViewerAction |
  { date: string; id: number } | ({ confirm: Operation } & ReviewSettings) |
  { pass: number } | { single: boolean } | { option: keyof Display; checked: boolean } | { generation: number; checked: boolean } | { all: boolean };
type Message = { session: string; action: OptionsAction };
function channels(comparison: boolean) {
  const label = comparison ? "diff-viewer" : "revision-options";
  return { label, event: label, updates: label + "-state", hello: label + "-ready" };
}
const width = 432, height = 638;
const preferences = { marks: "Show Marks", underline: "Underlines", color: "Colored Text", symbols: "Margin Symbols" };


const titles = {
  start: "Start Tracking", convert: "Convert Revisions", remove: "Remove Marks",
  commit: "Commit Revisions",
};

type Props = { data: OptionsState; send: (action: OptionsAction) => void; embedded?: boolean };
function usePicker(passes: RevisionGeneration[], busy: boolean) {
  const picker = (title: string, selected: number, choose: (id: number) => void, exclude = 0) => {
    const labelId = "revision-" + title.toLowerCase().replaceAll(" ", "-");
    const activePass = passes.find(g => g.id === selected);
    const inline = title === "Active Pass";
    return <Stack sx={{ gap: .625, minWidth: 155, position: "relative" }}>
      <Typography id={labelId} component="span" sx={inline ? { ...fieldLabel, position: "absolute", top: 6, left: 13,
        fontSize: 11, fontWeight: 600, lineHeight: "15px", zIndex: 1, pointerEvents: "none" } : fieldLabel}>{title}</Typography>
      <Select size="small" labelId={labelId} value={activePass ? selected : ""} disabled={busy || !passes.length}
        renderValue={() => activePass && <PassLabel pass={activePass} />}
        onChange={e => choose(Number(e.target.value))}
        MenuProps={{ slotProps: { paper: { sx: {
          mt: .5, border: "1px solid", borderColor: "divider", borderRadius: "10px",
          "& .MuiList-root": { p: .5 },
          "& .MuiMenuItem-root": { minHeight: 34, px: 1, borderRadius: "6px", fontSize: 13, justifyContent: "space-between" },
        } } } }}
        className={inline ? "revision-field" : undefined}
        sx={{ "& .MuiSelect-select": { display: "flex", alignItems: "center", px: 1.5, fontWeight: 600,
          ...(inline ? { pt: "21px", pb: "6px" } : { py: 1.125 }) } }}>
        {passes.filter(g => g.id !== exclude).map(g =>
          <MenuItem key={g.id} value={g.id}>
            <PassLabel pass={g} />
            {selected === g.id && <CheckIcon sx={{ fontSize: 16, ml: 1 }} />}
          </MenuItem>)}
      </Select>
    </Stack>;
  };

  return picker;
}

const fieldLabel = { display: "block", color: "text.secondary", fontSize: 12, fontWeight: 500 };
const card = { border: "1px solid", borderColor: "divider", bgcolor: "background.paper", borderRadius: "12px" };
const metric = {
  flex: 1, px: 2, fontSize: 12, color: "text.secondary",
  "& strong": { display: "block", fontSize: 23, lineHeight: 1.25, color: "text.primary", fontWeight: 600 },
};
const footer = { justifyContent: "flex-end", gap: 1, px: 2.5, py: 1.5, borderTop: "1px solid", borderColor: "divider",
  "& .MuiButton-root": { borderRadius: "8px", px: 2, boxShadow: "none" } };

function BaselineManager({ data, send, close }: Props & { close: () => void }) {
  const [id, select] = useState("");
  const [name, rename] = useState("");
  const [deleting, setDeleting] = useState(false);
  const current = data.baselines?.find(b => b.id === id);
  const submit = (baseline: "save" | "rename" | "delete" | "compare") => {
    send({ baseline, id, name });
    if (baseline === "compare") close();
    setDeleting(false);
    select("");
    rename("");
  };
  return <Dialog open fullWidth onClose={close}>
    <DialogTitle>Manage Baselines</DialogTitle>
    <DialogContent>
      <Stack sx={{ gap: 1.5, pt: 1 }}>
        {data.error && <Alert severity="error">{data.error}</Alert>}
        <TextField select label="Saved draft" value={current?.id ?? ""} slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          onChange={event => {
            const draft = data.baselines?.find(b => b.id === event.target.value);
            select(draft?.id ?? "");
            rename(draft?.name ?? "");
            setDeleting(false);
          }}>
          <MenuItem value="">Current screenplay</MenuItem>
          {data.baselines?.slice().reverse().map(b => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}
        </TextField>
        <TextField label="Baseline name" value={name} onChange={event => rename(event.target.value)} />
        {current && <Button disabled={data.busy} onClick={() => submit("compare")}>Compare, save a copy or revert</Button>}
        {current && <Button color="error" disabled={data.busy} onClick={() => deleting ? submit("delete") : setDeleting(true)}>
          {deleting ? "Confirm deletion of " + current.name : "Delete Baseline"}
        </Button>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={close}>Close</Button>
      <Button disabled={data.busy || !name.trim()} onClick={() => submit(current ? "rename" : "save")}>
        {current ? "Rename" : "Save Current Draft"}
      </Button>
    </DialogActions>
  </Dialog>;
}

function Review({ data, send, operation }: Props & { operation: Operation }) {
  const { passes, busy, total, cuts, script, hasSelection, active, activated, selectedCounts, allCounts } = data;
  const [pass, setPass] = useState(operation === "start" && activated ? Math.min(8, active + 1) : active);
  const [destination, setDestination] = useState(active === 1 ? 2 : 1);
  const [scope, setScope] = useState(hasSelection);
  const [copy, setCopy] = useState(operation === "commit" || !activated);
  const [copyName, setCopyName] = useState(script + (operation === "commit" ? " (Marked)" : " (Before revisions)"));
  const needsCopy = operation === "start" || operation === "commit";
  const affected = (scope ? selectedCounts : allCounts)?.[pass - 1] ?? 0;
  const selected = scope && hasSelection;
  const used = passes.filter(g => data.counts[g.id]);
  const picker = usePicker(passes, busy);
  const confirm = () => send({ confirm: operation, pass, destination, copy, copyName, scope });
  return <Stack sx={{ height: "100%" }}>
    <Stack sx={{ flex: 1, overflowY: "auto", p: 2.5, gap: 2 }}>
      <Box>
        <Typography noWrap title={script} sx={{ color: "text.secondary", fontSize: 12, mb: .5 }}>{script}</Typography>
        <Typography component="h2" aria-label={titles[operation] + " · " + script}
          sx={{ fontSize: 21, fontWeight: 650, lineHeight: 1.25, letterSpacing: "-.025em" }}>{titles[operation]}</Typography>
      </Box>
      {operation === "start" && <>
        <Typography variant="body2">ActOne saves the current wording as a baseline if it has changed. Choose a color for new edits. A duplicate also keeps your marks in Scripts.</Typography>
        {picker("Revision pass", pass, setPass)}
      </>}
      {operation === "commit" && <>
        <Box sx={{ ...card, overflow: "hidden", flexShrink: 0 }}>
          <Stack direction="row" sx={{ py: 1.5 }}>
            <Typography sx={metric}><strong>{total}</strong> revised {total === 1 ? "line" : "lines"}</Typography>
            <Typography sx={{ ...metric, borderLeft: "1px solid", borderColor: "divider" }}>
              <strong>{cuts}</strong> suggested {cuts === 1 ? "cut" : "cuts"}
            </Typography>
          </Stack>
          {!!used.length && <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, rowGap: .5, px: 2, py: 1,
            borderTop: "1px solid", borderColor: "divider", fontSize: 12 }}>
            {used.map(g => <PassLabel key={g.id} pass={g} />)}
          </Stack>}
        </Box>
        <Typography variant="body2">Committing keeps additions{cuts ? " and deletes suggested cuts" : ""}. It clears all revision marks and turns off tracking.</Typography>
      </>}
      {(operation === "convert" || operation === "remove") && <>
        {picker("Source pass", pass, id => { setPass(id); if (id === destination) setDestination(pass); })}
        {operation === "convert" && picker("Destination pass", destination, setDestination, pass)}
        <Box sx={{ ...card, p: 1.5 }}>
          <FormControlLabel label="Selected text only" control={<Checkbox size="small" checked={scope} disabled={!hasSelection}
            onChange={e => setScope(e.target.checked)} />} />
          <Typography variant="body2" color="text.secondary">{affected} affected marks in {selected ? "the selection" : "the screenplay"}.
            {operation === "convert" ? " Adjacent marks in the destination pass merge." : " The words stay in the screenplay."}</Typography>
        </Box>
      </>}
      {needsCopy && <Box sx={{ ...card, p: 1.75 }}>
        <FormControlLabel sx={{ ml: -.5, "& .MuiTypography-root": { fontWeight: 600 } }} label="Keep a duplicate"
          control={<Checkbox size="small" checked={copy} disabled={busy} onChange={e => setCopy(e.target.checked)} />} />
        {copy && <Box sx={{ mt: 1.25 }}>
          <Typography component="label" htmlFor="revision-copy-name" sx={{ ...fieldLabel, mb: .625 }}>
            Duplicate name
          </Typography>
          <TextField id="revision-copy-name" fullWidth size="small" disabled={busy} value={copyName}
            onChange={e => setCopyName(e.target.value)} onFocus={e => e.target.select()}
            sx={{ "& .MuiOutlinedInput-root": { bgcolor: "background.default", borderRadius: "8px", fontSize: 14,
              "& input": { px: 1.5, py: 1.25 } } }} />
        </Box>}
      </Box>}
    </Stack>
      <Stack direction="row" sx={footer}>
        <Button color="inherit" disabled={busy} onClick={() => send("back")}>Cancel</Button>
        <Button variant="contained" disabled={busy || !passes.length ||
          (needsCopy && copy && !copyName.trim()) || (operation === "commit" && !total) ||
          ((operation === "convert" || operation === "remove") && !affected)}
          onClick={confirm}>{titles[operation]}</Button>
      </Stack>
    </Stack>;
}

function Options({ data, send, embedded }: Props) {
  const [settings, setSettings] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const { title, passes, tracking, active, visible, display, single, busy, error, total, operation, counts, dates } = data;
  const picker = usePicker(passes, busy);
  const all = passes.length > 0 && passes.every(g => visible.includes(g.id));
  const back = () => send(operation || data.manage ? "back" : "close");
  const close = () => embedded ? send("close") : void getCurrentWebviewWindow().close();
  const columns = "30px minmax(118px,1fr) 119px 36px";
  const choose = (action: OptionsAction) => { setMenu(null); send(action); };
  return <Paper tabIndex={-1} role="dialog" aria-label={title} elevation={embedded ? 6 : 0}
    onKeyDown={e => { if (e.key === "Escape" && !e.defaultPrevented && !menu && !busy) back(); }}
    sx={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden",
      borderRadius: embedded ? 2 : 0, fontSize: 13, "& .MuiFormControlLabel-label": { fontSize: 13 },
      "& .MuiFormControlLabel-root": { mr: 0 }, "& .MuiCheckbox-root": { p: 0.5 } }}>
    {data.comparison && !embedded && <WindowResizeHandles />}
    <TitleBar title={data.comparison ? "Diff Viewer" : "Revisions"} isModal={embedded} onClose={close} />
    <Box sx={{ minHeight: 0, overflowY: "auto", flex: 1, bgcolor: "background.default", "& .MuiOutlinedInput-root": { borderRadius: "8px", bgcolor: "background.paper", fontSize: 13 }, "& .MuiButton-root": { textTransform: "none" } }}>
      {error && <Alert severity="error" action={!passes.length && <Button onClick={() => send("retry")}>Retry</Button>}>{error}</Alert>}
      {data.manage && <BaselineManager data={data} send={send} close={back} />}
      {operation ? <Review key={operation} data={data} send={send} operation={operation} /> :
      data.comparison ? <DiffViewer data={data} send={send} /> : <Stack sx={{ px: 2.25, py: 1.75, gap: 1.5, minHeight: "100%", boxSizing: "border-box" }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
          <DescriptionIcon sx={{ fontSize: 20, color: "text.secondary" }} />
          <Typography component="h2" noWrap title={data.script} sx={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 650, letterSpacing: "-.015em" }}>{data.script}</Typography>
          <Box className="revision-tools" role="group" aria-label="Revision tools">
          <Tooltip title="Open Diff Viewer">
            <IconButton size="small" aria-label="Diff Viewer" onClick={() => send("compare")}><OpenInNewIcon sx={{ fontSize: 17 }} /></IconButton>
          </Tooltip>
          <Tooltip title="Minify and pin" describeChild>
            <IconButton size="small" aria-label="Minify and pin" disabled={busy} onClick={() => send("pin")}>
              <PinRevisionWindowIcon sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title="Display settings">
            <IconButton size="small" aria-label="Display settings" aria-expanded={settings} aria-pressed={settings} onClick={() => setSettings(!settings)}>
              <SettingsIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
          <Tooltip title="Pass actions">
            <IconButton size="small" aria-label="Pass actions" aria-haspopup="menu" aria-expanded={!!menu} onClick={e => setMenu(e.currentTarget)}>
              <MoreHorizIcon sx={{ fontSize: 19 }} />
            </IconButton>
          </Tooltip>
          </Box>
          <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
            {!!data.cuts && <MenuItem onClick={() => choose("cuts")}>Review Suggested Cuts</MenuItem>}
            <MenuItem onClick={() => choose({ operation: "start" })}>Start Next Pass</MenuItem>
            {(["convert","remove","commit"] as const).map(op =>
              <MenuItem disabled={!total} key={op} onClick={() => choose({ operation: op })}>{titles[op]}</MenuItem>)}
            <MenuItem onClick={() => choose("manage")}>Manage Baselines</MenuItem>
            <MenuItem divider onClick={() => choose("compare")}>Open Diff Viewer</MenuItem>
          </Menu>
        </Stack>
        <Box className="revision-fields">
          <FormControlLabel className="revision-field" label="Track revisions" control={<Switch size="small" checked={tracking}
            disabled={busy || !passes.length} onChange={() => send("track")} />} />
          {picker("Active Pass", passes.length ? active : 0, id => send({ pass: id }))}
        </Box>
        {settings && <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", pl: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
          {(Object.keys(preferences) as (keyof Display)[]).map(k =>
            <FormControlLabel key={k} label={preferences[k]} control={<Checkbox size="small" checked={display[k]}
              onChange={e => send({ option: k, checked: e.target.checked })} />} />)}
          <FormControlLabel label="Active pass only" control={<Checkbox size="small" checked={single}
            onChange={e => send({ single: e.target.checked })} />} />
        </Box>}
        <Box sx={{ ...card, overflow: "hidden", flexShrink: 0 }}>
          <Box sx={{ display: "grid", gridTemplateColumns: columns, gap: 1, px: 1, alignItems: "center",
            bgcolor: "action.hover", color: "text.secondary", fontSize: 11, fontWeight: 600 }}>
            <Checkbox size="small" disabled={busy || !passes.length} checked={all} indeterminate={!all && visible.length > 0}
              slotProps={{ input: { "aria-label": "Show all passes" } }} onChange={() => send({ all: !all })} />
            <span>Pass</span><span>Date</span><span>Lines</span>
          </Box>
          {passes.map(g => <Box key={g.id} sx={{ display: "grid", gridTemplateColumns: columns, alignItems: "center",
            px: 1, gap: 1, minHeight: 38, borderTop: "1px solid", borderColor: "divider", bgcolor: g.id === active ? "action.selected" : undefined,
            "&:hover": { bgcolor: "action.hover" } }}>
            <Checkbox size="small" slotProps={{ input: { "aria-label": g.name + " " + g.symbol } }} disabled={busy}
              checked={visible.includes(g.id)} onChange={e => send({ generation: g.id, checked: e.target.checked })} />
            <ButtonBase aria-label={"Use " + g.name + " pass"} aria-pressed={g.id === active} onClick={() => send({ pass: g.id })}
              sx={{ justifyContent: "flex-start", height: "100%", fontWeight: g.id === active ? 600 : 400 }}>
              <PassLabel pass={g} />
            </ButtonBase>
            <Box component="input" type="date" disabled={busy} aria-label={g.name + " revision date"} value={dates[g.id] ?? ""}
              sx={{ width: "100%", minWidth: 0, font: "inherit", fontSize: 12, colorScheme: t => t.palette.mode,
                color: dates[g.id] ? "text.primary" : "text.secondary", background: "transparent", border: 0 }}
              onChange={e => {
                const date = e.target.value;
                if (!date || (e.target.validity.valid && /^\d{4}-\d{2}-\d{2}$/.test(date))) send({ date, id: g.id });
              }} />
            <Typography variant="caption" sx={{ textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{counts[g.id] || "–"}</Typography>
          </Box>)}
        </Box>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mt: "auto" }}>
          <Box aria-live="polite">
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {data.stops ? data.position ? data.position + " of " + data.stops + " changes" :
                data.stops + (data.stops === 1 ? " change" : " changes") : "No matching changes"}
            </Typography>
            <Typography variant="caption" color="text.secondary">{single ? passes.find(p => p.id === active)?.name + " only" : "Visible passes"}</Typography>
          </Box>
          <Stack direction="row" spacing={.5}>
            {(["previous", "next"] as const).map(dir => {
              const description = dir === "next" ? "Next revision" : "Previous revision";
              return <Tooltip key={dir} title={description}><span><IconButton size="small" aria-label={description}
                disabled={!data.stops} onClick={() => send(dir)} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
                {dir === "next" ? <ArrowDownwardIcon /> : <ArrowUpwardIcon />}
              </IconButton></span></Tooltip>;
            })}
          </Stack>
        </Stack>
        <Button fullWidth variant="outlined" color="inherit" disabled={busy || !total}
          onClick={() => choose({ operation: "commit" })} sx={{ borderColor: "divider", borderRadius: 2, py: .85, fontWeight: 600,
            "&.Mui-disabled": { bgcolor: "action.disabledBackground", color: "text.disabled", borderColor: "transparent" } }}>
          Commit All
        </Button>
      </Stack>}
    </Box>
  </Paper>;
}

/** The new webview owns presentation. Draft snapshots travel only during comparison. The owner validates actions against live sources. */
export function RevisionWindow() {
  const [data, setData] = useState<OptionsState>();
  const comparing = new URLSearchParams(window.location.search).get("modal") === "diff-viewer";
  const { event, updates, hello } = channels(comparing);
  const connected = !!data;
  useEffect(() => {
    if (!connected || comparing || !("__TAURI_INTERNALS__" in window)) return;
    const win = getCurrentWebviewWindow();
    void win.setSize(new LogicalSize(width, height))
      .then(() => win.center()).catch(() => {});
  }, [comparing, connected]);
  const owner = new URLSearchParams(window.location.search).get("owner") || "main";
  useEffect(() => {
    const child = getCurrentWebviewWindow();
    // Hot reload can reconnect to a window created with the old native frame.
    void child.setDecorations(false).catch(() => {});
    const listener = child.listen<OptionsState>(updates, e => setData(e.payload));
    void listener.then(() => emitTo(owner, hello));
    return () => { void listener.then(off => off()); };
  }, [owner, hello, updates]);
  if (!data) return <TitleBar title={comparing ? "Diff Viewer" : "Revisions"} onClose={() => void getCurrentWebviewWindow().close()} />;
  return <Options key={data.session} data={data} send={action => void emitTo(owner, event, { action, session: data.session })} />;
}

export function RevisionOptions({ data, send }: Props) {
  const comparing = !!data.comparison;
  const { label, event, updates, hello } = channels(comparing);
  const [embedded, setEmbedded] = useState(!("__TAURI_INTERNALS__" in window));
  const latest = useRef({ data, send });
  latest.current = { data, send };
  const child = useRef<WebviewWindow | null>(null);
  const serialized = JSON.stringify(data);
  useEffect(() => {
    if (embedded) return;
    let disposed = false;
    const off: (() => void)[] = [];
    const launch = async () => {
      const parent = getCurrentWebviewWindow();
      const subscribe = async <T,>(topic: string, fn: (value: T) => void) => {
        const unsubscribe = await parent.listen<T>(topic, e => { if (!disposed) fn(e.payload); });
        if (disposed) unsubscribe(); else off.push(unsubscribe);
      };
      await subscribe<Message>(event, msg => {
        if (msg.session === latest.current.data.session) latest.current.send(msg.action);
        else void emitTo(label, updates, latest.current.data);
      });
      await subscribe(hello, () => void emitTo(label, updates, latest.current.data));
      if (disposed) return;
      const existing = await WebviewWindow.getByLabel(label);
      if (disposed) return;
      const win = existing ?? new WebviewWindow(label, {
        url: "/?modal=" + label + "&owner=" + encodeURIComponent(parent.label),
        title: comparing ? "Diff Viewer" : "Revision Options", parent,
        width: comparing ? 1120 : width, height: comparing ? 780 : height,
        minWidth: comparing ? 600 : width, minHeight: comparing ? 490 : height,
        resizable: comparing, maximizable: comparing, maximized: comparing,
        decorations: false, skipTaskbar: !comparing, center: true, focus: true,
      });
      child.current = win;
      await win.once("tauri://destroyed", () => {
        if (!disposed) { child.current = null; latest.current.send("close"); }
      });
      if (disposed) return;
      if (existing) {
        await win.setDecorations(false);
        await emitTo(label, updates, latest.current.data);
        await win.unminimize();
        if (comparing) await win.maximize();
        await win.setFocus();
      } else await win.once("tauri://error", () => { if (!disposed) setEmbedded(true); });
    };
    void launch().catch(() => { if (!disposed) setEmbedded(true); });
    return () => {
      disposed = true;
      off.forEach(stop => stop());
      const win = child.current;
      child.current = null;
      if (win) void win.destroy().catch(() => {});
    };
  }, [embedded, comparing, event, hello, label, updates]);
  useEffect(() => {
    if (child.current) void emitTo(label, updates, latest.current.data).catch(() => setEmbedded(true));
  }, [serialized, label, updates]);
  if (!embedded) return null;
  return <Box sx={{ position: "fixed", right: 20, top: 64, width: comparing ? 1120 : width, height: comparing ? 780 : height, maxHeight: "calc(100vh - 84px)",
    maxWidth: "calc(100vw - 40px)", zIndex: theme => theme.zIndex.modal - 1 }}>
    <Options key={data.session} data={data} send={send} embedded />
  </Box>;
}

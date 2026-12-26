import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, ButtonBase, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Menu, MenuItem, Stack, TextField, Tooltip, Typography } from "@mui/material";
import {
  ArrowBackIcon, ArrowDownwardIcon, ArrowUpwardIcon, ContentCopyIcon, CheckIcon, DescriptionIcon,
  FolderOpenIcon, KeyboardArrowDownIcon, NoteAddIcon, OpenInNewIcon, SwapDraftsIcon,
} from "../Icons";
import { lineTypesField, fountainHighlightPlugin } from "../../editor/fountainSyntax";
import "./DiffViewer.css";
import { Compartment, EditorState, Text } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { compareScreenplays, type CompareChunk } from "../../utils/revisionCore";
import { groupChanges, matchesDraft, previewMarks, readDrafts, verifyExternal, type Draft, type Pair } from "../../editor/revisions/comparison";
import type { OptionsAction, OptionsState } from "./RevisionWindow";
import { STORAGE_KEYS } from "../../constants";
import { DEFAULTS } from "../../constants/defaults";
import { PassLabel } from "./PassLabel";

type Side = "original" | "modified";
interface Result {
  pair: Pair;
  chunks: CompareChunk[];
  plan: ReturnType<typeof groupChanges>;
}
interface Props {
  data: OptionsState;
  send: (action: OptionsAction) => void;
}

function DraftPicker({ label, draft, sources, activeId, disabled, choose, browse }: {
  label: string;
  draft?: Draft;
  sources: Draft[];
  activeId: string;
  disabled: boolean;
  choose: (id: string) => void;
  browse: () => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const name = draft?.name ?? "Choose draft";
  return <Box className="diff-picker">
    <ButtonBase className="diff-picker-trigger" disabled={disabled} aria-label={label + " draft: " + name}
      aria-haspopup="menu" aria-expanded={!!anchor} onClick={e => setAnchor(e.currentTarget)}>
      <DescriptionIcon sx={{ fontSize: 21, color: "text.secondary" }} />
      <Box component="span" sx={{ minWidth: 0, flex: 1 }}>
        {name !== label && <span className="diff-side">{label}</span>}
        <Typography component="span" noWrap title={name} sx={{ display: "block", fontSize: 14, fontWeight: 600 }}>
          {name}
        </Typography>
      </Box>
      {draft?.id === activeId && <span className="diff-active">Active</span>}
      <KeyboardArrowDownIcon sx={{ fontSize: 15, color: "text.secondary" }} />
    </ButtonBase>
    <Tooltip title={"Open external " + label.toLowerCase() + " draft"}>
      <span><IconButton size="small" disabled={disabled} aria-label={"Open external " + label} onClick={browse}>
        <FolderOpenIcon sx={{ fontSize: 19 }} />
      </IconButton></span>
    </Tooltip>
    <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
      slotProps={{ paper: { sx: { mt: .5, width: anchor?.offsetWidth, maxWidth: "80vw", p: .5,
        "& .MuiMenuItem-root": { borderRadius: 1, fontSize: 13, minHeight: 34, px: 1.25 } } } }}>
      {sources.map(s => <MenuItem key={s.id} selected={s.id === draft?.id}
        onClick={() => { choose(s.id); setAnchor(null); }}>
        <Typography noWrap title={s.name} sx={{ flex: 1, fontSize: 13 }}>{s.name}</Typography>
        {s.id === activeId && <span className="diff-active">Active</span>}
      </MenuItem>)}
    </Menu>
  </Box>;
}

const currentLine = new Compartment();

function Reader({ result, mode, index, jump }: {
  result: Result; mode: Side | "compare"; index: number; jump: (index: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const zoom = Number(localStorage.getItem(STORAGE_KEYS.ZOOM_LEVEL) ?? DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]) / 100;
  const reader = useRef<EditorView | undefined>(undefined);
  const { pair, chunks, plan } = result;
  const layout = useMemo(() => {
    const offsets: number[] = [];
    const marks: ReturnType<Decoration["range"]>[] = [];
    const lines = new Map<number, Set<string>>();
    let length = 0;
    const parts = chunks.map((part, i) => {
      const removed = part.kind === "delete";
      const content = removed ? pair.original.text.slice(part.originalFrom, part.originalTo) :
        pair.modified.text.slice(part.modifiedFrom, part.modifiedTo);
      offsets.push(length);
      length += content.length;
      if (part.kind !== "equal" && content) {
        const kind = removed ? "diff-deleted" : "diff-inserted";
        const previous = chunks[i - 1];
        const adjacent = !removed && previous?.kind === "delete" && !content.startsWith("\n") &&
          pair.original.text[previous.originalTo - 1] !== "\n";
        marks.push(Decoration.mark({ class: kind + (adjacent ? " diff-replacement" : ""), attributes: {
          "data-change-index": String(i), "aria-label": (removed ? "Deleted " : "Inserted ") + content,
        } }).range(offsets[i], length));
      }
      return content;
    });
    const text = Text.of(parts.join("").split("\n"));
    // Line marks also make whitespace-only edits visible in the margin.
    for (const change of plan.changes) {
      for (let i = change.start; i <= change.end; i++) {
        const end = (offsets[i + 1] ?? text.length) - 1;
        const first = text.lineAt(offsets[i]);
        for (let line = first; line.from <= end; line = text.line(line.number + 1)) {
          if (!line.length && line !== first) continue;
          let kinds = lines.get(line.from);
          if (!kinds) lines.set(line.from, kinds = new Set());
          kinds.add(chunks[i].kind);
          if (line.to >= end) break;
        }
      }
    }
    for (const [at, kinds] of lines) {
      const type = kinds.size === 2 ? "replace" : kinds.has("delete") ? "delete" : "insert";
      marks.push(Decoration.line({ class: "diff-line diff-line-" + type }).range(at));
    }
    return { offsets, text, marks: Decoration.set(marks, true) };
  }, [chunks, pair, plan]);

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      doc: mode === "compare" ? layout.text : pair[mode].text,
      extensions: [
        EditorState.readOnly.of(true), EditorState.changeFilter.of(() => false),
        EditorView.editable.of(false), EditorView.lineWrapping,
        EditorView.contentAttributes.of({ tabindex: "0", role: "textbox", "aria-readonly": "true", "aria-label": "Read-only screenplay comparison" }),
        EditorView.decorations.of(mode === "compare" ? layout.marks : Decoration.none),
        lineTypesField, fountainHighlightPlugin, currentLine.of([]),
      ],
    });
    reader.current = view;
    return () => view.destroy();
  }, [mode, layout, pair]);
  useEffect(() => {
    const change = plan.changes[index];
    if (!change) return;
    const chunk = chunks[change.start];
    const point = mode === "compare" ? layout.offsets[change.start] :
      mode === "original" ? chunk.originalFrom : chunk.modifiedFrom;
    const view = reader.current;
    if (!view) return;
    const line = view.state.doc.lineAt(point);
    const active = Decoration.line({ class: "diff-current" }).range(line.from);
    view.dispatch({ effects: [
      currentLine.reconfigure(EditorView.decorations.of(Decoration.set([active]))),
      EditorView.scrollIntoView(point, { y: "center" }),
    ] });
  }, [mode, index, chunks, plan, layout]);

  return <Box className="diff-reader"
    onKeyDown={e => {
      if (e.key === "Escape") return;
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        const view = reader.current!;
        view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      } else if ((e.ctrlKey || e.metaKey) && !["c","C"].includes(e.key)) e.preventDefault();
    }}
    onCut={e => e.preventDefault()} onPaste={e => e.preventDefault()} onDrop={e => e.preventDefault()}
    onDragOver={e => e.preventDefault()} onBeforeInput={e => e.preventDefault()}>
    <div className="editor-scroll-area">
      <div ref={host} className="editor-paper" style={{ "--editor-zoom": zoom } as React.CSSProperties} />
    </div>
    <Box role="group" aria-label="Change overview" sx={{ position: "relative", width: 10, flexShrink: 0 }}>
      {plan.changes.filter((c,i,all) => i === index || !i || Math.floor(c.offset * 500) !== Math.floor(all[i-1].offset * 500) || c.remove !== all[i-1].remove).map(c => <Box component="button" key={c.index} type="button" tabIndex={-1}
        aria-label={"Change " + (c.index + 1) + (c.remove ? " deletion" : "") + (c.insert ? " insertion" : "")}
        onClick={() => jump(c.index)} sx={{ position: "absolute", left: 0, width: 8, height: 6, p: 0, border: 0,
          top: (c.offset * 98) + "%", bgcolor: c.remove ? "var(--diff-red)" : "var(--diff-green)",
          borderBottom: c.insert && c.remove ? "3px solid" : undefined, borderBottomColor: "var(--diff-green)",
          opacity: index === c.index ? 1 : .6, cursor: "pointer" }} />)}
    </Box>
  </Box>;
}

export function DiffViewer({ data, send }: Props) {
  const comparison = data.comparison!;
  const [originalId, setOriginal] = useState(comparison.originalId === comparison.modifiedId ? "" : comparison.originalId);
  const [modifiedId, setModified] = useState(comparison.modifiedId);
  const [formatting, setFormatting] = useState(false);
  const [external, setExternal] = useState<Draft[]>([]);
  const [mode, setMode] = useState<"compare" | Side>("compare");
  const [result, setResult] = useState<Result>();
  const [index, jump] = useState(0);
  const [error, setError] = useState("");
  const [review, setReview] = useState<"generate" | "replace" | "new">();
  const [generation, setGeneration] = useState(data.active);
  const [confirmed, confirm] = useState(false);
  const [backup, setBackup] = useState(true);
  const [opening, setOpening] = useState(false);
  const [refresh, reload] = useState(0);
  const sources = [...comparison.sources, ...external];
  const original = sources.find(s => s.id === originalId);
  const modified = sources.find(s => s.id === modifiedId);
  const target = comparison.sources.find(s => s.id === comparison.modifiedId)!;
  const active = result?.pair;
  const stale = !!active && (!matchesDraft(original, active.original) || !matchesDraft(modified, active.modified) ||
    !matchesDraft(target, active.target));
  const valid = original && modified && original.id !== modified.id;
  const disabled = !result || stale || !!error || data.busy || opening;
  const plan = result?.plan;
  const changes = plan?.changes ?? [];
  const change = changes[index];
  const side = mode === "original" ? "original" : "modified";
  const selected = active?.[side];
  const preview = useMemo(() => plan && active && previewMarks(plan, active.modified, generation), [plan, active, generation]);
  const overlaps = preview?.conflicts.length ?? 0;
  const editable = modified?.id === target.id && !modified.path;
  const point = result && change && result.chunks[change.start];
  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    setReview(undefined);
    setError("");
    jump(0);
    if (!original || !modified || original.id === modified.id) return;
    const pair = { original, modified, target, formatting };
    void compareScreenplays(original.text, modified.text, formatting).then(chunks => {
      if (!cancelled) setResult({ pair, chunks, plan: groupChanges(chunks) });
    }).catch(reason => { if (!cancelled) setError(String(reason)); });
    return () => { cancelled = true; };
    // Freeze both drafts until explicit refresh, even when the editor emits new text.
  }, [originalId, modifiedId, formatting, refresh]);
  useEffect(() => {
    if (!active || (!active.original.path && !active.modified.path)) return;
    let disposed = false;
    const check = () => void verifyExternal(active).catch(reason => {
      if (!disposed) setError(String(reason));
    });
    window.addEventListener("focus", check);
    return () => { disposed = true; window.removeEventListener("focus", check); };
  }, [active]);

  async function openFile(which: Side) {
    setOpening(true);
    try {
      if (!("__TAURI_INTERNALS__" in window)) throw new Error("Open ActOne on the desktop to compare files.");
      const { open } = await import("@tauri-apps/plugin-dialog");
      const path = await open({ multiple: false, filters: [{ name: "Screenplays", extensions: ["fountain","fdx","fadein","actone","zip"] }] });
      if (!path || typeof path !== "string") return;
      const drafts = await readDrafts(path);
      setExternal(current => [...current.filter(s => s.path !== path), ...drafts]);
      if (which === "original") setOriginal(drafts[0].id);
      else setModified(drafts[0].id);
      reload(n => n + 1);
    } catch (cause) { setError(String(cause)); }
    finally { setOpening(false); }
  }
  const show = (action: typeof review) => { confirm(false); setBackup(true); setReview(action); };
  const move = (step: number) => jump((index + step + changes.length) % changes.length);
  const describe = change?.insert ? change.remove ? "Replacement" : "Insertion" : "Deletion";
  const [copied, setCopied] = useState<Draft>();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(undefined), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  function copyDraft(draft: Draft) {
    const copy = "__TAURI_INTERNALS__" in window ? import("@tauri-apps/plugin-clipboard-manager").then(m => m.writeText(draft.text)) :
      navigator.clipboard.writeText(draft.text);
    void copy.then(() => setCopied(draft)).catch(() => setError("Could not copy the draft."));
  }
  const copyLabel = side === "original" ? "Copy Original" : "Copy Modified";
  const picking = data.busy || opening;
  return <Stack className="diff-viewer">
    <Box className="diff-header">
      <Stack direction="row" sx={{ alignItems: "center", gap: .75 }}>
        <Tooltip title="Back to Revision Options">
          <IconButton size="small" aria-label="Back" disabled={data.busy} onClick={() => send("back")}><ArrowBackIcon sx={{ fontSize: 18 }} /></IconButton>
        </Tooltip>
        <Typography component="h2" sx={{ fontSize: 18, fontWeight: 650, letterSpacing: "-.03em" }}>Diff Viewer</Typography>
      </Stack>
      <Box className="diff-modes" role="group" aria-label="Screenplay view">
        {(["compare", "original", "modified"] as const).map(key =>
          <ButtonBase key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
            {key === "compare" ? "Compare" : key === "original" ? "Original" : "Modified"}
          </ButtonBase>)}
      </Box>
      <FormControlLabel label="Compare Formatting" sx={{ ml: 0, justifySelf: "end", gap: .25 }}
        control={<Checkbox size="small" disabled={picking} checked={formatting} onChange={e => setFormatting(e.target.checked)} />} />
    </Box>
    <Box className="diff-sources">
      <DraftPicker label="Original" draft={original} sources={sources} activeId={target.id} disabled={picking}
        choose={setOriginal} browse={() => void openFile("original")} />
      <Tooltip title="Swap original and modified drafts">
        <span><IconButton size="small" aria-label="Swap drafts" disabled={!valid || picking}
          onClick={() => { setOriginal(modifiedId); setModified(originalId); }}>
          <SwapDraftsIcon sx={{ fontSize: 18 }} />
        </IconButton></span>
      </Tooltip>
      <DraftPicker label="Modified" draft={modified} sources={sources} activeId={target.id} disabled={picking}
        choose={setModified} browse={() => void openFile("modified")} />
    </Box>
    {(error || stale) && <Alert severity="warning" action={<Button onClick={async () => {
      try {
        setOpening(true);
        const paths = [...new Set([original?.path, modified?.path].filter((path): path is string => !!path))];
        const updated = (await Promise.all(paths.map(readDrafts))).flat();
        setExternal(list => [...list.filter(s => !s.path || !paths.includes(s.path)), ...updated]);
        reload(n => n + 1);
      } catch (reason) { setError(String(reason)); }
      finally { setOpening(false); }
    }}>Refresh</Button>}>
      {error || "A screenplay changed. Refresh before using these results."}</Alert>}
    <Box className="diff-toolbar">
      <Box className="diff-navigation">
        <Tooltip title="Previous change"><span><IconButton size="small" aria-label="Previous change" disabled={!change}
          onClick={() => move(-1)}><ArrowUpwardIcon sx={{ fontSize: 16 }} /></IconButton></span></Tooltip>
        <Typography role="status" aria-live="polite" sx={{ fontSize: 13, fontWeight: 550, fontVariantNumeric: "tabular-nums" }}>
          {!valid ? "Choose two different drafts" : !plan ? error ? "" : "Comparing..." :
            change ? <>{describe} {index + 1} of {changes.length}</> : "Drafts match"}
        </Typography>
        <Tooltip title="Next change"><span><IconButton size="small" aria-label="Next change" disabled={!change}
          onClick={() => move(1)}><ArrowDownwardIcon sx={{ fontSize: 16 }} /></IconButton></span></Tooltip>
      </Box>
      {plan && !!change && <Box className="diff-totals">
        <span className="diff-added">+{plan.added} {plan.added === 1 ? "word" : "words"}</span>
        <span className="diff-removed">−{plan.deleted} {plan.deleted === 1 ? "word" : "words"}</span>
      </Box>}
      <Box sx={{ flex: 1 }} />
      {selected && <Tooltip title={copyLabel}>
        <span><IconButton size="small" disabled={disabled} aria-label={copyLabel} onClick={() => copyDraft(selected)}>
          {copied === selected ? <CheckIcon sx={{ fontSize: 17 }} /> : <ContentCopyIcon sx={{ fontSize: 17 }} />}
        </IconButton></span>
      </Tooltip>}
      <Button color="inherit" size="small" disabled={disabled || !point || !!selected?.path} onClick={() => active && point &&
        send({ pair: active, side, goTo: side === "original" ? point.originalFrom : point.modifiedFrom })}
        endIcon={<OpenInNewIcon />}>Go to Editor</Button>
    </Box>
    {result ? <Reader result={result} mode={mode} index={index} jump={jump} /> :
      <Box className="diff-empty">
        {!valid && <><DescriptionIcon sx={{ fontSize: 32 }} />
          <Typography variant="body2">{sources.length === 1 ? "Open an earlier draft to compare with your active script." : "Select a different original or modified screenplay."}</Typography></>}
      </Box>}
    {modified && !modified.path && !editable && <Typography variant="caption" sx={{ px: 2, pt: .75 }}>
      To mark {modified.name}, open it in the editor and compare again with that script active.
    </Typography>}
    <Box className="diff-actions">
      <Button color="inherit" startIcon={<NoteAddIcon />} disabled={disabled} onClick={() => show("new")}>Restore as New Script</Button>
      {selected && selected.id !== target.id && <Button color="inherit" disabled={disabled} onClick={() => show("replace")}>Replace Active Script</Button>}
      <Box sx={{ flex: 1 }} />
      <Button variant="contained" disabled={disabled || !editable || !change || !data.passes.length}
        onClick={() => show("generate")}>Generate Revisions</Button>
    </Box>
    <Dialog open={!!review} onClose={() => show(undefined)} fullWidth maxWidth="sm">
      <DialogTitle>{review === "generate" ? "Generate Revisions" : review === "replace" ? "Replace Active Script" : "Restore as New Script"}</DialogTitle>
      <DialogContent>
        {review === "generate" && preview && plan ? <Stack sx={{ gap: 1.5 }}>
          <Typography>Mark changes in {modified?.name}</Typography>
          <TextField select label="Revision pass" size="small" value={generation}
            onChange={event => { setGeneration(Number(event.target.value)); confirm(false); }}>
            {data.passes.map(pass => <MenuItem key={pass.id} value={pass.id}><PassLabel pass={pass} /></MenuItem>)}
          </TextField>
          <Typography>{preview.lines.length} affected lines / {plan.anchors.length} deletion anchors / {overlaps} overlapping marks</Typography>
          <Typography variant="body2" sx={{ maxHeight: 120, overflowY: "auto" }}>Lines {preview.lines.join(", ")}</Typography>
          {!!overlaps && <FormControlLabel label="Replace overlapping marks, including removal suggestions"
            control={<Checkbox checked={confirmed} onChange={e => confirm(e.target.checked)} />} />}
        </Stack> : review === "replace" ? <>
          <Typography>Replace {target.name} with {selected?.name}? This clears all current marks and turns off tracking.</Typography>
          <FormControlLabel label="Duplicate the active script first" control={<Checkbox checked={backup} onChange={e => setBackup(e.target.checked)} />} />
          <FormControlLabel label={"Confirm replacement of " + target.name} control={<Checkbox checked={confirmed} onChange={e => confirm(e.target.checked)} />} />
        </> : <Typography>Create an independent copy of {selected?.name} with tracking off.</Typography>}
        {stale && <Alert severity="warning">A draft changed. Cancel and refresh.</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => show(undefined)}>Cancel</Button>
        <Button variant="contained" disabled={disabled || (!confirmed && (review === "replace" || review === "generate" && !!overlaps))}
          onClick={() => {
            if (!active || !review) return;
            if (review === "generate") send({ pair: active, generate: generation, replaceConflicts: confirmed });
            else send({ pair: active, restore: review, side, backup });
            show(undefined);
          }}>{review === "generate" ? "Apply Marks" : review === "replace" ? "Replace Active Script" : "Create Script"}</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}

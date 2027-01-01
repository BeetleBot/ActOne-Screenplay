import { DesktopSelect } from "../ui/DesktopSelect";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, ButtonBase, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Menu, MenuItem, Stack, Tooltip, Typography } from "@mui/material";
import {
  ArrowDownwardIcon, ArrowUpwardIcon, ContentCopyIcon, CheckIcon, DescriptionIcon,
  FolderOpenIcon, HelpOutlinedIcon, KeyboardArrowDownIcon, NoteAddIcon, OpenInNewIcon, SwapDraftsIcon,
} from "../Icons";
import { lineTypesField, fountainHighlightPlugin } from "../../editor/fountainSyntax";
import "./DiffViewer.css";
import { Compartment, EditorState, Text } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { compareScreenplays, type CompareChunk } from "../../utils/revisionCore";
import { sameText, reviewChanges, changeKey, type Change, groupChanges, matchesDraft, previewMarks, readDrafts, verifyExternal, type Draft, type Pair } from "../../editor/revisions/comparison";
import type { OptionsAction, OptionsState } from "./RevisionWindow";
import { STORAGE_KEYS } from "../../constants";
import { DEFAULTS } from "../../constants/defaults";
import { PassLabel } from "./PassLabel";

type Side = "original" | "modified";
interface Result {
  serial?: number;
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
  return <Box className="diff-picker revision-field">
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
    {label !== "Baseline" && <Tooltip title={"Open external " + label.toLowerCase() + " draft"}>
      <span><IconButton size="small" disabled={disabled} aria-label={"Open external " + label} onClick={browse}>
        <FolderOpenIcon sx={{ fontSize: 19 }} />
      </IconButton></span>
    </Tooltip>}
    <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
      slotProps={{ paper: { sx: { mt: .5, width: anchor?.offsetWidth, maxWidth: "80vw", p: .5,
        "& .MuiMenuItem-root": { borderRadius: 0, fontSize: 13, minHeight: 34, px: 1.25 } } } }}>
      {sources.map(s => <MenuItem key={s.id} selected={s.id === draft?.id}
        onClick={() => { choose(s.id); setAnchor(null); }}>
        <Typography noWrap title={s.name} sx={{ flex: 1, fontSize: 13 }}>{s.name}</Typography>
        {s.id === activeId && <span className="diff-active">Active</span>}
      </MenuItem>)}
    </Menu>
  </Box>;
}

const currentLine = new Compartment();
const highlights = new Compartment();

function Reader({ result, mode, index, jump }: {
  result: Result; mode: Side | "compare"; index: number; jump: (index: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const zoom = Number(localStorage.getItem(STORAGE_KEYS.ZOOM_LEVEL) ?? DEFAULTS[STORAGE_KEYS.ZOOM_LEVEL]) / 100;
  const reader = useRef<EditorView | undefined>(undefined);
  const { pair, chunks, plan } = result;
  const layout = useMemo(() => {
    const suggestions = plan.changes.filter(c => c.cut);
    const modifiedMarks: ReturnType<Decoration["range"]>[] = [];
    const originalMarks = (pair.original.revisions?.removals ?? []).map(cut =>
      Decoration.mark({ class: "diff-suggested", attributes: {
        "aria-label": "Marked for removal " + pair.original.text.slice(cut.from, cut.to),
      } }).range(cut.from, cut.to));
    const points = new Map<Change, number>();
    const owners = new Map<number, number>();
    for (const item of plan.changes) {
      if (item.cut) continue;
      for (let i = item.start; i <= item.end; i++) owners.set(i, item.index);
    }
    const offsets: number[] = [];
    const marks: ReturnType<Decoration["range"]>[] = [];
    const lines = new Map<number, Set<string>>();
    let length = 0;
    let nextCut = 0;
    const parts = chunks.map((part, i) => {
      const removed = part.kind === "delete";
      const content = removed ? pair.original.text.slice(part.originalFrom, part.originalTo) :
        pair.modified.text.slice(part.modifiedFrom, part.modifiedTo);
      offsets.push(length);
      length += content.length;
      if (!removed && content) {
        while (nextCut < suggestions.length && suggestions[nextCut].cut!.to <= part.modifiedFrom) nextCut++;
        for (let j = nextCut; j < suggestions.length; j++) {
          const item = suggestions[j];
          const cut = item.cut!;
          if (cut.from >= part.modifiedTo) break;
          if (cut.to <= part.modifiedFrom) continue;
          const from = Math.max(cut.from, part.modifiedFrom), to = Math.min(cut.to, part.modifiedTo);
          const at = offsets[i] + from - part.modifiedFrom;
          if (!points.has(item)) points.set(item, at);
          const decoration = Decoration.mark({ class: "diff-suggested", attributes: {
            "data-review": String(item.index), "aria-label": "Marked for removal " + pair.modified.text.slice(from, to),
          } });
          marks.push(decoration.range(at, at + to - from));
        }
      }
      if (part.kind !== "equal" && content) {
        const kind = removed ? "diff-deleted" : "diff-inserted";
        const previous = chunks[i - 1];
        const adjacent = !removed && previous?.kind === "delete" && !content.startsWith("\n") &&
          pair.original.text[previous.originalTo - 1] !== "\n";
        marks.push(Decoration.mark({ class: kind + (adjacent ? " diff-replacement" : ""), attributes: {
          "data-review": String(owners.get(i)), "data-change-index": String(i), "aria-label": (removed ? "Deleted " : "Inserted ") + content,
        } }).range(offsets[i], length));
      }
      return content;
    });
    for (const item of suggestions) {
      const cut = item.cut!;
      modifiedMarks.push(Decoration.mark({ class: "diff-suggested", attributes: {
        "data-review": String(item.index), "aria-label": "Marked for removal " + pair.modified.text.slice(cut.from,cut.to),
      } }).range(cut.from, cut.to));
    }
    const text = Text.of(parts.join("").split("\n"));
    // Line marks also make whitespace-only edits visible in the margin.
    for (const change of plan.changes) {
      if (change.cut) {
        const point = points.get(change);
        if (point !== undefined) lines.set(text.lineAt(point).from, new Set(["cut"]));
        continue;
      }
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
      const type = kinds.has("cut") ? "cut" : kinds.size === 2 ? "replace" : kinds.has("delete") ? "delete" : "insert";
      marks.push(Decoration.line({ class: "diff-line diff-line-" + type }).range(at));
    }
    return { offsets, text, points, originalMarks: Decoration.set(originalMarks, true), modifiedMarks: Decoration.set(modifiedMarks, true), marks: Decoration.set(marks, true) };
  }, [chunks, pair, plan]);

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      extensions: [
        EditorState.readOnly.of(true), EditorState.changeFilter.of(() => false),
        EditorView.editable.of(false), EditorView.lineWrapping,
        EditorView.contentAttributes.of({ tabindex: "0", role: "textbox", "aria-readonly": "true", "aria-label": "Read-only screenplay comparison" }),
        highlights.of([]),
        lineTypesField, fountainHighlightPlugin, currentLine.of([]),
      ],
    });
    reader.current = view;
    return () => view.destroy();
  }, []);

  // Replace the comparison in the existing read-only view before paint.
  // Only this owner-supplied transaction can bypass the user edit filter.
  useLayoutEffect(() => {
    const view = reader.current!;
    const text = mode === "compare" ? layout.text : pair[mode].text;
    const marks = mode === "compare" ? layout.marks : mode === "modified" ? layout.modifiedMarks : layout.originalMarks;
    view.dispatch({
      filter: false,
      changes: view.state.doc.toString() === text ? undefined : { from: 0, to: view.state.doc.length, insert: text },
      effects: [highlights.reconfigure(EditorView.decorations.of(marks)), currentLine.reconfigure([])],
    });
  }, [mode, layout, pair]);
  useLayoutEffect(() => {
    const change = plan.changes[index];
    if (!change) return;
    const chunk = chunks[change.start];
    const point = mode === "compare" ? layout.points.get(change) ?? layout.offsets[change.start] ?? 0 :
      mode === "original" ? chunk?.originalFrom ?? 0 : change.cut?.from ?? chunk.modifiedFrom;
    const view = reader.current;
    if (!view) return;
    const line = view.state.doc.lineAt(point);
    const active = Decoration.line({ class: "diff-current" }).range(line.from);
    view.dispatch({ effects: [
      currentLine.reconfigure(EditorView.decorations.of(Decoration.set([active]))),
      EditorView.scrollIntoView(point, { y: "nearest" }),
    ] });
  }, [mode, index, chunks, plan, layout]);

  return <Box className="diff-reader"
    onClick={e => {
      const id = (e.target as HTMLElement).closest(".diff-suggested, [data-review]")?.getAttribute("data-review");
      if (id) jump(Number(id));
    }}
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
  const receipt = comparison.receipt;
  const receiptVersion = receipt?.serial;
  const [refresh, reload] = useState(0);
  const sources = [...comparison.sources, ...external];
  const original = sources.find(s => s.id === originalId);
  const modified = sources.find(s => s.id === modifiedId);
  const target = comparison.sources.find(s => s.id === comparison.modifiedId)!;
  const active = result?.pair;
  const approved = receipt && receipt.version === modified?.version && receipt.originalId === original?.id &&
    receipt.originalVersion === original?.version && receipt.formatting === formatting && modified?.id === target.id
    ? receipt : undefined;
  const refreshing = !!approved && approved.serial !== result?.serial;
  const stale = !data.busy && !refreshing && !!active && (!matchesDraft(original, active.original) || !matchesDraft(modified, active.modified) ||
    !matchesDraft(target, active.target));
  const valid = original && modified && original.id !== modified.id && (original.id !== "review-cuts" || modified.id === target.id);
  const disabled = !result || !valid || refreshing || stale || !!error || data.busy || opening;
  const plan = result?.plan;
  const changes = plan?.changes ?? [];
  const change = changes[index];
  const side = mode === "original" ? "original" : "modified";
  const selected = active?.[side];
  const saved = (draft: Draft) => data.baselines?.some(b => b.id === draft.id);
  const baselineMode = !!original && saved(original);
  const restoreSide = baselineMode ? "original" : side;
  const source = active?.[restoreSide];
  const editorSide = baselineMode ? "modified" : side;
  const initialCursor = useRef(comparison.cursor);
  const preview = useMemo(() => plan && active && previewMarks(plan, active.modified, generation), [plan, active, generation]);
  const overlaps = preview?.conflicts.length ?? 0;
  const editable = modified?.id === target.id && !modified.path;
  const first = result && change && result.chunks[change.start];
  const point = change?.cut ? { originalFrom: first?.originalFrom ?? 0, modifiedFrom: change.cut.from } : first;
  useEffect(() => {
    let cancelled = false;
    setReview(undefined);
    setError("");
    if (!valid || !original || !modified) {
      setResult(undefined);
      jump(0);
      return;
    }
    // Keep the previous frame visible until the accepted comparison is ready.
    setResult(previous => approved ? previous : undefined);
    const pair = { original, modified, target, formatting };
    const comparisonJob = original.id === "review-cuts" ? Promise.resolve(sameText(modified.text)) :
      compareScreenplays(original.text, modified.text, formatting);
    void comparisonJob.then(chunks => {
      if (cancelled) return;
      const reviewed = reviewChanges(chunks, modified, approved?.accepted);
      setResult({ pair, ...reviewed, serial: receiptVersion });
      const cursor = initialCursor.current;
      initialCursor.current = undefined;
      let next = approved?.next ?? 0;
      if (cursor !== undefined && modified.id === target.id) {
        let distance = Infinity;
        for (const item of reviewed.plan.changes) {
          const from = item.cut?.from ?? chunks[item.start].modifiedFrom;
          const to = item.cut?.to ?? chunks[item.end].modifiedTo;
          const gap = Math.max(from - cursor, cursor - to, 0);
          if (gap < distance) {
            distance = gap;
            next = item.index;
          }
        }
      }
      jump(Math.min(next, Math.max(0, reviewed.plan.changes.length - 1)));
    }).catch(reason => { if (!cancelled) setError(String(reason)); });
    return () => { cancelled = true; };
    // The serial changes only on an owner-approved decision. Other editor
    // updates must leave the old comparison frozen and disable review.
  }, [originalId, modifiedId, formatting, refresh, receiptVersion, valid]);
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
  const describe = change?.cut ? "Marked for removal" : change?.insert ? change.remove ? "Replacement" : "Insertion" : "Deletion";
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
  function decide(decision: "commit" | "reject") {
    if (!active || !change || !result || disabled || !editable) return;
    send({ pair: active, decision, key: changeKey(change, result.chunks, active.modified.text) });
  }
  const snippets = useMemo(() => result?.plan.changes.map(item => {
    const start = result.chunks[item.start], end = result.chunks[item.end];
    const cut = item.cut;
    const before = cut ? result.pair.modified.text.slice(cut.from, cut.to) :
      result.pair.original.text.slice(start.originalFrom, end.originalTo);
    const after = cut ? "" : result.pair.modified.text.slice(start.modifiedFrom, end.modifiedTo);
    return { before, after };
  }) ?? [], [result]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [index, result, mode]);
  const [diffScope, setDiffScope] = useState<"baselines" | "scripts">(comparison.scriptCompare ? "scripts" : "baselines");
  const visibleSources = sources.filter(d => !!saved(d) === (diffScope === "baselines"));
  function goToChange(i: number) {
    if (!active || disabled || !changes[i]) return;
    const item = changes[i];
    const chunk = result.chunks[item.start];
    if (mode === "original" && !baselineMode && !active.original.path && active.original.id !== "review-cuts") {
      send({ pair: active, side: "original", goTo: chunk.originalFrom });
    } else if (!active.modified.path) {
      send({ pair: active, side: "modified", goTo: item.cut?.from ?? chunk.modifiedFrom });
    } else if (!active.original.path && !saved(active.original)) {
      send({ pair: active, side: "original", goTo: chunk.originalFrom });
    }
  }
  return <Stack className="diff-viewer">
    <Box className="diff-header" sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
        <Typography component="h2" noWrap sx={{ fontSize: 16, fontWeight: 650, letterSpacing: "-.015em" }}>Diff Viewer</Typography>
        <Box className="diff-modes" role="group" aria-label="Diff scope">
          {(["baselines", "scripts"] as const).map(scope => <ButtonBase key={scope}
            aria-pressed={diffScope === scope}
            onClick={() => {
              setDiffScope(scope);
              if (scope === "baselines") {
                const firstBaseline = sources.find(saved);
                setOriginal(firstBaseline?.id ?? "");
                setModified(target.id);
              } else {
                const firstScript = sources.find(d => !saved(d) && d.id !== target.id);
                setOriginal(firstScript?.id ?? "");
                setModified(target.id);
              }
            }}>
            {scope === "baselines" ? "Baselines" : "Scripts"}
          </ButtonBase>)}
        </Box>
        <Tooltip title={
          <Box sx={{ fontSize: 12, lineHeight: 1.45 }}>
            <div><strong>Baselines:</strong> Compare your active script against its saved pre-revision baselines.</div>
            <div><strong>Scripts:</strong> Compare any two scripts or external drafts side by side.</div>
          </Box>
        }>
          <HelpOutlinedIcon sx={{ fontSize: 16, color: "text.secondary", cursor: "help" }} />
        </Tooltip>
      </Stack>
      <Box className="diff-modes" role="group" aria-label="Screenplay view" sx={{ justifySelf: "end" }}>
        {(["compare", "original", "modified"] as const).map(key =>
          <ButtonBase key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
            {key === "compare" ? "Compare" : key === "original" ? (diffScope === "scripts" ? "Original" : "Baseline") : diffScope === "scripts" ? "Modified" : "Current"}
          </ButtonBase>)}
      </Box>
    </Box>
    <Box className="diff-sources">
      <DraftPicker label={diffScope === "scripts" ? "Original" : "Baseline"} draft={original}
        sources={diffScope === "scripts" ? visibleSources : visibleSources.filter(d => d.id !== target.id)}
        activeId={target.id} disabled={picking}
        choose={setOriginal} browse={() => void openFile("original")} />
      {diffScope === "scripts" && <>
        <Tooltip title="Swap original and modified drafts">
          <span className="revision-tools"><IconButton size="small" aria-label="Swap drafts" disabled={!valid || picking || original?.id === "review-cuts"}
            onClick={() => { setOriginal(modifiedId); setModified(originalId); }}>
            <SwapDraftsIcon sx={{ fontSize: 18 }} />
          </IconButton></span>
        </Tooltip>
        <DraftPicker label="Modified" draft={modified} sources={visibleSources.filter(d => d.id !== "review-cuts")} activeId={target.id} disabled={picking}
          choose={setModified} browse={() => void openFile("modified")} />
      </>}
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
        <Tooltip title="Next change"><span><IconButton size="small" aria-label="Next change" disabled={!change}
          onClick={() => move(1)}><ArrowDownwardIcon sx={{ fontSize: 16 }} /></IconButton></span></Tooltip>
        <Typography role="status" aria-live="polite" sx={{ fontSize: 13, fontWeight: 550, fontVariantNumeric: "tabular-nums", ml: .5 }}>
          {!valid ? "Choose two different drafts" : !plan ? error ? "" : "Comparing..." :
            change ? <>{describe} {index + 1} of {changes.length}</> : receipt?.accepted.length ? "Review complete" : "Drafts match"}
        </Typography>
      </Box>
      {plan && !!change && !change.cut && <Box className="diff-totals">
        <span className="diff-added">+{plan.added} {plan.added === 1 ? "word" : "words"}</span>
        <span className="diff-removed">−{plan.deleted} {plan.deleted === 1 ? "word" : "words"}</span>
      </Box>}
      <Box sx={{ flex: 1 }} />
      <FormControlLabel label="Compare Formatting" control={<Checkbox size="small" checked={formatting}
        disabled={picking} onChange={event => setFormatting(event.target.checked)} />} />
      {selected && <Tooltip title={copyLabel}>
        <span><IconButton size="small" disabled={disabled} aria-label={copyLabel} onClick={() => copyDraft(selected)}>
          {copied === selected ? <CheckIcon sx={{ fontSize: 17 }} /> : <ContentCopyIcon sx={{ fontSize: 17 }} />}
        </IconButton></span>
      </Tooltip>}
      <Button color="inherit" size="small" disabled={disabled || !point || !!active?.[editorSide].path || active?.[editorSide].id === "review-cuts"} onClick={() => active && point &&
        send({ pair: active, side: editorSide, goTo: editorSide === "original" ? point.originalFrom : point.modifiedFrom })}
        endIcon={<OpenInNewIcon />}>Go to Editor</Button>
    </Box>
    <Box className="diff-workspace" sx={{ border: "1px solid", borderColor: "divider", bgcolor: "background.paper", overflow: "hidden", boxShadow: 1 }}>
    {result ? <Reader result={result} mode={mode} index={index} jump={jump} /> :
      <Box className="diff-empty">
        {!valid && <><DescriptionIcon sx={{ fontSize: 32 }} />
          <Typography variant="body2">{diffScope === "baselines" ? "Save your current draft in Manage Baselines to compare it after editing." : sources.length === 1 ? "Open an earlier draft to compare with your active script." : "Select a different original or modified screenplay."}</Typography></>}
      </Box>}
    {mode === "compare" && <Box component="aside" className="diff-review" aria-label="Review changes">
      <Box className="diff-review-head">
        <Typography component="h3" sx={{ fontSize: 14, fontWeight: 650 }}>Changes</Typography>
      </Box>
      <Box ref={list} className="diff-list">
        {snippets.map(({ before, after }, i) => <ButtonBase key={i} className="diff-entry"
          aria-current={index === i} onClick={() => jump(i)}
          onDoubleClick={() => goToChange(i)}>
          <span className="diff-kind">{changes[i].cut ? "Marked for removal" : !before ? "Insertion" : !after ? "Deletion" : "Replacement"}</span>
          {before && <span className="diff-before">{before.trim() || "Line break"}</span>}
          {after && <span className="diff-after">{after.trim() || "Line break"}</span>}
        </ButtonBase>)}
        {!!plan && !change && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>No changes to review</Typography>}
      </Box>
    </Box>}
    </Box>
    {mode !== "compare" && modified && !modified.path && !editable && <Typography variant="caption" sx={{ px: 2, pt: .75 }}>
      To mark {modified.name}, open it in the editor and compare again with that script active.
    </Typography>}
    <Box className="diff-actions">
      {diffScope === "baselines" && <Button onClick={() => send("manage")}>Manage Baselines</Button>}
      <Button color="inherit" startIcon={<NoteAddIcon />} disabled={disabled || !source || source.id === "review-cuts"} onClick={() => show("new")}>
        {diffScope === "baselines" ? "Save Baseline as New Script" : "Save Selected Draft as New Script"}
      </Button>
      {diffScope === "baselines" && <Button color="inherit" disabled={disabled || !baselineMode} onClick={() => show("replace")}>Revert to Baseline</Button>}
      {diffScope === "scripts" && <Button disabled={disabled || original?.id === "review-cuts" || !editable || !plan || (!plan.ranges.length && !plan.anchors.length) || !data.passes.length}
        onClick={() => show("generate")}>Generate Revisions</Button>}
      {change?.cut && editable && <>
        <Button disabled={disabled} onClick={() => decide("reject")}>Keep Text</Button>
        <Button disabled={disabled} onClick={() => decide("commit")}>Accept Cut</Button>
      </>}
    </Box>
    <Dialog open={!!review} onClose={() => show(undefined)} fullWidth maxWidth="sm">
      <DialogTitle>{review === "generate" ? "Generate Revisions" : review === "replace" ? "Replace Active Script" : "Save as New Script"}</DialogTitle>
      <DialogContent>
        {review === "generate" && preview && plan ? <Stack sx={{ gap: 1.5 }}>
          <Typography>Mark changes in {modified?.name}</Typography>
          <DesktopSelect caption="Revision pass" size="small" value={generation}
            onChange={event => { setGeneration(Number(event.target.value)); confirm(false); }}>
            {data.passes.map(pass => <MenuItem key={pass.id} value={pass.id}><PassLabel pass={pass} /></MenuItem>)}
          </DesktopSelect>
          <Typography>{preview.lines.length} affected lines / {plan.anchors.length} deletion anchors / {overlaps} overlapping marks</Typography>
          <Typography variant="body2" sx={{ maxHeight: 120, overflowY: "auto" }}>Lines {preview.lines.join(", ")}</Typography>
          {!!overlaps && <FormControlLabel label="Replace overlapping marks, including removal suggestions"
            control={<Checkbox checked={confirmed} onChange={e => confirm(e.target.checked)} />} />}
        </Stack> : review === "replace" ? <>
          <Typography>Replace {target.name} with {source?.name}? This clears all current marks and turns off tracking.</Typography>
          <FormControlLabel label="Duplicate the active script first" control={<Checkbox checked={backup} onChange={e => setBackup(e.target.checked)} />} />
          <FormControlLabel label={"Confirm replacement of " + target.name} control={<Checkbox checked={confirmed} onChange={e => confirm(e.target.checked)} />} />
        </> : <Typography>Create an independent copy of {source?.name} with tracking off.</Typography>}
        {stale && <Alert severity="warning">A draft changed. Cancel and refresh.</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => show(undefined)}>Cancel</Button>
        <Button variant="contained" disabled={disabled || (review === "generate" && !editable) || (!confirmed && (review === "replace" || review === "generate" && !!overlaps))}
          onClick={() => {
            if (!active || !review) return;
            if (review === "generate") send({ pair: active, generate: generation, replaceConflicts: confirmed });
            else send({ pair: active, restore: review, side: restoreSide, backup });
            show(undefined);
          }}>{review === "generate" ? "Apply Marks" : review === "replace" ? "Replace Active Script" : "Create Script"}</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}

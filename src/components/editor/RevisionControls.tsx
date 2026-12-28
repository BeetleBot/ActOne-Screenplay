import { compareScreenplays, planRevisions } from "../../utils/revisionCore";
import { revisionTransaction } from "../../editor/revisions/state";
import { sameText, changeKey, decideChanges, reviewChanges, type Comparison, matchesDraft, verifyExternal, type Draft, type ViewerAction } from "../../editor/revisions/comparison";
import { PinnedRevisions } from "./PinnedRevisions";
import { RevisionOptions, type OptionsAction, type Operation, type ReviewSettings } from "./RevisionWindow";
import { reviseSelection } from "../../editor/revisions/selection";
import { useMemo, useEffect, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import { useFile } from "../../context";
import { isActonePath, isCanvasScript, isProseScript } from "../../utils/scriptMode";
import type { RevisionAction } from "../../utils/revisionCore";
import { revisionField, configureRevisions } from "../../editor/revisions/state";
import { catalogField, changeDisplay, displayField, loadCatalog, setCatalog } from "../../editor/revisions/display";
import { applyManagement, captureRevision, jumpToMark, nextRevision, originalPass, revisionSummary,
  revisionStops, revisionAtCursor, type RevisionEntry, type RevisionPanel } from "../../editor/revisions/management";

type Snapshot = NonNullable<ReturnType<typeof captureRevision>>;
interface Prompt { operation: Operation; snapshot: Snapshot; name: string }
export function RevisionControls({ view }: { view: EditorView | null }) {
  const { activeFileId, files, duplicateScript, persistScriptRevisions, addScript, setActiveScript } = useFile();
  const file = files.find(f => f.id === activeFileId);
  const index = file?.activeScriptIndex ?? 0;
  const script = file?.scripts?.[index];
  const live = view?.state.field(revisionField, false);
  const ready = !!view && !view.state.readOnly && !!script?.id && live?.target.documentId === script.id &&
    live.target.projectId === activeFileId && !isCanvasScript(script) && !isProseScript(script);
  const [pinned, setPinned] = useState(false);
  const [panel, setPanel] = useState<RevisionPanel>();
  const [prompt, setPrompt] = useState<Prompt>();
  const [pending, setPending] = useState<RevisionEntry>();
  const [busy, setBusy] = useState(false);
  const locked = useRef<"options" | "viewer" | false>(false);
  const [error, setError] = useState("");
  const [single, setSingle] = useState(false);
  const version = useRef(0);
  const [, refresh] = useState(0);
  const [retry, setRetry] = useState(0);
  const record = useMemo(() => live?.revisions ?? originalPass(), [live]);
  const catalog = view?.state.field(catalogField, false) ?? [];
  const passes = catalog.filter(g => g.id > 0);
  const ids = passes.map(g => g.id);
  const shown = record.visibleGenerations ?? ids;

  const [viewerSession, setViewerSession] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [cursor, setCursor] = useState<number>();
  const [viewerScriptMode, setViewerScriptMode] = useState(false);
  const [receipt, setReceipt] = useState<Comparison["receipt"]>();
  function openViewer(originalId?: string, scriptMode = false, offset?: number) {
    if (locked.current) return;
    setViewerSession(previous => previous + 1);
    setCursor(offset);
    setViewerScriptMode(scriptMode);
    setClickedId(originalId);
    setReceipt(undefined);
    setViewerOpen(true);
    setError("");
  }
  const [clickedId, setClickedId] = useState<string>();
  const references = useRef(new Map<string, Draft>());
  const revisionNumber = useRef(0);
  const latest = useRef({ file, script, view });
  latest.current = { file, script, view };
  const pendingJump = useRef<{ id: string; text: string; offset: number } | undefined>(undefined);
  useEffect(() => {
    const jump = pendingJump.current;
    if (!jump || !ready || jump.id !== script?.id || !view) return;
    pendingJump.current = undefined;
    if (view.state.doc.toString() !== jump.text) return;
    view.dispatch({ selection: { anchor: jump.offset }, effects: EditorView.scrollIntoView(jump.offset, { y: "center" }) });
    view.focus();
  }, [ready, view, script?.id]);
  const close = () => {
    if (locked.current !== "viewer") {
      ++version.current;
      setBusy(false);
      setError("");
    }
    setPrompt(undefined);
    setPanel(undefined);
    setPinned(false);
  };
  useEffect(() => {
    ++version.current;
    setPrompt(undefined);
    setBusy(false);
    setSingle(false);
    setViewerOpen(false);
    references.current.clear();
    setReceipt(undefined);
    setError("");
    setPinned(false);
    setPanel(undefined);
    return () => { ++version.current; };
  }, [activeFileId, script?.id, view]);
  useEffect(() => {
    const receive = (event: Event) => setPending((event as CustomEvent<RevisionEntry>).detail);
    window.addEventListener("actone-revisions", receive);
    return () => window.removeEventListener("actone-revisions", receive);
  }, []);
  useEffect(() => {
    if (!pending) return;
    if (pending.project !== activeFileId) { setPending(undefined); return; }
    if (!ready || pending.document !== script?.id) {
      const timer = setTimeout(() => setPending(undefined), 1500);
      return () => clearTimeout(timer);
    }
    setPending(undefined);
    if (pending.panel === "pause" || pending.panel === "resume") {
      const enable = pending.panel === "resume";
      if (!busy && !prompt && (record.tracking || record.firstActivatedAt)) track(enable);
      return;
    }
    // Selection commands edit marks in place without resetting the pinned toolbar.
    if (pending.panel === "revise" || pending.panel === "remove" || pending.panel === "clear") {
      if (busy || prompt) return;
      const selection = view!.state.selection.main;
      const save = isActonePath(file?.filePath) ? undefined : (project: string, id: string, text: string) =>
        persistScriptRevisions(project, id, text, live?.revisions);
      void reviseSelection({ current: view }, pending.panel, { from: selection.from, to: selection.to }, save)
        .catch(() => { setError("Couldn’t update revisions. Select the words and try again."); setPanel("manage"); });
      return;
    }
    if (pending.panel === "compare") { openViewer(pending.originalId, !!pending.originalId); return; }
    close();
    setPanel(pending.panel);
  }, [pending, activeFileId, script?.id, ready]);

  useEffect(() => {
    if (!ready || catalog.length || (!panel && !viewerOpen && !record.tracking)) return;
    let disposed = false;
    void Promise.resolve().then(loadCatalog).then(items => {
      if (disposed) return;
      if (!items.some(pass => pass.id > 0)) throw new Error("No revision passes");
      view.dispatch({ effects: setCatalog.of(items) });
      refresh(n => n + 1);
    }).catch(() => { if (!disposed) setError("Couldn’t load the revision passes. Please try again."); });
    return () => { disposed = true; };
  }, [view, ready, catalog.length, panel, viewerOpen, record.tracking, retry]);

  useEffect(() => {
    if ((!panel && !viewerOpen) || !view) return;
    const update = () => {
      if (!busy && prompt && !prompt.snapshot.current()) {
        ++version.current;
        setBusy(false);
        setPrompt(undefined);
        setError("The screenplay or selection changed. Review the current marks and try again.");
      }
      refresh(n => n + 1);
    };
    window.addEventListener("actone-revision-update", update);
    return () => window.removeEventListener("actone-revision-update", update);
  }, [panel, viewerOpen, prompt, view, busy]);

  const selection = view?.state.selection.main;
  function prepare(operation: Operation) {
    if (!view || !script || busy) return;
    const snapshot = captureRevision(view);
    if (!snapshot) return;
    setError("");
    setPrompt({ operation, snapshot, name: script.name });
    setPanel("quick");
  }

  const summary = useMemo(() => view && panel && panel !== "compare" ? revisionSummary(view.state, record) : undefined,
    [view, panel, live]);
  function navigate(direction: number, generation = single ? record.activeGeneration : 0) {
    if (!view) return;
    const list = summary ?? revisionSummary(view.state, view.state.field(revisionField)?.revisions ?? record);
    const hit = nextRevision(list.navigation, view.state, direction, shown, generation);
    if (!hit) { setError("There are no matching revision marks."); return; }
    if (panel === "previous" || panel === "next") close();
    setError("");
    jumpToMark(view, hit);
    refresh(n => n + 1);
    requestAnimationFrame(() => {
      if (!view.dom.isConnected) return;
      if ("__TAURI_INTERNALS__" in window) {
        void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => getCurrentWindow().setFocus()).catch(() => {});
      }
      view.focus();
    });
  }

  async function execute(snapshot: Snapshot, action: RevisionAction, keepCopy = false, copyName = "") {
    if (!view || busy || locked.current) return;
    if (!snapshot.current()) {
      setPrompt(undefined);
      setError("The screenplay or selection changed. Review the current marks and try again.");
      return;
    }
    locked.current = "options";
    const token = ++version.current;
    setBusy(true);
    setError("");
    try {
      const { target } = snapshot;
      if (!isActonePath(file?.filePath) && !await persistScriptRevisions(
        target.projectId, target.documentId, snapshot.state.doc.toString(), live?.revisions,
      )) return;
      if (token !== version.current || !snapshot.current()) return;
      const duplicate = keepCopy ? () => duplicateScript(index, copyName.trim(), false) : undefined;
      const bound = { ...snapshot, current: () => token === version.current ? snapshot.current() : undefined };
      if (await applyManagement(view, bound, action, duplicate)) {
        setPrompt(undefined);
      } else if (token === version.current) {
        setPrompt(undefined);
        setError("The screenplay or selection changed. Review the current marks and try again.");
      }
    } catch (cause) {
      if (token === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t update the screenplay.");
    } finally {
      locked.current = false;
      if (token === version.current) setBusy(false);
    }
  }

  function track(enabled?: boolean) {
    if (!record.tracking && !record.firstActivatedAt) {

      prepare("start");
      return;
    }
    const current = view?.state.field(revisionField, false);
    if (view && current && current.target.documentId === script?.id && current.target.projectId === activeFileId) {
      const latest = current.revisions ?? record;
      view.dispatch(configureRevisions({ ...latest, tracking: enabled ?? !latest.tracking }));
    }
  }
  useEffect(() => {
    if (!ready || !panel) return;
    if (panel === "start" && !prompt) prepare("start");
    if (panel === "commit" && !prompt) prepare("commit");
    if (panel === "tracking") {
      if (!record.tracking && !record.firstActivatedAt) prepare("start");
      else { track(); close(); }
    }
    if (panel === "next" || panel === "previous") { navigate(panel === "next" ? 1 : -1, 0); close(); }
  }, [panel, ready]);

  if (!ready || (!panel && !viewerOpen)) return null;
  const display = view.state.field(displayField);
  const settings = (patch: Partial<typeof record>) => {
    const current = view.state.field(revisionField, false);
    if (busy || current?.target.documentId !== script.id || current?.target.projectId !== activeFileId) return;
    const next = { ...(current.revisions ?? record), ...patch };
    if (!isActonePath(file?.filePath)) {
      const snapshot = captureRevision(view);
      if (!snapshot) return;
      const token = ++version.current;
      setBusy(true);
      void persistScriptRevisions(activeFileId, script.id!, view.state.doc.toString(), live.revisions)
        .then(ok => {
          if (ok && token === version.current && snapshot.current()) view.dispatch(configureRevisions(next));
        })
        .catch(() => { if (token === version.current) setError("Couldn’t save revision settings."); })
        .finally(() => { if (token === version.current) setBusy(false); });
      return;
    }
    view.dispatch(configureRevisions(next));
  };
  const title = "Revisions · " + script.name;
  const stops = revisionStops(summary?.navigation ?? [], shown, single ? record.activeGeneration : 0);
  const position = revisionAtCursor(stops, view.state);
  const range = selection && !selection.empty ? { from: selection.from, to: selection.to } : undefined;
  const count = (only: boolean) => passes.map(g => {
    const selection = only && range;
    return summary?.navigation.filter(m => m.generation === g.id && (!selection ||
      (m.from === m.to ? m.from >= selection.from && m.from < selection.to : m.from < selection.to && m.to > selection.from))).length ?? 0;
  });
  const baselines = record.baselines ?? (record.baseline === undefined ? [] : [
    { id: "before-revisions", name: script.name + " (Before revisions)", text: record.baseline },
  ]);
  function confirm({ pass, destination, scope, copy, copyName }: ReviewSettings) {
    const selected = scope ? range : undefined;
    if (!prompt) return;
    const needsCopy = prompt.operation === "start" || prompt.operation === "commit";
    let action: RevisionAction;
    switch (prompt.operation) {
      case "start": action = { type: "tracking", enabled: true }; break;
      case "commit": action = { type: "commit" }; break;
      case "convert": action = { type: "convert", generation: pass, target: destination, selection: selected }; break;
      case "remove": action = { type: "remove", generation: pass, selection: selected }; break;
    }
    const passName = passes.find(g => g.id === record.activeGeneration)?.name ?? "Revisions";
    const docText = prompt.snapshot.state.doc.toString();
    const lastBaseline = baselines.at(-1)?.text;
    const stamp = new Date().toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    const nextBaselines = prompt.operation === "start" && lastBaseline !== docText
      ? [...baselines, { id: `baseline-${Date.now()}`, name: `${script?.name ?? "Script"} (${record.firstActivatedAt ? passName : "Original"} · ${stamp})`, text: docText }]
      : baselines;
    const snapshot = prompt.operation === "start" ? {
      ...prompt.snapshot, revisions: {
        ...prompt.snapshot.revisions,
        activeGeneration: pass,
        baselines: nextBaselines,
      },
    } : prompt.operation === "commit" ? {
      ...prompt.snapshot, revisions: {
        ...prompt.snapshot.revisions,
        tracking: false,
      },
    } : prompt.snapshot;
    void execute(snapshot, action, needsCopy && copy, copyName);
  }
  function projectDrafts(): Draft[] {
    const { file, script, view } = latest.current;
    if (!file || !view || !script) return [];
    const field = view.state.field(revisionField, false);
    // Saving rebuilds script objects, including unedited reference drafts.
    // Only advance their versions when the comparison inputs actually change.
    const drafts: Draft[] = [];
    for (const source of file.scripts ?? []) {
      if (!source.id || isProseScript(source) || isCanvasScript(source)) continue;
      const { id, name } = source;
      if (id === script.id) {
        drafts.push({ id, name, text: view.state.doc.toString(),
          version: field?.target.editVersion ?? -1, revisions: field?.revisions });
        continue;
      }
      const prior = references.current.get(id);
      const draft = { id, name, text: source.content, revisions: source.revisions, version: prior?.version ?? 0 };
      if (!prior || !matchesDraft(draft, prior)) {
        draft.version = ++revisionNumber.current;
        references.current.set(id, draft);
      }
      drafts.push(draft);
    }
    // A standalone screenplay can review suggested cuts before a reference is opened.
    if ((drafts.length === 1 || clickedId === "review-cuts") && (field?.revisions?.removals.length || receipt?.originalId === "review-cuts")) {
      const active = drafts.find(draft => draft.id === script.id);
      if (active) drafts.push({ ...active, id: "review-cuts", name: "Current text", revisions: undefined });
    }
    return drafts;
  }
  const savedDrafts = viewerOpen ? baselines.slice().reverse().map(b => ({
    id: b.id, name: b.name, text: b.text, version: 0,
  })) : [];
  const comparisonSources = viewerOpen ? [...projectDrafts(), ...savedDrafts] : [];
  const scriptCompare = viewerScriptMode || !savedDrafts.length;
  const defaultOriginal = clickedId ?? savedDrafts[0]?.id ??
    comparisonSources.find(source => source.id !== script.id)?.id ?? script.id!;
  async function applyViewer(command: ViewerAction) {
    if (!view || !script?.id || !activeFileId || locked.current || busy || !viewerOpen) return;
    const snapshot = captureRevision(view);
    if (!snapshot) return;
    const { pair } = command;
    const token = ++version.current;
    const check = () => {
      const drafts = [...projectDrafts(), ...savedDrafts];
      const available = (source: Draft) => source.path || matchesDraft(drafts.find(s => s.id === source.id), source);
      if (token !== version.current || !snapshot.current() || latest.current.view !== view ||
          pair.target.id !== script.id || pair.target.path || !available(pair.target) || !available(pair.original) || !available(pair.modified)) {
        throw new Error("A draft changed. Refresh the comparison and try again.");
      }
    };
    locked.current = "viewer";
    setBusy(true);
    setError("");
    try {
      check();
      await verifyExternal(pair);
      check();
      if ("goTo" in command) {
        const draft = pair[command.side];
        if (draft.path || !Number.isInteger(command.goTo) || command.goTo < 0 || command.goTo > draft.text.length) return;
        if (draft.id !== script.id) {
          const destination = latest.current.file?.scripts?.findIndex(s => s.id === draft.id) ?? -1;
          if (destination < 0) return;
          pendingJump.current = { id: draft.id, text: draft.text, offset: command.goTo };
          setActiveScript(destination);
        } else {
          view.dispatch({ selection: { anchor: command.goTo }, effects: EditorView.scrollIntoView(command.goTo, { y: "center" }) });
          view.focus();
        }
        setViewerOpen(false);
        return;
      }
      if (!isActonePath(file?.filePath)) {
        if (!await persistScriptRevisions(activeFileId, script.id, pair.target.text, snapshot.revisions)) return;
        check();
      }
      const accepted = receipt?.version === pair.modified.version && receipt.originalId === pair.original.id &&
        receipt.originalVersion === pair.original.version && receipt.formatting === pair.formatting ? receipt.accepted : [];
      if ("decision" in command) {
        if (pair.modified.id !== script.id || pair.modified.path || pair.original.id === script.id) return;
        if (command.decision !== "commit" && command.decision !== "reject") return;
        const chunks = pair.original.id === "review-cuts" ? sameText(pair.modified.text) :
          await compareScreenplays(pair.original.text, pair.modified.text, pair.formatting);
        await verifyExternal(pair);
        check();
        if (!reviewChanges(chunks, pair.modified, accepted).plan.changes.some(item => item.cut &&
            changeKey(item, chunks, pair.modified.text) === command.key)) return;
        const next = decideChanges(pair, chunks, accepted, command.decision, command.key, snapshot.revisions);
        if (next.acknowledgeCuts && pair.original.id !== "review-cuts") {
          const after = await compareScreenplays(pair.original.text, next.text, pair.formatting);
          await verifyExternal(pair);
          check();
          next.acknowledgeCuts(after);
        }
        const transaction = revisionTransaction(view.state, {
          target: snapshot.target, text: next.text, revisions: next.revisions, edits: next.edits,
          lineCounts: [], navigation: [], fragments: { ranges: [], removals: [], anchors: [] },
        });
        if (!transaction) throw new Error("Refresh the comparison and review this change again.");
        if (next.edits.length || JSON.stringify(snapshot.revisions) !== JSON.stringify(next.revisions)) {
          view.dispatch(transaction);
        }
        const version = view.state.field(revisionField)!.target.editVersion;
        setReceipt({ version, serial: token, originalVersion: pair.original.id === "review-cuts" ? version : pair.original.version,
          originalId: pair.original.id, formatting: pair.formatting,
          accepted: next.accepted, next: next.next });
        return;
      }
      if ("restore" in command) {
        const draft = pair[command.side];
        if (command.restore === "new") {
          const name = await addScript(draft.name + " (Restored)", "fountain", draft.text, draft.revisions);
          if (!name) throw new Error("Could not restore the selected draft.");
        } else {
          if (command.side !== "original" || pair.modified.id !== script.id ||
              !savedDrafts.some(b => matchesDraft(b, draft))) return;
          if (command.backup && !await duplicateScript(index, script.name + " (Before restore)", false)) {
            throw new Error("Could not create the backup. Replacement stopped.");
          }
          await verifyExternal(pair);
          check();
          const transaction = revisionTransaction(view.state, {
            target: snapshot.target, text: draft.text, revisions: { ...originalPass(), baselines },
            edits: [{ from: 0, to: view.state.doc.length, insert: draft.text }],
            lineCounts: [], navigation: [], fragments: { ranges: [], removals: [], anchors: [] },
          }, true);
          if (!transaction) throw new Error("Could not prepare the replacement.");
          view.dispatch(transaction);
        }
      } else {
        if (pair.original.id === "review-cuts" || pair.modified.id !== script.id || pair.modified.path || !passes.some(p => p.id === command.generate)) return;
        const chunks = await compareScreenplays(pair.original.text, pair.modified.text, pair.formatting);
        const { ranges, anchors } = reviewChanges(chunks, pair.modified, accepted).plan;
        check();
        if (!ranges.length && !anchors.length) return;
        const plan = await planRevisions({
          target: snapshot.target, text: pair.modified.text, revisions: snapshot.revisions,
          action: { type: "generate", generation: command.generate, ranges, anchors, replaceConflicts: command.replaceConflicts },
        }, snapshot.current);
        await verifyExternal(pair);
        check();
        if (!plan || plan.text !== pair.modified.text || plan.edits.length) throw new Error("Could not validate the revision plan.");
        const transaction = revisionTransaction(view.state, plan);
        if (!transaction) throw new Error("The target changed. Refresh the comparison and try again.");
        if (JSON.stringify(plan.revisions) !== JSON.stringify(snapshot.revisions)) view.dispatch(transaction);
      }
      setViewerOpen(false);
      view.focus();
    } catch (cause) {
      if (token === version.current) setError(String(cause));
    } finally {
      locked.current = false;
      if (token === version.current) setBusy(false);
    }
  }
  const windowData = {
      baselines: baselines.map(({ id, name }) => ({ id, name })), title, session: JSON.stringify([activeFileId, script.id]), passes, visible: shown, active: record.activeGeneration,
      tracking: record.tracking, display, single, busy, error, script: script.name,
      dates: record.dates ?? {}, counts: summary?.counts ?? [], total: summary?.total ?? 0, cuts: record.removals.length,
      position: position + 1, stops: stops.length, activated: !!record.firstActivatedAt, operation: prompt?.operation,
      hasSelection: !!range, selectedCounts: prompt && count(true), allCounts: prompt && count(false),

    };
  const handleWindowAction = (command: OptionsAction) => {
      const current = view.state.field(revisionField, false);
      if (!current || current.target.documentId !== script.id || current.target.projectId !== activeFileId) return;
      if (command === "pin" || command === "expand") { setPinned(command === "pin"); return; }
      if (command === "close") { close(); return; }
      if (command === "retry") { setError(""); setRetry(n => n + 1); return; }
      if (command === "cuts") {
        openViewer("review-cuts", true, view.state.selection.main.head);
        return;
      }
      if (command === "manage") { setViewerOpen(false); setPinned(false); setPanel("baselines"); return; }
      if (command === "compare") {
        openViewer(undefined, false, pinned ? view.state.selection.main.head : undefined);
        return;
      }
      if (typeof command === "object" && "pair" in command) {
        void applyViewer(command);
        return;
      }
      if (command === "back" && busy) return;
      if (command === "back") { setPrompt(undefined); setPanel("quick"); setError(""); return; }
      if (command === "track") { track(); return; }
      if (command === "next" || command === "previous") { navigate(command === "next" ? 1 : -1); return; }
      if ("baseline" in command) {
        if (busy || locked.current) return;
        setError("");
        const name = command.name.trim();
        if (command.baseline === "compare") {
          openViewer(command.id);
        } else if (command.baseline === "save" && name) {
          const text = view.state.doc.toString();
          if (baselines.at(-1)?.text === text) {
            setError("This draft already matches the latest baseline.");
            return;
          }
          settings({ baselines: [...baselines, { id: "baseline-" + crypto.randomUUID(), text, name }] });
        } else if (command.baseline === "rename" && name) {
          settings({ baselines: baselines.map(b => b.id === command.id ? { ...b, name } : b) });
        } else if (command.baseline === "delete") {
          settings({ baseline: undefined, baselines: baselines.filter(b => b.id !== command.id) });
        }
        return;
      }
      if ("operation" in command) { prepare(command.operation); return; }
      if ("confirm" in command) {
        if (prompt && prompt.operation === command.confirm) confirm(command);
        return;
      }
      if ("date" in command) {
        const dates = { ...record.dates };
        if (command.date) dates[command.id] = command.date; else delete dates[command.id];
        settings({ dates });
        return;
      }
      if ("pass" in command) settings({ activeGeneration: command.pass });
      else if ("all" in command) settings({ visibleGenerations: command.all ? ids : [] });
      else if ("generation" in command) {
        const visible = new Set(current.revisions?.visibleGenerations ?? ids);
        if (command.checked) visible.add(command.generation);
        else visible.delete(command.generation);
        settings({ visibleGenerations: [...visible].sort((a, b) => a - b) });
      }
      else if ("single" in command) setSingle(command.single);
      else if ("option" in command) changeDisplay(view, { ...view.state.field(displayField), [command.option]: command.checked });
    };
  const viewerAction = (command: OptionsAction) => {
    if (command === "manage" && !busy) { handleWindowAction("manage"); return; }
    if (command === "close" || command === "back") {
      if (locked.current === "viewer") { ++version.current; setBusy(false); }
      setViewerOpen(false);
      references.current.clear();
      setReceipt(undefined);
      setError("");
      if (command === "back" && !panel) setPanel("quick");
    } else if (typeof command === "object" && "pair" in command) {
      void applyViewer(command);
    } else if (command === "retry") handleWindowAction(command);
  };
  return <>
    {panel && (pinned && !prompt ? <PinnedRevisions editor={view.contentDOM} data={windowData} send={handleWindowAction} /> :
      <RevisionOptions data={{ ...windowData, manage: panel === "baselines" }} send={handleWindowAction} />)}
    {viewerOpen && <RevisionOptions data={{ ...windowData, title: "Diff Viewer", operation: undefined,
      session: JSON.stringify([activeFileId, script.id, viewerSession]),
      comparison: { sources: comparisonSources, originalId: defaultOriginal, modifiedId: script.id!, receipt, scriptCompare, cursor } }}
      send={viewerAction} />}
  </>;
}

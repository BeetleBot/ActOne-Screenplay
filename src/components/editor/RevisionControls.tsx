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
  const { activeFileId, files, duplicateScript, persistScriptRevisions } = useFile();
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
  const locked = useRef(false);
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

  const close = () => {
    ++version.current;
    setPrompt(undefined);
    setPanel(undefined);
    setPinned(false);
    setError("");
    setBusy(false);
  };
  useEffect(() => {
    ++version.current;
    setPrompt(undefined);
    setBusy(false);
    setSingle(false);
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
    close();
    setPanel(pending.panel);
  }, [pending, activeFileId, script?.id, ready]);

  useEffect(() => {
    if (!ready || catalog.length || (!panel && !record.tracking)) return;
    let disposed = false;
    void Promise.resolve().then(loadCatalog).then(items => {
      if (disposed) return;
      if (!items.some(pass => pass.id > 0)) throw new Error("No revision passes");
      view.dispatch({ effects: setCatalog.of(items) });
      refresh(n => n + 1);
    }).catch(() => { if (!disposed) setError("Couldn’t load the revision passes. Please try again."); });
    return () => { disposed = true; };
  }, [view, ready, catalog.length, panel, record.tracking, retry]);

  useEffect(() => {
    if (!panel || !view) return;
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
  }, [panel, prompt, view, busy]);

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
    locked.current = true;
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
    if (panel === "revise" || panel === "remove" || panel === "clear") {
      const selection = view!.state.selection.main;
      const save = isActonePath(file?.filePath) ? undefined : (project: string, id: string, text: string) =>
        persistScriptRevisions(project, id, text, live?.revisions);
      close();
      void reviseSelection({ current: view }, panel, { from: selection.from, to: selection.to }, save)
        .catch(() => { setError("Couldn’t update revisions. Select the words and try again."); setPanel("manage"); });
      return;
    }
    if (panel === "start" && !prompt) prepare("start");
    if (panel === "commit" && !prompt) prepare("commit");
    if (panel === "tracking") {
      if (!record.tracking && !record.firstActivatedAt) prepare("start");
      else { track(); close(); }
    }
    if (panel === "next" || panel === "previous") { navigate(panel === "next" ? 1 : -1, 0); close(); }
  }, [panel, ready]);

  if (!ready || !panel) return null;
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
  function confirm({ pass, destination, scope, copy, copyName }: ReviewSettings) {
    const selected = scope ? range : undefined;
    const needsCopy = prompt?.operation === "start" || prompt?.operation === "commit";
    if (!prompt) return;
    let action: RevisionAction;
    switch (prompt.operation) {
      case "start": action = { type: "tracking", enabled: true }; break;
      case "commit": action = { type: "commit" }; break;
      case "convert": action = { type: "convert", generation: pass, target: destination, selection: selected }; break;
      case "remove": action = { type: "remove", generation: pass, selection: selected }; break;
    }
    const snapshot = prompt.operation === "start" ? {
      ...prompt.snapshot, revisions: { ...prompt.snapshot.revisions, activeGeneration: pass },
    } : prompt.snapshot;
    void execute(snapshot, action, needsCopy && copy, copyName);
  }
  const comparison = (panel === "compare" ? file?.scripts : undefined)?.filter(s => s.id !== script.id && !isProseScript(s) && !isCanvasScript(s)) ?? [];
  const Window = pinned && !prompt ? PinnedRevisions : RevisionOptions;
  return <Window editor={view.contentDOM} data={{
      title, session: JSON.stringify([activeFileId, script.id]), passes, visible: shown, active: record.activeGeneration,
      tracking: record.tracking, display, single, busy, error, script: script.name,
      dates: record.dates ?? {}, counts: summary?.counts ?? [], total: summary?.total ?? 0, cuts: record.removals.length,
      position: position + 1, stops: stops.length, activated: !!record.firstActivatedAt, operation: prompt?.operation,
      hasSelection: !!range, selectedCounts: prompt && count(true), allCounts: prompt && count(false),
      comparison: panel === "compare" ? {
        scripts: comparison.map(s => ({ id: s.id!, name: s.name, text: s.content })), text: view.state.doc.toString(),
      } : undefined,
    }} send={(command: OptionsAction) => {
      const current = view.state.field(revisionField, false);
      if (!current || current.target.documentId !== script.id || current.target.projectId !== activeFileId) return;
      if (command === "pin" || command === "expand") { setPinned(command === "pin"); return; }
      if (command === "close") { close(); return; }
      if (command === "retry") { setError(""); setRetry(n => n + 1); return; }
      if (command === "compare") { setPanel("compare"); return; }
      if (command === "back") { setPrompt(undefined); setPanel("quick"); setError(""); return; }
      if (command === "track") { track(); return; }
      if (command === "next" || command === "previous") { navigate(command === "next" ? 1 : -1); return; }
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
      else changeDisplay(view, { ...view.state.field(displayField), [command.option]: command.checked });
    }} />;
}

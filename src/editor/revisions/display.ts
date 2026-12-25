import { EditorSelection, StateEffect, StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, layer, type LayerMarker } from "@codemirror/view";
import type { ScriptRevisions, RevisionMark } from "../../utils/bundleMetadata";
import { revisionGenerations, type RevisionGeneration } from "../../utils/revisionCore";
import { revisionField } from "./state";
import { foldedRanges } from "@codemirror/language";

export interface Display {
  marks: boolean;
  underline: boolean;
  color: boolean;
  symbols: boolean;
}
const defaults: Display = { marks: true, underline: true, color: false, symbols: true };
const key = "actone.revisionDisplay";
export const setDisplay = StateEffect.define<Display>();
export const setCatalog = StateEffect.define<RevisionGeneration[]>();
export const displayField = StateField.define<Display>({
  create() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "{}");
      const prefs = { ...defaults };
      for (const option of Object.keys(defaults) as (keyof Display)[]) {
        if (typeof saved?.[option] === "boolean") prefs[option] = saved[option];
      }
      return prefs;
    } catch { return defaults; }
  },
  update(value, tr) { return tr.effects.find(e => e.is(setDisplay))?.value ?? value; },
});
export function changeDisplay(view: EditorView, display: Display) {
  view.dispatch({ effects: setDisplay.of(display) });
  try { localStorage.setItem(key, JSON.stringify(display)); } catch { /* Session preferences still apply. */ }
}

export const catalogField = StateField.define<RevisionGeneration[]>({
  create: () => [],
  update(value, tr) { return tr.effects.find(e => e.is(setCatalog))?.value ?? value; },
});

let catalog: Promise<RevisionGeneration[]> | undefined;
export function loadCatalog() {
  return catalog ??= revisionGenerations().catch(error => {
    catalog = undefined;
    throw error;
  });
}

const palette = ["", "#1976d2", "#d64b99", "#c29c00", "#388e3c", "#c17a00", "#c59563", "#d54b62", "#c42032"];
export const ink = (id: number) => "color-mix(in srgb, " + palette[id] + " 55%, var(--editor-text, currentColor))";
const strike = Decoration.mark({ class: "cm-revision-removal" });

function firstVisible<T extends RevisionMark>(list: T[], from: number, end: (item: T) => number) {
  let low = 0, high = list.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (end(list[mid]) < from) low = mid + 1;
    else high = mid;
  }
  return low;
}

function visible(state: EditorState) {
  const record = state.field(revisionField, false)?.revisions;
  return record && state.field(displayField).marks ? record : undefined;
}

// CodeMirror can include short collapsed scenes inside a visible range.
// Exclude their text before creating decorations or measuring margin rows.
function* displayedRanges(view: EditorView) {
  const folds = foldedRanges(view.state);
  for (const { from, to } of view.visibleRanges) {
    let start = from;
    for (const fold = folds.iter(from); fold.value && fold.from < to; fold.next()) {
      if (fold.from > start) yield { from: start, to: fold.from };
      start = Math.max(start, fold.to);
    }
    if (start <= to) yield { from: start, to };
  }
}

function visit(view: EditorView, record: ScriptRevisions, emit: (from: number, to: number, id: number, removal: boolean) => void) {
  for (const { from, to } of displayedRanges(view)) {
    for (const list of [record.ranges, record.removals]) {
      for (let i = firstVisible(list, from, m => m.to - 1); i < list.length; i++) {
        const mark = list[i];
        if (mark.from >= to) break;
        if (record.visibleGenerations && !record.visibleGenerations.includes(mark.generation)) continue;
        const start = Math.max(from, mark.from), end = Math.min(to, mark.to);
        if (end > start) emit(start, end, mark.generation, list === record.removals);
      }
    }
  }
}

function decorations(view: EditorView) {
  const record = visible(view.state);
  if (!record) return Decoration.none;
  const options = view.state.field(displayField);
  const spans: Range<Decoration>[] = [];
  visit(view, record, (from, to, id, removal) => {
    if (removal) spans.push(strike.range(from, to));
    else if (options.color || options.underline) {
      const style = (options.color ? "color:" + ink(id) + ";" : "") +
        (options.underline ? "text-decoration:underline " + ink(id) + ";text-underline-offset:0.18em" : "");
      spans.push(Decoration.mark({ class: "cm-revision-" + id, attributes: { style } }).range(from, to));
    }
  });
  return Decoration.set(spans, true);
}

class SymbolMarker implements LayerMarker {
  constructor(readonly left: number, readonly top: number, readonly height: number, readonly generation: RevisionGeneration) {}
  eq(other: SymbolMarker) {
    return this.left === other.left && this.top === other.top && this.height === other.height && this.generation === other.generation;
  }
  draw() {
    const el = document.createElement("span");
    el.className = "cm-revision-symbol";
    el.textContent = this.generation.symbol;
    el.title = this.generation.name + " revision";
    Object.assign(el.style, { position: "absolute", left: this.left + "px", top: this.top + "px",
      lineHeight: this.height + "px", color: ink(this.generation.id), whiteSpace: "nowrap" });
    return el;
  }
}

export function visibleSymbols(view: EditorView) {
  const { state } = view;
  const record = visible(state), generations = state.field(catalogField);
  if (!record || !state.field(displayField).symbols || !generations.length) return [];
  const rows = new Map<number, SymbolMarker>();
  const origin = view.scrollDOM.getBoundingClientRect();
  const right = view.contentDOM.getBoundingClientRect().right;
  const left = (right - origin.left + view.scrollDOM.scrollLeft) / view.scaleX + 4;
  const add = (from: number, to: number, id: number) => {
    const generation = generations.find(g => g.id === id);
    if (!generation?.symbol) return;
    let pos = from;
    do {
      const rect = view.coordsAtPos(pos, 1);
      if (rect) {
        const top = (rect.top - origin.top + view.scrollDOM.scrollTop) / view.scaleY;
        if ((rows.get(top)?.generation.id ?? 0) < id) {
          rows.set(top, new SymbolMarker(left, top, (rect.bottom - rect.top) / view.scaleY, generation));
        }
      }
      if (pos >= to) break;
      const end = view.moveToLineBoundary(EditorSelection.cursor(pos, 1), true, true).head;
      if (end >= to || end < pos) break;
      pos = end + Number(end === state.doc.lineAt(end).to || end === pos);
    } while (pos < to);
  };
  visit(view, record, add);
  for (const { from, to } of state.doc.length ? displayedRanges(view) : [{ from: 0, to: 0 }]) {
    for (let i = firstVisible(record.anchors, from, a => a.from); i < record.anchors.length; i++) {
      const anchor = record.anchors[i];
      if (anchor.from > to) break;
      if (!record.visibleGenerations || record.visibleGenerations.includes(anchor.generation)) add(anchor.from, anchor.from, anchor.generation);
    }
  }
  return [...rows.values()];
}

function changed(a: EditorState, b: EditorState) {
  return foldedRanges(a) !== foldedRanges(b) || a.field(revisionField, false) !== b.field(revisionField, false) ||
    a.field(displayField) !== b.field(displayField) || a.field(catalogField) !== b.field(catalogField);
}

export const revisionDisplay = [
  displayField, catalogField,
  // The catalog and display preferences are independent CodeMirror fields.
  // Neither changes the screenplay, so document listeners alone miss them.
  EditorView.updateListener.of(update => {
    if (update.startState.field(displayField) !== update.state.field(displayField) ||
        update.startState.field(catalogField) !== update.state.field(catalogField)) {
      window.dispatchEvent(new Event("actone-revision-update"));
    }
  }),
  // CodeMirror hides overlay layers from assistive technology. Describe the
  // pass at the cursor without adding spoken punctuation to screenplay text.
  EditorView.contentAttributes.compute(["selection", revisionField, displayField, catalogField], state => {
    const record = visible(state);
    const attributes: Record<string, string> = {};
    if (!record) return attributes;
    const pos = state.selection.main.head;
    const generations = state.field(catalogField);
    for (const list of [record.removals, record.ranges, record.anchors]) {
      const index = firstVisible<RevisionMark>(list, pos, m => "to" in m ? Number(m.to) - 1 : m.from);
      const mark = list[index];
      if (!mark || mark.from > pos || (record.visibleGenerations && !record.visibleGenerations.includes(mark.generation))) continue;
      const pass = generations.find(g => g.id === mark.generation);
      const kind = list === record.removals ? "suggested removal" : list === record.anchors ? "deletion" : "revision";
      attributes["aria-description"] = (pass?.name ?? "Pass " + mark.generation) + " " + kind;
      break;
    }
    return attributes;
  }),
  ViewPlugin.define(view => {
    let disposed = false;
    const ensureCatalog = () => {
      if (!view.state.field(revisionField, false)?.revisions || view.state.field(catalogField).length ||
          typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
      void loadCatalog().then(items => {
        if (!disposed) view.dispatch({ effects: setCatalog.of(items) });
      }).catch(() => { /* The menu can retry loading the catalog. */ });
    };
    ensureCatalog();
    return {
      update(update) {
        if (!update.startState.field(revisionField, false)?.revisions && update.state.field(revisionField, false)?.revisions) ensureCatalog();
      },
      destroy() { disposed = true; },
    };
  }),
  EditorView.baseTheme({
    ".cm-revision-removal": { color: "color-mix(in srgb, #df2525 60%, var(--editor-text, currentColor))", textDecoration: "line-through" },
    ".cm-revision-symbol": { pointerEvents: "none", fontWeight: "bold", fontSize: "0.9em" },
  }),
  ViewPlugin.define(view => ({
    decorations: decorations(view),
    update(update) {
      if (update.viewportChanged || update.docChanged || changed(update.startState, update.state)) {
        this.decorations = decorations(update.view);
      }
    },
  }), { decorations: plugin => plugin.decorations }),
  layer({
    above: true, class: "cm-revision-margin", markers: visibleSymbols,
    update: update => update.viewportChanged || update.geometryChanged || update.docChanged || changed(update.startState, update.state),
  }),
];

import { EditorView, WidgetType, GutterMarker, gutter, hoverTooltip } from "@codemirror/view";
import { RangeSet, StateField, StateEffect, type EditorState } from "@codemirror/state";
import { useEffect } from "react";
import { currentUI, updateUI, firePlugin, usePluginSlice } from "./uiState";
export class Badge extends WidgetType {
  constructor(
    readonly text: string,
    readonly message: string,
  ) {
    super();
  }
  eq(other: Badge) {
    return other.text === this.text && other.message === this.message;
  }
  toDOM() {
    const span = document.createElement("span");
    span.textContent = this.text;
    span.title = this.message;
    span.className = "plugin-badge";
    return span;
  }
}
class Indicator extends GutterMarker {
  constructor(readonly label: string) {
    super();
  }
  toDOM() {
    const span = document.createElement("span");
    span.textContent = "◆";
    span.title = this.label;
    span.setAttribute("aria-label", this.label);
    return span;
  }
}
export const setIndicators = StateEffect.define<RangeSet<GutterMarker>>();
const indicators = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(value, tr) {
    if (tr.docChanged) return RangeSet.empty;
    for (const e of tr.effects) if (e.is(setIndicators)) return e.value;
    return value;
  },
});
export function indicatorRanges(
  items: { revision: number; rangesJson: string }[],
  revision: number,
  state: EditorState,
) {
  const lines = new Map<number, string>();
  for (const item of items.slice(0, 16)) {
    if (item.revision !== revision) continue;
    try {
      const ranges = JSON.parse(item.rangesJson);
      if (Array.isArray(ranges))
        for (const r of ranges.slice(0, 200)) {
          if (r?.kind === "gutter" && Number.isSafeInteger(r.from) && r.from >= 0 && r.from <= state.doc.length)
            lines.set(state.doc.lineAt(r.from).from, String(r.message || "Plugin marker").slice(0, 200));
        }
    } catch {
      continue;
    }
  }
  return RangeSet.of(
    [...lines].map(([pos, label]) => new Indicator(label).range(pos)),
    true,
  );
}
function transient(t: { op: string; options: { anchor?: string } }) {
  return t.op === "suggestions" || (t.op === "toolbar" && t.options.anchor === "selection");
}
export const editorTools = [
  indicators,
  gutter({ class: "plugin-gutter", markers: (v) => v.state.field(indicators) }),
  hoverTooltip((view, pos) => {
    const el = view.domAtPos(pos).node.parentElement?.closest<HTMLElement>(".plugin-hint");
    if (!el?.title) return null;
    return {
      pos,
      create: () => {
        const dom = document.createElement("div");
        dom.textContent = el.title;
        dom.style.padding = "6px";
        return { dom };
      },
    };
  }),
  EditorView.baseTheme({
    ".plugin-badge": {
      fontFamily: "var(--font-ui)",
      fontSize: "11px",
      marginInline: "5px",
      background: "var(--bg-sidebar)",
      color: "var(--text-main)",
      padding: "1px 5px",
    },
    ".plugin-gutter": { color: "var(--accent-color)" },
    ".plugin-line": { background: "color-mix(in srgb,var(--accent-color) 10%, transparent)" },
  }),
  EditorView.updateListener.of((u) => {
    if ((u.docChanged || u.selectionSet) && currentUI().tools.some(transient))
      queueMicrotask(() => updateUI({ tools: currentUI().tools.filter((t) => !transient(t)) }));
  }),
];
export function useSuggestions(viewRef: React.RefObject<EditorView | null>) {
  const tools = usePluginSlice("tools");
  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.readOnly) return;
    const suggestions = tools
      .filter((t) => transient(t) && (t.op === "suggestions" || !view.state.selection.main.empty))
      .flatMap((t) => (t.options.items || []).map((i) => ({ ...i, owner: t.owner })));
    if (!suggestions.length) return;
    const floating =
      tools.some((t) => t.op === "toolbar" && t.options.anchor === "selection") && !view.state.selection.main.empty;
    const pos = view.coordsAtPos(floating ? view.state.selection.main.from : view.state.selection.main.head);
    if (!pos) return;
    const menu = document.createElement("div");
    menu.setAttribute("role", "toolbar");
    menu.setAttribute("aria-label", floating ? "Selection actions" : "Plugin suggestions");
    Object.assign(menu.style, {
      position: "fixed",
      display: floating ? "flex" : "block",
      flexWrap: "wrap",
      left: Math.max(0, Math.min(innerWidth - 230, pos.left)) + "px",
      top: Math.max(0, Math.min(innerHeight - 130, floating && pos.top > 50 ? pos.top - 42 : pos.bottom)) + "px",
      background: "var(--bg-app)",
      border: "1px solid var(--border-color)",
      boxShadow: "var(--shadow-sm)",
      zIndex: 1100,
      maxHeight: "120px",
      overflow: "auto",
      width: "220px",
    });
    const close = () => updateUI({ tools: currentUI().tools.filter((t) => !transient(t)) });
    for (const i of suggestions.slice(0, 10)) {
      const b = document.createElement("button");
      b.textContent = i.label;
      Object.assign(b.style, {
        display: "block",
        color: "var(--text-main)",
        background: "var(--bg-sidebar)",
        width: floating ? "auto" : "100%",
        padding: "5px",
        border: 0,
      });
      b.onclick = () => {
        close();
        firePlugin(i.owner, i.command);
      };
      menu.append(b);
    }
    const escape = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (!menu.contains(document.activeElement) && !view.hasFocus)
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        view.focus();
        return;
      }
      const buttons = Array.from(menu.querySelectorAll("button"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (index < 0 && !view.hasFocus) return;
        e.preventDefault();
        e.stopPropagation();
        buttons[index < 0 ? 0 : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }
    };
    document.body.append(menu);
    window.addEventListener("keydown", escape, true);
    view.scrollDOM.addEventListener("scroll", close);
    return () => {
      menu.remove();
      window.removeEventListener("keydown", escape, true);
      view.scrollDOM.removeEventListener("scroll", close);
    };
  }, [tools, viewRef]);
}

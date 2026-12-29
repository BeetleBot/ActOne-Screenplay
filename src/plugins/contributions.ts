import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import { Badge } from "./editorTools";
import type { Options } from "./fields";
import type { Plugin } from "./registry";

export interface Payload {
  revision: number;
  rangesJson: string;
}
export function marks(items: Payload[], revision: number, length: number) {
  return Decoration.set(
    items.slice(0, 16).flatMap((item) => {
      if (item.revision !== revision || item.rangesJson.length > 32768) return [];
      let ranges;
      try {
        ranges = JSON.parse(item.rangesJson);
      } catch {
        return [];
      }
      if (!Array.isArray(ranges)) return [];
      return ranges.slice(0, 200).flatMap((range) => {
        const { from, to, message } = range ?? {};
        if (Number.isSafeInteger(from) && from >= 0 && from <= length) {
          if (range.kind === "gutter") return [];
          if (range.kind === "badge" && typeof range.text === "string")
            return [
              Decoration.widget({
                widget: new Badge(range.text.slice(0, 80), String(message || "").slice(0, 300)),
                side: 1,
              }).range(from),
            ];
        }
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to > length || from >= to)
          return [];
        const title = typeof message === "string" ? message.slice(0, 300) : "";
        return [
          Decoration.mark({
            attributes: {
              title,
              ...(range.kind === "hover" ? { class: "plugin-hint" } : {}),
              style:
                range.kind === "highlight"
                  ? "background:color-mix(in srgb,var(--accent-color) 20%,transparent)"
                  : title
                    ? "text-decoration: underline wavy currentColor"
                    : "text-decoration: underline currentColor",
            },
          }).range(from, to),
        ];
      });
    }),
    true,
  );
}
export const setMarks = StateEffect.define<DecorationSet>();
export const pluginMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    if (tr.docChanged) return Decoration.none;
    for (const effect of tr.effects) if (effect.is(setMarks)) return effect.value;
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function scriptActions(plugins: Plugin[], dynamic: Record<string, Options> = {}) {
  const used = new Set<string>();
  const conflicts = new Set<string>();
  const actions = plugins.flatMap((p) =>
    p.enabled && ["Enabled", "Running"].includes(p.status) && p.manifest?.scope === "script"
      ? p.manifest.commands
          .filter((c) => !c.hidden && dynamic[p.id + ":" + c.id]?.enabled !== false)
          .map((original) => {
            const key = p.id + ":" + original.id;
            const state = dynamic[key];
            const c = {
              ...original,
              title: state?.title || original.title,
              shortcut: localStorage.getItem("plugin.shortcut." + key) ?? state?.shortcut ?? original.shortcut,
            };
            if (c.shortcut) {
              if (used.has(c.shortcut)) conflicts.add(c.shortcut);
              used.add(c.shortcut);
            }
            return {
              label: c.title,
              when: c.when,
              shortcut: c.shortcut,
              action: () => window.dispatchEvent(new CustomEvent("plugin-command", { detail: p.id + ":" + c.id })),
            };
          })
      : [],
  );
  return actions.map((a) => ({ ...a, shortcut: a.shortcut && conflicts.has(a.shortcut) ? undefined : a.shortcut }));
}

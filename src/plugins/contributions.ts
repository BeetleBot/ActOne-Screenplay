import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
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
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to > length || from >= to)
          return [];
        const title = typeof message === "string" ? message.slice(0, 300) : "";
        return [
          Decoration.mark({
            attributes: {
              title,
              style: title ? "text-decoration: underline wavy currentColor" : "text-decoration: underline currentColor",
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

export function scriptActions(plugins: Plugin[]) {
  const used = new Set<string>();
  const conflicts = new Set<string>();
  const actions = plugins.flatMap((p) =>
    p.enabled && ["Enabled", "Running"].includes(p.status) && p.manifest?.scope === "script"
      ? p.manifest.commands.map((c) => {
          if (c.shortcut) {
            if (used.has(c.shortcut)) conflicts.add(c.shortcut);
            used.add(c.shortcut);
          }
          return {
            label: c.title,
            shortcut: c.shortcut,
            action: () => window.dispatchEvent(new CustomEvent("plugin-command", { detail: p.id + ":" + c.id })),
          };
        })
      : [],
  );
  return actions.map((a) => ({ ...a, shortcut: a.shortcut && conflicts.has(a.shortcut) ? undefined : a.shortcut }));
}

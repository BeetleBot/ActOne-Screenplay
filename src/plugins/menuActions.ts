import type { Plugin } from "./registry";
import { firePlugin, usePluginSlice } from "./uiState";
import type { Options } from "./fields";

export type MenuSource = "projectFile" | "scriptTab" | "outlineItem" | "statusItem";
export function contextActions(
  plugins: Plugin[],
  states: Record<string, Options>,
  source: MenuSource,
  owner?: string,
  lineNumber?: number,
) {
  return plugins.flatMap((p) => {
    if (!p.enabled || !["Enabled", "Running"].includes(p.status) || !p.manifest || (owner && owner !== p.id)) return [];
    if (source === "projectFile" && p.manifest.scope !== "project") return [];
    if (["outlineItem", "scriptTab"].includes(source) && p.manifest.scope !== "script") return [];
    return p.manifest.commands.flatMap((c) => {
      const state = states[p.id + ":" + c.id];
      if (c.hidden || c.when !== source || state?.enabled === false) return [];
      return [
        {
          label: p.manifest!.name + " · " + (state?.title || c.title),
          action: () =>
            firePlugin(p.id, c.id, { id: source, fields: {}, ...(lineNumber == null ? {} : { lineNumber }) }),
        },
      ];
    });
  });
}
export function useContextActions(source: MenuSource, active: boolean, owner?: string, lineNumber?: number) {
  const plugins = usePluginSlice("plugins"),
    commands = usePluginSlice("commands");
  return active ? contextActions(plugins, commands, source, owner, lineNumber) : [];
}

import { useSyncExternalStore } from "react";
import type { RequestUI, Options } from "./fields";
import { desktop } from "./registry";
import { invoke } from "@tauri-apps/api/core";
export interface Surface extends RequestUI {
  assets: Record<string, string>;
  key: string;
  fields: Record<string, string>;
  location: "window" | "right" | "popover";
  inactive?: boolean;
  scrollTop?: number;
}
export interface UiState {
  plugins: import("./registry").Plugin[];
  tasks: RequestUI[];
  cancelled: string[];
  panels: Surface[];
  tools: RequestUI[];
  commands: Record<string, Options>;
}
const listeners = new Set<() => void>();
let state: UiState = { plugins: [], tasks: [], cancelled: [], panels: [], tools: [], commands: {} };
export const currentUI = () => state;
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export function usePluginSlice<K extends keyof UiState>(key: K) {
  return useSyncExternalStore(subscribe, () => state[key]);
}
export function usePluginUI() {
  return useSyncExternalStore(subscribe, currentUI);
}
export function updateUI(change: Partial<UiState>) {
  state = { ...state, ...change };
  listeners.forEach((cb) => cb());
}
export function keyOf(r: RequestUI) {
  return r.owner + ":" + (r.options.id || "default");
}
export function firePlugin(owner: string, id: string, input?: unknown, complete?: (error?: string) => void) {
  if (!/^[a-z][a-z0-9.-]*$/.test(id)) return complete?.("Invalid command ID.");
  let received = false;
  window.dispatchEvent(
    new CustomEvent("plugin-command", {
      detail:
        input === undefined
          ? owner + ":" + id
          : {
              key: owner + ":" + id,
              input,
              ...(complete
                ? {
                    accept: () => {
                      received = true;
                      return complete;
                    },
                  }
                : {}),
            },
    }),
  );
  if (!received) complete?.("ActOne could not receive the command. Reopen the tool.");
}
export function eventUI(event: string) {
  if (desktop()) void invoke("plugin_dispatch_event", { event }).catch(() => {});
}
export function clearUI(owner: string) {
  const keep = (r: RequestUI) => r.owner !== owner;
  updateUI({
    tasks: state.tasks.filter(keep),
    panels: state.panels.filter(keep),
    tools: state.tools.filter(keep),
    commands: Object.fromEntries(Object.entries(state.commands).filter(([k]) => !k.startsWith(owner + ":"))),
    cancelled: state.cancelled.filter((k) => !k.startsWith(owner + ":")),
  });
}
export function task(r: RequestUI) {
  const key = keyOf(r),
    action = r.options.action;
  if (action === "check") return state.cancelled.includes(key);
  if (action === "start") updateUI({ cancelled: state.cancelled.filter((k) => k !== key) });
  const tasks = state.tasks.filter((t) => keyOf(t) !== key);
  if (action === "cancel") updateUI({ cancelled: [...state.cancelled.slice(-63), key] });
  if (["start", "update"].includes(action || "") && !state.cancelled.includes(key) && tasks.length < 32) tasks.push(r);
  updateUI({ tasks });
  return !state.cancelled.includes(key);
}
export function themeTokens() {
  const s = getComputedStyle(document.body || document.documentElement);
  return Object.fromEntries(
    [
      "bg-app",
      "bg-sidebar",
      "bg-editor",
      "text-main",
      "text-muted",
      "accent-color",
      "border-color",
      "font-ui",
      "font-editor",
      "radius",
      "shadow-sm",
      "titlebar-bg",
    ].map((k) => ["--" + k, s.getPropertyValue("--" + k).trim()]),
  );
}

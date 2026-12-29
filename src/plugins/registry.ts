import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface Manifest {
  name: string;
  description: string;
  version: string;
  permissions: string[];
  commands: { id: string; title: string }[];
}
export interface Plugin {
  id: string;
  manifest: Manifest | null;
  source: string;
  status: string;
  enabled: boolean;
  error: string | null;
}
export const desktop = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function usePluginList() {
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    if (!desktop()) return;
    const serial = ++sequence.current;
    try {
      const list = await invoke<Plugin[]>("plugin_list");
      if (serial === sequence.current) setPlugins(list);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    if (!desktop()) return;
    let disposed = false;
    const ready = listen("plugins-changed", () => void refresh());
    void ready
      .then(() => {
        if (!disposed) void refresh();
      })
      .catch((e) => setError(String(e)));
    return () => {
      disposed = true;
      void ready.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [refresh]);
  return { plugins, error, setError, refresh };
}

export interface PluginStatusBarItem {
  pluginId: string;
  id: string;
  text: string;
  tooltip: string;
  command: string;
}

export function usePluginStatusBar() {
  const [items, setItems] = useState<PluginStatusBarItem[]>([]);

  const refresh = useCallback(async () => {
    if (!desktop()) return;
    try {
      const ui = await invoke<{ statusBar?: PluginStatusBarItem[] }>("plugin_ui_state");
      setItems(ui.statusBar ?? []);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    if (!desktop()) return;
    let disposed = false;
    const unlistenUi = listen("plugin-ui-changed", () => void refresh());
    const unlistenPlugins = listen("plugins-changed", () => void refresh());
    void refresh();
    return () => {
      disposed = true;
      void unlistenUi.then((fn) => fn()).catch(() => {});
      void unlistenPlugins.then((fn) => fn()).catch(() => {});
      void disposed;
    };
  }, [refresh]);

  return items;
}

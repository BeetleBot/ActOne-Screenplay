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

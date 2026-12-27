import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useNativeAppBehavior } from "./useNativeAppBehavior";
import { logger } from "../utils/logger";

type EditorAction = "new" | "open" | "template" | "import";

export function useWelcomeHandoff(standalone: boolean) {
  const [dragging, setDragging] = useState(false);
  const pending = useRef(false);
  const launchEditor = useCallback(async (action: EditorAction, path?: string) => {
    if (pending.current) return;
    pending.current = true;
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function finish() {
      clearTimeout(timer);
      stop?.();
      pending.current = false;
    }
    try {
      if (path) localStorage.setItem("pending-open-path", path);
      localStorage.setItem("pending-action", action);
      stop = await listen("editor:ready", () => {
        finish();
        void getCurrentWindow().close().catch(error => logger.error("welcome", "Close failed", error));
      });
      const editor = new WebviewWindow("main", {
        url: `/?action=${action}`,
        title: "ActOne",
        width: 1000,
        height: 700,
        decorations: false,
        visible: false,
      });
      timer = setTimeout(finish, 10000);
      await editor.once("tauri://error", event => {
        finish();
        logger.error("welcome", "Editor creation failed", event.payload);
      });
    } catch (error) {
      finish();
      logger.error("welcome", "Editor launch failed", error);
    }
  }, []);

  useNativeAppBehavior(standalone ? paths => void launchEditor("open", paths[0]) : undefined,
    standalone ? setDragging : undefined);

  useEffect(() => {
    if (!standalone || !("__TAURI_INTERNALS__" in window)) return;
    const open = (paths: string[]) => {
      if (paths?.length) void launchEditor("open", paths[0]);
    };
    // The native CLI queue is consumed once per process.
    void invoke<string[]>("get_cli_args").then(open).catch(error => logger.error("welcome", "CLI open failed", error));
    const listener = listen<string[]>("file-opened", event => open(event.payload));
    void listener.catch(error => logger.error("welcome", "File listener failed", error));
    return () => { void listener.then(stop => stop()).catch(() => {}); };
  }, [standalone, launchEditor]);

  return { dragging, launchEditor };
}

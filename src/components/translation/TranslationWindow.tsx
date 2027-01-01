import { useEffect, useRef, useState } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Alert } from "@mui/material";
import { TranslationSurface } from "./TranslationSurface";
import type { TranslationData, WindowAction } from "./document";

const label = "document-translation";
const updates = "translation-view";
const command = "translation-action";
const ready = "translation-ready";
const desktop = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
interface Envelope {
  session: string;
  action: WindowAction;
}

export function TranslationWindow() {
  const [data, setData] = useState<TranslationData>();
  const owner = new URLSearchParams(window.location.search).get("owner") || "main";
  useEffect(() => {
    if (!desktop()) return;
    const child = getCurrentWebviewWindow();
    let active = true;
    const listener = child.listen<TranslationData>(updates, (e) => {
      if (active) setData(e.payload);
    });
    void listener.then(() => {
      if (active) void emitTo(owner, ready);
    });
    return () => {
      active = false;
      void listener.then((off) => off());
    };
  }, [owner]);
  if (!data) return null;
  return (
    <TranslationSurface
      key={data.session}
      data={data}
      send={(action) => {
        if (desktop()) void emitTo(owner, command, { session: data.session, action });
      }}
    />
  );
}

export function TranslationBridge({ data, send }: { data: TranslationData; send: (action: WindowAction) => void }) {
  const latest = useRef({ data, send });
  latest.current = { data, send };
  const [failure, setFailure] = useState(false);
  const child = useRef<WebviewWindow | null>(null);
  const serialized = JSON.stringify(data);
  useEffect(() => {
    if (!desktop()) return;
    let disposed = false;
    const cleanup: (() => void)[] = [];
    const launch = async () => {
      const owner = getCurrentWebviewWindow();
      const subscribe = async <T,>(topic: string, handle: (payload: T) => void) => {
        const off = await owner.listen<T>(topic, (event) => {
          if (!disposed) handle(event.payload);
        });
        if (disposed) off();
        else cleanup.push(off);
      };
      await subscribe<Envelope>(command, (msg) => {
        if (msg.session === latest.current.data.session) latest.current.send(msg.action);
      });
      await subscribe(ready, () => void emitTo(label, updates, latest.current.data));
      if (disposed) return;
      const existing = await WebviewWindow.getByLabel(label);
      if (disposed) return;
      const win =
        existing ??
        new WebviewWindow(label, {
          url: "/?modal=" + label + "&owner=" + encodeURIComponent(owner.label),
          parent: owner,
          title: "Document Translation",
          width: 560,
          height: 680,
          center: true,
          focus: true,
          resizable: false,
          maximizable: false,
          decorations: false,
        });
      child.current = win;
      await win.once("tauri://destroyed", () => {
        if (!disposed) {
          child.current = null;
          latest.current.send("close");
        }
      });
      if (disposed) return;
      if (existing) {
        await emitTo(label, updates, latest.current.data);
        await win.unminimize();
        await win.setFocus();
      } else
        await win.once("tauri://error", () => {
          if (!disposed) setFailure(true);
        });
    };
    void launch().catch(() => {
      if (!disposed) setFailure(true);
    });
    return () => {
      disposed = true;
      cleanup.forEach((off) => off());
      const win = child.current;
      child.current = null;
      if (win) void win.destroy().catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (child.current) void emitTo(label, updates, latest.current.data).catch(() => {});
  }, [serialized]);
  if (!desktop()) return <TranslationSurface data={data} send={send} embedded />;
  if (failure)
    return (
      <Alert severity="error" onClose={() => send("close")}>
        Could not open the translation window. Close this notice and try again.
      </Alert>
    );
  return null;
}

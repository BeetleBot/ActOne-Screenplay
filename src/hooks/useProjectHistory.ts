import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  blankSession,
  commitHistory,
  openHistory,
  projectKey,
  type ChatFile,
  type ProjectHistory,
} from "../lib/uraiProject";
import type { ChatSession } from "./useAIChat";

const opened = new Map<string, string>();
interface Loaded {
  key: string;
  anchor: string;
  inventory: (ChatFile & { id: string })[];
  store: ProjectHistory;
}
export function useProjectHistory(
  path: string | null,
  fileId: string,
  active: string,
  scripts?: ChatFile[],
  archive?: unknown,
) {
  const key = projectKey(path, fileId);
  const manifest = JSON.stringify(
    scripts?.length
      ? scripts.map(({ id, fileName, name }) => ({ id, fileName, name }))
      : [{ fileName: active, name: active || "Untitled" }],
  );
  const identity = JSON.stringify([key, active, manifest, fileId]);
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState<string | null>(null);
  const [readyKey, setReadyKey] = useState("");
  const [reload, setReload] = useState(0);
  const live = useRef<Loaded | undefined>(undefined);
  const legacy = useRef(archive);
  legacy.current = archive;
  useLayoutEffect(() => {
    let closed = false;
    setReadyKey("");
    setError(null);
    const previous = opened.get(fileId);
    void openHistory(
      path,
      fileId,
      JSON.parse(manifest),
      active,
      legacy.current,
      previous !== key ? previous : undefined,
    )
      .then((value) => {
        if (closed) return;
        opened.set(fileId, key);
        live.current = value;
        setLoaded(value);
        setReadyKey(identity);
      })
      .catch((err) => {
        if (!closed) setError("Cannot open history. " + String(err));
      });
    return () => {
      closed = true;
    };
  }, [identity, path, fileId, manifest, active, key, reload]);
  const update = useCallback(
    (edit: (store: ProjectHistory) => ProjectHistory) => {
      const before = live.current;
      if (!before || before.key !== key || readyKey !== identity) return;
      const store = edit(before.store);
      if (store === before.store) return;
      const next = { ...before, store };
      live.current = next;
      setLoaded(next);
      void commitHistory(key, before.store, store)
        .then((saved) => {
          if (live.current !== next || saved === store) return;
          const merged = { ...next, store: saved };
          live.current = merged;
          setLoaded(merged);
          if (saved.sessions.some((s) => s.title.endsWith("(conflict copy)")))
            setError("Concurrent changes saved as a conflict copy. Check History.");
        })
        .catch((err) => {
          if (live.current?.key === key) setError("Cannot save history. " + String(err));
        });
    },
    [identity, key, readyKey],
  );
  const anchor = loaded?.anchor ?? "";
  const ready = readyKey === identity;
  const sessions = ready ? (loaded?.store.sessions ?? []) : [];
  const activeSession = sessions.find((s) => s.id === loaded?.store.last[anchor]) ?? sessions[0];
  const activeSessionId = activeSession?.id ?? "";
  const patchSession = useCallback(
    (id: string, patch: Partial<ChatSession>) =>
      update((store) => ({ ...store, sessions: store.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)) })),
    [update],
  );
  function selectSession(id: string) {
    update((store) => ({ ...store, recent: id, last: { ...store.last, [anchor]: id } }));
  }
  function insert(session: ChatSession) {
    update((store) => ({
      ...store,
      sessions: [session, ...store.sessions],
      recent: session.id,
      last: { ...store.last, [anchor]: session.id },
    }));
  }
  function deleteSession(id: string) {
    update((store) => {
      const sessions = store.sessions.filter((s) => s.id !== id);
      const last = { ...store.last };
      for (const [origin, chosen] of Object.entries(last)) {
        if (chosen !== id) continue;
        const fallback = sessions.find((s) => s.origin === origin);
        if (fallback) last[origin] = fallback.id;
        else delete last[origin];
      }
      if (!last[anchor]) {
        const blank = blankSession(anchor);
        sessions.unshift(blank);
        last[anchor] = blank.id;
      }
      return { ...store, last, sessions, recent: store.recent === id ? last[anchor] : store.recent };
    });
  }
  return {
    sessions,
    activeSession,
    activeSessionId,
    ready,
    anchor,
    inventory: ready ? (loaded?.inventory ?? []) : [],
    error,
    update,
    selectSession,
    insert,
    deleteSession,
    patchSession,
    reload: () => setReload((n) => n + 1),
  };
}

import type { ChatSession, ChatTurn } from "../hooks/useAIChat";
import { isUrAIDesktop, loadNativeSessions, saveNativeSessions } from "./urai";

export const scopes = ["Auto", "Current script", "Entire project", "Current scene", "Selection", "General"] as const;
export type ChatScope = (typeof scopes)[number];
export interface ChatFile {
  id?: string;
  fileName: string;
  name: string;
  content?: string;
}
export interface ProjectHistory {
  version: 2;
  files: Record<string, string>;
  last: Record<string, string>;
  recent?: string;
  imported: string[];
  sessions: ChatSession[];
}
export function projectKey(path: string | null, id: string) {
  const normalized = path?.replace(/\\/g, "/").replace(/^([A-Z]):/, (drive) => drive.toLowerCase());
  return "urai-project-v2::" + (normalized ? "path:" + normalized : "draft:" + id);
}
export function blankSession(origin: string, scope: ChatScope = "Auto"): ChatSession {
  return { id: crypto.randomUUID(), title: "New Conversation", createdAt: Date.now(), origin, scope, turns: [] };
}
function emptyHistory(): ProjectHistory {
  return { version: 2, files: {}, last: {}, imported: [], sessions: [] };
}
function legacySessions(input: unknown): ChatSession[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    if (!item || typeof item.id !== "string" || !Array.isArray(item.turns ?? item.messages)) return [];
    const turns: ChatTurn[] = (item.turns ?? item.messages).flatMap((t: ChatTurn, index: number) => {
      if (!t || !["assistant", "user"].includes(t.role) || typeof t.content !== "string") return [];
      return [{ ...t, id: typeof t.id === "number" ? t.id : index + 1 }];
    });
    return [
      {
        id: item.id,
        title: typeof item.title === "string" ? item.title : "Imported conversation",
        createdAt: Number(item.createdAt) || Date.now(),
        turns,
        origin: "",
        scope: "Auto" as const,
      },
    ];
  });
}
function browserRead(key: string) {
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : null;
}
async function read(key: string): Promise<ProjectHistory | null> {
  const data = isUrAIDesktop() ? await loadNativeSessions(key) : browserRead(key);
  if (data === null) return null;
  const store = Array.isArray(data) && data.length === 1 ? data[0] : null;
  if (store?.version !== 2 || !Array.isArray(store.sessions))
    throw new Error("Unsupported conversation version. Original data retained.");
  return store;
}
function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
export function mergeHistory(base: ProjectHistory, local: ProjectHistory, remote: ProjectHistory): ProjectHistory {
  const sessions = [...remote.sessions];
  for (const prior of base.sessions) {
    if (
      !local.sessions.some((s) => s.id === prior.id) &&
      same(
        prior,
        sessions.find((s) => s.id === prior.id),
      )
    )
      sessions.splice(
        sessions.findIndex((s) => s.id === prior.id),
        1,
      );
  }
  for (const changed of local.sessions) {
    const prior = base.sessions.find((s) => s.id === changed.id);
    if (same(prior, changed)) continue;
    const index = sessions.findIndex((s) => s.id === changed.id);
    const other = sessions[index];
    if (same(other, changed)) continue;
    if (!other || same(prior, other)) {
      if (index < 0) sessions.push(changed);
      else sessions[index] = changed;
    } else {
      const copy = { ...changed, id: crypto.randomUUID(), title: changed.title + " (conflict copy)" };
      sessions.push(copy);
    }
  }
  return {
    ...local,
    files: { ...remote.files, ...local.files },
    last: { ...remote.last, ...local.last },
    imported: [...new Set([...remote.imported, ...local.imported])],
    sessions,
  };
}
const writes = new Map<string, Promise<void>>();
export async function commitHistory(key: string, base: ProjectHistory, next: ProjectHistory) {
  const previous = writes.get(key);
  let merged = next;
  const save = async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = (await read(key)) ?? emptyHistory();
      merged = same(current, base) ? next : mergeHistory(base, next, current);
      try {
        if (isUrAIDesktop()) await saveNativeSessions(key, [merged]);
        else localStorage.setItem(key, JSON.stringify([merged]));
      } catch (error) {
        if (!String(error).includes("another window")) throw error;
        continue;
      }
      if (same(merged, await read(key))) return;
    }
    throw new Error("History changed in another window. Reopen chat to reload.");
  };
  const run = () => (typeof navigator.locks?.request === "function" ? navigator.locks.request(key, save) : save());
  const write = (previous ?? Promise.resolve()).catch(() => undefined).then(run);
  writes.set(key, write);
  try {
    await write;
    return merged;
  } finally {
    if (writes.get(key) === write) writes.delete(key);
  }
}
export async function openHistory(
  path: string | null,
  fileId: string,
  scripts: ChatFile[],
  active: string,
  legacy: unknown,
  copyKey?: string,
) {
  const key = projectKey(path, fileId);
  await writes.get(key);
  const existing = await read(key);
  if (!existing && copyKey) await writes.get(copyKey);
  const original = existing ?? (copyKey ? await read(copyKey) : null) ?? emptyHistory();
  const store: ProjectHistory = structuredClone(original);
  const removed = Object.entries(store.files).filter(([, name]) => !scripts.some((s) => s.fileName === name));
  const incoming = scripts.filter((s) => !s.id && !Object.values(store.files).includes(s.fileName));
  const inventory = scripts.map((script) => {
    const match = Object.entries(store.files).find(([, name]) => name === script.fileName);
    const rename =
      removed.length === 1 &&
      incoming.length === 1 &&
      !removed[0][0].startsWith("id:") &&
      scripts.length === Object.keys(store.files).length
        ? removed[0][0]
        : undefined;
    const id = script.id ? "id:" + script.id : (match?.[0] ?? rename ?? "legacy:" + crypto.randomUUID());
    store.files[id] = script.fileName;
    return { ...script, id };
  });
  const anchor = inventory.find((s) => s.fileName === active)?.id ?? inventory[0].id;
  const ingest = (identity: string, rows: ChatSession[], origin: string) => {
    if (store.imported.includes(identity)) return;
    for (const row of rows) {
      if (store.sessions.some((s) => s.id === row.id && same(s.turns, row.turns))) continue;
      const session = {
        ...row,
        origin,
        id: store.sessions.some((s) => s.id === row.id) ? crypto.randomUUID() : row.id,
      };
      store.sessions.push(session);
      store.last[origin] ??= session.id;
    }
    if (rows.length) store.imported.push(identity);
  };
  const prefix = "actone_ai_chat::" + (path?.replace(/\\/g, "/") ?? "__unsaved__" + fileId);
  const keys = inventory.flatMap(({ id, fileName }) => {
    const key = prefix + (!path && fileName ? "::" + fileName : "") + "::" + fileName;
    return [
      ["rewrite-v1::" + key, id],
      [key, id],
    ] as const;
  });
  keys.push([prefix.toLowerCase(), inventory.length === 1 ? anchor : "archive"]);
  for (const [old, id] of keys) {
    if (store.imported.includes(old)) continue;
    const disk = legacySessions(await loadNativeSessions(old));
    const browser = legacySessions(browserRead(old));
    ingest(old, [...disk, ...browser.filter((b) => !disk.some((s) => s.id === b.id && same(s.turns, b.turns)))], id);
  }
  const archive = legacy as { conversations?: unknown; activeConversationId?: string } | undefined;
  const archived = legacySessions(archive?.conversations);
  ingest(
    "promptChats",
    archived.sort(
      (a, b) => Number(b.id === archive?.activeConversationId) - Number(a.id === archive?.activeConversationId),
    ),
    inventory.length === 1 ? anchor : "archive",
  );
  let selected =
    store.sessions.find((s) => s.id === store.last[anchor]) ?? store.sessions.find((s) => s.origin === anchor);
  if (!selected) {
    selected = blankSession(anchor);
    store.sessions.unshift(selected);
  }
  store.last[anchor] = selected.id;
  store.recent ??= selected.id;
  const saved = existing && same(existing, store) ? store : await commitHistory(key, existing ?? emptyHistory(), store);
  return { store: saved, inventory, anchor, key };
}

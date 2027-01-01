import { EMPTY_CONTEXT, estimateUrAITokens, isUrAIDesktop, resolveNativeSceneFocus, type UrAIContext } from "./urai";
import {
  normalizeTerms,
  passageRef,
  resolvePassage,
  supportingRecords,
  type IndexedFile,
  type Passage,
  type ProjectIndex,
} from "./uraiIndex";
import { resolveSceneFocus, type UrAISceneRef } from "./uraiSources";
import type { ChatScope } from "./uraiProject";
import { requestedStatistics, screenplayStatistics } from "./uraiStats";

export interface Evidence {
  context: UrAIContext;
  records: Passage[];
  direct?: string;
  coverage?: string;
}
export interface Retrieval {
  scope: ChatScope;
  origin: string;
  editor: string;
  files: IndexedFile[];
  index: ProjectIndex;
  settings: Record<string, unknown>;
  currentLine: number;
  selection: string;
  previous: UrAISceneRef[];
  query: string;
  deep: boolean;
  signal: AbortSignal;
}
export function mentionsIn(query: string, files: IndexedFile[]) {
  const matches = new Set<string>();
  for (const hit of query.matchAll(/(?:^|\s)@(?:"([^"]+)"|([^\s,?!]+))/gu)) {
    const input = (hit[1] ?? hit[2]).toLowerCase();
    const candidates = files.filter((f) =>
      [f.fileName, f.name, f.fileName.split("/").at(-1)].some((name) => name?.toLowerCase() === input),
    );
    if (candidates.length !== 1) throw new Error("Choose a unique @document from the project list.");
    matches.add(candidates[0].id);
  }
  return matches;
}
export function allowedFiles({
  scope,
  origin,
  query,
  files,
  editor,
}: Pick<Retrieval, "scope" | "origin" | "query" | "files" | "editor">) {
  const mentioned = mentionsIn(query, files);
  if (scope === "General") {
    if (mentioned.size) throw new Error("Choose Entire project to include a document.");
    return [];
  }
  if ((scope === "Current scene" || scope === "Selection") && origin !== editor)
    throw new Error("Open the original document to use its cursor or selection.");
  const anchor = files.find((f) => f.id === origin);
  if (!anchor && scope !== "Entire project")
    throw new Error("Original document unavailable. Start a chat here or choose General.");
  const compare = /\b(?:compare|contrast|both drafts|both endings|across drafts|other draft|translations?)\b/i.test(
    query,
  );
  if (
    scope === "Auto" &&
    compare &&
    !mentioned.size &&
    files.filter((f) => f.type === "fountain" || /\.fountain$/i.test(f.fileName)).length > 2
  )
    throw new Error("Name the drafts to compare with @mentions.");
  if (scope === "Entire project") return files;
  if (scope === "Auto") {
    if (compare || mentioned.size)
      return files.filter(
        (f) =>
          f.id === origin ||
          mentioned.has(f.id) ||
          (!mentioned.size && (f.type === "fountain" || /\.fountain$/i.test(f.fileName))),
      );
    return files.filter((f) => f.id === origin || f.type === "markdown" || /\.(?:md|markdown)$/i.test(f.fileName));
  }
  if ([...mentioned].some((id) => id !== origin) || (compare && files.length > 1))
    throw new Error("Choose Entire project to expand access to other drafts.");
  return anchor ? [anchor] : [];
}
const filler = new Set(
  "about after are could did does for from have his how into might one that the their them there they this was what when where which who why will with would".split(
    " ",
  ),
);
function termsOf(value: string) {
  return [
    ...new Set(
      normalizeTerms(value)
        .split(" ")
        .filter((t) => t.length > 1 && !filler.has(t)),
    ),
  ];
}
export function rank(
  records: Passage[],
  query: string,
  origin: string,
  focus: number[],
  prior: UrAISceneRef[],
  line: number | undefined,
) {
  const terms = termsOf(query);
  const quote = /["“]([^"”]+)["”]/u.exec(query)?.[1];
  const phrase = quote && normalizeTerms(quote);
  const earlier = new Set(prior.map((p) => p.fileId + "::" + p.fingerprint));
  const ranked = records.map((p, index) => {
    const primary = p.fileId === origin;
    const exact = phrase && p.terms.includes(phrase);
    let score = primary ? 2 : 0;
    if (exact) score += 2000;
    if (primary && p.kind === "Scene" && focus.includes(p.id)) score += 1000;
    for (const term of terms) {
      if (p.terms.includes(term)) score += 12;
      if (p.speakers.some((s) => normalizeTerms(s) === term)) score += 20;
      if (normalizeTerms(p.location).includes(term) || normalizeTerms(p.heading).includes(term)) score += 8;
    }
    if (earlier.has(p.fileId + "::" + p.fingerprint)) score += 9;
    if (primary && line !== undefined && line >= p.startLine && line <= p.endLine) score += 1;
    return { score, index, p };
  });
  return ranked.sort((a, b) => b.score - a.score || a.index - b.index).map((r) => r.p);
}
function statsAnswer(query: string, stats: ReturnType<typeof screenplayStatistics>) {
  const field = /how many (scenes|pages|characters|words)|\b(word|page) count/i.exec(query);
  if (!field) return;
  const key = (field[1] ?? field[2] + "s").toLowerCase();
  const value = stats.overview[key as keyof typeof stats.overview];
  if (typeof value === "number") return value + " " + key + ".";
}
export async function retrieve(input: Retrieval): Promise<Evidence> {
  const { scope, origin, editor, query, selection, index, previous, signal, deep } = input;
  const files = allowedFiles(input);
  if (scope === "General") return { context: EMPTY_CONTEXT, records: [] };
  if (scope === "Selection") {
    if (!selection.trim()) throw new Error("Select text in the original document first.");
    return { context: { ...EMPTY_CONTEXT, scope: "selection", selection }, records: [] };
  }
  const anchor = files.find((f) => f.id === origin);
  const doc = anchor && index.read(anchor);
  const line = editor === origin ? input.currentLine : undefined;
  const current = doc?.records.find(
    (p) => p.kind === "Scene" && line !== undefined && line >= p.startLine && line <= p.endLine,
  );
  if (scope === "Current scene" && !current)
    throw new Error("Place the cursor inside a scene in the original document.");
  if (!line && /\b(this|current|active) scene\b/i.test(query))
    throw new Error("Open the original document before referring to its cursor.");
  const category = requestedStatistics(query);
  const scenes = doc?.scenes ?? [];
  const prior = previous.filter((p) => p.fileId === origin && resolvePassage(doc?.records ?? [], p));
  const explicit =
    /\b(?:scenes?\s+(?:#?\d|at position)|\d+(?:th|st|nd|rd) scene|(?:active|this|current|next|previous|preceding) scene)\b/i.test(
      query,
    ) || /\bscene\s+#?\d/i.test(query);
  const focus =
    explicit && scenes.length
      ? isUrAIDesktop()
        ? await resolveNativeSceneFocus(query, scenes, line ?? 0, prior)
        : resolveSceneFocus(query, scenes, line, prior).ids
      : [];
  signal.throwIfAborted();
  if (explicit && !focus.length)
    throw new Error(resolveSceneFocus(query, scenes, line, prior).error ?? "Choose a scene in the original document.");
  if (scope === "Current scene" && focus.some((id) => id !== current?.id))
    throw new Error("Choose Current script to read other scenes.");
  const focused = doc?.records.filter((p) => p.kind === "Scene" && focus.includes(p.id)) ?? [];
  if (
    focused.length === 1 &&
    /^(?:please\s+)?(?:read|show)\s+(?:me\s+)?(?:the\s+)?(?:scene\s+#?\d+[a-z]*#?|\d+(?:st|nd|rd|th)\s+scene|(?:this|current|next|previous) scene)[.!?]?$/i.test(
      query.trim(),
    )
  ) {
    return { context: EMPTY_CONTEXT, records: focused, direct: focused[0].text };
  }
  if (current && scope === "Current scene") return { context: EMPTY_CONTEXT, records: [current] };
  if (doc?.parsed && category && anchor && scope !== "Entire project" && !mentionsIn(query, files).size) {
    const stats = screenplayStatistics(doc.parsed, scenes);
    const direct = statsAnswer(query, stats);
    const text = JSON.stringify(stats[category as keyof typeof stats] ?? stats);
    return {
      context: EMPTY_CONTEXT,
      records: [],
      direct,
      coverage: anchor.name + " · " + category + " statistics " + text,
    };
  }
  const pool: Passage[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    pool.push(...index.read(file).records);
    if ((scope === "Auto" && file.id === origin) || scope === "Entire project")
      pool.push(...supportingRecords(index.project, file, input.settings, input.files.length === 1));
  }
  const mentioned = mentionsIn(query, files);
  const first = /where (?:is|was) (?:the )?(.+?) first (?:mentioned|seen|introduced)/i.exec(query);
  if (first) {
    const word = normalizeTerms(first[1]);
    const hit = pool.find((p) => p.fileId === origin && p.terms.includes(word));
    if (hit) return { context: EMPTY_CONTEXT, records: [hit], direct: hit.text };
  }
  const ranked = rank(pool, query, origin, focus, previous, line);
  const broad = /\b(?:throughout|whole|entire|overview|arc|ending|endings|structure|acts|story|compare)\b/i.test(query);
  const candidates: Passage[] = [];
  const groups = new Map<string, number>();
  function take(p?: Passage) {
    if (!p || candidates.includes(p)) return;
    candidates.push(p);
    groups.set(p.fileId, (groups.get(p.fileId) ?? 0) + 1);
  }
  const priority = new Set([origin, ...mentioned]);
  if (/\b(?:compare|both|contrast)\b/i.test(query) && !mentioned.size)
    for (const f of files) if (index.read(f).scenes.length) priority.add(f.id);
  for (const id of priority) {
    const group = ranked.filter((p) => p.fileId === id);
    const scenes = pool.filter((p) => p.fileId === id && p.kind === "Scene");
    if (/\bendings?\b/i.test(query)) take(scenes.at(-1));
    take(group[0]);
    if (broad) {
      take(scenes[0]);
      take(scenes[Math.floor(scenes.length / 2)]);
      take(scenes.at(-1));
    }
  }
  for (const p of ranked) {
    if (!deep && (groups.get(p.fileId) ?? 0) >= 6) continue;
    if (
      scope === "Auto" &&
      p.fileId !== origin &&
      !mentioned.has(p.fileId) &&
      !priority.has(p.fileId) &&
      !termsOf(query).some((t) => p.terms.includes(t))
    )
      continue;
    take(p);
    if (!deep && candidates.length >= 14) break;
  }
  return {
    context: EMPTY_CONTEXT,
    records: candidates,
    coverage:
      "Sampled " +
      candidates.length +
      " of " +
      pool.length +
      " eligible passages. Label each draft separately. Never count another draft or translation as a second event.",
  };
}
export function fitPassages(evidence: Evidence, query: string, room: number, deep: boolean) {
  const passages: { id: string; label: string; text: string }[] = [];
  const references = new Map<string, UrAISceneRef>();
  const terms = termsOf(query).sort((a, b) => b.length - a.length);
  let remaining = room;
  for (const passage of evidence.records) {
    if (passages.length >= 128 || remaining < 64) break;
    const label = Array.from(passage.fileName + " · " + passage.kind + " " + passage.label + " · " + passage.heading)
      .slice(0, 350)
      .join("");
    const allowance = Math.min(
      remaining,
      deep ? room : Math.max(128, Math.floor(room / Math.min(3, evidence.records.length))),
    );
    const cost = estimateUrAITokens(label) + 24;
    if (cost + 24 >= allowance) continue;
    let text = passage.text;
    if (estimateUrAITokens(text) + cost > allowance) {
      const chars = Array.from(text);
      const term = terms.find((t) => text.toLowerCase().includes(t));
      const hit = term ? Array.from(text.slice(0, text.toLowerCase().indexOf(term))).length : 0;
      const length = Math.max(16, Math.floor(((allowance - cost - 8) * chars.length) / estimateUrAITokens(text)));
      const start = Math.max(0, hit - Math.floor(length / 3));
      text = (start ? "…" : "") + chars.slice(start, start + length).join("") + "…";
      while (text.length && estimateUrAITokens(text) + cost > allowance) text = Array.from(text).slice(0, -16).join("");
    }
    if (!text) continue;
    const id = "S" + (passages.length + 1);
    passages.push({ id, label, text });
    references.set(id, passageRef(passage));
    remaining -= estimateUrAITokens(text) + cost;
  }
  return { passages, references };
}

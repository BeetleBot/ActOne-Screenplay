import type { RevisionMark, RevisionRange, ScriptRevisions } from "../../utils/bundleMetadata";

export interface RevisionEdit {
  from: number;
  to: number;
  insert: string;
}

export type Marks = Pick<ScriptRevisions, "ranges" | "removals" | "anchors">;
type Anchor = Marks["anchors"][number];

function canonicalAnchors(anchors: Marks["anchors"]) {
  const sorted = anchors.map(a => ({ ...a, affinity: a.affinity ?? "after" as const }))
    .sort((a, b) => a.from - b.from || a.generation - b.generation || Number(a.affinity === "after") - Number(b.affinity === "after"));
  return sorted.filter((a, i) => !i || a.from !== sorted[i - 1].from ||
    a.generation !== sorted[i - 1].generation || a.affinity !== sorted[i - 1].affinity);
}

// Resolve existing overlaps only on hydration. The live mapper preserves the
// invariant that spans are disjoint and sorted, even with tracking paused.
export function normalizeMarks(marks: Marks): Marks {
  const events: { at: number; start: boolean; style: number }[] = [];
  for (const [list, shift] of [[marks.ranges, 0], [marks.removals, 8]] as const) {
    for (const { from, to, generation } of list) {
      events.push({ at: from, start: true, style: generation + shift }, { at: to, start: false, style: generation + shift });
    }
  }
  events.sort((a, b) => a.at - b.at);
  const result: Marks = { ranges: [], removals: [], anchors: canonicalAnchors(marks.anchors) };
  const active = Array<number>(17).fill(0);
  let last = 0;
  for (const { at, start, style } of events) {
    if (at > last) {
      let winner = active.length - 1;
      while (winner > 0 && !active[winner]) winner--;
      if (winner > 0) {
        const list = winner > 8 ? result.removals : result.ranges;
        append(list, last, at, winner > 8 ? winner - 8 : winner);
      }
    }
    active[style] += start ? 1 : -1;
    last = at;
  }
  return result;
}

function append(list: RevisionRange[], from: number, to: number, generation: number) {
  const tail = list.at(-1);
  if (tail && tail.generation === generation && tail.to === from) tail.to = to;
  else list.push({ from, to, generation });
}

export function mapEdit(marks: Marks, edit: RevisionEdit, generation?: number): Marks {
  const { from, to, insert } = edit;
  const after = from + insert.length;
  const delta = after - to;
  let own = 0;
  const map = (list: RevisionRange[], additions: boolean) => {
    const out: RevisionRange[] = [];
    let pending = additions && generation !== undefined && insert.length > 0;
    for (const m of list) {
      if (m.from < from) append(out, m.from, Math.min(from, m.to), m.generation);
      if (additions && m.generation === generation && m.to > from && m.from < to) {
        own += Math.min(to, m.to) - Math.max(from, m.from);
      }
      if (m.to > to) {
        if (pending) { append(out, from, after, generation!); pending = false; }
        append(out, Math.max(to, m.from) + delta, m.to + delta, m.generation);
      }
    }
    if (pending) append(out, from, after, generation!);
    return out;
  };
  const ranges = map(marks.ranges, true);
  const removals = map(marks.removals, false);
  const anchors = marks.anchors.map((a): Anchor => ({
    ...a, from: a.from < from ? a.from : a.from > to ? a.from + delta : a.affinity === "before" ? from : after,
  }));
  if (generation && !insert.length && to - from > own) anchors.push({ from, generation, affinity: "after" });
  return { ranges, removals, anchors: canonicalAnchors(anchors) };
}

/** Changes use original LF-normalized CodeMirror positions. Apply from right to left. */
export function mapRevisionEdits(text: string, marks: Marks, edits: RevisionEdit[], generation?: number) {
  if (generation !== undefined && (!Number.isInteger(generation) || generation < 1 || generation > 8)) {
    throw new Error("Invalid revision generation");
  }
  text = text.replace(/\r\n/g, "\n");
  const boundary = (pos: number) => Number.isInteger(pos) && pos >= 0 && pos <= text.length &&
    !(text.charCodeAt(pos) >= 0xdc00 && text.charCodeAt(pos) <= 0xdfff);
  let last = 0;
  const pieces: string[] = [];
  const changes: RevisionEdit[] = [];
  for (const { from, to, insert } of edits) {
    if (!boundary(from) || !boundary(to) || from < last || to < from) throw new Error("Invalid revision edit boundary");
    const replacement = insert.replace(/\r\n/g, "\n");
    pieces.push(text.slice(last, from), replacement);
    if (text.slice(from, to) !== replacement) changes.push({ from, to, insert: replacement });
    last = to;
  }
  pieces.push(text.slice(last));
  let mapped = marks;
  for (let i = changes.length - 1; i >= 0; i--) mapped = mapEdit(mapped, changes[i], generation);
  return { text: pieces.join(""), marks: mapped };
}

export function navigateRevision(list: RevisionMark[], position: number, direction: "next" | "previous", generation?: number) {
  const matches = list.filter(mark => generation === undefined || mark.generation === generation);
  if (direction === "next") return matches.find(m => m.from > position) ?? matches[0];
  return matches.reverse().find(m => m.from < position) ?? matches[0];
}

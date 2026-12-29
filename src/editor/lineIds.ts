import { StateEffect, StateField, type Transaction } from "@codemirror/state";

export interface LineIdState {
  generation: number;
  revision: number;
  ids: readonly string[];
}

export const resetLineIdsEffect = StateEffect.define<void>();

let fallbackCounter = 0;

export function nextLineId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  fallbackCounter += 1;
  return `line-${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
}

function createIds(count: number): string[] {
  const ids = new Array<string>(count);
  for (let i = 0; i < count; i++) {
    ids[i] = nextLineId();
  }
  return ids;
}

function updateIdsForTransaction(prev: LineIdState, tr: Transaction): LineIdState {
  for (const effect of tr.effects) {
    if (effect.is(resetLineIdsEffect)) {
      return {
        generation: prev.generation + 1,
        revision: prev.revision + 1,
        ids: createIds(tr.state.doc.lines),
      };
    }
  }

  if (!tr.docChanged) return prev;

  const oldDoc = tr.startState.doc;
  const newDoc = tr.state.doc;

  if (oldDoc.lines === newDoc.lines) {
    let sameLineOnly = true;
    tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
      if (!sameLineOnly) return;
      const lineA1 = oldDoc.lineAt(fromA).number;
      const lineA2 = oldDoc.lineAt(toA).number;
      const lineB1 = newDoc.lineAt(fromB).number;
      const lineB2 = newDoc.lineAt(toB).number;
      if (lineA1 !== lineA2 || lineB1 !== lineB2 || lineA1 !== lineB1) {
        sameLineOnly = false;
      }
    });
    if (sameLineOnly) {
      return {
        generation: prev.generation,
        revision: prev.revision + 1,
        ids: prev.ids,
      };
    }
  }

  // Follow surviving line starts through the whole transaction. Multiple cursors
  // can touch the same original line, so process each old line just once.
  const nextIds = new Array<string>(newDoc.lines);
  let firstAffected = oldDoc.lines + 1;
  let lastAffected = 0;
  tr.changes.iterChangedRanges((from, to) => {
    firstAffected = Math.min(firstAffected, oldDoc.lineAt(from).number);
    lastAffected = Math.max(lastAffected, oldDoc.lineAt(to).number);
  });
  for (let line = 1; line < firstAffected; line++) nextIds[line - 1] = prev.ids[line - 1];
  const deleted = new Set<number>();
  tr.changes.iterChangedRanges((a, b) => {
    for (let n = oldDoc.lineAt(a).number; n < oldDoc.lineAt(b).number; n++) {
      if (a <= oldDoc.line(n).from) deleted.add(n);
    }
  });
  for (let line = firstAffected; line <= lastAffected; line++) {
    const start = oldDoc.line(line).from;
    const before = tr.changes.mapPos(start, -1);
    const after = tr.changes.mapPos(start, 1);
    const target = newDoc.lineAt(after);
    // A whole deleted line has no surviving anchor. A join keeps its first line.
    if (deleted.has(line)) continue;
    const position = target.from === after ? after : before;
    const index = newDoc.lineAt(position).number - 1;
    nextIds[index] ??= prev.ids[line - 1];
  }
  const delta = newDoc.lines - oldDoc.lines;
  for (let line = lastAffected + 1; line <= oldDoc.lines; line++) {
    nextIds[line - 1 + delta] = prev.ids[line - 1];
  }
  for (let i = firstAffected - 1; i < lastAffected + delta; i++) nextIds[i] ??= nextLineId();

  return {
    generation: prev.generation,
    revision: prev.revision + 1,
    ids: nextIds,
  };
}

export const lineIdsField = StateField.define<LineIdState>({
  create(state) {
    return {
      generation: 1,
      revision: 1,
      ids: createIds(state.doc.lines),
    };
  },
  update(value, tr) {
    return updateIdsForTransaction(value, tr);
  },
});

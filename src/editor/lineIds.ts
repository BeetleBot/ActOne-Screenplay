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

  const nextIds: string[] = [];
  let oldCursor = 1;

  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    const startLineA = oldDoc.lineAt(fromA).number;
    const endLineA = oldDoc.lineAt(toA).number;
    const startLineB = newDoc.lineAt(fromB).number;
    const endLineB = newDoc.lineAt(toB).number;

    for (let l = oldCursor; l < startLineA; l++) {
      nextIds.push(prev.ids[l - 1] ?? nextLineId());
    }

    const oldSpan = endLineA - startLineA + 1;
    const newSpan = endLineB - startLineB + 1;
    const lineAStart = oldDoc.line(startLineA);
    const atColZeroInsertBefore =
      fromA === toA &&
      fromA === lineAStart.from &&
      newSpan > 1 &&
      tr.state.sliceDoc(toB - 1, toB) === "\n";

    if (atColZeroInsertBefore) {
      for (let i = 0; i < newSpan - 1; i++) {
        nextIds.push(nextLineId());
      }
      nextIds.push(prev.ids[startLineA - 1] ?? nextLineId());
    } else {
      const firstId = prev.ids[startLineA - 1] ?? nextLineId();
      nextIds.push(firstId);
      for (let i = 1; i < newSpan; i++) {
        nextIds.push(nextLineId());
      }
    }

    oldCursor = startLineA + oldSpan;
  });

  for (let l = oldCursor; l <= oldDoc.lines; l++) {
    nextIds.push(prev.ids[l - 1] ?? nextLineId());
  }

  if (nextIds.length !== newDoc.lines) {
    return {
      generation: prev.generation + 1,
      revision: prev.revision + 1,
      ids: createIds(newDoc.lines),
    };
  }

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

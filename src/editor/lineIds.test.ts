import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { lineIdsField, resetLineIdsEffect } from "./lineIds";

describe("lineIdsField", () => {
  it("reuses ids array on same-line character edits", () => {
    const state = EditorState.create({
      doc: "INT. ROOM - DAY\nALICE\nHello.",
      extensions: [lineIdsField],
    });
    const initial = state.field(lineIdsField);
    expect(initial.ids).toHaveLength(3);

    const tr = state.update({
      changes: { from: 22, to: 22, insert: "!" },
    });
    const updated = tr.state.field(lineIdsField);
    expect(updated.ids).toBe(initial.ids);
    expect(updated.revision).toBe(initial.revision + 1);
  });

  it("preserves existing line id when inserting whole lines at column zero", () => {
    const state = EditorState.create({
      doc: "INT. ROOM - DAY\nALICE",
      extensions: [lineIdsField],
    });
    const initial = state.field(lineIdsField);
    const tr = state.update({
      changes: { from: 0, to: 0, insert: "# Act One\n" },
    });
    const updated = tr.state.field(lineIdsField);
    expect(updated.ids).toHaveLength(3);
    expect(updated.ids[0]).not.toBe(initial.ids[0]);
    expect(updated.ids[1]).toBe(initial.ids[0]);
    expect(updated.ids[2]).toBe(initial.ids[1]);
  });

  it("keeps first fragment id on interior split and first surviving id on merge", () => {
    const state = EditorState.create({
      doc: "Hello world",
      extensions: [lineIdsField],
    });
    const initial = state.field(lineIdsField);
    const split = state.update({
      changes: { from: 5, to: 5, insert: "\n" },
    });
    const afterSplit = split.state.field(lineIdsField);
    expect(afterSplit.ids).toHaveLength(2);
    expect(afterSplit.ids[0]).toBe(initial.ids[0]);
    expect(afterSplit.ids[1]).not.toBe(initial.ids[0]);

    const merged = split.state.update({
      changes: { from: 5, to: 6, insert: "" },
    });
    const afterMerge = merged.state.field(lineIdsField);
    expect(afterMerge.ids).toHaveLength(1);
    expect(afterMerge.ids[0]).toBe(initial.ids[0]);
  });

  it("increments generation and assigns fresh ids on reset", () => {
    const state = EditorState.create({
      doc: "Line 1\nLine 2",
      extensions: [lineIdsField],
    });
    const initial = state.field(lineIdsField);
    const tr = state.update({ effects: resetLineIdsEffect.of() });
    const reset = tr.state.field(lineIdsField);
    expect(reset.generation).toBe(initial.generation + 1);
    expect(reset.ids[0]).not.toBe(initial.ids[0]);
    expect(reset.ids[1]).not.toBe(initial.ids[1]);
  });
});

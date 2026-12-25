import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { nextRevision, originalPass, revisionStops, revisionSummary } from "./management";

describe("revision navigation", () => {
  const state = EditorState.create({ doc: "abc\ndef\nghi" });
  const data = {
    ...originalPass(),
    ranges: [{ generation: 1, from: 0, to: 5 }, { generation: 2, from: 6, to: 7 }],
    removals: [{ generation: 1, from: 5, to: 6 }], anchors: [{ generation: 3, from: 8 }],
  };
  const summary = revisionSummary(state, data);
  it("counts mixed lines only once per pass and once overall", () => {
    expect(summary.total).toBe(3);
    expect(summary.counts.slice(1, 4)).toEqual([2, 1, 1]);
  });
  it("skips the current range and visits a replacement and its deletion anchor once", () => {
    const list = [{ generation: 2, from: 0, to: 0 }, ...summary.navigation];
    const inside = state.update({ selection: { anchor: 2 } }).state;
    expect(revisionStops(list, [1, 2])).toHaveLength(3);
    expect(nextRevision(list, inside, 1, [1, 2])).toEqual(data.removals[0]);
    expect(nextRevision(list, inside, -1, [1, 2])).toEqual(data.ranges[1]);
    const focused = state.update({ selection: { anchor: 0, head: 5 } }).state;
    expect(nextRevision(list, focused, 1, [1])).toEqual(data.removals[0]);
  });

  it("handles empty visibility, wraparound, the current pass and deletion anchors", () => {
    expect(nextRevision(summary.navigation, state, 1, [])).toBeUndefined();
    expect(nextRevision(summary.navigation, state, -1, [1, 2, 3])).toMatchObject({ from: 8, to: 8 });
    expect(nextRevision(summary.navigation, state, 1, [2])).toEqual(data.ranges[1]);
    expect(nextRevision(summary.navigation, state, -1, [1], 2)).toEqual(data.ranges[1]);
    const end = state.update({ selection: { anchor: 11 } }).state;
    expect(nextRevision(summary.navigation, end, 1, [1])).toEqual(data.ranges[0]);
  });
});

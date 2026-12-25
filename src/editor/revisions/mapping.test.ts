import { describe, expect, it } from "vitest";
import fixtures from "../../../tests/fixtures/revisions/mapping.json";
import { mapRevisionEdits, navigateRevision, normalizeMarks, type Marks } from "./mapping";

describe("shared screenplay mapping cases", () => {
  it.each(fixtures)("$name", fixture => {
    const original = structuredClone(fixture);
    const marks = normalizeMarks(fixture.marks as Marks);
    const result = mapRevisionEdits(fixture.text, marks, fixture.edits, fixture.generation ?? undefined);
    expect(result).toEqual({ text: fixture.expectedText, marks: fixture.expected });
    expect(normalizeMarks(result.marks)).toEqual(result.marks);
    expect(fixture).toEqual(original);
  });

  it.each([[0, 1], [1, 2], [-1, 0], [0, 4], [2, 1], [0.5, 1]])("rejects invalid boundaries %i..%i", (from, to) => {
    expect(() => mapRevisionEdits("🎭a", { ranges: [], removals: [], anchors: [] }, [{ from, to, insert: "" }])).toThrow();
  });

  it("rejects invalid generation and overlapping changes atomically", () => {
    const marks = { ranges: [], removals: [], anchors: [] };
    expect(() => mapRevisionEdits("abc", marks, [], 9)).toThrow();
    expect(() => mapRevisionEdits("abc", marks, [{ from: 0, to: 2, insert: "x" }, { from: 1, to: 3, insert: "y" }])).toThrow();
    expect(marks.ranges).toEqual([]);
  });

  it("navigates both ways, wraps and filters anchor and span positions", () => {
    const stops = [{ from: 0, generation: 1 }, { from: 2, generation: 2 }, { from: 4, generation: 1 }];
    expect(navigateRevision(stops, 0, "next")).toEqual(stops[1]);
    expect(navigateRevision(stops, 0, "next", 1)).toEqual(stops[2]);
    expect(navigateRevision(stops, 0, "previous")).toEqual(stops[2]);
    expect(navigateRevision(stops, 4, "previous", 1)).toEqual(stops[0]);
    expect(navigateRevision(stops, 4, "next")).toEqual(stops[0]);
    expect(navigateRevision(stops, 0, "next", 3)).toBeUndefined();
    expect(navigateRevision([], 0, "previous")).toBeUndefined();
  });
});
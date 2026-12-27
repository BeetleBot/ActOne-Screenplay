import { EditorState } from "@codemirror/state";
import { expect, it } from "vitest";
import { revisionExtension, revisionField } from "../../src/editor/revisions/state";

it.skipIf(!process.env.REVISION_BENCHMARK)("measures revision state updates on long drafts", () => {
  for (const line of ["The train is late.", "கதை தொடர்கிறது. 東京へ。"]) {
    const scene = ("INT. ROOM - DAY\n\nMAYA\n" + line + "\n\n").repeat(12);
    const doc = scene.repeat(120);
    for (const tracking of [false, true]) {
      const ranges = Array.from({ length: 120 }, (_, i) => ({
        from: i * scene.length, to: i * scene.length + 3, generation: 1,
      }));
      const create = () => EditorState.create({ doc, extensions: revisionExtension("show", "draft", {
        version: 1, activeGeneration: 2, tracking, ranges, removals: [], anchors: [],
      }) });
      let state = create();
      const start = performance.now();
      for (let i = 0; i < 100; i++) state = create();
      const loadMs = performance.now() - start;
      const typing = performance.now();
      for (let i = 0; i < 500; i++) {
        state = state.update({ changes: { from: (i % 120) * scene.length + 12, insert: "a" } }).state;
      }
      const editMs = performance.now() - typing;
      expect(state.doc.length).toBe(doc.length + 500);
      expect(state.field(revisionField)?.revisions?.ranges.some(r => r.generation === 2)).toBe(tracking);
      console.log({ line, tracking, loadMs, editMs });
    }
  }
});

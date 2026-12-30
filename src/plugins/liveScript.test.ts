import { it, expect } from "vitest";
import { activePluginTarget, acknowledge, nextActivation, moveCursor } from "./liveScript";
import { buildScreenplaySnapshot } from "./screenplaySnapshot";
import type { FountainDocument } from "../parser/FountainParser";

it("rejects stale acknowledgements even when the same tab is active again", () => {
  for (let i = 0; i < 100; i++) {
    const a = nextActivation();
    acknowledge(a, "A");
    const b = nextActivation();
    acknowledge(a, "A");
    expect(activePluginTarget()).toBeUndefined();
    const back = nextActivation();
    acknowledge(back, "A");
    acknowledge(b, "B");
    acknowledge(a, "A");
    expect(activePluginTarget()).toBe(JSON.stringify([back, "A"]));
  }
  nextActivation();
});
it("matches a full snapshot for every cursor position and reuses screenplay data", () => {
  const doc = {
    lines: ["INT. ROOM - DAY", "Hello 🌍", "", "EXT. BEACH - DAY", "Hi"].map((raw, i) => ({
      raw,
      text: raw,
      type: i % 3 === 0 ? "scene_heading" : "action",
    })),
  } as unknown as FountainDocument;
  const input = { scriptId: "a", doc, lineIds: { revision: 1, generation: 1, ids: ["a", "b", "c", "d", "e"] } };
  const base = buildScreenplaySnapshot(input)!;
  for (let from = 0; from <= base.lines.at(-1)!.to; from++) {
    const to = Math.min(from + 5, base.lines.at(-1)!.to);
    const next = moveCursor(base, from, to);
    expect(next.lines).toBe(base.lines);
    expect(next).toEqual(buildScreenplaySnapshot({ ...input, selection: { from, to } }));
  }
});

it.skipIf(process.env.ACTONE_PLUGIN_BENCH !== "1")(
  "measures transaction and snapshot costs on 5000 lines",
  async () => {
    const { writeSync } = await import("node:fs");
    const { EditorState } = await import("@codemirror/state");
    const { lineIdsField } = await import("../editor/lineIds");
    const { pluginMarks } = await import("./contributions");
    const { editorTools } = await import("./editorTools");
    const lines = Array.from({ length: 5000 }, (_, i) => ({
      type: i % 25 ? "action" : "scene_heading",
      raw: i % 25 ? "A long line of action in the screenplay." : "INT. ROOM - DAY",
    }));
    const doc = { lines } as unknown as FountainDocument;
    const text = lines.map((l) => l.raw).join("\n");
    const results: Record<string, number[]> = {};
    for (const enabled of [false, true]) {
      let state = EditorState.create({
        doc: text,
        extensions: enabled ? [lineIdsField, pluginMarks, editorTools] : [],
      });
      const times = [];
      for (let i = 0; i < 1100; i++) {
        const t = performance.now();
        state = state.update({ changes: { from: 500, to: 501, insert: i % 2 ? "x" : "y" } }).state;
        if (i >= 100) times.push(performance.now() - t);
      }
      results[enabled ? "fields" : "baseline"] = times;
    }
    const ids = EditorState.create({ doc: text, extensions: [lineIdsField] }).field(lineIdsField);
    const full = [],
      cursor = [];
    let size = 0,
      small = 0;
    for (let i = 0; i < 60; i++) {
      const t = performance.now();
      const snap = buildScreenplaySnapshot({ scriptId: "A", doc, lineIds: ids })!;
      size = JSON.stringify(snap).length;
      const mid = performance.now();
      const moved = moveCursor(snap, i, i);
      small = JSON.stringify({
        currentLineId: moved.currentLineId,
        currentSceneId: moved.currentSceneId,
        selection: moved.selection,
        revision: moved.revision,
      }).length;
      if (i >= 10) {
        full.push(mid - t);
        cursor.push(performance.now() - mid);
      }
    }
    results.full = full;
    results.cursor = cursor;
    for (const [key, times] of Object.entries(results)) {
      times.sort((a, b) => a - b);
      writeSync(
        1,
        [
          key,
          "p50/p95/p99 ms",
          [0.5, 0.95, 0.99].map((q) => times[Math.ceil(q * times.length) - 1].toFixed(4)).join("/"),
        ].join(" ") + "\n",
      );
    }
    writeSync(1, `JSON lengths ${size} ${small}\n`);
    expect(small).toBeLessThan(size / 100);
  },
  30000,
);

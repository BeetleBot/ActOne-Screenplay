import { expect, it } from "vitest";
import type { ScriptInfo } from "./actone";
import type { ScriptRevisions } from "./bundleMetadata";
import { printSettings, pdfRecord, screenplaySource } from "./pdfRevisions";

const tracked: ScriptRevisions = {
  version: 1, tracking: true, activeGeneration: 1,
  ranges: [], anchors: [], removals: [],
};
const script: ScriptInfo = { name: "Draft", fileName: "Draft.fountain", content: "", savedContent: "" };
const marked: ScriptRevisions = {
  ...tracked, dates: { 2: "2026-12-25" }, visibleGenerations: [],
  ranges: [{ from: 0, to: 1, generation: 1 }],
  removals: [{ from: 1, to: 3, generation: 2 }],
  anchors: [{ from: 3, generation: 3 }],
};

it("excludes empty, cleared, prose and canvas records", () => {
  for (const revisions of [undefined, tracked, { ...tracked, tracking: false, pdfGenerations: [1] }]) {
    expect(screenplaySource({ ...script, revisions }, "abc").pdfRevisions).toBeNull();
  }
  for (const type of ["markdown", "canvas"] as const) {
    expect(screenplaySource({ ...script, type, revisions: marked }, "abc").pdfRevisions).toBeNull();
  }
});

it("requires deliberate omission, and filters dates by the printed passes", () => {
  const all = printSettings(marked);
  expect(all.selected).toEqual([1,2,3]);
  expect(all.removal).toBe("strike");
  const dated = pdfRecord(marked, { ...all, header: 2, highlight: "text" });
  expect(printSettings(dated).header).toBe(2);
  expect(printSettings({ ...dated, pdfGenerations: [3] }).header).toBeNull();
  const clean = pdfRecord(dated, { ...all, include: false, header: 2 });
  expect(printSettings(clean)).toMatchObject({ header: null, removal: "keep" });
  const omitted = pdfRecord(clean, { ...printSettings(clean), removal: "omit" });
  expect(screenplaySource({ ...script, revisions: omitted }, "abc")).toMatchObject({
    fountainText: "abc", pdfRevisions: { removal: "omit", include: false },
  });
  expect(marked.pdfOptions).toBeUndefined();
  expect(dated.pdfGenerations).toBeUndefined();
});

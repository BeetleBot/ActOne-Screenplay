import { describe, expect, it } from "vitest";
import { strToU8, strFromU8, unzipSync, zipSync } from "fflate";
import { packActoneBundle, packActoneBundleAsync, unpackActoneBundle, type ScriptInfo } from "./actone";
import { activationTimestamp, appVersion, newerProject } from "./bundleMetadata";
import { screenplaySource } from "./pdfRevisions";

function draft(id: string, generation: number): ScriptInfo {
  const content = "தமிழ் 🎭\nA";
  return {
    id, name: "Draft", fileName: "files/" + id + ".fountain", content, savedContent: content,
    revisions: {
      version: 1, tracking: true, activeGeneration: generation, dates: { [generation]: "2026-06-12" },
      ranges: [{ from: 0, to: 5, generation }], removals: [], anchors: [{ from: 5, generation }],
      visibleGenerations: [generation], pdfGenerations: [generation], pdfOptions: { header: true },
    },
  };
}

describe("project compatibility", () => {
  it("compares release components numerically and handles older untagged projects", () => {
    expect(newerProject("0.10.0", "0.9.9")).toBe(true);
    expect(newerProject("1.0.0", "1.0.0-rc.2")).toBe(true);
    expect(newerProject("1.0.0-beta.10", "1.0.0-beta.9")).toBe(true);
    for (const version of [undefined, "bad", "0.7.1", "0.8.2+build", "0.8.2-beta"]) {
      expect(newerProject(version, "0.8.2")).toBe(false);
    }
  });

  it("persists IDs after legacy load and refreshes the saving app version", async () => {
    const project = unpackActoneBundle(zipSync({
      "format.json": strToU8('{"version":4,"appVersion":"0.1.0"}'),
      "project.json": strToU8('[{"name":"Draft","file":"files/Draft.fountain"}]'),
      "files/Draft.fountain": strToU8("INT. HOUSE - DAY"),
    }));
    expect(project.appVersion).toBe("0.1.0");
    expect(project.scripts[0].id).toBeTruthy();
    expect(project.scripts[0].revisions).toBeUndefined();
    const saved = unpackActoneBundle(await packActoneBundleAsync(project.scripts, project.settings));
    expect(saved.appVersion).toBe(appVersion);
    expect(saved.scripts).toEqual(project.scripts);
  });

  it("keeps marks with their owner after reorder, rename, deletion and name reuse", () => {
    const original = unpackActoneBundle(packActoneBundle([draft("a", 1), draft("b", 2)], {}));
    expect(original.compatibilityIssue).toBeUndefined();
    const [first, second] = original.scripts;
    const restored = unpackActoneBundle(packActoneBundle([{ ...second, name: "New", fileName: "files/new.fountain" }, first], {}));
    expect(restored.scripts.map(s => s.revisions?.activeGeneration)).toEqual([2, 1]);
    const replacement = { ...first, id: "c", revisions: undefined };
    const final = unpackActoneBundle(packActoneBundle([replacement], {}));
    expect(final.compatibilityIssue).toBeUndefined();
    expect(final.scripts[0].revisions).toBeUndefined();
  });

  it("keeps Original, Blue and Pink separate through reopen, Save As and PDF preparation", async () => {
    const original = { ...draft("original", 1), revisions: undefined };
    const blue = draft("blue", 1);
    const pink = draft("pink", 2);
    pink.revisions!.baselines = [
      { id: "baseline-a", name: "Original", text: "First draft" },
      { id: "baseline-b", name: "Blue", text: "Blue draft" },
    ];
    pink.content += " new";
    pink.revisions!.removals = [{ from: 9, to: 10, generation: 2 }];
    const reopened = unpackActoneBundle(packActoneBundle([original, blue, pink], {}));
    const copy = unpackActoneBundle(await packActoneBundleAsync(reopened.scripts, reopened.settings));
    expect(copy.compatibilityIssue).toBeUndefined();
    expect(copy.scripts[2].revisions?.baselines).toEqual(pink.revisions!.baselines);
    expect(copy.scripts.map(s => s.id)).toEqual(["original", "blue", "pink"]);
    const jobs = copy.scripts.map(s => screenplaySource(s, s.content));
    expect(jobs[0].pdfRevisions).toBeNull();
    expect(jobs[1].pdfRevisions).toMatchObject({ selected: [1], removals: [] });
    expect(jobs[2]).toMatchObject({ fountainText: pink.content,
      pdfRevisions: { selected: [2], removals: pink.revisions!.removals } });
  });

  it("preserves independent mixed-project marks across Save As and removal", () => {
    const blue = draft("blue", 1);
    const pink = draft("pink", 2);
    pink.revisions!.baselines = [
      { id: "baseline-a", name: "Original", text: "First draft" },
      { id: "baseline-b", name: "Blue", text: "Blue draft" },
    ];
    const clean = { ...draft("plain", 3), revisions: undefined };
    const prose = { ...clean, id: "prose", type: "markdown" as const, fileName: "files/Notes.md" };
    const canvas = { ...clean, id: "board", type: "canvas" as const, fileName: "files/Board.excalidraw",
      content: JSON.stringify({ type: "excalidraw", elements: [], files: {} }) };
    const copy = { ...blue, id: "copy", fileName: "files/copy.fountain", revisions: { ...blue.revisions!, tracking: false } };
    const saved = unpackActoneBundle(packActoneBundle([blue, pink, clean, prose, canvas, copy], {}));
    expect(saved.compatibilityIssue).toBeUndefined();
    const reopened = unpackActoneBundle(packActoneBundle(saved.scripts.slice(0, 5).reverse(), saved.settings));
    expect(reopened.compatibilityIssue).toBeUndefined();
    expect(reopened.scripts.map(s => s.revisions?.activeGeneration)).toEqual([undefined, undefined, undefined, 2, 1]);
    expect(reopened.scripts[4].id).toBe("blue");
    expect(unpackActoneBundle(packActoneBundle([], {})).scripts).toEqual([]);
  });

  it("rejects duplicate or unsafe IDs and out-of-bounds marks", () => {
    const first = draft("a", 1);
    expect(() => packActoneBundle([first, { ...first, fileName: "b" }], {})).toThrow();
    expect(() => packActoneBundle([draft("../x", 1)], {})).toThrow();
    expect(() => packActoneBundle([{ ...first, content: "" }], {})).toThrow();
  });
});

describe("revision data recovery", () => {
  it.each(["content", "schema", "id", "orphan", "duplicate", "damaged", "future"])("opens a clean recovery copy for %s", reason => {
    const entries = unzipSync(packActoneBundle([draft("a", 1), draft("b", 2)], {}).slice(4));
    const key = "revisions/b.json";
    if (reason === "content") entries["files/b.fountain"] = strToU8("Changed outside ActOne");
    if (reason === "schema") {
      const record = JSON.parse(strFromU8(entries[key]));
      record.data.version = 2;
      entries[key] = strToU8(JSON.stringify(record));
    }
    if (reason === "id" || reason === "duplicate") {
      const manifest = JSON.parse(strFromU8(entries["project.json"]));
      manifest[1].id = reason === "id" ? "../bad" : "a";
      entries["project.json"] = strToU8(JSON.stringify(manifest));
    }
    if (reason === "orphan") entries["revisions/unknown.json"] = entries[key];
    if (reason === "damaged") entries[key] = strToU8("{");
    if (reason === "future") entries["format.json"] = strToU8('{"version":5,"appVersion":"99.2.0"}');
    const project = unpackActoneBundle(zipSync(entries));
    expect(project.compatibilityIssue).toBeTruthy();
    expect(project.scripts.every(s => s.revisions === undefined)).toBe(true);
    expect(project.scripts[1].content).toBe(strFromU8(entries["files/b.fountain"]));
    if (reason === "future") expect(project.appVersion).toBe("99.2.0");
  });

  it("validates generations, ranges, suggestions, document type and optional fields", () => {
    const script = draft("a", 1);
    for (const override of [
      { anchors: [{ from: 7, generation: 1 }] }, { version: 2 }, { activeGeneration: 0 }, { tracking: 1 }, { visibleGenerations: [9] },
      { dates: { "2": "2026-02-29" } }, { dates: { "9": "unknown" } }, { pdfOptions: [] }, { firstActivatedAt: false },
      { anchors: [{ from: -1, generation: 1 }] }, { removals: [{ from: 5, to: 4, generation: 1 }] },
    ]) {
      expect(() => packActoneBundle([{ ...script, revisions: { ...script.revisions, ...override } } as ScriptInfo], {})).toThrow();
    }
    expect(() => packActoneBundle([{ ...script, type: "markdown" }], {})).toThrow();
  });
});

it("preserves a plain v4 reader's document paths and screenplay bytes", () => {
  const script = draft("pilot", 1);
  const entries = unzipSync(packActoneBundle([script], {}).slice(4));
  const { version, revisionSchema, appVersion: writer } = JSON.parse(strFromU8(entries["format.json"]));
  expect(version).toBe(4);
  expect(revisionSchema).toBe(1);
  expect(writer).toBe(appVersion);
  const [manifest] = JSON.parse(strFromU8(entries["project.json"]));
  expect(manifest).toEqual({ id: "pilot", file: script.fileName, type: "fountain", name: script.name });
  expect(strFromU8(entries[manifest.file])).toEqual(script.content);
});

it.each([
  [-330, "2026-01-01T05:20:00.000+05:30"],
  [480, "2025-12-31T15:50:00.000-08:00"],
  [0, "2025-12-31T23:50:00.000+00:00"],
] as const)("records the offset at activation for UTC offset %i", (offset, expected) => {
  const now = new Date("2025-12-31T23:50:00Z");
  now.getTimezoneOffset = () => offset;
  expect(activationTimestamp(now)).toBe(expected);
});

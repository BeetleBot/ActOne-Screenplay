import { describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { readProject } from "../../utils/fileCore";
import { groupChanges, matchesDraft, previewMarks, readDrafts, verifyExternal, type Draft } from "./comparison";
import { originalPass } from "./management";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../utils/fileCore", () => ({ readProject: vi.fn(), requireNativeFileCore: vi.fn() }));

const pilot: Draft = { id: "pilot", version: 5, text: "one\ntwo", name: "Pilot" };
describe("comparison drafts", () => {
  it.each(["fdx", "fadein", "fountain"])("imports %s with the native parser and rejects moved or disconnected sources", async ext => {
    const path = "C:/drafts/original." + ext;
    vi.mocked(invoke).mockResolvedValueOnce("one\r\ntwo").mockResolvedValueOnce("edited").mockRejectedValueOnce("missing");
    const [draft] = await readDrafts(path);
    expect(draft.text).toEqual(pilot.text);
    expect(invoke).toHaveBeenCalledWith("import_script_content", { path });
    const pair = { original: draft, modified: pilot, target: pilot, formatting: false };
    await expect(verifyExternal(pair)).rejects.toThrow(/changed/);
    await expect(verifyExternal(pair)).rejects.toBe("missing");
    expect(matchesDraft({ ...pilot, version: 6 }, pilot)).toBe(false);
    expect(matchesDraft(undefined, pilot)).toBe(false);
  });

  it("selects individual screenplays from another project without changing membership", async () => {
    const scripts = ["draft.fountain", "notes.md", "other.fountain", "map.excalidraw"].map(fileName => ({
      fileName, name: fileName, content: fileName, savedContent: fileName,
    }));
    vi.mocked(readProject).mockResolvedValue({ scripts, settings: {} });
    const drafts = await readDrafts("A.actone");
    expect(drafts.map(s => s.text)).toEqual(["draft.fountain","other.fountain"]);
    expect(drafts[0].id).not.toEqual(drafts[1].id);
    expect(scripts).toHaveLength(4);
    vi.mocked(readProject).mockResolvedValue({ scripts: [scripts[1]], settings: {} });
    await expect(readDrafts("Prose.actone")).rejects.toThrow(/screenplay/);
    await expect(readDrafts("Notes.md")).rejects.toThrow(/Fountain/);
    vi.mocked(invoke).mockRejectedValueOnce("Malformed XML");
    await expect(readDrafts("Bad.fdx")).rejects.toBe("Malformed XML");
  });

  it("separates replacements from pure deletions, including a deletion at EOF", () => {
    const plan = groupChanges([
      { kind:"delete", originalFrom:0, originalTo:2, modifiedFrom:0, modifiedTo:0, words:1 },
      { kind:"insert", originalFrom:2, originalTo:2, modifiedFrom:0, modifiedTo:3, words:1 },
      { kind:"equal", originalFrom:2, originalTo:6, modifiedFrom:3, modifiedTo:7 },
      { kind:"delete", originalFrom:6, originalTo:10, modifiedFrom:7, modifiedTo:7, words:1 },
    ]);
    expect(plan.changes).toHaveLength(2);
    expect(plan.ranges).toEqual([{ from:0, to:3 }]);
    expect(plan.anchors).toEqual([7]);
    expect(plan.added).toBe(1);
    expect(plan.deleted).toBe(2);
    const revisions = { ...originalPass(), removals: [{ from: 1, to: 4, generation: 1 }] };
    expect(previewMarks(plan, { ...pilot, revisions }, 1)).toEqual({ lines: [1,2], conflicts: revisions.removals });
    expect(groupChanges([]).anchors).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { buildScreenplaySnapshot } from "./screenplaySnapshot";
import type { FountainDocument } from "../parser/FountainParser";

describe("buildScreenplaySnapshot", () => {
  it("builds scenes, nested sections, synopses, characters, and dialogues with stable line ids", () => {
    const doc = {
      lines: [
        { type: "section", raw: "# Act I", text: "Act I", sectionDepth: 1 },
        { type: "section", raw: "## Sequence A", text: "Sequence A", sectionDepth: 2 },
        { type: "scene_heading", raw: "INT. LAB - NIGHT", text: "INT. LAB - NIGHT" },
        { type: "synopsis", raw: "= Testing the core.", text: "Testing the core." },
        { type: "character", raw: "ALICE", text: "ALICE" },
        { type: "parenthetical", raw: "(quietly)", text: "(quietly)" },
        { type: "dialogue", raw: "It works.", text: "It works." },
      ],
      titlePage: { Title: ["Demo"] },
    } as unknown as FountainDocument;

    const snap = buildScreenplaySnapshot({
      scriptId: "script-1",
      doc,
      lineIds: {
        generation: 1,
        revision: 3,
        ids: ["id-1", "id-2", "id-3", "id-4", "id-5", "id-6", "id-7"],
      },
      selection: { from: 40, to: 40 },
    });

    expect(snap).not.toBeNull();
    expect(snap!.sections).toHaveLength(2);
    expect(snap!.sections[1].parentId).toBe(snap!.sections[0].id);
    expect(snap!.scenes).toHaveLength(1);
    expect(snap!.scenes[0].sectionId).toBe(snap!.sections[1].id);
    expect(snap!.synopses).toHaveLength(1);
    expect(snap!.characters).toEqual([
      { name: "ALICE", dialogueCount: 1, lineIds: ["id-5"] },
    ]);
    expect(snap!.dialogues[0].parenthetical).toBe("(quietly)");
    expect(snap!.dialogues[0].lines).toEqual(["It works."]);
  });

  it("groups character cue variants under one normalized character name", () => {
    const doc = {
      lines: [
        { type: "scene_heading", raw: "INT. ROOM - DAY", text: "INT. ROOM - DAY" },
        { type: "character", raw: "COOPER", text: "COOPER" },
        { type: "dialogue", raw: "One.", text: "One." },
        { type: "character", raw: "@COOPER (V.O.)", text: "@COOPER (V.O.)" },
        { type: "dialogue", raw: "Two.", text: "Two." },
        { type: "dualDialogueCharacter", raw: "COOPER (ON PHONE)^", text: "COOPER (ON PHONE)^" },
        { type: "dualDialogue", raw: "Three.", text: "Three." },
      ],
      titlePage: {},
    } as unknown as FountainDocument;
    const snap = buildScreenplaySnapshot({
      scriptId: "script-1",
      doc,
      lineIds: { generation: 1, revision: 1, ids: ["1", "2", "3", "4", "5", "6", "7"] },
    });
    expect(snap!.characters.map((character) => character.name)).toEqual(["COOPER"]);
    expect(snap!.dialogues.map((dialogue) => dialogue.character)).toEqual(["COOPER", "COOPER", "COOPER"]);
  });

  it("returns null when parsed lines and lineIds are out of sync", () => {
    const doc = { lines: [{ type: "action", raw: "Hi", text: "Hi" }] } as unknown as FountainDocument;
    const snap = buildScreenplaySnapshot({
      scriptId: "script-1",
      doc,
      lineIds: { generation: 1, revision: 1, ids: ["id-1", "id-2"] },
    });
    expect(snap).toBeNull();
  });
});

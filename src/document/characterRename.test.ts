import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import {
  characterCueAtPosition,
  characterReplacement,
  createCharacterRenameIndex,
  findCharacterOccurrences,
  validCharacterName,
} from "./characterRename";

describe("character renaming", () => {
  it("renames screenplay elements with their own capitalization, exact cue identities and syntax intact", () => {
    const text = [
      "Title: Arun",
      "Author: Arun",
      "",
      "INT. Arun's ROOM - DAY #12#",
      "",
      "Arun enters. ARUN, 25, pauses. arun smiles. Arunika watches.",
      "",
      "@Arun (V.O.)",
      "(looking at Arun)",
      "Is Arun there?",
      "",
      "ARUN (CONT'D) ^",
      "Arun!",
      "",
      "ARUN KUMAR",
      "Where is Arun?",
      "",
      "= Arun remembers",
      "[[cast: Arun, Arun Kumar]]",
      "[[marker red: Arun returns]]",
      "/* Arun stays\nwith arun. */",
    ].join("\n");
    const state = EditorState.create({ doc: text });
    const index = createCharacterRenameIndex(state.doc);
    expect(index.names).toEqual(["ARUN", "ARUN KUMAR"]);
    const occurrences = findCharacterOccurrences(index, "Arun");
    const changes = occurrences.map((occurrence) => ({
      from: occurrence.from,
      to: occurrence.to,
      insert: characterReplacement(occurrence, "RAM"),
    }));
    const result = state.update({ changes }).state.doc.toString();
    expect(result).toBe(
      text
        .replace("INT. Arun's", "INT. RAM's")
        .replace("Arun enters. ARUN, 25, pauses. arun smiles.", "Ram enters. RAM, 25, pauses. ram smiles.")
        .replace("@Arun (V.O.)", "@RAM (V.O.)")
        .replace("(looking at Arun)", "(looking at Ram)")
        .replace("Is Arun there?", "Is Ram there?")
        .replace("ARUN (CONT'D) ^", "RAM (CONT'D) ^")
        .replace("Arun!", "Ram!")
        .replace("Where is Arun?", "Where is Ram?")
        .replace("= Arun remembers", "= Ram remembers")
        .replace("[[cast: Arun, Arun Kumar]]", "[[cast: Ram, Arun Kumar]]")
        .replace("[[marker red: Arun returns]]", "[[marker red: Ram returns]]")
        .replace("/* Arun stays\nwith arun. */", "/* Ram stays\nwith ram. */"),
    );
    expect(new Set(occurrences.map((occurrence) => occurrence.group))).toEqual(
      new Set(["Scene headings", "Action", "Character cues", "Parentheticals", "Dialogue", "Notes & tags"]),
    );
    expect(characterCueAtPosition(state, text.indexOf("(V.O.)"))).toBe("ARUN");
    expect(characterCueAtPosition(state, text.indexOf("Arunika"))).toBeNull();
  });

  it("matches complete Unicode and multi-word names using source positions without consuming notes or scene numbers", () => {
    const text =
      "INT. ROOM - DAY #RAM#\n\n😀 Dr. Ram waits. Dr. Rams leaves. DR.  RAM shouts.\nDr. [[note]] Ram runs.\n\nDR. RAM\nHi.";
    const state = EditorState.create({ doc: text });
    const index = createCharacterRenameIndex(state.doc);
    const hits = findCharacterOccurrences(index, "Dr. Ram");
    expect(hits.map((hit) => state.doc.sliceString(hit.from, hit.to))).toEqual(["Dr. Ram", "DR.  RAM", "DR. RAM"]);
    expect(findCharacterOccurrences(index, "RAM").map((hit) => hit.text)).toEqual(["Ram", "RAM", "Ram"]);
    expect(characterCueAtPosition(state, text.indexOf("DR. RAM") + 5)).toBe("DR. RAM");
    expect(characterReplacement(hits[2], "குமார்")).toBe("@குமார்");
    expect(validCharacterName("Dr. Ram")).toBe(true);
    expect(validCharacterName("RAM\nEXT. HOUSE")).toBe(false);
  });
});

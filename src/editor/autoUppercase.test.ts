import { EditorState, type TransactionSpec } from "@codemirror/state";
import { history, redo, undo } from "@codemirror/commands";
import { describe, expect, it } from "vitest";
import { autoUppercaseExtension } from "./autoUppercase";
import { lineTypesField, LINE_TRANSITION, LINE_CHARACTER } from "./fountainSyntax";

function editor(doc = "", anchor = doc.length) {
  const target = {
    state: EditorState.create({
      doc,
      selection: { anchor },
      extensions: [history(), lineTypesField, autoUppercaseExtension],
    }),
    dispatch(spec: TransactionSpec) {
      target.state = target.state.update(spec).state;
    },
  };
  return target;
}

function typeText(target: ReturnType<typeof editor>, text: string, userEvent = "input.type") {
  for (const character of text) {
    const { from, to } = target.state.selection.main;
    target.dispatch({
      changes: { from, to, insert: character },
      selection: { anchor: from + character.length },
      userEvent,
    });
  }
}

describe("automatic screenplay capitalization", () => {
  it.each([
    ["int. arun's room - day", "INT. ARUN'S ROOM - DAY"],
    ["ext. beach - night", "EXT. BEACH - NIGHT"],
    ["int/ext. car - day", "INT/EXT. CAR - DAY"],
    [".another place", ".ANOTHER PLACE"],
    ["@arun (v.o.)", "@ARUN (V.O.)"],
    ["@arun ^", "@ARUN ^"],
    ["!!close up on arun", "!!CLOSE UP ON ARUN"],
    ["cut to:", "CUT TO:"],
    ["> dissolve to:", "> DISSOLVE TO:"],
    ["> fade out.", "> FADE OUT."],
  ])("stores uppercase text for %s as it is written", (typed, expected) => {
    const target = editor();
    typeText(target, typed);
    expect(target.state.doc.toString()).toBe(expected);
    expect(target.state.selection.main.head).toBe(expected.length);
  });

  it("keeps action, dialogue, ordinary words, centered text and title-page data in their original case", () => {
    for (const text of [
      "Into the room.",
      "extra time passes.",
      "Arun enters.",
      "!int. is written here",
      "~a song",
      ">The End<",
      "He walks to:",
      "Title: A Mixed Case Title",
    ]) {
      const target = editor();
      typeText(target, text);
      expect(target.state.doc.toString()).toBe(text);
    }
    const target = editor("Title: My Film\nAuthor: Jane\n\n@ARUN\n");
    typeText(target, "int. is not a scene here.");
    expect(target.state.doc.toString().endsWith("int. is not a scene here.")).toBe(true);
    expect(target.state.field(lineTypesField)[3]).toBe(LINE_CHARACTER);
  });

  it("preserves notes, boneyards, scene-number identifiers and markup while capitalizing scene text", () => {
    const target = editor();
    typeText(target, "int. **arun's room** - day #a12# [[marker red: Arun enters]]");
    expect(target.state.doc.toString()).toBe("INT. **ARUN'S ROOM** - DAY #a12# [[marker red: Arun enters]]");
    const boneyard = editor("/* deleted ideas\n\n");
    typeText(boneyard, "int. a room");
    expect(boneyard.state.doc.toString()).toBe("/* deleted ideas\n\nint. a room");
    const midLine = editor("INT. ROOM # - DAY", "INT. ROOM #".length);
    typeText(midLine, "a12#");
    expect(midLine.state.doc.toString()).toBe("INT. ROOM #a12# - DAY");
  });

  it("capitalizes pasted screenplay elements while preserving the surrounding dialogue and action", () => {
    const target = editor();
    const text =
      "int. room - day\n\n@arun (v.o.)\nHello, Ram.\n\n!!close on the door\n\n> fade to black\n\nArun enters.";
    target.dispatch({
      changes: { from: 0, insert: text },
      selection: { anchor: text.length },
      userEvent: "input.paste",
    });
    expect(target.state.doc.toString()).toBe(
      "INT. ROOM - DAY\n\n@ARUN (V.O.)\nHello, Ram.\n\n!!CLOSE ON THE DOOR\n\n> FADE TO BLACK\n\nArun enters.",
    );
    expect(undo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe("");
  });

  it("finishes an ambiguous forced transition on leaving its line, without changing a centered line", () => {
    const target = editor();
    typeText(target, "> fade to black");
    expect(target.state.doc.toString()).toBe("> fade to black");
    typeText(target, "\n\n");
    expect(target.state.doc.toString()).toBe("> FADE TO BLACK\n\n");
    expect(target.state.field(lineTypesField)[0]).toBe(LINE_TRANSITION);
    const centered = editor();
    typeText(centered, "> A title in mixed case <\n");
    expect(centered.state.doc.toString()).toBe("> A title in mixed case <\n");
  });

  it("keeps the caret in the middle of a line, including Unicode case expansion, and preserves undo/redo", () => {
    const target = editor("@ARUN", 3);
    typeText(target, "ß");
    expect(target.state.doc.toString()).toBe("@ARSSUN");
    expect(target.state.selection.main.head).toBe(5);
    expect(undo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe("@ARUN");
    expect(redo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe("@ARSSUN");
    expect(target.state.selection.main.head).toBe(5);
  });

  it("defers IME input until commit and leaves imported/programmatic text unchanged", () => {
    const target = editor("@arun\nhello there", 5);
    expect(target.state.doc.toString()).toBe("@arun\nhello there");
    typeText(target, "é", "input.type.compose.start");
    expect(target.state.doc.toString()).toBe("@aruné\nhello there");
    target.dispatch({ userEvent: "input.commit-uppercase" });
    expect(target.state.doc.toString()).toBe("@ARUNÉ\nhello there");
    const imported = editor();
    imported.dispatch({ changes: { from: 0, insert: "int. room - day\n\n@arun" } });
    expect(imported.state.doc.toString()).toBe("int. room - day\n\n@arun");
  });
});

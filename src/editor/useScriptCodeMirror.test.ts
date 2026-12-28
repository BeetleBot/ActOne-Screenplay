import { describe, it, expect } from "vitest";
import { history, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { fountainParenHandler } from "./useScriptCodeMirror";
import { EditorState } from "@codemirror/state";
import { lineTypesField, LINE_CHARACTER, LINE_DIALOGUE } from "./fountainSyntax";

describe("useScriptCodeMirror extensions & behaviors", () => {
  it("computes lineTypesField correctly within Fountain state", () => {
    const text = "EXT. HOUSE - DAY\n\nJOHN\nHello world.";
    const state = EditorState.create({
      doc: text,
      extensions: [lineTypesField],
    });

    const types = state.field(lineTypesField);
    expect(types).toBeDefined();
    expect(types[0]).toBe(10);
    expect(types[2]).toBe(LINE_CHARACTER);
    expect(types[3]).toBe(LINE_DIALOGUE);
  });
});

it.each([true, false])("returns to dialogue with pairing set to %s in one undo step", pair => {
  const doc = "MAYA\nHello.\n\n";
  const view = new EditorView({
    state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [lineTypesField, history()] }),
  });
  try {
    expect(fountainParenHandler(view, pair)).toBe(true);
    expect(view.state.doc.toString()).toBe("MAYA\nHello.\n" + (pair ? "()" : "("));
    expect(view.state.selection.main.head).toBe(doc.length);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  } finally {
    view.destroy();
  }
});

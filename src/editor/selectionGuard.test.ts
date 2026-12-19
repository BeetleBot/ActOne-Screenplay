import { EditorSelection, EditorState, StateEffect } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { autoContdField } from "./autoContd";
import { lineTypesField } from "./fountainSyntax";
import { ghostSuggestionField } from "./inlineAutocomplete";
import { selectionGuard } from "./selectionGuard";

function editor(lines: number) {
  return EditorState.create({
    doc: Array.from({ length: lines }, (_, i) => i === 4 ? "===" : "Action").join("\n"),
    selection: { anchor: 5, head: 2 },
    extensions: [selectionGuard, ghostSuggestionField, lineTypesField, autoContdField, EditorState.allowMultipleSelections.of(true)],
  });
}

describe("editor selection guard", () => {
  it.each([11, 40])("survives invalid pointer selections in a %i-line document", lines => {
    const state = editor(lines);
    for (const selection of [{ anchor: NaN }, { anchor: 1, head: NaN }, { anchor: -1 }, { anchor: 0.5 }]) {
      const next = state.update({ selection, userEvent: "select.pointer" }).state;
      expect(next.selection.eq(state.selection)).toBe(true);
      expect(next.doc.lineAt(next.selection.main.head).number).toBe(1);
    }
    const valid = EditorSelection.create([EditorSelection.cursor(1), EditorSelection.range(8, 6)], 1);
    expect(state.update({ selection: valid }).state.selection.eq(valid)).toBe(true);
  });

  it("retains edits and maps the prior selection when a new endpoint is invalid", () => {
    const state = editor(11);
    const effect = StateEffect.define<boolean>().of(true);
    const tr = state.update({
      changes: { from: 0, to: state.doc.length, insert: "A" },
      selection: { anchor: NaN }, effects: effect, userEvent: "input.type",
    });
    expect(tr.state.doc.toString()).toBe("A");
    expect(tr.state.selection.eq(state.selection.map(tr.changes))).toBe(true);
    expect(tr.effects).toContain(effect);
    expect(tr.isUserEvent("input.type")).toBe(true);
  });
});

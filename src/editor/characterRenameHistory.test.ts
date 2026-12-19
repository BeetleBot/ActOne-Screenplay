import { EditorState, type TransactionSpec } from "@codemirror/state";
import { EditorView, type ViewUpdate } from "@codemirror/view";
import { history, isolateHistory, redo, undo } from "@codemirror/commands";
import { expect, it } from "vitest";
import {
  applyCharacterRenameMetadata,
  characterRenameHistory,
  characterRenameMetadataEffect,
  createCharacterRenameMetadata,
} from "./characterRenameHistory";

it("keeps profile, relationship, gender, legacy tags and text changes in one undo and redo step", () => {
  const initial = {
    characterProfiles: {
      "script.fountain": {
        ARUN: { color: "red", gender: "male" },
        PRIYA: { relationships: [{ target: "ARUN", type: "friend" }] },
      },
      "other.fountain": { ARUN: { color: "blue" } },
    },
    genders: { "script.fountain": { ARUN: "male" } },
    productionTags: {
      "script.fountain": {
        definitions: [{ id: "cast", type: "cast", name: "Arun" }],
        tags: [{ definitionId: "cast", range: [5, 8] }],
      },
    },
  };
  let settings: Record<string, unknown> = initial;
  const editor = {
    state: EditorState.create({
      doc: "ARUN\nHi!",
      extensions: [
        history(),
        characterRenameHistory((metadata) => {
          settings = applyCharacterRenameMetadata(settings, metadata);
        }),
      ],
    }),
    dispatch(spec: TransactionSpec) {
      const transaction = editor.state.update(spec);
      editor.state = transaction.state;
      for (const listener of editor.state.facet(EditorView.updateListener))
        listener({ transactions: [transaction] } as ViewUpdate);
    },
  };
  const changes = editor.state.changes({ from: 0, to: 4, insert: "RAM" });
  const metadata = createCharacterRenameMetadata(
    settings,
    "file",
    "script.fountain",
    "Arun",
    "Ram",
    changes,
    { type: "character", values: ["ARUN"] },
    true,
  );
  editor.dispatch({
    changes,
    effects: characterRenameMetadataEffect.of(metadata),
    annotations: isolateHistory.of("full"),
    userEvent: "input.rename-character",
  });
  expect(editor.state.doc.toString()).toBe("RAM\nHi!");
  expect(settings.characterProfiles).toEqual({
    "script.fountain": {
      RAM: { color: "red", gender: "male" },
      PRIYA: { relationships: [{ target: "RAM", type: "friend" }] },
    },
    "other.fountain": { ARUN: { color: "blue" } },
  });
  expect(settings.genders).toEqual({ "script.fountain": { RAM: "male" } });
  expect(settings.productionTags).toEqual({
    "script.fountain": {
      definitions: [{ id: "cast", type: "cast", name: "RAM" }],
      tags: [{ definitionId: "cast", range: [4, 7] }],
    },
  });
  expect(metadata.timeline?.after.values).toEqual(["RAM"]);
  expect(undo(editor)).toBe(true);
  expect(editor.state.doc.toString()).toBe("ARUN\nHi!");
  expect(settings).toEqual(initial);
  expect(redo(editor)).toBe(true);
  expect(editor.state.doc.toString()).toBe("RAM\nHi!");
  expect(settings.genders).toEqual({ "script.fountain": { RAM: "male" } });
});

it("preserves existing profile fields on an intentional merge and retains the original profile for a partial rename", () => {
  const settings = {
    characterProfiles: { "script.fountain": { ARUN: { color: "red", role: "lead" }, RAM: { color: "blue" } } },
  };
  const state = EditorState.create({ doc: "ARUN" });
  const changes = state.changes({ from: 0, to: 4, insert: "RAM" });
  const partial = createCharacterRenameMetadata(
    settings,
    "f",
    "script.fountain",
    "Arun",
    "Ram",
    changes,
    { type: "default", values: [] },
    false,
  );
  expect(applyCharacterRenameMetadata(settings, partial)).toEqual(settings);
  const merge = createCharacterRenameMetadata(
    settings,
    "f",
    "script.fountain",
    "Arun",
    "Ram",
    changes,
    { type: "default", values: [] },
    true,
  );
  expect(applyCharacterRenameMetadata(settings, merge)).toEqual({
    characterProfiles: { "script.fountain": { RAM: { color: "blue", role: "lead" } } },
  });
});

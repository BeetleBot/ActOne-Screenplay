import { EditorState } from "@codemirror/state";
import { it, expect } from "vitest";
import { marks, setMarks, pluginMarks, scriptActions } from "./contributions";
import type { Plugin } from "./registry";

it("rejects stale revisions, malformed data, and unsafe ranges and strips plugin styling", () => {
  const value = marks(
    [
      { revision: 1, rangesJson: '[{"from":0,"to":2}]' },
      { revision: 2, rangesJson: "{" },
      {
        revision: 2,
        rangesJson: JSON.stringify([
          null,
          { from: -1, to: 1 },
          { from: 1, to: 4 },
          { from: 1, to: 1 },
          { from: 0, to: 1, message: "<b>", style: "display:none" },
        ]),
      },
    ],
    2,
    3,
  );
  expect(value.size).toBe(1);
  expect(value.iter().value?.spec.attributes).toEqual({
    title: "<b>",
    style: "text-decoration: underline wavy currentColor",
  });
  const state = EditorState.create({ doc: "abc", extensions: [pluginMarks] }).update({
    effects: setMarks.of(value),
  }).state;
  expect(state.field(pluginMarks).size).toBe(1);
  expect(state.update({ changes: { from: 0, insert: "x" } }).state.field(pluginMarks).size).toBe(0);
});
it("bounds the number of marks", () => {
  expect(marks([{ revision: 0, rangesJson: JSON.stringify(Array(210).fill({ from: 0, to: 1 })) }], 0, 1).size).toBe(
    200,
  );
});
it("keeps conflicting commands available without shortcuts and excludes faulted plugins", () => {
  const shortcut = "Ctrl+Alt+Shift+J";
  const plugin: Plugin = {
    id: "one",
    source: "Local",
    enabled: true,
    error: null,
    status: "Enabled",
    manifest: {
      scope: "script",
      name: "One",
      description: "",
      version: "1",
      permissions: [],
      commands: [{ title: "Run", id: "run", shortcut }],
    },
  };
  expect(scriptActions([plugin, { ...plugin, status: "Faulted" }]).map((a) => a.shortcut)).toEqual([shortcut]);
  expect(scriptActions([plugin, { ...plugin, id: "two" }]).map((a) => a.shortcut)).toEqual([undefined, undefined]);
});

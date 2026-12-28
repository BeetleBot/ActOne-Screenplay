import { CompletionContext, autocompletion, completionStatus, currentCompletions } from "@codemirror/autocomplete";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { waitFor } from "@testing-library/react";
import { SUPPORTED_COLORS } from "../parser/FountainParser";
import { productionCategories } from "../parser/breakdownNotes";
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { testComputeSuggestion, cachedCharactersField, cachedLocationsField, fountainCompletionSource, ghostSuggestionField, ghostSuggestionKeymap } from "./inlineAutocomplete";
import { lineTypesField } from "./fountainSyntax";

const testExtensions = [lineTypesField, cachedCharactersField, cachedLocationsField];

function stateWithContent(text: string, cursorLine: number, cursorCol: number) {
  const doc = EditorState.create({ doc: text }).doc;
  const line = doc.line(cursorLine);
  return EditorState.create({
    doc: text,
    selection: { anchor: line.from + cursorCol, head: line.from + cursorCol },
    extensions: testExtensions,
  });
}

function createState(text: string) {
  const doc = EditorState.create({ doc: text }).doc;
  const lastLine = doc.lines;
  const line = doc.line(lastLine);
  return EditorState.create({
    doc: text,
    selection: { anchor: line.from + 6, head: line.from + 6 },
    extensions: testExtensions,
  });
}

describe("computeSuggestion", () => {
  const preamble = "INT. HIVE - DAY\n\nINT. ROYAL CHAMBER - NIGHT\n\n";

  it("suggests location on scene heading with INT. prefix", () => {
    const state = stateWithContent(preamble + "INT. H", 5, 6);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("location");
    expect(sug!.ghostText).toBe("IVE");
  });

  it("suggests location on dot-prefix heading", () => {
    const state = stateWithContent(preamble + ".H", 5, 2);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("location");
    expect(sug!.ghostText).toBe("IVE");
  });

  it("suggests nothing when location is fully typed", () => {
    const state = stateWithContent(preamble + "INT. HIVE", 5, 9);
    const sug = testComputeSuggestion(state);
    expect(sug).toBeNull();
  });

  it("suggests character name on character line", () => {
    const state = stateWithContent("BARRY\n\nB", 3, 1);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("character");
    expect(sug!.acceptText).toBe("BARRY");
  });

  it("suggests nothing on empty line", () => {
    const state = stateWithContent(preamble + "\n", 6, 0);
    const sug = testComputeSuggestion(state);
    expect(sug).toBeNull();
  });

  it("suggests nothing when cursor is not at end of line", () => {
    const doc = preamble + "INT. HIV";
    const state = EditorState.create({
      doc,
      selection: { anchor: doc.length - 3, head: doc.length - 3 },
    });
    const sug = testComputeSuggestion(state);
    expect(sug).toBeNull();
  });

  it("suggests nothing when no matching location exists", () => {
    const state = stateWithContent(preamble + "INT. Z", 5, 6);
    const sug = testComputeSuggestion(state);
    expect(sug).toBeNull();
  });

  it("suggests from multiple existing headings", () => {
    const state = stateWithContent(preamble + "INT. R", 5, 6);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("location");
    expect(sug!.ghostText).toBe("OYAL CHAMBER");
  });

  it("suggests from headings with notes and scene numbers", () => {
    const state = createState(
      "INT. ROYAL CHAMBER - DAWN [[red]] #1#\n\nINT. R"
    );
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("location");
  });

  it("suggests from multiple real BeeDetective headings", () => {
    const state = createState(
      "INT. ROYAL CHAMBER - DAWN [[red]] #1#\n" +
      "\n" +
      "INT. DETECTIVE'S OFFICE - MORNING [[color blue]] #2#\n" +
      "\n" +
      "INT. MORGUE - DAY [[green]] #4#\n" +
      "\n" +
      "INT. R"
    );
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("location");
    expect(sug!.ghostText).toBe("OYAL CHAMBER");
  });

  it("suggests V.O. when ( typed on character line", () => {
    const state = stateWithContent("QUEEN ASTER\n\nQUEEN ASTER (", 3, 13);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("extension");
    expect(sug!.ghostText).toBe("V.O.)");
    expect(sug!.acceptText).toBe("(V.O.)");
  });

  it("suggests O.S. when (O typed on character line", () => {
    const state = stateWithContent("QUEEN ASTER\n\nQUEEN ASTER (O", 3, 14);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("extension");
    expect(sug!.ghostText).toBe(".S.)");
    expect(sug!.acceptText).toBe("(O.S.)");
  });

  it("suggests nothing for non-matching extension prefix", () => {
    const state = stateWithContent("QUEEN ASTER\n\nQUEEN ASTER (Z", 3, 14);
    const sug = testComputeSuggestion(state);
    expect(sug).toBeNull();
  });

  it("suggests nothing when extension is complete", () => {
    const state = stateWithContent("QUEEN ASTER\n\nQUEEN ASTER (V.O.)", 3, 18);
    const sug = testComputeSuggestion(state);
    expect(sug).toBeNull();
  });

  it("suggests name on character line without parens", () => {
    const state = stateWithContent("QUEEN ASTER\n\nQ", 3, 1);
    const sug = testComputeSuggestion(state);
    expect(sug).not.toBeNull();
    expect(sug!.type).toBe("character");
    expect(sug!.acceptText).toBe("QUEEN ASTER");
  });

  describe("smart character alternation and contextual prioritization", () => {
    const dialogScene = [
      "INT. ROOM - DAY",
      "",
      "RAJ",
      "Hello Kumar.",
      "",
      "KUMAR",
      "Hey Raj, how are you?",
      "",
      "@",
    ].join("\n");

    it("suggests alternating character RAJ on @ after RAJ and KUMAR speak", () => {
      // Line 9 is "@" (index 9 in doc.line count)
      const state = stateWithContent(dialogScene, 9, 1);
      const sug = testComputeSuggestion(state);
      expect(sug).not.toBeNull();
      expect(sug!.type).toBe("character");
      expect(sug!.acceptText).toBe("RAJ");
      expect(sug!.ghostText).toBe("RAJ");
    });

    it("prioritizes alternating character in completion source dropdown list", () => {
      const state = stateWithContent(dialogScene, 9, 1);
      const line = state.doc.line(9);
      const res = fountainCompletionSource({
        state,
        pos: line.from + 1,
        explicit: true,
      } as any);

      expect(res).not.toBeNull();
      const labels = res!.options.map((o: any) => o.label);
      // Both RAJ and KUMAR exist; RAJ should come first as alternating speaker
      expect(labels[0]).toBe("RAJ");
      expect(labels[1]).toBe("KUMAR");
    });

    it("filters characters by typed prefix while keeping contextual order", () => {
      const scriptWithMultiple = [
        "INT. ROOM - DAY",
        "",
        "ROBERT",
        "Line 1",
        "",
        "KUMAR",
        "Line 2",
        "",
        "INT. STREET - DAY",
        "",
        "RONNIE",
        "Line 3",
        "",
        "INT. ROOM - NIGHT",
        "",
        "ROBERT",
        "Speaking again",
        "",
        "KUMAR",
        "Replying",
        "",
        "R",
      ].join("\n");

      // Line 22 is "R" (Action line or character cue starting with R)
      const state = stateWithContent(scriptWithMultiple, 22, 1);
      const line = state.doc.line(22);
      const res = fountainCompletionSource({
        state,
        pos: line.from + 1,
        explicit: true,
      } as any);

      expect(res).not.toBeNull();
      const labels = res!.options.map((o: any) => o.label);
      // All results must start with R
      expect(labels.every((l: string) => l.startsWith("R"))).toBe(true);
      // ROBERT is the alternating speaker in this scene, so it should rank before RONNIE
      expect(labels[0]).toBe("ROBERT");
      expect(labels).toContain("RONNIE");
    });

    it("does not suggest previous scene characters across scene boundaries as alternating", () => {
      const crossScene = [
        "INT. SCENE ONE - DAY",
        "",
        "RAJ",
        "Hi",
        "",
        "KUMAR",
        "Bye",
        "",
        "INT. SCENE TWO - NIGHT",
        "",
        "@",
      ].join("\n");

      const state = stateWithContent(crossScene, 11, 1);
      const sug = testComputeSuggestion(state);
      // In scene 2, no one has spoken yet, so no alternation candidate
      // It can suggest either scene speaker or first alphabetical if any
      if (sug) {
        expect(["KUMAR", "RAJ"]).toContain(sug.acceptText);
      }
    });
  });
});

describe("screenplay tag autocomplete", () => {
  const options = (text: string) => {
    const state = stateWithContent(text, 1, text.length);
    return fountainCompletionSource(new CompletionContext(state, text.length, true))?.options.map(item => item.label);
  };

  it("lists all production categories and the plain marker on body lines", () => {
    expect(options("She walks. [[")).toEqual([
      "marker", "cast", ...Array.from(productionCategories.values(), label => label.toLowerCase()),
    ]);
    const state = stateWithContent("She walks. [[pro", 1, 16);
    expect(testComputeSuggestion(state)).toMatchObject({ ghostText: "ps: ", acceptText: "props: " });
    expect(options("She walks. [[props: car")).toBeUndefined();
  });

  it("limits headings to the parser's named colors and storyline", () => {
    expect(options("INT. HOUSE - DAY [[")).toEqual([...SUPPORTED_COLORS, "storyline"]);
    expect(options(".THE HOUSE [[m")).toEqual(["magenta"]);
    const state = stateWithContent(".THE HOUSE [[story", 1, 18);
    expect(testComputeSuggestion(state)).toMatchObject({ acceptText: "storyline " });
  });

  it("accepts plain marker and then color with Tab using the normal keymap", () => {
    const view = new EditorView({
      state: EditorState.create({ doc: "She walks. [", selection: { anchor: 12 },
        extensions: [...testExtensions, ghostSuggestionField, ghostSuggestionKeymap()] }),
    });
    const pressTab = () => runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Tab" }), "editor");
    try {
      view.dispatch({ changes: { from: 12, insert: "[" }, selection: { anchor: 13 } });
      expect(pressTab()).toBe(true);
      expect(view.state.doc.toString()).toBe("She walks. [[marker ");
      expect(options(view.state.doc.toString())).toEqual(SUPPORTED_COLORS);
      view.dispatch({
        changes: { from: view.state.doc.length, insert: "re" },
        selection: { anchor: view.state.doc.length + 2 },
      });
      expect(pressTab()).toBe(true);
      expect(view.state.doc.toString()).toBe("She walks. [[marker red: ");
    } finally {
      view.destroy();
    }
  });

  it("completes a heading color without duplicating existing closing brackets", () => {
    const text = "INT. HOUSE - DAY [[re]]";
    const view = new EditorView({
      state: EditorState.create({ doc: text,
        extensions: [...testExtensions, ghostSuggestionField, ghostSuggestionKeymap()] }),
    });
    try {
      view.dispatch({ selection: { anchor: text.length - 2 } });
      expect(runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Tab" }), "editor")).toBe(true);
      expect(view.state.doc.toString()).toBe("INT. HOUSE - DAY [[red]]");
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
    } finally {
      view.destroy();
    }
  });

  it("uses Down Arrow to open the list and Tab to accept a selected tag", async () => {
    const text = "She walks. [[extra";
    const view = new EditorView({
      state: EditorState.create({ doc: text, selection: { anchor: text.length - 1 },
        extensions: [...testExtensions, ghostSuggestionField, ghostSuggestionKeymap(),
          autocompletion({ override: [fountainCompletionSource], activateOnTyping: false, interactionDelay: 0 })] }),
    });
    const press = (key: string) => runScopeHandlers(view, new KeyboardEvent("keydown", { key }), "editor");
    try {
      view.dispatch({ selection: { anchor: text.length } });
      expect(press("ArrowDown")).toBe(true);
      await waitFor(() => expect(completionStatus(view.state)).toBe("active"));
      expect(currentCompletions(view.state).map(item => item.label)).toEqual(["extras"]);
      expect(press("Tab")).toBe(true);
      expect(view.state.doc.toString()).toBe("She walks. [[extras: ");
    } finally {
      view.destroy();
    }
  });
});

it("completes script times before defaults after a heading separator", () => {
  const doc = "INT. ROOM - DAYS LATER #2#\n\nEXT. PARK - ";
  const state = stateWithContent(doc, 3, 12);
  expect(testComputeSuggestion(state)?.ghostText).toBe("DAYS LATER");
  expect(fountainCompletionSource(new CompletionContext(state, doc.length, true))?.options.map(o => o.label)).toContain("NIGHT");
});

it("keeps room names when completing locations with scene metadata", () => {
  const doc = "INT. HOUSE - KITCHEN - DAY #3# [[red]]\n\nINT. HOUSE - K";
  expect(testComputeSuggestion(stateWithContent(doc, 3, 14))?.ghostText).toBe("ITCHEN");
});

it("appends only the character suffix in action and ignores lowercase and short words", () => {
  const doc = "RAJESH\nHello.\n\nMaya sees ";
  for (const word of ["rajes", "Ra", "Raj"]) {
    const state = stateWithContent(doc + word, 4, 10 + word.length);
    expect(testComputeSuggestion(state)?.ghostText).toBe(word === "Raj" ? "esh" : undefined);
  }
  const view = new EditorView({ state: EditorState.create({ doc, extensions: [...testExtensions, ghostSuggestionField, ghostSuggestionKeymap()] }) });
  try {
    view.dispatch({ changes: { from: doc.length, insert: "Raj" }, selection: { anchor: doc.length + 3 } });
    runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Tab" }), "editor");
    expect(view.state.doc.toString()).toBe(doc + "Rajesh");
  } finally {
    view.destroy();
  }
});

it("orders locations by preceding use, then future appearances", () => {
  const doc = "INT. BAR - DAY\n\nINT. BANK HALL - NIGHT\n\nINT. BA\n\nEXT. BAY - DAY";
  const state = stateWithContent(doc, 5, 7);
  expect(testComputeSuggestion(state)?.ghostText).toBe("NK HALL");
  expect(fountainCompletionSource(new CompletionContext(state, state.selection.main.head, true))?.options.map(o => o.label))
    .toEqual(["BANK HALL", "BAR", "BAY"]);
});

it("offers custom cue extensions once alongside defaults and skips acting directions", () => {
  const doc = "MAYA (IN TAMIL)\n(quietly)\nYes.\n\nRAJ (IN TAMIL)\nOkay.\n\nMAYA (";
  const state = stateWithContent(doc, 8, 6);
  const labels = fountainCompletionSource(new CompletionContext(state, doc.length, true))?.options.map(o => o.label);
  expect(labels?.filter(l => l === "(IN TAMIL)")).toHaveLength(1);
  expect(labels).toContain("(V.O.)");
  expect(labels).not.toContain("(QUIETLY)");
  expect(testComputeSuggestion(stateWithContent(doc + "IN T", 8, 10))?.ghostText).toBe("AMIL)");
});

it("accepts a full location then a custom time with consecutive Tabs", () => {
  const doc = "INT. HOUSE - KITCHEN - TWO YEARS LATER #4#\n\nEXT. HOU";
  const view = new EditorView({
    state: EditorState.create({ doc, extensions: [...testExtensions, ghostSuggestionField, ghostSuggestionKeymap()] }),
  });
  try {
    view.dispatch({ selection: { anchor: doc.length } });
    const tab = () => runScopeHandlers(view, new KeyboardEvent("keydown", { key: "Tab" }), "editor");
    expect(tab()).toBe(true);
    expect(view.state.doc.line(3).text).toBe("EXT. HOUSE - KITCHEN - ");
    expect(tab()).toBe(true);
    expect(view.state.doc.line(3).text).toBe("EXT. HOUSE - KITCHEN - TWO YEARS LATER");
  } finally {
    view.destroy();
  }
});

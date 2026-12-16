import { describe, expect, it } from "vitest";
import { parseScreenplay } from "../parser";
import { parseBreakdownNote } from "../parser/breakdownNotes";
import { breakdownCsv, buildBreakdowns } from "./breakdowns";

describe("production breakdowns", () => {
  const text = [
    "INT. HOUSE - DAY #12A# [[cast: Deepak, Yaazhini]]",
    "",
    "Deepak spots Yaazhini by the door. [[props: Car keys, Taxi]]",
    "[[breakdown prop: Car keys]] [[breakdown cast: Yaazhini]]",
    "/* [[breakdown prop: Hidden item]] */",
    "",
    "DEEPAK (O.S.)",
    "[[props: Car keys]]",
    "[[note]]",
    "Hello.",
    "",
    "UNUSED CUE",
    "",
    "EXT. ROAD - NIGHT",
    "",
    "A car stalls. [[breakdown Picture Vehicles: Taxi]]",
  ].join("\n");
  const { lines } = parseScreenplay(text);

  it("lists speaking cues and manual cast notes with scene labels and department elements", () => {
    const reports = buildBreakdowns(lines);
    expect(reports.find(report => report.id === "cast")?.rows).toEqual([
      ["DEEPAK", "12A", "INT. HOUSE - DAY"],
      ["YAAZHINI", "12A", "INT. HOUSE - DAY"],
    ]);
    expect(reports.find(report => report.id === "production-prop")?.rows).toEqual([
      ["Car keys", "12A", "INT. HOUSE - DAY"],
      ["Taxi", "12A", "INT. HOUSE - DAY"],
    ]);
    expect(reports.find(report => report.label === "Picture Vehicles")?.rows).toEqual([
      ["Taxi", "2", "EXT. ROAD - NIGHT"],
    ]);
    expect(reports.find(report => report.id === "times")?.rows).toEqual([
      ["DAY", "12A", "INT. HOUSE - DAY"], ["NIGHT", "2", "EXT. ROAD - NIGHT"],
    ]);
  });

  it("does not infer cast from action and attaches older tags using their stored offsets", () => {
    const reports = buildBreakdowns(parseScreenplay(text.replace(/\[\[(?:breakdown )?cast:[^\]]*\]\]/gi, "")).lines);
    expect(reports.find(report => report.id === "cast")?.rows.map(row => row[0])).toEqual(["DEEPAK"]);
    const legacy = buildBreakdowns(lines, {
      definitions: [{ id: "vehicle-1", name: "Sedan", type: "vehicle" }],
      tags: [{ definitionId: "vehicle-1", range: [text.indexOf("A car"), text.length] }],
    });
    expect(legacy.find(report => report.id === "production-vehicle")?.rows).toEqual([
      ["Sedan", "2", "EXT. ROAD - NIGHT"],
    ]);
  });

  it("groups relative cues under the nearest established time and preserves the headings", () => {
    const headings = [
      "INT. HOUSE - CONTINUOUS",
      "EXT. STREET - DAY",
      "INT. SHOP - CONTINUOUS",
      "INT. STOCKROOM",
      "INT. SHOP - MOMENTS LATER",
      "EXT. PARK - NIGHT",
      "INT. CAR - SAME TIME",
      "EXT. PARK - LATER",
    ];
    const reports = buildBreakdowns(parseScreenplay(headings.join("\n\n")).lines);
    expect(reports.find(report => report.id === "scenes")?.rows.map(row => [row[1], row[4]])).toEqual([
      [headings[0], "Unspecified"],
      [headings[1], "DAY"],
      [headings[2], "DAY"],
      [headings[3], "Unspecified"],
      [headings[4], "DAY"],
      [headings[5], "NIGHT"],
      [headings[6], "NIGHT"],
      [headings[7], "NIGHT"],
    ]);
    expect(reports.find(report => report.id === "times")?.rows).toEqual([
      ["DAY", "2", headings[1]],
      ["DAY", "3", headings[2]],
      ["DAY", "5", headings[4]],
      ["NIGHT", "6", headings[5]],
      ["NIGHT", "7", headings[6]],
      ["NIGHT", "8", headings[7]],
      ["Unspecified", "1", headings[0]],
      ["Unspecified", "4", headings[3]],
    ]);
  });

  it("provides a recognized, category-specific example for every production report", () => {
    const reports = buildBreakdowns(lines).filter(report => report.id.startsWith("production-"));
    for (const report of reports) {
      const example = report.tagExample ?? "";
      const note = parseBreakdownNote(example.slice(2, -2));
      expect(note?.key).toBe(report.id.slice("production-".length));
      expect(note?.items.every(item => item.trim())).toBe(true);
      if (report.label !== "Picture Vehicles") expect(note?.items.length).toBeGreaterThan(1);
    }
  });

  it("escapes quotes, commas, newlines and spreadsheet formulas", () => {
    expect(breakdownCsv({
      id: "props", label: "Props", columns: ["Element"],
      rows: [['Bag, "large"\nCanvas'], ["=2+2"]],
    })).toBe('"Element"\r\n"Bag, ""large""\nCanvas"\r\n"\'=2+2"\r\n');
  });
});

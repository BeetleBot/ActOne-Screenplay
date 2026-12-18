import { describe, it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseScriteJsonToFountain, parseScriteToFountain } from "./scriteParser";

describe("scriteParser", () => {
  it("parses title page, sections, subsections, synopses, and all supported elements", () => {
    const scriteDoc = {
      screenplay: {
        title: "The Last Frame",
        subtitle: "A Screenplay",
        author: "Jane Doe",
        basedOn: "Short Story",
        version: "Draft 2",
        email: "jane@example.com",
        elements: [
          {
            elementType: "BreakElementType",
            breakType: 0,
            breakTitle: "ACT I",
            breakSubtitle: "Setup",
          },
          {
            elementType: "BreakElementType",
            breakType: 1,
            breakTitle: "Episode 1",
          },
          {
            elementType: "SceneElementType",
            sceneID: "scene-1",
            userSceneNumber: "1A",
          },
          {
            elementType: "SceneElementType",
            sceneID: "scene-omitted",
            omitted: true,
          },
        ],
      },
      structure: {
        elements: [
          {
            scene: {
              id: "scene-1",
              synopsis: "Maya enters the studio.",
              heading: {
                enabled: true,
                locationType: "INT",
                location: "STUDIO",
                moment: "NIGHT",
              },
              elements: [
                { type: 0, text: "Rain taps against the skylight." },
                { type: 4, text: "CLOSE UP - THE LENS" },
                { type: 1, text: "Maya" },
                { type: 3, text: "whispering" },
                { type: 2, text: "We roll in five." },
                { type: 5, text: "CUT TO:" },
              ],
            },
          },
          {
            scene: {
              id: "scene-omitted",
              heading: {
                enabled: true,
                locationType: "EXT",
                location: "ALLEY",
                moment: "DAY",
              },
              elements: [{ type: 0, text: "Should be skipped." }],
            },
          },
        ],
      },
    };

    const fountain = parseScriteJsonToFountain(JSON.stringify(scriteDoc));

    expect(fountain).toContain("Title: The Last Frame");
    expect(fountain).toContain("Subtitle: A Screenplay");
    expect(fountain).toContain("Author: Jane Doe");
    expect(fountain).toContain("Source: Short Story");
    expect(fountain).toContain("Draft date: Draft 2");
    expect(fountain).toContain("Contact: jane@example.com");

    expect(fountain).toContain("# ACT I - Setup");
    expect(fountain).toContain("## Episode 1");
    expect(fountain).toContain(".INT. STUDIO - NIGHT #1A#");
    expect(fountain).toContain("= Maya enters the studio.");
    expect(fountain).toContain("!Rain taps against the skylight.");
    expect(fountain).toContain("!! CLOSE UP - THE LENS");
    expect(fountain).toContain("@MAYA\n(whispering)\nWe roll in five.");
    expect(fountain).toContain("> CUT TO:");
    expect(fountain).not.toContain("ALLEY");
  });

  it("unzips and parses binary .scrite archives", () => {
    const scriteDoc = {
      screenplay: {
        title: "Archive Test",
        elements: [{ elementType: 0, sceneID: "s1" }],
      },
      structure: {
        elements: [
          {
            scene: {
              id: "s1",
              heading: { enabled: true, locationType: "EXT", location: "PARK", moment: "DAY" },
              elements: [{ type: "Action", text: "Birds scatter." }],
            },
          },
        ],
      },
    };

    const zip = zipSync({
      "_header.json": strToU8(JSON.stringify(scriteDoc)),
    });

    const fountain = parseScriteToFountain(zip);
    expect(fountain).toContain("Title: Archive Test");
    expect(fountain).toContain(".EXT. PARK - DAY");
    expect(fountain).toContain("!Birds scatter.");
  });

  it("parses legacy plain-JSON .scrite files", () => {
    const json = JSON.stringify({
      structure: {
        elements: [
          {
            scene: {
              id: "s1",
              heading: { enabled: true, locationType: "INT", location: "CAFE", moment: "MORNING" },
              elements: [{ type: "Action", text: "Steam rises." }],
            },
          },
        ],
      },
    });

    const fountain = parseScriteToFountain(strToU8(json));
    expect(fountain).toContain(".INT. CAFE - MORNING");
    expect(fountain).toContain("!Steam rises.");
  });

  it("throws a clear error for encrypted .scrite archives", () => {
    const zip = zipSync({
      "_header.json_encrypted": strToU8("encrypted"),
    });

    expect(() => parseScriteToFountain(zip)).toThrow(/Encrypted/i);
  });
});

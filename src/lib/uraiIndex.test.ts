import { it, expect } from "vitest";
import { ProjectIndex, passageRef, resolvePassage, supportingRecords } from "./uraiIndex";
const file = {
  name: "Draft",
  fileName: "draft.fountain",
  id: "draft",
  content: "INT. HOME - DAY\n\nவணக்கம்!\n\nEXT. PARK - DAY\n\nShe runs.",
};
it("retains revision-safe citations through insertions and rejects ambiguous or changed evidence", () => {
  const index = new ProjectIndex("p");
  const first = index.read(file);
  expect(index.read({ ...file })).toBe(first);
  const ref = passageRef(first.records[1]);
  expect(ref).not.toHaveProperty("text");
  expect(resolvePassage(index.read({ ...file, content: "Intro\n\n" + file.content }).records, ref)?.startLine).toBe(7);
  expect(
    resolvePassage(index.read({ ...file, content: file.content + "\n\n" + file.content }).records, ref),
  ).toBeUndefined();
  expect(
    resolvePassage(index.read({ ...file, content: file.content.replace("runs", "walks") }).records, ref),
  ).toBeUndefined();
  expect(resolvePassage(new ProjectIndex("other").read(file).records, ref)).toBeUndefined();
});
it("indexes readable canvas text, markdown paths and only owned notes", () => {
  const index = new ProjectIndex("project");
  const canvas = {
    ...file,
    type: "canvas",
    content: JSON.stringify({
      elements: [
        { type: "text", text: "NORTH" },
        { type: "image", text: "binary" },
      ],
      files: { secret: "unreadable" },
    }),
  };
  expect(index.read(canvas).records.map((p) => p.text)).toEqual(["NORTH"]);
  expect(index.read({ ...file, type: "markdown", content: "# Trip\n## Research\nவணக்கம்" }).records[1].heading).toBe(
    "Trip / Research",
  );
  expect(
    supportingRecords("project", file, { notepad: { "draft.fountain": "mine", other: "private" } }, false).map(
      (p) => p.text,
    ),
  ).toEqual(["mine"]);
});

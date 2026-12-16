export const productionCategories = new Map([
  ["prop", "Props"], ["costume", "Costumes"], ["makeup", "Hair & Makeup"],
  ["extras", "Extras"], ["vehicle", "Vehicles"], ["animal", "Animals"],
  ["stunt", "Stunts"], ["setdesign", "Set Design"], ["camera", "Camera"],
  ["vfx", "VFX"], ["sfx", "Special Effects"], ["sound", "Sound"],
  ["music", "Music"], ["other", "Other"],
]);

const categoryLabels = new Map(
  Array.from(productionCategories, ([key, label]) => [label.toLowerCase().replace(/ /g, ""), key]),
);

export function parseBreakdownNote(content: string) {
  const colon = content.indexOf(":");
  if (colon < 0) return;
  const label = content.slice(0, colon).trim();
  const legacy = /^breakdown\s+/i.test(label);
  const category = label.replace(/^breakdown\s+/i, "").replace(/\s+/g, " ");
  const normalized = category.toLowerCase().replace(/\s+/g, "");
  const key = categoryLabels.get(normalized) ?? normalized;
  if (key !== "cast" && !productionCategories.has(key) && !legacy) return;
  const value = content.slice(colon + 1);
  return { key, category, items: legacy ? [value] : value.split(",") };
}

export function stripBreakdownNotes(line: string): string {
  if (!line.includes("[[")) return line;
  return line.replace(/\[\[([^\]\r\n]*)\]\]/g, (note, content: string) =>
    parseBreakdownNote(content) ? "" : note,
  );
}

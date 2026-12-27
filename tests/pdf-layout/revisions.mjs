import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Run on the retained file_core_native revision fixtures.
const folder = process.argv[2];
assert.ok(folder, "Supply the revision fixture directory");
for (const paper of ["letter", "a4"]) {
  const sizes = [];
  for (const mode of ["all", "latest", "clean", "background"]) {
    const filename = join(folder, paper + "-" + mode + ".pdf");
    const task = getDocument({ data: new Uint8Array(await readFile(filename)), useSystemFonts: false });
    try {
      const pdf = await task.promise;
      sizes.push(pdf.numPages);
      const printed = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const { items } = await page.getTextContent();
        const words = items.filter(item => item.str?.trim());
        const hasHeader = words.some(item => item.str.includes("2026-12-25"));
        assert.equal(hasHeader, n > 1 && mode !== "clean", filename);
        const margin = words.filter(item => item.transform[4] >= page.view[2] - 40);
        if (n === 1 || mode === "clean") {
          assert.equal(margin.length, 0, filename);
          continue;
        }
        const baselines = new Set();
        for (const item of margin) {
          assert.ok(item.transform[4] + item.width < page.view[2], filename);
          const y = Math.round(item.transform[5]);
          assert.ok(!baselines.has(y), "Duplicate symbol on one baseline");
          baselines.add(y);
          const row = words.filter(w => w !== item && Math.abs(w.transform[5] - y) < 1);
          assert.ok(row.every(w => w.transform[4] + w.width < item.transform[4]), "Margin collision");
          printed.push(item.str);
        }
        if (n === 2) {
          const header = words.find(w => w.str.includes("2026-12-25"));
          const watermark = words.find(w => w.str.includes("Private"));
          assert.ok(header.transform[5] - watermark.transform[5] > 10, "Overlapping headers");
        }
      }
      if (mode === "clean") assert.deepEqual(printed, []);
      else if (mode === "latest") assert.deepEqual(printed, ["**", "**", "**"]);
      else assert.deepEqual(printed, ["*", "**", "**", "*", "**"]);
    } finally {
      await task.destroy();
    }
  }
  assert.equal(new Set(sizes).size, 1);
}
console.log("Letter and A4 revision margins, headers, pass filtering and page counts passed.");

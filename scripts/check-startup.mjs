import { readFile, stat } from "node:fs/promises";

const manifest = JSON.parse(await readFile("dist/.vite/manifest.json", "utf8"));
const visited = new Set();
function visit(key, chain = []) {
  if (visited.has(key)) return;
  visited.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error(`Missing chunk ${key}`);
  if (/codemirror|lezer|vendor-pdf|CanvasEditor|UrAIChatPane|sentry/i.test(key)) {
    throw new Error(`Unexpected Welcome dependency ${[...chain, key].join(" -> ")}`);
  }
  for (const dependency of chunk.imports ?? []) visit(dependency, [...chain, key]);
}
visit("index.html");
visit("src/WelcomeApp.tsx");
let bytes = 0;
for (const key of visited) bytes += (await stat("dist/" + manifest[key].file)).size;
if (bytes >= 700_000) throw new Error(`Welcome JavaScript exceeds 700 KB at ${bytes} bytes`);
console.log(`Welcome JavaScript ${bytes} bytes across ${visited.size} files. Budget passed.`);

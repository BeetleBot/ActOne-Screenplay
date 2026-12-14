import { readFileSync } from "node:fs";

export interface AboutDependency {
  name: string;
  version: string;
  label: string;
  purpose: string;
  ecosystem: "npm" | "Cargo";
}

const majorPackages = [
  ["@assistant-ui/react", "Assistant UI", "UrAI chat interface"],
  ["@codemirror/view", "CodeMirror", "Screenplay and prose editing"],
  ["@emotion/react", "Emotion", "Interface styling"],
  ["@excalidraw/excalidraw", "Excalidraw", "Canvas drawing and storyboarding"],
  ["@mui/material", "Material UI", "Interface controls and layout"],
  ["@mui/x-data-grid", "MUI Data Grid", "Interactive tables"],
  ["@phosphor-icons/react", "Phosphor Icons", "Interface icons"],
  ["@sentry/react", "Sentry", "Error monitoring"],
  ["@tauri-apps/api", "Tauri API", "Desktop integration"],
  ["diff-match-patch", "diff-match-patch", "Text comparisons"],
  ["fflate", "fflate", "Archive compression"],
  ["fuse.js", "Fuse.js", "Command Palette search"],
  ["pdfjs-dist", "PDF.js", "PDF reading and preview"],
  ["react", "React", "Application interface"],
  ["react-markdown", "React Markdown", "Markdown rendering"],
  ["react-window", "React Window", "Efficient rendering of long lists"],
];

const majorCrates = [
  ["cosmic-text", "Cosmic Text", "Text shaping for PDF export"],
  ["font-kit", "Font Kit", "System font discovery"],
  ["image", "Image", "Image decoding"],
  ["keyring", "Keyring", "Credential storage"],
  ["krilla", "Krilla", "PDF generation"],
  ["pdf2fountain", "PDF to Fountain", "PDF screenplay import"],
  ["pulldown-cmark", "pulldown-cmark", "Markdown parsing"],
  ["reqwest", "Reqwest", "HTTP requests"],
  ["serde", "Serde", "Reading and writing structured data"],
  ["spellbook", "Spellbook", "Spell checking"],
  ["tauri", "Tauri", "Desktop application runtime"],
  ["tokio", "Tokio", "Background tasks"],
  ["zip", "ZIP", "Project archive handling"],
];

export function readAboutDependencies(): AboutDependency[] {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const npmLock = JSON.parse(read("../package-lock.json"));
  const cargoLock = read("../src-tauri/Cargo.lock");

  // A crate may have multiple versions in Cargo.lock. Use the version ActOne
  // depends on directly when its lockfile reference names a specific version.
  const crates = cargoLock.split(/^\[\[package\]\]\r?$/m).slice(1).map(block => ({
    name: /^name = "([^"]+)"/m.exec(block)?.[1],
    version: /^version = "([^"]+)"/m.exec(block)?.[1],
    block,
  }));
  const app = crates.find(crate => crate.name === "actone");
  const directReferences = app?.block.match(/^dependencies = \[\r?\n([\s\S]*?)^\]/m)?.[1] ?? "";
  const directVersions = new Map([...directReferences.matchAll(/"([^" ]+)(?: ([^" ]+))?[^"]*"/g)]
    .map(([, name, version]) => [name, version]));

  const packages = majorPackages.map(([name, label, purpose]): AboutDependency => {
    const version = npmLock.packages["node_modules/" + name]?.version;
    if (!version) throw new Error("Missing About dependency in package-lock.json: " + name);
    return { name, label, purpose, version, ecosystem: "npm" };
  });
  for (const [name, label, purpose] of majorCrates) {
    const version = directVersions.get(name) ?? crates.find(crate => crate.name === name)?.version;
    if (!directVersions.has(name) || !version) throw new Error("Missing About dependency in Cargo.lock: " + name);
    packages.push({ name, label, purpose, version, ecosystem: "Cargo" });
  }
  return packages.sort((a, b) => a.label.localeCompare(b.label));
}

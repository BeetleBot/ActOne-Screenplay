import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/build-linux.yml", "utf8");

function jobDefinition(name: string): string {
  const section = workflow.split(`\n  ${name}:`)[1];
  if (!section) throw new Error(`Missing workflow job: ${name}`);
  return section.split(/\n {2}[a-z][a-z-]*:/)[0];
}

describe("unified Linux workflow", () => {
  it("triggers on version tags and packages both AppImage and Flatpak", () => {
    expect(workflow).toMatch(/on:\s+push:\s+tags:\s+- 'v\*'/);
    expect(jobDefinition("package-appimage")).toContain("needs: build-bundle");
    expect(jobDefinition("package-flatpak")).toContain("needs: build-bundle");
  });

  it("publishes the Flatpak repository only after successful Flatpak packaging", () => {
    const publisher = jobDefinition("publish-flatpak-repository");
    expect(publisher).toContain("needs: [build-bundle, package-flatpak]");
    expect(publisher).not.toMatch(/\n {4}if:/);
  });

  it("replaces the standalone Linux workflows", () => {
    expect(existsSync(".github/workflows/build-appimage.yml")).toBe(false);
    expect(existsSync(".github/workflows/build-flatpak.yml")).toBe(false);
  });
});

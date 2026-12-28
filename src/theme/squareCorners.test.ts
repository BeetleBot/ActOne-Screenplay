import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createActOneTheme, themes } from "./muiTheme";

it("keeps app surfaces and chart rectangles square", () => {
  expect(createActOneTheme(themes[0]).shape.borderRadius).toBe(0);
  const violations: string[] = [];
  const corners = /\b(?:border(?:Top|Bottom)?(?:Left|Right)?Radius|border-(?:(?:top|bottom)-(?:left|right)-)?radius|--radius)\s*:\s*([^,;}\n]+)|\b(?:rx|ry)=(\{[^}]+\}|"[^"]+")/g;
  for (const file of globSync(["src/**/*.{ts,tsx,css}", "public/*.css"], { exclude: ["**/*.test.*"] })) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(corners)) {
      const value = (match[1] ?? match[2]).replace(/["'{}]/g, "").trim();
      if (!/^(?:0(?:px)?|inherit|var\(--radius\))(?:\s*!important)?$/.test(value)) {
        violations.push(`${file} — ${match[0]}`);
      }
    }
  }
  expect(violations).toEqual([]);
});

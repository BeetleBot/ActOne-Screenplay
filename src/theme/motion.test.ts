import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { motion, popoverTiming, surfaceTiming } from "./motion";

describe("ActOne Motion", () => {
  const css = readFileSync(resolve(process.cwd(), "public/motion.css"), "utf8");

  it("keeps startup CSS and MUI timings and easing synchronized", () => {
    for (const [name, value] of Object.entries(motion.duration)) {
      expect(css).toContain(`--duration-${name}: ${value}ms;`);
    }
    for (const [name, value] of Object.entries(motion.easing)) {
      expect(css).toContain(`--ease-${name}: ${value};`);
    }
  });

  it("dismisses temporary surfaces more quickly than they appear", () => {
    expect(surfaceTiming.exit).toBeLessThan(surfaceTiming.enter);
    expect(popoverTiming.exit).toBeLessThan(popoverTiming.enter);
  });

  it("loads common tokens before the startup animation", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    expect(html.indexOf("/motion.css")).toBeGreaterThan(-1);
    expect(html.indexOf("/motion.css")).toBeLessThan(html.indexOf("/window-loading.css"));
  });
});

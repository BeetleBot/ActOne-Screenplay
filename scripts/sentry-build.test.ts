// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, type ConfigEnv, type UserConfigFn } from "vite";
import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
import config from "../vite.config";

// Exercise the installed plugin and actual Vite output, without network access.
vi.mock("@sentry/bundler-plugins/vite", async importOriginal => {
  const original = await importOriginal<typeof import("@sentry/bundler-plugins/vite")>();
  return { sentryVitePlugin: vi.fn(options => original.sentryVitePlugin({
    ...options, sourcemaps: { ...options.sourcemaps, upload: false },
  })) };
});

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

function settings(command: ConfigEnv["command"], mode: string) {
  return (config as UserConfigFn)({ command, mode });
}

it("keeps source maps off for development and uncredentialed builds", () => {
  vi.stubEnv("SENTRY_AUTH_TOKEN", "");
  expect(settings("build", "production").build?.sourcemap).toBe(false);
  vi.stubEnv("SENTRY_AUTH_TOKEN", "test-only");
  expect(settings("serve", "production").build?.sourcemap).toBe(false);
  expect(settings("build", "development").build?.sourcemap).toBe(false);
  expect(sentryVitePlugin).not.toHaveBeenCalled();
});

it("injects a debug ID but keeps maps and credentials out of packaged assets", { timeout: 30_000 }, async ({ onTestFinished }) => {
  const outDir = mkdtempSync(join(tmpdir(), "actone-assets-"));
  onTestFinished(() => rmSync(outDir, { recursive: true, force: true }));
  vi.stubEnv("SENTRY_AUTH_TOKEN", "test-only");
  const configuration = settings("build", "production");
  expect(sentryVitePlugin).toHaveBeenCalledWith(expect.objectContaining({
    org: "iyalink", project: "javascript-react",
    sourcemaps: { upload: true, delete: true, injectDebugIds: true },
  }));
  const output = await build({
    configFile: false, logLevel: "silent", publicDir: false, envFile: false,
    plugins: [configuration.plugins, {
      name: "fixture",
      resolveId: id => id === "entry" ? id : null,
      load: id => id === "entry" ? 'console.log("fixture")' : null,
    }],
    build: { outDir, sourcemap: configuration.build?.sourcemap, rollupOptions: { input: "entry" } },
  });
  if (!("output" in output)) throw new Error("Expected a single build");
  expect(readdirSync(outDir, { recursive: true }).some(file => String(file).endsWith(".map"))).toBe(false);
  const js = output.output[0].code;
  expect(js).toContain("_sentryDebugIds");
  expect(js).not.toMatch(/sourceMappingURL|test-only/);
});

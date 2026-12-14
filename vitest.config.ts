import { readAboutDependencies } from "./scripts/about-dependencies";
import { defineConfig, configDefaults } from "vitest/config";

export default defineConfig({
  define: { __ABOUT_DEPENDENCIES__: JSON.stringify(readAboutDependencies()) },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    css: false,
    exclude: [...configDefaults.exclude, "ref/**"],
    server: {
      deps: {
        inline: ["@material/material-color-utilities"],
      },
    },
  },
});

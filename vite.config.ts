import { readAboutDependencies } from "./scripts/about-dependencies";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
import fs from "fs";
import path from "path";

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "package.json"), "utf8"));

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

function uploadSourceMaps(command: string, mode: string) {
  return command === "build" && mode === "production" && Boolean(process.env.SENTRY_AUTH_TOKEN?.trim());
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    uploadSourceMaps(command, mode) &&
      sentryVitePlugin({
        org: "iyalink",
        project: "javascript-react",
        authToken: process.env.SENTRY_AUTH_TOKEN?.trim(),
        telemetry: false,
        release: { name: `actone@${pkg.version}`, inject: false, create: false, finalize: false },
        // Stage hidden maps for private upload and omit them from Tauri's frontendDist.
        sourcemaps: { injectDebugIds: true, upload: true, delete: true },
      }),
  ],
  resolve: {
    alias: {
      "@mui/icons-material/Done": path.resolve(__dirname, "src/mui-icons/Done.tsx"),
      "@mui/icons-material/DoneAll": path.resolve(__dirname, "src/mui-icons/DoneAll.tsx"),
    },
  },
  define: {
    __ABOUT_DEPENDENCIES__: JSON.stringify(readAboutDependencies()),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_CHANNEL__: JSON.stringify(process.env.VITE_APP_CHANNEL || "beta"),
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
          }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri` and visual studio/git metadata
      ignored: ["**/src-tauri/**", "**/.vs/**", "**/.git/**"],
    },
  },
  build: {
    sourcemap: uploadSourceMaps(command, mode) ? "hidden" : false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("pdfjs-dist")) {
              return "vendor-pdf";
            }
            if (id.includes("@mui") || id.includes("@emotion")) {
              return "vendor-mui";
            }
            if (id.includes("codemirror") || id.includes("@codemirror") || id.includes("@lezer")) {
              return "vendor-codemirror";
            }
            if (id.includes("@tauri-apps")) {
              return "vendor-tauri";
            }
            // Let Rollup keep dependencies used only by Canvas behind its lazy import.
            return undefined;
          }
        },
      },
    },
  },
}));

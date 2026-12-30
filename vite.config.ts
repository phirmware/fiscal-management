import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const LOCAL_DATA_DIR = fileURLToPath(new URL("./data", import.meta.url));

/**
 * Dev-only: serves the newest data/*.json budget export (gitignored) so it can
 * be loaded into the app with one click. `apply: "serve"` keeps it out of builds.
 */
function localData(): Plugin {
  const newest = () =>
    existsSync(LOCAL_DATA_DIR)
      ? readdirSync(LOCAL_DATA_DIR)
          .filter((f) => f.endsWith(".json"))
          .sort()
          .pop()
      : undefined;
  return {
    name: "local-budget-data",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__local-data", (req, res) => {
        const name = newest();
        if (!name) {
          res.statusCode = 404;
          res.end();
          return;
        }
        if (req.url === "/json") {
          res.setHeader("Content-Type", "application/json");
          res.end(readFileSync(`${LOCAL_DATA_DIR}/${name}`));
          return;
        }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ name }));
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    localData(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/*"],
      manifest: {
        name: "Fiscal",
        short_name: "Fiscal",
        description: "Your money, past to future — budget, net worth, and projections in one place.",
        theme_color: "#09090b",
        background_color: "#09090b",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        // The manifest is fixed at install, so Android keeps this icon; iOS picks up the themed
        // apple-touch-icon that useTheme swaps in (see `npm run icons`).
        icons: [
          {
            src: "icons/dark-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/dark-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff,woff2}"],
        // Scripts the UI never renders; they still load on demand via unicode-range.
        globIgnores: ["**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2"],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
});

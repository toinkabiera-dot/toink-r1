//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { readFileSync, writeFileSync } from "fs";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

/**
 * Injects a build timestamp into public/sw.js so every deploy gets a
 * unique cache name, forcing the browser to install the new service worker.
 */
function swVersionPlugin(): Plugin {
  const version = Date.now().toString();
  const swSrc = path.resolve(import.meta.dirname, "public/sw.js");

  return {
    name: "sw-version-inject",

    // Dev: intercept requests for sw.js and serve the stamped version.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && (req.url === "/mobile/sw.js" || req.url === "/sw.js")) {
          try {
            const content = readFileSync(swSrc, "utf-8").replaceAll(
              "__CACHE_VERSION__",
              version,
            );
            res.setHeader("Content-Type", "application/javascript");
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("Service-Worker-Allowed", "/mobile/");
            res.end(content);
          } catch {
            next();
          }
        } else {
          next();
        }
      });
    },

    // Build: rewrite the copied sw.js in the output directory.
    closeBundle() {
      const outSw = path.resolve(
        import.meta.dirname,
        "dist/public/sw.js",
      );
      try {
        const content = readFileSync(outSw, "utf-8").replaceAll(
          "__CACHE_VERSION__",
          version,
        );
        writeFileSync(outSw, content);
      } catch {
        // sw.js not present in output — nothing to stamp.
      }
    },
  };
}

const rawPort = process.env.PORT;

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH;

if (!basePath) {
  throw new Error(
    "BASE_PATH environment variable is required but was not provided.",
  );
}

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    runtimeErrorOverlay(),
    swVersionPlugin(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
    fs: {
      strict: true,
    },
    // Prevent the Replit Preview iframe from caching stale JS/CSS assets.
    // no-store means every request fetches fresh bytes; HMR still works normally.
    headers: {
      "Cache-Control": "no-store",
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});

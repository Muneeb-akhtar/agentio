import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

const root = import.meta.dirname;
const PORT = 5173;
const LOCAL_ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`]);

/**
 * Local owner mode (dev only). The dashboard calls /sb/* on this dev server, which forwards to Supabase and adds
 * the owner key from .env.local (AGENTIO_OWNER_KEY). The key stays in this Node process; the browser never sees it.
 * Only pages served by this dev server may use /sb: other websites open in the browser are refused.
 */
function localOwner(hasKey: boolean): Plugin {
  return {
    name: "agentio-local-owner",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__agentio/owner", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ready: hasKey }));
      });
      server.middlewares.use("/sb", (req, res, next) => {
        const origin = req.headers.origin;
        const fromUs = req.headers["x-agentio-local"] === "1" && (!origin || LOCAL_ORIGINS.has(origin));
        if (!fromUs) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        delete req.headers["x-owner-key"]; // only the dev server sets it
        next();
      });
    },
  };
}

// Two pages: the dashboard (index.html) and the chat iframe that client sites load (widget.html).
// `--mode widget` (npm run build:widget) builds only the chat iframe + public/ (widget.js) for the public widget host.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, ""); // AGENTIO_OWNER_KEY has no VITE_ prefix, so it never reaches browser code
  const target = env.VITE_SUPABASE_URL || "https://ptzdiwpzeudfxynuyfsb.supabase.co";
  const ownerKey = (env.AGENTIO_OWNER_KEY || "").trim();
  return {
    plugins: [react(), localOwner(ownerKey.length >= 32)],
    build: {
      rollupOptions: {
        input:
          mode === "widget"
            ? { widget: resolve(root, "widget.html") }
            : { main: resolve(root, "index.html"), widget: resolve(root, "widget.html") },
      },
    },
    // Only scan our own two pages for dependencies; never the old Next.js copy.
    optimizeDeps: { entries: ["index.html", "widget.html"] },
    server: {
      host: "127.0.0.1", // this PC only; "localhost" may resolve to IPv6 only on Windows
      port: PORT,
      strictPort: true,
      watch: { ignored: ["**/_old_nextjs/**", "**/dist/**", "**/supabase/**"] },
      proxy: {
        "/sb": {
          target,
          changeOrigin: true,
          secure: true,
          rewrite: (p) => p.replace(/^\/sb/, ""),
          headers: ownerKey ? { "x-owner-key": ownerKey } : {},
        },
      },
    },
  };
});

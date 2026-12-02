import react from "@vitejs/plugin-react";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import type { PreviewServer, ViteDevServer } from "vite";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * `/about` is `about.html`. Vercel serves it at the clean path (`cleanUrls` in
 * vercel.json); this does the same for the dev and preview servers, so the link
 * in the header works in all three.
 */
function cleanUrls(): Plugin {
  const rewrite = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req, _res, next) => {
      if (req.url === "/about") req.url = "/about.html";
      next();
    });
  };
  return { name: "boron:clean-urls", configureServer: rewrite, configurePreviewServer: rewrite };
}

/**
 * Mirrors Vercel's `/api/*` serverless routes inside `vite dev` so local CLI
 * and HTTP tests work without needing `vercel dev`.
 */
function devApi(): Plugin {
  const mount = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
      const rawUrl = req.url ?? "/";
      const parsed = new URL(rawUrl, `http://${req.headers.host ?? "localhost"}`);
      const pathname = parsed.pathname;

      const extMatch = pathname.match(/^\/api\/render\.(png|svg|jpg|jpeg|webp)$/i);
      const isRender = pathname === "/api/render" || extMatch !== null;
      const isDocs = pathname === "/api" || pathname === "/api/" || pathname === "/api/docs";
      if (!isRender && !isDocs) {
        next();
        return;
      }

      if (extMatch && !parsed.searchParams.has("format")) {
        parsed.searchParams.set("format", extMatch[1]!);
      }

      const chunks: Buffer[] = [];
      if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
        for await (const chunk of req) {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
        }
      }

      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) headers.set(key, value.join(", "));
        else if (value !== undefined) headers.set(key, value);
      }

      const request = new Request(parsed.toString(), {
        method: req.method ?? "GET",
        headers,
        ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
      });

      const { handleDocsRequest, handleRenderRequest } = await import("./src/server/http.ts");
      const response = isDocs ? handleDocsRequest(request) : await handleRenderRequest(request);

      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      const body = new Uint8Array(await response.arrayBuffer());
      res.end(body);
    });
  };
  return { name: "boron:dev-api", configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig({
  plugins: [react(), cleanUrls(), devApi()],
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        about: fileURLToPath(new URL("./about.html", import.meta.url)),
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});

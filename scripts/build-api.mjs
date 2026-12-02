import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = path.join(ROOT, "api", "_lib");
const FONTS_SRC = path.join(ROOT, "src", "assets", "fonts");
const FONTS_OUT = path.join(OUT_DIR, "fonts");

// Keep Node built-ins and binary/WASM packages external so Vercel's Node File
// Trace bundles the platform-native `@resvg/resvg-js` and `.wasm` codecs cleanly.
const EXTERNAL = [
  /^node:/,
  "@resvg/resvg-js",
  "@resvg/resvg-wasm",
  /^wawoff2(\/.*)?$/,
  /^@jsquash\/jpeg(\/.*)?$/,
  /^@jsquash\/webp(\/.*)?$/,
];

await build({
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  build: {
    ssr: path.join(ROOT, "src", "server", "http.ts"),
    outDir: OUT_DIR,
    emptyOutDir: true,
    target: "node20",
    minify: false,
    rollupOptions: {
      external: EXTERNAL,
      output: {
        format: "es",
        entryFileNames: "http.mjs",
      },
    },
  },
  ssr: {
    noExternal: true,
  },
});

mkdirSync(FONTS_OUT, { recursive: true });
for (const file of readdirSync(FONTS_SRC)) {
  if (file.endsWith(".woff2")) {
    copyFileSync(path.join(FONTS_SRC, file), path.join(FONTS_OUT, file));
  }
}

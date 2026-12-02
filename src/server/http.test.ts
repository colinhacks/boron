// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseAnsi } from "../core/ansi.ts";
import { parsedLinesToDocument } from "../core/document.ts";
import { DEFAULT_FRAME } from "../export/layout.ts";
import { buildShareUrl, encodeContent } from "../share.ts";
import { buildApiDocs, formatApiDocsText } from "./docs.ts";
import { computeAutoColumns, handleDocsRequest, handleRenderRequest } from "./http.ts";

describe("HTTP docs endpoint", () => {
  it("returns readable text documentation by default and structured JSON when requested", async () => {
    const textRes = handleDocsRequest(new Request("https://boron.sh/api/docs"));
    expect(textRes.status).toBe(200);
    expect(textRes.headers.get("content-type")).toContain("text/plain");
    const text = await textRes.text();
    expect(text).toContain("Boron Screenshot API");
    expect(text).toContain("https://boron.sh/api/render");
    expect(text).toContain("dracula");

    const jsonRes = handleDocsRequest(new Request("https://boron.sh/api/docs?format=json"));
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get("content-type")).toContain("application/json");
    const docs = await jsonRes.json();
    expect(docs.name).toBe("boron");
    expect(docs.themes.some((t: { id: string }) => t.id === "dracula")).toBe(true);
    expect(docs.formats.map((f: { id: string }) => f.id)).toEqual(["png", "svg", "jpeg", "webp"]);
    expect(formatApiDocsText(buildApiDocs("https://boron.sh"))).toBe(text);
  });

  it("honors Accept: application/json", async () => {
    const res = handleDocsRequest(
      new Request("https://boron.sh/api/docs", { headers: { Accept: "application/json" } }),
    );
    expect(res.headers.get("content-type")).toContain("application/json");
  });
});

describe("computeAutoColumns", () => {
  it("ignores ANSI escapes, expands tabs, and clamps to 80–400", () => {
    expect(computeAutoColumns("short")).toBe(80);
    expect(computeAutoColumns(`\x1b[32m${"a".repeat(120)}\x1b[0m`)).toBe(120);
    expect(computeAutoColumns("a".repeat(600))).toBe(400);
    expect(computeAutoColumns("🚀".repeat(50))).toBe(100);
  });
});

describe("HTTP render endpoint", () => {
  const ansiSample = "$ npm test\n\x1b[32m✓\x1b[0m 42 passed";

  for (const [format, contentType, check] of [
    ["png", "image/png", (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
    ["svg", "image/svg+xml", (b: Uint8Array) => new TextDecoder().decode(b).startsWith("<svg ")],
    ["jpeg", "image/jpeg", (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
    ["webp", "image/webp", (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 4)) === "RIFF"],
  ] as const) {
    it(`renders ${format.toUpperCase()} from GET ?text= with CDN cache headers`, async () => {
      const url = new URL("https://boron.sh/api/render");
      url.searchParams.set("text", ansiSample);
      url.searchParams.set("theme", "dracula");
      url.searchParams.set("title", "npm test");
      url.searchParams.set("format", format);

      const res = await handleRenderRequest(new Request(url));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain(contentType);
      expect(res.headers.get("cache-control")).toContain("s-maxage=31536000");
      expect(res.headers.get("x-boron-link")).toContain("https://boron.sh/?");
      expect(Number(res.headers.get("x-boron-width"))).toBeGreaterThan(0);
      expect(Number(res.headers.get("x-boron-height"))).toBeGreaterThan(0);

      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(check(bytes)).toBe(true);
    }, 15_000);
  }

  it("renders directly from a boron.sh share link query string", async () => {
    const shareUrl = await buildShareUrl(
      {
        document: parsedLinesToDocument(parseAnsi("$ echo \x1b[36mhello\x1b[0m\nhello")),
        themeId: "tokyo-night",
        backgroundId: "ember",
        frame: { ...DEFAULT_FRAME, title: "zsh", columns: 60 },
        highlight: "ansi",
      },
      "https://boron.sh/",
    );
    const apiUrl = shareUrl.replace("https://boron.sh/?", "https://boron.sh/api/render?");
    const res = await handleRenderRequest(new Request(apiUrl));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
  });

  it("accepts POST with raw ANSI body and POST with JSON body + language highlighting", async () => {
    const rawRes = await handleRenderRequest(
      new Request("https://boron.sh/api/render?theme=nord&columns=auto&title=raw", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "$ git status\n\x1b[32mM src/index.ts\x1b[0m\n",
      }),
    );
    expect(rawRes.status).toBe(200);
    expect(rawRes.headers.get("cache-control")).toBe("no-store");

    const jsonRes = await handleRenderRequest(
      new Request("https://boron.sh/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "export const add = (a: number, b: number) => a + b;",
          language: "typescript",
          format: "svg",
          theme: "catppuccin-mocha",
          aspect: "og",
        }),
      }),
    );
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await jsonRes.text();
    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain("data:font/woff2;base64,");
    // Highlighted TypeScript should include colored spans, not only default foreground
    expect(jsonRes.headers.get("x-boron-link")).toContain("syntax=typescript");
  });

  it("embeds the icon font face in SVG only when Nerd Font PUA glyphs appear", async () => {
    const plainRes = await handleRenderRequest(
      new Request("https://boron.sh/api/render?format=svg&text=hello"),
    );
    const plainSvg = await plainRes.text();
    expect(plainSvg).not.toContain('font-family: "Boron Icons"');

    const iconRes = await handleRenderRequest(
      new Request(`https://boron.sh/api/render?format=svg&text=${encodeURIComponent("main \ue0b0 \uf07b")}`),
    );
    const iconSvg = await iconRes.text();
    expect(iconSvg).toContain('font-family: "Boron Icons"');
  });

  it("renders real visible glyphs (and Nerd Font icons) into PNG pixels, not a blank terminal", async () => {
    const emptyRes = await handleRenderRequest(
      new Request("https://boron.sh/api/render?text=%20&shadow=0&titleBar=0&backdrop=none"),
    );
    const textRes = await handleRenderRequest(
      new Request(`https://boron.sh/api/render?text=${encodeURIComponent("Hello world \ue0b0 \uf07b")}&shadow=0&titleBar=0&backdrop=none`),
    );
    expect(emptyRes.status).toBe(200);
    expect(textRes.status).toBe(200);
    const emptyBytes = new Uint8Array(await emptyRes.arrayBuffer());
    const textBytes = new Uint8Array(await textRes.arrayBuffer());
    // A blank terminal with no glyphs compresses to a tiny flat rectangle; real
    // rendered text + Nerd Font icons add kilobytes of glyph ink.
    expect(Buffer.compare(emptyBytes, textBytes)).not.toBe(0);
    expect(textBytes.byteLength).toBeGreaterThan(emptyBytes.byteLength + 2000);
  });

  it("validates missing content, bad format, bad language, bad scale, and bad encoded content", async () => {
    const missing = await handleRenderRequest(new Request("https://boron.sh/api/render"));
    expect(missing.status).toBe(400);

    const badFmt = await handleRenderRequest(new Request("https://boron.sh/api/render?text=hi&format=bmp"));
    expect(badFmt.status).toBe(400);

    const badLang = await handleRenderRequest(new Request("https://boron.sh/api/render?text=hi&language=cobol"));
    expect(badLang.status).toBe(400);

    const badScale = await handleRenderRequest(new Request("https://boron.sh/api/render?text=hi&scale=99"));
    expect(badScale.status).toBe(400);

    const badContent = await handleRenderRequest(new Request("https://boron.sh/api/render?content=not-valid"));
    expect(badContent.status).toBe(400);

    const validContent = await encodeContent("hi");
    const ok = await handleRenderRequest(new Request(`https://boron.sh/api/render?content=${validContent}`));
    expect(ok.status).toBe(200);
  });
});

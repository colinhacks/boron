// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleDocsRequest, handleRenderRequest } from "./http.ts";

// Import the real zero-dependency CLI module directly against a live HTTP server.
const { runCli } = (await import("../../packages/cli/src/cli.mjs")) as {
  runCli: (argv: string[], io?: Record<string, unknown>) => Promise<number>;
};

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", baseUrl);
    const chunks: Buffer[] = [];
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
      for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) headers.set(k, v.join(", "));
      else if (v !== undefined) headers.set(k, v);
    }
    const request = new Request(url.toString(), {
      method: req.method ?? "GET",
      headers,
      ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
    });
    const response =
      url.pathname === "/api/docs" || url.pathname === "/api"
        ? handleDocsRequest(request)
        : await handleRenderRequest(request);
    res.statusCode = response.status;
    response.headers.forEach((v, k) => res.setHeader(k, v));
    res.end(Buffer.from(await response.arrayBuffer()));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function makeIo(overrides: Record<string, unknown> = {}) {
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  return {
    stdout: {
      isTTY: true,
      write(chunk: Buffer | string) {
        out.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      },
    },
    stderr: {
      write(chunk: Buffer | string) {
        err.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      },
    },
    get stdoutText() {
      return Buffer.concat(out).toString("utf8");
    },
    get stderrText() {
      return Buffer.concat(err).toString("utf8");
    },
    isStdinTty: true,
    isStdoutTty: true,
    ...overrides,
  };
}

describe("boron-cli end-to-end against live HTTP API", () => {
  it("fetches live API docs and theme lists from the server", async () => {
    const ioDocs = makeIo();
    expect(await runCli(["docs", "--base", baseUrl], ioDocs)).toBe(0);
    expect(ioDocs.stdoutText).toContain("Boron Screenshot API");
    expect(ioDocs.stdoutText).toContain(`${baseUrl}/api/render`);

    const ioThemes = makeIo();
    expect(await runCli(["themes", "--base", baseUrl], ioThemes)).toBe(0);
    expect(ioThemes.stdoutText).toContain("tokyo-night");

    const ioJson = makeIo();
    expect(await runCli(["docs", "--json", "--base", baseUrl], ioJson)).toBe(0);
    const parsed = JSON.parse(ioJson.stdoutText);
    expect(parsed.name).toBe("boron");
  });

  it("renders a real PNG from piped ANSI and returns a valid boron.sh share link", async () => {
    const dir = mkdtempSync(join(tmpdir(), "boron-e2e-"));
    try {
      const outPath = join(dir, "shot.png");
      const io = makeIo({
        isStdinTty: false,
        readStdin: async () => "$ npm test\n\x1b[32m✓\x1b[0m all green\n",
      });
      const code = await runCli(["--base", baseUrl, "--theme", "dracula", "--title", "tests", "-o", outPath], io);
      expect(code).toBe(0);
      const bytes = readFileSync(outPath);
      expect(bytes[0]).toBe(0x89);
      expect(bytes[1]).toBe(0x50);
      expect(bytes.length).toBeGreaterThan(2000);
      const [savedLine, editLine] = io.stdoutText.trim().split("\n");
      expect(savedLine).toContain(`Saved ${outPath}`);
      expect(editLine).toContain(`Edit  ${baseUrl}/?v=1&content=`);
      const shareLink = editLine!.replace(/^Edit\s+/, "");

      // Round-trip: pass the share link straight back into the CLI with a new format.
      const svgPath = join(dir, "from-url.svg");
      const io2 = makeIo();
      const code2 = await runCli([shareLink, "-o", svgPath], io2);
      expect(code2).toBe(0);
      const svg = readFileSync(svgPath, "utf8");
      expect(svg.startsWith("<svg ")).toBe(true);
      expect(svg).toContain("all green");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);

  it("executes a command via `-- <cmd>` and renders a real SVG", async () => {
    const dir = mkdtempSync(join(tmpdir(), "boron-e2e-cmd-"));
    try {
      const outPath = join(dir, "cmd.svg");
      const io = makeIo();
      const code = await runCli(
        ["--base", baseUrl, "--no-pty", "-o", outPath, "--", process.execPath, "-e", 'console.log("\\x1b[36mhello\\x1b[0m")'],
        io,
      );
      expect(code).toBe(0);
      const svg = readFileSync(outPath, "utf8");
      expect(svg.startsWith("<svg ")).toBe(true);
      expect(svg).toContain("hello");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("highlights a .ts file on --link via the live server", async () => {
    const dir = mkdtempSync(join(tmpdir(), "boron-e2e-ts-"));
    try {
      const tsPath = join(dir, "demo.ts");
      writeFileSync(tsPath, "export const answer: number = 42;\n");
      const io = makeIo();
      const code = await runCli(["--base", baseUrl, tsPath, "--link"], io);
      expect(code).toBe(0);
      expect(io.stdoutText.trim()).toContain("syntax=typescript");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

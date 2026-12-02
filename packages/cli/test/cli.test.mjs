import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { autoColumns, buildLocalShareUrl, buildRenderGetUrl, decodeContentSync, encodeContentSync, parseBoronUrl, runCli } from "../src/cli.mjs";

function captureIo(overrides = {}) {
  const outChunks = [];
  const errChunks = [];
  return {
    stdout: {
      isTTY: true,
      write(chunk) {
        outChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      },
    },
    stderr: {
      write(chunk) {
        errChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      },
    },
    get stdoutText() {
      return Buffer.concat(outChunks).toString("utf8");
    },
    get stdoutBytes() {
      return Buffer.concat(outChunks);
    },
    get stderrText() {
      return Buffer.concat(errChunks).toString("utf8");
    },
    isStdinTty: true,
    isStdoutTty: true,
    ...overrides,
  };
}

test("autoColumns strips ANSI, expands tabs, and clamps 80–400", () => {
  assert.equal(autoColumns("hello"), 80);
  assert.equal(autoColumns(`\x1b[32m${"x".repeat(110)}\x1b[0m`), 110);
  assert.equal(autoColumns("x".repeat(500)), 400);
});

test("buildLocalShareUrl and buildRenderGetUrl encode content with raw deflate", () => {
  const params = new URLSearchParams({ theme: "dracula", columns: "80" });
  const share = buildLocalShareUrl("https://boron.sh", "$ echo hi", params);
  assert.ok(share.startsWith("https://boron.sh/?v=1&content=z"));
  assert.ok(share.includes("theme=dracula"));

  const renderUrl = buildRenderGetUrl("https://boron.sh", "$ echo hi", params, "svg", "2");
  assert.ok(renderUrl.startsWith("https://boron.sh/api/render?v=1&content=z"));
  assert.ok(renderUrl.includes("format=svg"));
  assert.ok(encodeContentSync("abc").startsWith("z"));
});

test("boron docs and list subcommands read from /api/docs", async () => {
  const calls = [];
  const fakeDocs = {
    name: "boron",
    version: 1,
    themes: [{ id: "dracula", name: "Dracula" }],
    backdrops: [{ id: "midnight", name: "Midnight" }],
  };
  const fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("format=json")) {
      return new Response(JSON.stringify(fakeDocs), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("Boron Screenshot API (v1)\n", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  };

  const io1 = captureIo({ fetch });
  assert.equal(await runCli(["docs", "--base", "https://boron.sh"], io1), 0);
  assert.match(io1.stdoutText, /Boron Screenshot API/);

  const io2 = captureIo({ fetch });
  assert.equal(await runCli(["themes", "--base", "https://boron.sh"], io2), 0);
  assert.match(io2.stdoutText, /dracula\s+Dracula/);
  assert.deepEqual(calls, ["https://boron.sh/api/docs", "https://boron.sh/api/docs?format=json"]);
});

test("switches automatically from GET to POST past 8 KB URL limit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "boron-cli-test-"));
  try {
    const outFile = join(dir, "big.png");
    const seen = [];
    const fetch = async (url, init) => {
      seen.push({ url: String(url), method: init?.method, bodyLen: init?.body?.length ?? 0 });
      return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { "Content-Type": "image/png", "X-Boron-Link": "https://boron.sh/?v=1&content=zabc" },
      });
    };

    // High-entropy lines so compressed payload exceeds 8000 chars.
    const bigInput = Array.from({ length: 400 }, (_, i) => `line-${i}-${Math.sin(i + 1).toFixed(16)}-${(i * 2654435761) >>> 0}`).join("\n");
    const io = captureIo({
      fetch,
      isStdinTty: false,
      readStdin: async () => bigInput,
    });
    const code = await runCli(["-o", outFile, "--theme", "nord"], io);
    assert.equal(code, 0);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, "POST");
    assert.ok(seen[0].url.includes("/api/render?"));
    assert.equal(seen[0].bodyLen, bigInput.length);
    assert.deepEqual([...readFileSync(outFile)], [0x89, 0x50, 0x4e, 0x47]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reads file, infers language from extension, and writes to stdout with -o -", async () => {
  const dir = mkdtempSync(join(tmpdir(), "boron-cli-file-"));
  try {
    const srcFile = join(dir, "greet.ts");
    writeFileSync(srcFile, "export const x: number = 42;\n");

    let requestedUrl = "";
    const fetch = async (url) => {
      requestedUrl = String(url);
      return new Response("<svg></svg>", {
        status: 200,
        headers: { "Content-Type": "image/svg+xml" },
      });
    };

    const io = captureIo({ fetch });
    const code = await runCli([srcFile, "-f", "svg", "-o", "-", "--no-title-bar"], io);
    assert.equal(code, 0);
    assert.ok(requestedUrl.includes("language=typescript"));
    assert.ok(requestedUrl.includes("titleBar=off"));
    assert.ok(requestedUrl.includes("format=svg"));
    assert.equal(io.stdoutText, "<svg></svg>");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("forwards repeatable -p/--param key=value pairs verbatim to the HTTP API", async () => {
  let requestedUrl = "";
  const fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
      status: 200,
      headers: { "Content-Type": "image/png" },
    });
  };

  const io = captureIo({ fetch, isStdinTty: false, readStdin: async () => "hello" });
  const code = await runCli(["-o", "-", "-b", "#1e3a8a,#9333ea@45", "-p", "grain=20", "--param", "foo=bar=baz"], io);
  assert.equal(code, 0);
  const parsed = new URL(requestedUrl);
  assert.equal(parsed.searchParams.get("backdrop"), "#1e3a8a,#9333ea@45");
  assert.equal(parsed.searchParams.get("grain"), "20");
  assert.equal(parsed.searchParams.get("foo"), "bar=baz");

  const badIo = captureIo({ fetch, isStdinTty: false, readStdin: async () => "hello" });
  assert.equal(await runCli(["-o", "-", "-p", "missing-equals"], badIo), 1);
  assert.match(badIo.stderrText, /Invalid --param/);
});

test("writes to a temp file by default and prints Saved/Edit lines", async () => {
  const fetch = async () =>
    new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "X-Boron-Width": "1728",
        "X-Boron-Height": "520",
        "X-Boron-Link": "https://boron.sh/?v=1&content=zabc",
      },
    });

  const io = captureIo({ fetch, isStdinTty: false, readStdin: async () => "$ echo hi\nhi" });
  const code = await runCli([], io);
  assert.equal(code, 0);
  const [savedLine, editLine] = io.stdoutText.trim().split("\n");
  const match = savedLine.match(/^Saved (.+\.png) \(1728×520\)$/);
  assert.ok(match, `unexpected saved line: ${savedLine}`);
  assert.equal(editLine, "Edit  https://boron.sh/?v=1&content=zabc");
  try {
    assert.deepEqual([...readFileSync(match[1])], [0x89, 0x50, 0x4e, 0x47]);
  } finally {
    rmSync(match[1], { force: true });
  }
});

test("accepts a boron.sh share URL directly and allows CLI flag overrides", async () => {
  const encoded = encodeContentSync("$ ls\nREADME.md");
  assert.equal(decodeContentSync(encoded), "$ ls\nREADME.md");

  const shareUrl = `https://boron.sh/?v=1&content=${encoded}&theme=dracula&backdrop=pink%3Apastel&columns=90`;
  const parsed = parseBoronUrl(shareUrl);
  assert.equal(parsed?.valid, true);
  assert.equal(parsed?.baseParams.get("theme"), "dracula");
  assert.equal(parsed?.baseParams.get("backdrop"), "pink:pastel");

  let requestedUrl = "";
  const fetch = async (url) => {
    requestedUrl = String(url);
    return new Response("<svg></svg>", {
      status: 200,
      headers: { "Content-Type": "image/svg+xml" },
    });
  };

  const io = captureIo({ fetch });
  const code = await runCli([shareUrl, "-f", "svg", "-o", "-", "--theme", "nord"], io);
  assert.equal(code, 0);
  const req = new URL(requestedUrl);
  assert.equal(req.pathname, "/api/render");
  assert.equal(req.searchParams.get("content"), encoded);
  assert.equal(req.searchParams.get("backdrop"), "pink:pastel");
  assert.equal(req.searchParams.get("columns"), "90");
  assert.equal(req.searchParams.get("theme"), "nord");
  assert.equal(req.searchParams.get("format"), "svg");
  assert.equal(io.stdoutText, "<svg></svg>");

  // Non-boron URL produces a clear error instead of trying to open a file.
  const badIo = captureIo({ fetch });
  assert.equal(await runCli(["https://example.com/not-a-share-link"], badIo), 1);
  assert.match(badIo.stderrText, /not a boron\.sh share link/);
});

test("runs multiple commands in sequence with repeatable -x and logs each command to stderr", async () => {
  let requestedUrl = "";
  const fetch = async (url) => {
    requestedUrl = String(url);
    return new Response("<svg></svg>", {
      status: 200,
      headers: { "Content-Type": "image/svg+xml" },
    });
  };

  const io = captureIo({ fetch });
  const code = await runCli(
    ["--no-pty", "-f", "svg", "-o", "-", "-x", "echo first-out", "-x", "echo second-out"],
    io,
  );
  assert.equal(code, 0);
  assert.match(io.stderrText, /Running: \$ echo first-out/);
  assert.match(io.stderrText, /Running: \$ echo second-out/);
  const encoded = new URL(requestedUrl).searchParams.get("content");
  const decoded = decodeContentSync(encoded);
  assert.equal(decoded, "$ echo first-out\nfirst-out\n\n$ echo second-out\nsecond-out");
});

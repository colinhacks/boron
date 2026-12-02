import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { parseArgs } from "node:util";
import { deflateRawSync } from "node:zlib";

const PKG = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
export const CLI_VERSION = PKG.version;
export const DEFAULT_BASE_URL = "https://boron.sh";

const MAX_QUERY_URL_LENGTH = 8000;
const AUTO_MIN_COLUMNS = 80;
const AUTO_MAX_COLUMNS = 400;
const TAB_STOP = 8;

const ANSI_ESCAPES = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]/g;
const HAS_ANSI = /\x1b\[[0-9:;?]*m/;

const FORMAT_BY_EXT = {
  ".png": "png",
  ".svg": "svg",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".webp": "webp",
};

const EXT_BY_FORMAT = {
  png: "png",
  svg: "svg",
  jpeg: "jpg",
  webp: "webp",
};

const LANG_BY_EXT = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".py": "python",
  ".rs": "rust",
  ".go": "go",
  ".json": "json",
  ".sh": "bash",
  ".bash": "bash",
  ".zsh": "bash",
  ".yml": "yaml",
  ".yaml": "yaml",
  ".sql": "sql",
};

const INFO_COMMANDS = new Set(["docs", "themes", "backdrops", "languages", "aspects", "formats"]);

export function formatHelp() {
  return `boron ${CLI_VERSION} — terminal screenshots from ANSI output or source code (${DEFAULT_BASE_URL})

Usage
  <cmd> | boron [options] [-o out.png]        Render piped ANSI or text
  boron [options] <file> [-o out.png]         Render a file (auto-highlights by extension)
  boron [options] -- <command...>             Run a command with colors and screenshot it
  boron [options] -x "<command>"              Run a shell command and screenshot it
  boron docs [--json]                         Read live HTTP API & query parameter docs
  boron themes | backdrops | languages | aspects | formats [--json]

Output
  -o, --output <path>       Write image to file (.png, .svg, .jpg, .webp) or "-" for stdout
  -f, --format <fmt>        Image format: png (default), svg, jpeg/jpg, webp
  -c, --copy                Copy rendered image to the clipboard
      --link                Print a boron.sh share URL (reopens the picture in the editor)
      --url                 Print a cacheable GET /api/render image URL (for Markdown <img>)
      --open                Open the picture directly in boron.sh in your browser
  -q, --quiet               Suppress path/link output when writing files

Appearance (same vocabulary as boron.sh/api/render)
  -t, --theme <id>          Theme id (run \`boron themes\` to list)
  -b, --backdrop <id>       Backdrop id, "solid:<id>", "none", #rrggbb, or #rrggbb,#rrggbb[@angle]
  -l, --language <id>       Syntax mode: auto, ansi, or language id (run \`boron languages\`)
  -w, --columns <n|auto>    Width in columns (1–400) or "auto" (default: auto)
      --title <text>        Centered window title (up to 200 chars)
      --title-bar           Show window title bar (default: on)
      --no-title-bar        Hide window title bar
      --aspect <preset>     Pin canvas: og (1200x630), square (1080x1080), wide (1920x1080)
      --padding <px>        Padding around the window (0–400, default: 48)
      --radius <px>         Window corner radius (0–200, default: 12)
      --shadow <0-100>      Drop shadow strength (0–100, default: 100)
      --scale <n>           Raster scale factor (0.5–3, default: 2)
  -p, --param <key=value>   Forward an extra API query parameter (repeatable)

Execution
  -x, --exec <cmd>          Execute a shell command and capture its output
      --no-prompt           Omit the leading "$ <cmd>" prompt line when using -x / --
      --no-pty              Skip PTY wrapper (use FORCE_COLOR env only)

General
      --docs                Fetch live HTTP API & query parameter documentation
      --json                Output machine-readable JSON for docs/list commands
      --base <url>          Boron origin (default: $BORON_URL or ${DEFAULT_BASE_URL})
  -h, --help                Show this help
  -v, --version             Show version

Examples
  FORCE_COLOR=1 pnpm test | boron -o test.png --title "pnpm test"
  boron src/index.ts -o code.svg --theme tokyo-night
  boron --theme dracula -o log.png -- git log --oneline -8
  boron --open < output.ansi
  boron docs
`;
}

function visibleWidth(line) {
  let width = 0;
  for (const char of line.replace(ANSI_ESCAPES, "")) {
    if (char === "\t") width += TAB_STOP - (width % TAB_STOP);
    else if (char >= " " && char !== "\x7f") width += 1;
  }
  return width;
}

export function autoColumns(content) {
  let widest = 0;
  for (const line of content.split(/\r?\n/)) {
    const w = visibleWidth(line);
    if (w > widest) widest = w;
  }
  return Math.min(AUTO_MAX_COLUMNS, Math.max(AUTO_MIN_COLUMNS, widest));
}

export function encodeContentSync(text) {
  return `z${deflateRawSync(Buffer.from(text, "utf8")).toString("base64url")}`;
}

function normalizeFormat(raw) {
  if (!raw) return null;
  const lower = String(raw).trim().toLowerCase();
  if (lower === "jpg") return "jpeg";
  if (lower in EXT_BY_FORMAT) return lower;
  return null;
}

function inferFormat(formatFlag, outputPath) {
  if (formatFlag) {
    const parsed = normalizeFormat(formatFlag);
    if (!parsed) throw new Error(`Unknown format "${formatFlag}". Expected: png, svg, jpeg, webp.`);
    return parsed;
  }
  if (outputPath && outputPath !== "-") {
    const ext = extname(outputPath).toLowerCase();
    if (ext in FORMAT_BY_EXT) return FORMAT_BY_EXT[ext];
  }
  return "png";
}

function normalizeOrigin(base) {
  const url = new URL(base);
  url.search = "";
  url.hash = "";
  return url.href.replace(/\/+$/, "");
}

/**
 * Splits argv at a standalone `--` so `boron --theme dracula -- git log -5`
 * forwards everything after `--` as the command to execute.
 */
function splitExecArgs(argv) {
  const index = argv.indexOf("--");
  if (index === -1) return { cliArgv: argv, execArgv: null };
  return { cliArgv: argv.slice(0, index), execArgv: argv.slice(index + 1) };
}

/**
 * Preprocess `--title-bar=on|off` and `--no-title-bar` / `--no-prompt` / `--no-pty`
 * cleanly before `node:util` `parseArgs`.
 */
function preprocessArgv(argv) {
  const out = [];
  let titleBar;
  let prompt = true;
  let pty = true;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--no-title-bar") {
      titleBar = "off";
    } else if (arg === "--title-bar") {
      const next = argv[i + 1];
      if (next && /^(1|0|true|false|yes|no|on|off)$/i.test(next)) {
        titleBar = next;
        i += 1;
      } else {
        titleBar = "on";
      }
    } else if (arg.startsWith("--title-bar=")) {
      titleBar = arg.slice("--title-bar=".length);
    } else if (arg === "--no-prompt") {
      prompt = false;
    } else if (arg === "--no-pty") {
      pty = false;
    } else {
      out.push(arg);
    }
  }

  return { argv: out, titleBar, prompt, pty };
}

function buildStyleParams(values, titleBar, resolvedColumns, language) {
  const params = new URLSearchParams();
  if (values.theme !== undefined) params.set("theme", values.theme);
  if (values.backdrop !== undefined) params.set("backdrop", values.backdrop);
  if (values.padding !== undefined) params.set("padding", values.padding);
  if (values.radius !== undefined) params.set("radius", values.radius);
  if (titleBar !== undefined) params.set("titleBar", titleBar);
  if (values.title !== undefined) params.set("title", values.title);
  if (values.shadow !== undefined) params.set("shadow", values.shadow);
  if (resolvedColumns !== undefined) params.set("columns", String(resolvedColumns));
  if (values.aspect !== undefined) params.set("aspect", values.aspect);
  if (language !== undefined) params.set("language", language);
  for (const raw of values.param ?? []) {
    const eq = raw.indexOf("=");
    if (eq <= 0) {
      throw new Error(`Invalid --param "${raw}". Expected key=value.`);
    }
    params.set(raw.slice(0, eq), raw.slice(eq + 1));
  }
  return params;
}

export function buildLocalShareUrl(origin, content, styleParams) {
  const params = new URLSearchParams();
  params.set("v", "1");
  params.set("content", encodeContentSync(content));
  for (const [key, value] of styleParams.entries()) {
    // Share links carry `syntax` metadata, not active `language` re-highlighting;
    // keep everything else 1:1 with wire.ts.
    if (key === "language") continue;
    params.set(key, value);
  }
  const query = `${origin}/?${params}`;
  return query.length <= MAX_QUERY_URL_LENGTH ? query : `${origin}/#${params}`;
}

export function buildRenderGetUrl(origin, content, styleParams, format, scale) {
  const params = new URLSearchParams();
  params.set("v", "1");
  params.set("content", encodeContentSync(content));
  for (const [key, value] of styleParams.entries()) {
    params.set(key, value);
  }
  if (format && format !== "png") params.set("format", format);
  if (scale !== undefined) params.set("scale", String(scale));
  return `${origin}/api/render?${params}`;
}

function captureCommand({ execString, execArgv, usePty, includePrompt, env }) {
  const runEnv = {
    ...env,
    FORCE_COLOR: "1",
    CLICOLOR_FORCE: "1",
    COLORTERM: "truecolor",
    TERM: env.TERM && env.TERM !== "dumb" ? env.TERM : "xterm-256color",
  };

  let res;
  const displayCmd = execString ?? execArgv.map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(" ");

  if (usePty && process.platform === "darwin") {
    res = execString
      ? spawnSync("script", ["-q", "/dev/null", "/bin/sh", "-c", execString], {
          env: runEnv,
          stdio: ["ignore", "pipe", "pipe"],
          encoding: "utf8",
          maxBuffer: 4 * 1024 * 1024,
        })
      : spawnSync("script", ["-q", "/dev/null", ...execArgv], {
          env: runEnv,
          stdio: ["ignore", "pipe", "pipe"],
          encoding: "utf8",
          maxBuffer: 4 * 1024 * 1024,
        });
  } else if (usePty && process.platform === "linux") {
    const shellCmd = execString ?? execArgv.map((a) => `'${a.replace(/'/g, "'\\''")}'`).join(" ");
    res = spawnSync("script", ["-qec", shellCmd, "/dev/null"], {
      env: runEnv,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
    });
  }

  // Fallback to direct spawn (with FORCE_COLOR=1) when PTY is disabled, on
  // Windows, or if `script` is unavailable / fails ioctl in a sandbox.
  if (!res || res.error || (usePty && (res.stderr ?? "").includes("tcgetattr"))) {
    res = execString
      ? spawnSync(execString, {
          shell: true,
          env: runEnv,
          stdio: ["ignore", "pipe", "pipe"],
          encoding: "utf8",
          maxBuffer: 4 * 1024 * 1024,
        })
      : spawnSync(execArgv[0], execArgv.slice(1), {
          env: runEnv,
          stdio: ["ignore", "pipe", "pipe"],
          encoding: "utf8",
          maxBuffer: 4 * 1024 * 1024,
        });
  }

  if (res.error) {
    throw new Error(`Failed to execute command: ${res.error.message}`);
  }

  // `script` merges stdout+stderr into stdout with CRLF and, when stdin is
  // closed (`/dev/null`), macOS `script` echoes leading `^D\b\b` from EOF.
  const combined = `${res.stdout ?? ""}${res.stderr ?? ""}`
    .replace(/\r\n/g, "\n")
    .replace(/^(?:\^D\x08\x08|\x04)+/, "")
    .replace(/[\r\n]+$/, "");

  const output = includePrompt ? (combined ? `$ ${displayCmd}\n${combined}` : `$ ${displayCmd}`) : combined;
  return { output, status: res.status ?? 0 };
}

function copyImageToClipboard(bytes, format) {
  const dir = mkdtempSync(join(tmpdir(), "boron-clip-"));
  const ext = EXT_BY_FORMAT[format] ?? "png";
  const tmpFile = join(dir, `boron.${ext}`);
  writeFileSync(tmpFile, bytes);

  try {
    if (process.platform === "darwin") {
      if (format === "svg") {
        const res = spawnSync("pbcopy", { input: bytes });
        if (res.status !== 0) throw new Error("pbcopy failed");
        return;
      }
      const typeClass = format === "jpeg" ? "JPEG picture" : "«class PNGf»";
      const script = `set the clipboard to (read (POSIX file ${JSON.stringify(tmpFile)}) as ${typeClass})`;
      const res = spawnSync("osascript", ["-e", script], { encoding: "utf8" });
      if (res.status !== 0) {
        throw new Error(res.stderr?.trim() || "osascript clipboard write failed");
      }
      return;
    }

    if (process.platform === "linux") {
      const mime = format === "svg" ? "image/svg+xml" : `image/${format}`;
      const wl = spawnSync("wl-copy", ["--type", mime], { input: bytes });
      if (!wl.error && wl.status === 0) return;
      const xclip = spawnSync("xclip", ["-selection", "clipboard", "-t", mime, "-i", tmpFile]);
      if (!xclip.error && xclip.status === 0) return;
      throw new Error("Could not copy to clipboard (install wl-copy or xclip).");
    }

    if (process.platform === "win32") {
      if (format === "svg") {
        const res = spawnSync("clip", { input: bytes });
        if (res.status !== 0) throw new Error("clip failed");
        return;
      }
      const ps = `Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; [System.Windows.Forms.Clipboard]::SetImage([System.Drawing.Image]::FromFile(${JSON.stringify(tmpFile)}))`;
      const res = spawnSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8" });
      if (res.status !== 0) throw new Error(res.stderr?.trim() || "PowerShell clipboard write failed");
      return;
    }

    throw new Error(`Clipboard copy is not supported on ${process.platform}.`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function openInBrowser(url) {
  if (process.platform === "darwin") {
    const res = spawnSync("open", [url]);
    if (res.status !== 0) throw new Error("Failed to open URL via open(1).");
  } else if (process.platform === "linux") {
    const res = spawnSync("xdg-open", [url]);
    if (res.status !== 0) throw new Error("Failed to open URL via xdg-open.");
  } else if (process.platform === "win32") {
    const res = spawnSync("cmd", ["/c", "start", "", url]);
    if (res.status !== 0) throw new Error("Failed to open URL.");
  } else {
    throw new Error(`Opening browser URLs is not supported on ${process.platform}.`);
  }
}

async function handleInfoCommand(command, origin, wantsJson, fetchImpl, stdout, stderr) {
  const url = `${origin}/api/docs${wantsJson || command !== "docs" ? "?format=json" : ""}`;
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: wantsJson || command !== "docs" ? "application/json" : "text/plain" },
    });
  } catch (error) {
    stderr.write(`boron: could not reach ${url}: ${error.message}\n`);
    return 1;
  }

  if (!response.ok) {
    stderr.write(`boron: ${url} returned HTTP ${response.status}\n`);
    return 1;
  }

  if (command === "docs" && !wantsJson) {
    stdout.write(await response.text());
    return 0;
  }

  const docs = await response.json();
  if (command === "docs") {
    stdout.write(JSON.stringify(docs, null, 2) + "\n");
    return 0;
  }

  const section = docs[command];
  if (!Array.isArray(section)) {
    stderr.write(`boron: unknown documentation section "${command}"\n`);
    return 1;
  }

  if (wantsJson) {
    stdout.write(JSON.stringify(section, null, 2) + "\n");
    return 0;
  }

  for (const item of section) {
    if (command === "aspects") {
      stdout.write(`${item.id.padEnd(10)} ${item.width}x${item.height} (${item.label})\n`);
    } else if (command === "formats") {
      stdout.write(`${item.id.padEnd(8)} .${item.extension.padEnd(5)} ${item.contentType}\n`);
    } else if (command === "languages") {
      stdout.write(`${item.id.padEnd(14)} ${item.label}\n`);
    } else {
      stdout.write(`${item.id.padEnd(18)} ${item.name}\n`);
    }
  }
  return 0;
}

export async function runCli(rawArgv, io = {}) {
  const stdin = io.stdin ?? process.stdin;
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const fetchImpl = io.fetch ?? globalThis.fetch;
  const env = io.env ?? process.env;
  const isStdinTty = io.isStdinTty ?? Boolean(stdin.isTTY);
  const isStdoutTty = io.isStdoutTty ?? Boolean(stdout.isTTY);
  const readStdin =
    io.readStdin ??
    (async () => {
      const chunks = [];
      for await (const chunk of stdin) {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      }
      return Buffer.concat(chunks).toString("utf8");
    });

  const { cliArgv, execArgv } = splitExecArgs(rawArgv);
  const { argv, titleBar, prompt, pty } = preprocessArgv(cliArgv);

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        output: { type: "string", short: "o" },
        format: { type: "string", short: "f" },
        theme: { type: "string", short: "t" },
        backdrop: { type: "string", short: "b" },
        language: { type: "string", short: "l" },
        columns: { type: "string", short: "w" },
        title: { type: "string" },
        aspect: { type: "string" },
        padding: { type: "string" },
        radius: { type: "string" },
        shadow: { type: "string" },
        scale: { type: "string" },
        param: { type: "string", short: "p", multiple: true },
        exec: { type: "string", short: "x" },
        copy: { type: "boolean", short: "c", default: false },
        link: { type: "boolean", default: false },
        url: { type: "boolean", default: false },
        open: { type: "boolean", default: false },
        docs: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        quiet: { type: "boolean", short: "q", default: false },
        base: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (error) {
    stderr.write(`boron: ${error.message}\nRun \`boron --help\` for usage.\n`);
    return 1;
  }

  const { values, positionals } = parsed;

  if (values.help) {
    stdout.write(formatHelp());
    return 0;
  }

  if (values.version) {
    stdout.write(`${CLI_VERSION}\n`);
    return 0;
  }

  let origin;
  try {
    origin = normalizeOrigin(values.base ?? env.BORON_URL ?? DEFAULT_BASE_URL);
  } catch {
    stderr.write(`boron: invalid --base URL "${values.base ?? env.BORON_URL}"\n`);
    return 1;
  }

  // Handle `boron docs`, `boron themes`, `boron backdrops`, `boron --docs`, etc.
  const firstPositional = positionals[0];
  if (values.docs) {
    return handleInfoCommand("docs", origin, values.json, fetchImpl, stdout, stderr);
  }
  const isRegularFile = firstPositional && existsSync(firstPositional) && statSync(firstPositional).isFile();
  if (!execArgv && !values.exec && firstPositional && INFO_COMMANDS.has(firstPositional) && !isRegularFile) {
    return handleInfoCommand(firstPositional, origin, values.json, fetchImpl, stdout, stderr);
  }

  // Determine input content.
  let content = "";
  let inferredLanguage;

  if (values.exec || (execArgv && execArgv.length > 0)) {
    try {
      const captured = captureCommand({
        execString: values.exec,
        execArgv,
        usePty: pty,
        includePrompt: prompt,
        env,
      });
      content = captured.output;
      if (captured.status !== 0 && !values.quiet) {
        stderr.write(`boron: command exited with code ${captured.status} (rendering output anyway)\n`);
      }
    } catch (error) {
      stderr.write(`boron: ${error.message}\n`);
      return 1;
    }
  } else if (firstPositional) {
    try {
      content = readFileSync(firstPositional, "utf8").replace(/[\r\n]+$/, "");
    } catch (error) {
      stderr.write(`boron: could not read "${firstPositional}": ${error.message}\n`);
      return 1;
    }
    if (!values.language && !HAS_ANSI.test(content)) {
      const ext = extname(firstPositional).toLowerCase();
      inferredLanguage = LANG_BY_EXT[ext] ?? "auto";
    }
  } else if (!isStdinTty) {
    content = (await readStdin()).replace(/[\r\n]+$/, "");
  } else {
    stdout.write(formatHelp());
    return 0;
  }

  if (content === "") {
    stderr.write("boron: input is empty\n");
    return 1;
  }

  let format;
  try {
    format = inferFormat(values.format, values.output);
  } catch (error) {
    stderr.write(`boron: ${error.message}\n`);
    return 1;
  }

  const columnsRaw = values.columns ?? "auto";
  const resolvedColumns = columnsRaw.toLowerCase() === "auto" ? autoColumns(content) : columnsRaw;
  const language = values.language ?? inferredLanguage;
  let styleParams;
  try {
    styleParams = buildStyleParams(values, titleBar, resolvedColumns, language);
  } catch (error) {
    stderr.write(`boron: ${error.message}\n`);
    return 1;
  }

  const localShareUrl = buildLocalShareUrl(origin, content, styleParams);
  const renderGetUrl = buildRenderGetUrl(origin, content, styleParams, format, values.scale);

  const linkOnlyMode = (values.link || values.url || values.open) && !values.output && !values.copy;
  if (linkOnlyMode) {
    let resolvedShareLink = localShareUrl;
    // Share links carry colors inside `content`; when highlighting plain code
    // without saving an image, ask the server (lightweight SVG, no WASM) for
    // the highlighted `X-Boron-Link`, falling back locally if offline.
    if ((values.link || values.open) && language && language !== "ansi") {
      try {
        const svgUrl = buildRenderGetUrl(origin, content, styleParams, "svg", undefined);
        const res =
          svgUrl.length <= MAX_QUERY_URL_LENGTH
            ? await fetchImpl(svgUrl, { method: "GET" })
            : await fetchImpl(`${origin}/api/render?${new URLSearchParams([...styleParams, ["format", "svg"]])}`, {
                method: "POST",
                headers: { "Content-Type": "text/plain; charset=utf-8" },
                body: content,
              });
        const serverLink = res.ok ? res.headers.get("x-boron-link") : null;
        if (serverLink) resolvedShareLink = serverLink;
      } catch {
        // Offline fallback to local unhighlighted share link.
      }
    }

    if (values.url) {
      if (renderGetUrl.length > MAX_QUERY_URL_LENGTH && !values.quiet) {
        stderr.write("boron: warning: input exceeds 8 KB GET URL limit; use POST or shorten input\n");
      }
      stdout.write(`${renderGetUrl}\n`);
    }
    if (values.link) {
      stdout.write(`${resolvedShareLink}\n`);
    }
    if (values.open) {
      try {
        (io.openInBrowser ?? openInBrowser)(resolvedShareLink);
      } catch (error) {
        stderr.write(`boron: ${error.message}\n`);
        return 1;
      }
      if (!values.link && !values.url && !values.quiet) {
        stdout.write(`${resolvedShareLink}\n`);
      }
    }
    return 0;
  }

  // Decide whether to render via CDN-cached GET or unlimited-length POST.
  let response;
  try {
    if (renderGetUrl.length <= MAX_QUERY_URL_LENGTH) {
      response = await fetchImpl(renderGetUrl, { method: "GET" });
    } else {
      const postParams = new URLSearchParams(styleParams);
      if (format !== "png") postParams.set("format", format);
      if (values.scale !== undefined) postParams.set("scale", values.scale);
      response = await fetchImpl(`${origin}/api/render?${postParams}`, {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: content,
      });
    }
  } catch (error) {
    stderr.write(`boron: failed to reach ${origin}/api/render: ${error.message}\n`);
    return 1;
  }

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const text = await response.text();
      try {
        const json = JSON.parse(text);
        if (json?.error) detail = json.error;
      } catch {
        if (text.trim()) detail = text.trim();
      }
    } catch {
      // ignore read failure
    }
    stderr.write(`boron: render failed: ${detail}\n`);
    return 1;
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  const shareLink = response.headers.get("x-boron-link") ?? localShareUrl;

  const writeToStdout = values.output === "-" || (!values.output && !values.copy && !isStdoutTty);

  if (writeToStdout) {
    stdout.write(Buffer.from(bytes));
  } else if (values.output || !values.copy) {
    const outPath = values.output ?? `boron.${EXT_BY_FORMAT[format]}`;
    writeFileSync(outPath, bytes);
    if (!values.quiet) {
      stdout.write(`${outPath}\n`);
      stdout.write(`${shareLink}\n`);
    }
  }

  if (values.copy) {
    try {
      (io.copyImageToClipboard ?? copyImageToClipboard)(bytes, format);
    } catch (error) {
      stderr.write(`boron: ${error.message}\n`);
      return 1;
    }
    if (!writeToStdout && !values.output && !values.quiet) {
      stderr.write(`Copied ${format.toUpperCase()} to clipboard.\n`);
      if (values.link) stdout.write(`${shareLink}\n`);
    }
  }

  if (values.url && !writeToStdout) {
    stdout.write(`${renderGetUrl}\n`);
  }

  if (values.open) {
    try {
      (io.openInBrowser ?? openInBrowser)(shareLink);
    } catch (error) {
      stderr.write(`boron: ${error.message}\n`);
      return 1;
    }
  }

  return 0;
}

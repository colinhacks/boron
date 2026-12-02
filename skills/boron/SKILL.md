---
name: boron
description: Create terminal screenshots with boron.sh, a window with a title bar on a gradient backdrop, from real terminal output (ANSI colors kept) or from source code. Use when the user asks for a terminal screenshot, an image of command output, a picture of a CLI run, or a pretty code or terminal image to share. Uses direct HTTP requests to boron.sh/api/render or an installed boron CLI without needing a browser, saves PNG, SVG, JPEG or WebP locally, and returns a link that reopens the picture in the editor.
---

# Boron terminal screenshots

[boron.sh](https://boron.sh) renders terminal output and source code as a styled terminal window on a gradient backdrop. Generate images over HTTP directly with `curl`, or with the `boron` CLI when installed, with no browser required.

Every render returns both the image and an `X-Boron-Link` share URL that reopens the exact picture in the web editor.

## 1. Capture colored output

Keep ANSI escape codes when capturing command output. Most programs disable color when stdout is not a terminal, so force color in the environment:

```bash
FORCE_COLOR=1 CLICOLOR_FORCE=1 pnpm test 2>&1
git -c color.ui=always --no-pager log --graph --oneline -10
```

Programs that still drop color need a pseudo-terminal. Use `script -q /dev/null <cmd>` on macOS, `script -qec "<cmd>" /dev/null` on Linux, or let the `boron` CLI handle it with `boron -- <cmd>`.

When mocking up output by hand, write ANSI escapes directly, such as `printf '\e[32m✓\e[0m passed\n'`. Lines starting with `$ `, `❯ `, `> `, or `➜ ` render bold as commands, and plain lines after them dim automatically.

## 2. Generate directly over HTTP (`curl`)

Use the HTTP API directly with no install, API key, or browser required.

Send raw ANSI output via `POST /api/render` for arbitrary-length captures, reading the editable share link from the `X-Boron-Link` response header:

```bash
FORCE_COLOR=1 git log --oneline -10 | \
  curl -sS -D - -X POST --data-binary @- \
    "https://boron.sh/api/render?theme=tokyo-night&columns=auto&title=git+log" \
    -o ./git-log.png | grep -i '^x-boron-link:'
```

Send JSON when highlighting plain source code or combining content and settings in one payload:

```bash
curl -sS -X POST "https://boron.sh/api/render" \
  -H "Content-Type: application/json" \
  -d '{"text":"export const greet = (name: string) => `hi ${name}`;","language":"typescript","format":"svg","theme":"catppuccin-mocha"}' \
  -o ./greet.svg
```

Use `GET /api/render` (or `/api/render.png`, `.svg`, `.jpg`, `.webp`) for short snippets or cacheable Markdown `<img>` URLs:

```bash
curl -sS -G "https://boron.sh/api/render.png" \
  --data-urlencode $'$ npm test\n\e[32m✓\e[0m 42 passed' \
  -d theme=dracula \
  -d title="npm test" \
  -o ./out.png
```

GET responses are cached at the CDN edge. You can also render any `boron.sh/?...` share link directly by replacing `https://boron.sh/?` with `https://boron.sh/api/render?`.

Fetch live API documentation and current valid values over HTTP:

```bash
curl -sS "https://boron.sh/api/docs"
curl -sS "https://boron.sh/api/docs?format=json"
```

## 3. Generate with the `boron` CLI

Install globally with `npm install -g boron-cli` to get the `boron` command, or invoke on demand with `npx boron-cli@0.1.0`. It wraps the same HTTP API with zero runtime dependencies and prints the saved path followed by the editable `boron.sh` link:

```bash
# Run a command locally (boron executes it in a PTY and renders "$ <cmd>" + colored output)
boron --theme dracula -o ./git-log.png -- git log --oneline -10

# Run multiple commands in sequence in a single screenshot
boron -x "git branch --show-current" -x "git diff --stat HEAD~1"

# Pipe colored output from stdin (writes to /tmp/boron-*.png by default, or pass -o)
FORCE_COLOR=1 pnpm test 2>&1 | boron -o ./pnpm-test.png --title "pnpm test"

# Paste a boron.sh share link straight back into the CLI to export to disk
boron "https://boron.sh/?v=1&content=z..." -o ./tweaked.png

# Or run on demand with npx (pinned version)
FORCE_COLOR=1 git status | npx boron-cli@0.1.0 -o ./status.png

# Screenshot a source file (auto-highlights by extension)
boron src/index.ts -o ./code.svg --theme tokyo-night

# Open straight in boron.sh to edit interactively, or copy image to clipboard
FORCE_COLOR=1 git status | boron --open
FORCE_COLOR=1 git status | boron --copy

# Read live HTTP API parameter documentation, themes, and backdrops
boron docs
boron docs --json
boron themes
boron backdrops
```

## Parameters and flags

Use the defaults unless the user asks for specific styling, and report which settings were used. Every CLI flag maps to the corresponding query parameter on `/api/render`:

| Query param | CLI flag | Values | Default |
| --- | --- | --- | --- |
| `format` | `-f, --format` | `png`, `svg`, `jpeg` (`jpg`), `webp` | `png` (or inferred from `-o`) |
| `scale` | `--scale` | `0.5`–`3` (raster formats) | `2` |
| `theme` | `-t, --theme` | `boron`, `vscode`, `dracula`, `tokyo-night`, `catppuccin-mocha`, `nord`, `one-dark`, `solarized-dark` | `boron` |
| `backdrop` | `-b, --backdrop` | rainbow hue (`red`–`pink`, optional `:pastel`/`:vivid`/`:deep` and `:0`–`:180` hue spread), neutral (`snow`–`ink`), `solid:<id>`, `none`, `#rrggbb`, or `#rrggbb,#rrggbb[@angle]` | `purple` |
| `language` | `-l, --language` | `ansi`, `auto`, `typescript`, `javascript`, `python`, `rust`, `go`, `json`, `bash`, `yaml`, `sql` | `ansi` (CLI infers from file extension) |
| `columns` | `-w, --columns` | `auto` or `1`–`400` | `80` on HTTP (`auto` in CLI) |
| `title` | `--title` | text, up to 200 characters | empty |
| `titleBar` | `--title-bar` / `--no-title-bar` | `1`/`true`/`on` or `0`/`false`/`off` | `on` |
| `aspect` | `--aspect` | `og` (1200×630), `square` (1080×1080), `wide` (1920×1080) | sized to content |
| `padding` | `--padding` | px around the window, `0`–`400` | `48` |
| `radius` | `--radius` | corner radius in px, `0`–`200` | `12` |
| `shadow` | `--shadow` | `0`–`100` | `100` |

Unknown themes or backdrops fall back to the default, and out-of-range numbers clamp, so check the spelling or confirm against `https://boron.sh/api/docs`.

## Offline share links

When working with no network access, `scripts/link.mjs` beside this file builds a `boron.sh` link locally from stdin with Node 18+ and zero dependencies:

```bash
FORCE_COLOR=1 pnpm test | node scripts/link.mjs --title "pnpm test"
```

## Reporting results

Tell the user the saved file path, the `boron.sh` share link so they can reopen and edit the screenshot, and any non-default settings used.

## Troubleshooting

- **Missing colors:** the command suppressed ANSI escapes when piped. Check with `cat -v` for `^[[` sequences and force color via `FORCE_COLOR=1 CLICOLOR_FORCE=1` or a PTY (`script` / `boron -- <cmd>`).
- **Uncolored source code:** pass `language=<id>` / `--language <id>` (or `auto`). Leave it off for output that already carries ANSI colors.
- **Oversized output:** documents cap at 5,000 lines and 512 KB, and a few dozen lines read best in a screenshot. Trim to the relevant lines before rendering.

# `boron-cli`

CLI for [boron.sh](https://boron.sh) — turn ANSI terminal output or source code into editable screenshots (PNG, SVG, JPEG, WebP) and shareable links.

Zero runtime dependencies. The CLI wraps the `https://boron.sh/api/render` HTTP API, automatically using CDN-cached `GET` requests for short inputs and `POST` for large captures, and reads live parameter documentation from `/api/docs`.

## Installation

Install globally to get the `boron` command, or invoke it on demand with `npx`:

```bash
npm install -g boron-cli
npx boron-cli --help
```

## Usage

Pipe ANSI terminal output from any command into `boron` (writes to a temp file in `/tmp` by default, or pass `-o`):

```bash
git diff --color=always --stat | boron
FORCE_COLOR=1 pnpm test | boron -o test.png --title "pnpm test"
```

Tweak a screenshot in the [boron.sh](https://boron.sh) web editor, then paste its URL straight back into `boron` to render it to disk (with optional overrides like `-f svg`):

```bash
boron "https://boron.sh/?v=1&content=z...&theme=dracula&backdrop=pink:pastel" -o final.png
```

Run a command directly after `--` to capture colors through a PTY and prepend the `$ <cmd>` prompt line:

```bash
boron --theme dracula -o log.png -- git log --oneline -8
```

Pass a source file to auto-highlight by file extension:

```bash
boron src/index.ts -o code.svg --theme tokyo-night --backdrop amber
```

Pass custom gradients (`#rrggbb,#rrggbb[@angle]`), flat presets (`solid:<id>`), or any future API query parameter with `-p` / `--param`:

```bash
boron --backdrop "#1e3a8a,#9333ea@45" -o grad.png -- git status
```

Copy an image straight to the clipboard or open piped output in the live web editor:

```bash
FORCE_COLOR=1 git status | boron --copy
FORCE_COLOR=1 pnpm test | boron --open
```

Print a cacheable Markdown `<img>` URL or an editable share link without writing a file:

```bash
echo '$ echo hi' | boron --url --theme catppuccin-mocha
echo '$ echo hi' | boron --link
```

## Live API documentation

Inspect the current query parameters, themes, backdrops, languages, and presets straight from `boron.sh`:

```bash
boron docs
boron docs --json
boron themes
boron backdrops
```

## Direct HTTP API

Every feature is also available over plain HTTP with no install:

- **Docs:** `GET https://boron.sh/api/docs` (pass `?format=json` or `Accept: application/json` for the JSON schema)
- **Cached image URL:** `GET https://boron.sh/api/render.png?text=...&theme=dracula`
- **Raw ANSI or JSON body:** `POST https://boron.sh/api/render?theme=dracula`

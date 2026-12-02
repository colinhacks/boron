<h1 align="center">
  <img src="public/mark.svg" alt="" width="88" height="88">
  <br>
  Boron
</h1>

<p align="center">Gorgeous, editable terminal screenshots.</p>

<p align="center"><a href="https://boron.sh"><b>boron.sh</b></a></p>

<p align="center">
  <img src="docs/app.png" alt="The Boron editor: a terminal block on a gradient backdrop, with theme, backdrop and window controls in the sidebar">
</p>

## Features

- **Paste real output and keep its colors.** ANSI escapes are parsed in full, including 256-color and truecolor, and rich text is read from the clipboard for the terminals that write it.
- **Edit it like a document.** Select any run and recolor it, or type your own. Colors are chalk's sixteen names rather than hex, so switching theme re-maps them.
- **Select a column, not a run.** Terminal output is a grid, so the thing you want to restyle is often vertical — one column of a table, the `tree` gutter, the timestamps down the left. Alt-drag (⌥ on a Mac) draws a rectangle instead of a flowing selection, and recolors, deletes or copies exactly those cells on every row.
- **Command lines render bright, output dims.** A line opening with `$`, `❯`, a bare `>`, or oh-my-zsh's `➜` is treated as a command; everything else recedes.
- **Eight themes** — Boron, VS Code Dark+, Dracula, Tokyo Night, Catppuccin Mocha, Nord, One Dark, Solarized Dark.
- **Export PNG, SVG, JPEG or WebP**, or copy the image straight to the clipboard.
- **Copy it back out as text** — raw ANSI, a runnable chalk snippet, or plain text. Mock up what you want a program to print, then hand an agent the escape sequence.
- **Use the HTTP API or CLI.** Hit `https://boron.sh/api/render` directly over HTTP or run the [`boron-cli`](packages/cli) wrapper to generate PNG, SVG, JPEG or WebP without opening a browser.
- **Let an agent take the screenshot.** The [Boron skill](skills/boron/SKILL.md) uses the HTTP API and CLI to save an image and return an editable link. Install it with `npx skills add colinhacks/boron`.

## HTTP API & CLI

Generate screenshots directly over HTTP with `curl` (no install or browser required):

```bash
# POST raw ANSI from stdin (no URL length limit)
FORCE_COLOR=1 git log --oneline -8 | \
  curl -sS -X POST --data-binary @- \
    "https://boron.sh/api/render?theme=tokyo-night&columns=auto&title=git+log" \
    -o git-log.png

# GET for short snippets and cacheable Markdown <img> tags
curl -sS -G "https://boron.sh/api/render.png" \
  --data-urlencode $'$ npm test\n\e[32m✓\e[0m 42 passed' \
  -d theme=dracula -d title="npm test" -o out.png

# Fetch all query parameters, themes, backdrops and examples
curl -sS https://boron.sh/api/docs
```

Or install the zero-dependency [`boron-cli`](packages/cli) package (`npm install -g boron-cli` or `npx boron-cli`):

```bash
# Run a command locally (keeps colors via PTY and renders "$ <cmd>" + output)
boron -- git diff --stat HEAD~1

# Run multiple commands in sequence in one screenshot
boron -x "git branch --show-current" -x "git diff --stat HEAD~1"

# Pipe output or re-render a tweaked boron.sh URL straight to disk
FORCE_COLOR=1 pnpm test | boron -o test.png --title "pnpm test"
boron "https://boron.sh/?v=1&content=z..." -o final.png

# Read the live HTTP query parameter reference
boron docs
```

<p align="center">
  <img src="public/example.png" alt="An exported terminal block showing a dev server starting, with a colored prompt, underlined links, a filled project name and a green READY badge">
</p>

Everything Boron draws is representable in a real terminal. The palette is chalk's sixteen colors, the modifiers are chalk's modifiers, and the automatic styling is expressed as chalk marks rather than hand-picked hex, so the picture you compose and the escape sequence you copy out are the same thing.

Development notes live in [AGENTS.md](AGENTS.md).

Try it 👉 [https://boron.sh](https://boron.sh)

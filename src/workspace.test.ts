import { describe, expect, it } from "vitest";
import { MAX_LINES, type LineElement } from "./core/document.ts";
import { DEFAULT_THEME } from "./core/themes.ts";
import { DEFAULT_BACKGROUND_ID, TRANSPARENT_ID } from "./export/background.ts";
import { DEFAULT_FRAME, MAX_TITLE_LENGTH } from "./export/layout.ts";
import {
  sanitizeBackgroundId,
  sanitizeDocument,
  sanitizeFrame,
  sanitizeThemeId,
  sanitizeWorkspace,
} from "./workspace.ts";

const document: LineElement[] = [
  { type: "line", children: [{ text: "$ npm run build" }] },
  { type: "line", children: [{ text: "built in 1.2s", fg: "green", bold: true }] },
];

describe("sanitizing", () => {
  it("clamps a frame that would take the layout somewhere silly", () => {
    expect(
      sanitizeFrame({ framePadding: 1e9, radius: -40, shadowStrength: 900, columns: 0.5 }),
    ).toEqual({
      ...DEFAULT_FRAME,
      framePadding: 400,
      radius: 0,
      shadowStrength: 100,
      columns: 1,
    });
  });

  it("falls back per field, not wholesale", () => {
    expect(sanitizeFrame({ radius: 20, title: 4 })).toEqual({ ...DEFAULT_FRAME, radius: 20 });
    expect(sanitizeFrame(null)).toEqual(DEFAULT_FRAME);
    expect(sanitizeFrame({ framePadding: Number.NaN }).framePadding).toBe(DEFAULT_FRAME.framePadding);
  });

  it("keeps an aspect it recognizes and drops one it does not", () => {
    expect(sanitizeFrame({ aspect: "og" }).aspect).toBe("og");
    expect(sanitizeFrame({ aspect: "square" }).aspect).toBe("square");
    // Not "fall back to another preset" — an unknown canvas has to become no
    // canvas, or a stored workspace crops the picture to a shape nobody picked.
    expect(sanitizeFrame({ aspect: "instagram-story" }).aspect).toBeNull();
    expect(sanitizeFrame({ aspect: 3 }).aspect).toBeNull();
    expect(sanitizeFrame({}).aspect).toBeNull();
  });

  it("turns an unknown theme or backdrop into the default", () => {
    expect(sanitizeThemeId("no-such-theme")).toBe(DEFAULT_THEME.id);
    expect(sanitizeThemeId(12)).toBe(DEFAULT_THEME.id);
    expect(sanitizeBackgroundId("no-such-backdrop")).toBe(DEFAULT_BACKGROUND_ID);
    expect(sanitizeBackgroundId(TRANSPARENT_ID)).toBe(TRANSPARENT_ID);
    expect(sanitizeBackgroundId("mint")).toBe("mint");
  });

  /**
   * A fill is a colour rather than a name, so there is no list to check it
   * against — the syntax is the whole check, and it has to be as tight as the
   * one guarding a run's colour. A backdrop ends up in a PNG rather than in an
   * escape sequence, but `background: red` in a stored workspace would still be
   * a value the exporters cannot agree on with the preview.
   */
  it("keeps a fill colour, in one spelling, and only when it is one", () => {
    expect(sanitizeBackgroundId("#ff6600")).toBe("#ff6600");
    expect(sanitizeBackgroundId("#FF6600")).toBe("#ff6600");
    // Both short forms land on the same six digits the picker would write.
    expect(sanitizeBackgroundId("#f60")).toBe("#ff6600");
    expect(sanitizeBackgroundId("#F60")).toBe("#ff6600");
    for (const rejected of ["rebeccapurple", "#ff660", "#gggggg", "#ff66000", "red-ish", "#", "rgb(1,2,3)"]) {
      expect(sanitizeBackgroundId(rejected), rejected).toBe(DEFAULT_BACKGROUND_ID);
    }
  });

  it("keeps solid presets, tone/spread modifiers, and custom gradients in canonical spelling, and rejects malformed ones", () => {
    expect(sanitizeBackgroundId("orange")).toBe("orange");
    expect(sanitizeBackgroundId("orange:vivid:90")).toBe("orange");
    expect(sanitizeBackgroundId("orange:pastel")).toBe("orange:pastel");
    expect(sanitizeBackgroundId("orange:deep:45")).toBe("orange:deep:45");
    expect(sanitizeBackgroundId("orange:vivid:45")).toBe("orange:45");
    expect(sanitizeBackgroundId("solid:orange")).toBe("solid:orange");
    expect(sanitizeBackgroundId("solid:orange:vivid")).toBe("solid:orange");
    expect(sanitizeBackgroundId("solid:orange:pastel")).toBe("solid:orange:pastel");
    expect(sanitizeBackgroundId("solid:mint")).toBe("solid:mint");
    expect(sanitizeBackgroundId("midnight")).toBe("midnight");
    expect(sanitizeBackgroundId("crimson")).toBe("crimson");
    expect(sanitizeBackgroundId("solid:nope")).toBe(DEFAULT_BACKGROUND_ID);

    expect(sanitizeBackgroundId("#ff9526,#ea580c")).toBe("#ff9526,#ea580c");
    expect(sanitizeBackgroundId("#F60,#09F@135")).toBe("#ff6600,#0099ff");
    expect(sanitizeBackgroundId("#F60,#09F@90")).toBe("#ff6600,#0099ff@90");
    expect(sanitizeBackgroundId("#ff9526,#fde047,#ea580c@45")).toBe("#ff9526,#fde047,#ea580c@45");

    for (const rejected of [
      "orange:181",
      "orange:neon",
      "snow:pastel",
      "solid:orange:90",
      "#ff6600,red",
      "#ff6600@90",
      "#ff6600,#000000@360",
      "#ff6600,#000000@-5",
      "#ff6600,#000000@abc",
      "linear-gradient(red, blue)",
    ]) {
      expect(sanitizeBackgroundId(rejected), rejected).toBe(DEFAULT_BACKGROUND_ID);
    }
  });

  it("rejects anything that is not a Slate document", () => {
    expect(sanitizeDocument([])).toBeNull();
    expect(sanitizeDocument("lines")).toBeNull();
    expect(sanitizeDocument([{ type: "paragraph", children: [{ text: "x" }] }])).toBeNull();
    expect(sanitizeDocument([{ type: "line", children: [{ bold: true }] }])).toBeNull();
    expect(sanitizeDocument(document)).toEqual(document);
  });

  it("gives a childless line the empty leaf Slate insists on", () => {
    expect(sanitizeDocument([{ type: "line", children: [] }])).toEqual([
      { type: "line", children: [{ text: "" }] },
    ]);
  });

  /**
   * The one property the whole tool rests on: everything Boron draws has to be
   * something a terminal could have printed. A URL is written by whoever sends
   * it, so this is the door that has to hold.
   */
  it("drops any mark that has no escape code behind it", () => {
    const smuggled = [
      {
        type: "line",
        children: [
          { text: "a", fg: "rebeccapurple" },
          { text: "b", bg: "oklch(0.7 0.1 200)" },
          { text: "c", fg: "url(https://example.com/x.png)" },
          { text: "d", fg: "#12345" },
          { text: "e", fg: "ansi256:256" },
          { text: "f", blink: true, fontSize: 96 },
          { text: "g", bold: "yes" },
        ],
      },
    ];
    expect(sanitizeDocument(smuggled)).toEqual([
      {
        type: "line",
        children: [
          { text: "a" },
          { text: "b" },
          { text: "c" },
          { text: "d" },
          { text: "e" },
          { text: "f" },
          { text: "g" },
        ],
      },
    ]);
  });

  it("keeps every color a terminal can actually be told", () => {
    const legal = [
      {
        type: "line",
        children: [
          { text: "a", fg: "greenBright" },
          { text: "b", bg: "ansi256:255" },
          { text: "c", fg: "ansi256:0" },
          { text: "d", fg: "#1e3a8a" },
          { text: "e", fg: "#abc" },
          { text: "f", bold: true, dim: true, italic: true, underline: true },
          { text: "g", strikethrough: true, inverse: true, hidden: true },
        ],
      },
    ];
    expect(sanitizeDocument(legal)).toEqual(legal);
  });

  /**
   * The block neither scrolls nor virtualizes, so every line is a real DOM node.
   * A stored workspace is the reader's own, but it is still bytes on disk that
   * something else could have written.
   */
  it("refuses more document than anyone meant", () => {
    const line = () => ({ type: "line", children: [{ text: "x" }] });
    expect(sanitizeDocument(Array.from({ length: MAX_LINES }, line))).toHaveLength(MAX_LINES);
    expect(sanitizeDocument(Array.from({ length: MAX_LINES + 1 }, line))).toBeNull();
  });

  it("clamps the title to what the sidebar can produce", () => {
    expect(sanitizeFrame({ title: "z".repeat(500) }).title).toHaveLength(MAX_TITLE_LENGTH);
  });

  it("holds that door for a whole workspace, not just a document", () => {
    const restored = sanitizeWorkspace(
      {
        document: [{ type: "line", children: [{ text: "hi", fg: "rebeccapurple", bold: true }] }],
        themeId: "nord",
        backgroundId: "mint",
        frame: { framePadding: 12 },
      },
      document,
    );
    expect(restored.document).toEqual([{ type: "line", children: [{ text: "hi", bold: true }] }]);
    expect(restored.themeId).toBe("nord");
    expect(restored.frame).toEqual({ ...DEFAULT_FRAME, framePadding: 12 });
  });
});

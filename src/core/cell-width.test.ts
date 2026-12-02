import { describe, expect, it } from "vitest";
import { displayWidth } from "./cell-width.ts";

describe("displayWidth", () => {
  it("counts printable ASCII as one cell per character", () => {
    expect(displayWidth("")).toBe(0);
    expect(displayWidth("$ npm run build --workspace=@acme/app")).toBe(37);
  });

  it("counts bundled terminal symbols and Nerd Font icons as one cell", () => {
    // Box drawing, arrows, dingbats, and Private Use Area icons all advance
    // 0.600 em in the bundled JetBrains Mono Nerd Font.
    expect(displayWidth("╭─➜✓✗⚠█")).toBe(7);
    expect(displayWidth("\ue0b0\ue0a0\uf07b")).toBe(3);
    expect(displayWidth("\u{f0004}")).toBe(1);
    expect(displayWidth("Ω ℂ é Ж α")).toBe(9);
  });

  it("counts East Asian wide and fullwidth characters as two cells", () => {
    expect(displayWidth("中文")).toBe(4);
    expect(displayWidth("あいう")).toBe(6);
    expect(displayWidth("한글")).toBe(4);
    expect(displayWidth("ＡＢ")).toBe(4);
  });

  it("counts emoji presentation clusters as two cells and combining marks as zero", () => {
    expect(displayWidth("🚀")).toBe(2);
    expect(displayWidth("👨‍👩‍👧‍👦")).toBe(2);
    expect(displayWidth("🇺🇸")).toBe(2);
    expect(displayWidth("1️⃣")).toBe(2);
    expect(displayWidth("⚠️")).toBe(2);
    expect(displayWidth("⚠")).toBe(1);
    expect(displayWidth("e\u0301")).toBe(1);
  });

  it("counts control characters and zero-width formatters as zero", () => {
    expect(displayWidth("\u200b\ufeff")).toBe(0);
    expect(displayWidth("a\u200bb")).toBe(2);
  });
});

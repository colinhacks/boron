import { embeddedFontCss, fontUsage } from "./fonts.ts";
import { buildOps, textOps } from "./paint.ts";
import type { Scene } from "./scene.ts";
import { buildSvg } from "./svg-core.ts";

/**
 * A standalone SVG with the font embedded, so the file renders identically
 * anywhere. Every run is positioned at the x we measured rather than left to
 * flow, which is what keeps the SVG and the PNG pixel-aligned.
 */
export async function renderToSvg(scene: Scene): Promise<string> {
  const ops = buildOps(scene);
  const fontCss = await embeddedFontCss(fontUsage(textOps(ops)));
  return buildSvg(scene, fontCss);
}

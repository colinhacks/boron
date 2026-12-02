export type ImageFormat = "png" | "jpeg" | "webp" | "svg";

export const IMAGE_FORMATS: readonly { id: ImageFormat; label: string; extension: string }[] = [
  { id: "png", label: "PNG", extension: "png" },
  { id: "svg", label: "SVG", extension: "svg" },
  { id: "jpeg", label: "JPEG", extension: "jpg" },
  { id: "webp", label: "WebP", extension: "webp" },
];

/**
 * Raster exports are drawn at 2×. A terminal block is small and mostly text, so
 * the retina copy is the one worth having and the file is cheap either way —
 * not worth a control of its own.
 */
export const EXPORT_SCALE = 2;

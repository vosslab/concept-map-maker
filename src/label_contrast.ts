// Choose a black or white SVG label for each bubble fill. The inline color
// travels with the map through SVG, PNG and PDF export.
function srgb_linearize(channel_255: number): number {
  // Convert an 8-bit sRGB channel value [0-255] to linear light [0-1].
  const c = channel_255 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relative_luminance(hex: string): number {
  // WCAG 2.x relative luminance: L = 0.2126R + 0.7152G + 0.0722B (linear).
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * srgb_linearize(r) + 0.7152 * srgb_linearize(g) + 0.0722 * srgb_linearize(b);
}

export function contrast_ratio(L1: number, L2: number): number {
  // WCAG contrast ratio given two relative luminances.
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Black and white label luminances (pre-computed constants).
const BLACK_LABEL = "#000000";
const WHITE_LABEL = "#ffffff";
const L_BLACK = 0; // relative luminance of #000000
const L_WHITE = 1; // relative luminance of #ffffff

export function label_color_for_fill(fill_hex: string): string {
  // Return the label color (black or white) that maximises contrast against
  // the given fill. White wins only when it yields strictly higher contrast.
  const L_fill = relative_luminance(fill_hex);
  const ratio_black = contrast_ratio(L_fill, L_BLACK);
  const ratio_white = contrast_ratio(L_fill, L_WHITE);
  return ratio_white > ratio_black ? WHITE_LABEL : BLACK_LABEL;
}

// Map-space typography shared by layout, collision checks and SVG labels.
import { measure_text_width } from "./measure_text";

export const PRIMARY_FACE = "Atkinson Hyperlegible Next";
export const CONDENSED_FACE = "IBM Plex Sans Condensed";
export const MAP_FAMILY = `'${PRIMARY_FACE}', sans-serif`;
const CONDENSED_FAMILY = `'${CONDENSED_FACE}', ${MAP_FAMILY}`;
export const CONCEPT_SIZE = 16;
export const CONCEPT_LINE_HEIGHT = 18;
export const CONCEPT_LINE_WIDTH = 144;

// Placement trials measure the same phrases thousands of times per map.
// Cache only after startup has settled both font loads. Node tests use estimates.
const widths = new Map<string, number>();
export function map_width(text: string, font: string, fallback: number): number {
  if (typeof document === "undefined") return text.length * fallback;
  const key = font + "\n" + text;
  const cached = widths.get(key);
  if (cached !== undefined) return cached;
  const measured = measure_text_width(text, font);
  const width = measured > 0 ? Math.ceil(measured) : text.length * fallback;
  if (widths.size >= 4096) widths.clear();
  widths.set(key, width);
  return width;
}

export function concept_width(text: string, family: string): number {
  return map_width(text, `${CONCEPT_SIZE}px ${family}`, 8);
}

// A wide label benefits from a condensed face only when it saves real space.
// Narrow letters, short names and connecting words stay in Atkinson.
export function concept_family(label: string): string {
  const normal = concept_width(label, MAP_FAMILY);
  if (normal <= CONCEPT_LINE_WIDTH) return MAP_FAMILY;
  const compact = concept_width(label, CONDENSED_FAMILY);
  return compact < normal && (compact <= CONCEPT_LINE_WIDTH || compact <= normal * 0.95)
    ? CONDENSED_FAMILY
    : MAP_FAMILY;
}

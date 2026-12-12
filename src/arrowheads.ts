// Marker and picker paths share a 16 by 14 viewBox. Every tip ends at
// (16, 7). Keeping one envelope lets a style change preserve hand-placed bends.
import { PALETTES, type ThemePalette } from "./palettes";

export const HEAD_LENGTH = 16;
export const HEAD_HALF_HEIGHT = 7;
export const HEAD_VIEWBOX = `0 0 ${HEAD_LENGTH} ${2 * HEAD_HALF_HEIGHT}`;
// The widest angle from the tip to a wing occurs at the chevron's shoulder.
export const HEAD_SLOPE = HEAD_HALF_HEIGHT / (HEAD_LENGTH - 5);
export const SHAFT_WIDTH = 1.8;

export const ARROWHEADS = {
  triangle: { name: "Triangle", path: "M0 0 L16 7 0 14 Z" },
  dart: { name: "Dart", path: "M0 0 L16 7 0 14 6 7 Z" },
  chevron: { name: "Chevron", path: "M0 0 H5 L16 7 5 14 H0 L11 7 Z" },
  leaf: { name: "Leaf", path: "M0 7 Q0 0 4 0 Q7 4 16 7 Q7 10 4 14 Q0 14 0 7 Z" },
} as const;
export type Arrowhead = keyof typeof ARROWHEADS;
export const DEFAULT_ARROWHEAD: Arrowhead = "triangle";
export const ARROWHEAD_CHOICES = Object.keys(ARROWHEADS) as Arrowhead[];

export function is_arrowhead(value: unknown): value is Arrowhead {
  return typeof value === "string" && Object.hasOwn(ARROWHEADS, value);
}

// Use one ink per map. Depth is encoded only by the bubble fill.
export function arrow_ink(palette: ThemePalette, dark: boolean, highlighted = false): string {
  if (highlighted) return dark ? "#5aabff" : "#1565c0";
  return PALETTES[palette][dark ? 1 : 5];
}

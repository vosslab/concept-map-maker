// Six light-to-dark stops per palette. Keep IDs stable for saved maps.
// Letter export also uses registry order for repeatable CSV theme selection.
// See docs/REPO_COLOR_PALETTE.md for the source hues and print checks.
type DepthRamp = readonly [string, string, string, string, string, string];

export const PALETTES = {
  earth: ["#f5f0e0", "#d4e6b5", "#a8c97a", "#7aaa50", "#4a7426", "#2e4a10"],
  fire: ["#fff8c2", "#ffd966", "#ffaa33", "#f07020", "#c62e0f", "#8a1a00"],
  amber: ["#f7f7c6", "#ffd080", "#f0a118", "#c28214", "#845400", "#4e3100"],
  canyon: ["#fff2dd", "#edcfbe", "#eba076", "#eb6518", "#a53c00", "#6f0f0f"],
  hibiscus: ["#ffeff7", "#e9cddb", "#ff8bc5", "#ff3c9d", "#ba005d", "#6c0a3b"],
  sunset: ["#fff2dd", "#ffd080", "#ff9191", "#d169ae", "#b60079", "#551e69"],
  orchid: ["#faf0fd", "#e0cfe6", "#db97f3", "#c862ed", "#9817c7", "#551e69"],
  blueberry: ["#eff3ff", "#cdd4e9", "#94aeff", "#5f86ff", "#003fff", "#1c3277"],
  glacier: ["#e8f6fe", "#a8dbfb", "#55b9f8", "#1f95e0", "#06629c", "#043a5b"],
  lagoon: ["#ccffff", "#73e5e6", "#14c3c4", "#459a9b", "#00696a", "#003e3f"],
  fern: ["#e6ffcc", "#ace673", "#63c463", "#4aa14a", "#006e00", "#004100"],
  peacock: ["#f7f7c6", "#ace673", "#14c7a3", "#459c8a", "#00696a", "#003366"],
  aurora: ["#ccfff5", "#74e8d0", "#77b8e1", "#6f8ade", "#9817c7", "#551e69"],
  fossil: ["#fff2dd", "#e3d6bf", "#c1ada2", "#9a8b82", "#665c56", "#373737"],
  dusk: ["#ffeff7", "#e9ccdf", "#bcaac3", "#888ea1", "#586068", "#003366"],
  graphite: ["#f3f3f3", "#d4d4d4", "#b0b0b0", "#8e8e8e", "#5e5e5e", "#373737"],
} as const satisfies Record<string, DepthRamp>;

export type ThemePalette = keyof typeof PALETTES;

export function is_palette(value: string): value is ThemePalette {
  return Object.prototype.hasOwnProperty.call(PALETTES, value);
}

//============================================
// depth_fill
//============================================
// Return the fill hex color for a bubble at the given BFS depth.
// Depth is clamped to [0, 5]: values below 0 are treated as 0, values
// above 5 use the darkest ramp entry (no cycling).
export function depth_fill(palette: ThemePalette, depth: number): string {
  const ramp = PALETTES[palette];
  // clamp depth to valid ramp indices
  const idx = Math.max(0, Math.min(depth, ramp.length - 1));
  // safe: idx is always in [0, ramp.length - 1]
  return ramp[idx]!;
}

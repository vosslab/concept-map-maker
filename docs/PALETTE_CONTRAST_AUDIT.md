# Palette contrast audit

Audited color values for Concept Map Maker. For the WCAG method, the 5.5:1 target,
and the calculator tool, see
[COLOR_CONTRAST_ACCESSIBILITY.md](COLOR_CONTRAST_ACCESSIBILITY.md).

Ratios below were computed with `tools/contrast_calculator.py`.

## Concept-map palettes

Palette ramps are defined in `src/palettes.ts` (`PALETTES`). Two palettes ship:
`earth` and `fire`, each with six fill stops, depth 0 (lightest) through depth 5
(darkest).

The node label color is chosen at runtime in `src/concept_node.tsx` by
`label_color_for_fill`, which picks whichever of black (`#000000`) or white
(`#ffffff`) yields the higher WCAG contrast ratio against the bubble fill.

### Earth palette

| Depth | Fill hex | Label chosen | Ratio |
| --- | --- | --- | --- |
| 0 | `#f5f0e0` | black | 18.42:1 |
| 1 | `#d4e6b5` | black | 15.79:1 |
| 2 | `#a8c97a` | black | 11.30:1 |
| 3 | `#7aaa50` | black | 7.69:1 |
| 4 | `#4d7a28` | white | 5.08:1 (below target -- see note) |
| 5 | `#2e4a10` | white | 9.98:1 |

### Fire palette

| Depth | Fill hex | Label chosen | Ratio |
| --- | --- | --- | --- |
| 0 | `#fff8c2` | black | 19.46:1 |
| 1 | `#ffd966` | black | 15.37:1 |
| 2 | `#ffaa33` | black | 11.05:1 |
| 3 | `#f07020` | black | 7.04:1 |
| 4 | `#d03010` | white | 5.11:1 (below target -- see note) |
| 5 | `#8a1a00` | white | 9.42:1 |

**Known residual:** Earth depth 4 (`#4d7a28`, 5.08:1) and fire depth 4 (`#d03010`,
5.11:1) are mid-luminance fills that clear neither pure black nor pure white at
5.5:1. Both sit near the luminance crossover, so the label picker cannot compensate;
reaching 5.5:1 requires adjusting the fill values in `src/palettes.ts`.

## UI chrome tokens

Light and dark token values are defined in `src/css/tokens.css`. The `:root` block
holds light-mode defaults; `[data-ui-theme="dark"]` overrides them.

| Token | Light value | Dark value | Surface (light / dark) | Ratio |
| --- | --- | --- | --- | --- |
| `--color-text` | `#222222` | `#e0e0e0` | `#f5f5f5` / `#1e1e1e` | >7:1 |
| `--color-heading` | `#222222` | `#e8e8e8` | `#ffffff` / `#252525` | >7:1 |
| `--color-muted` | `#666666` | `#a0a0a0` | `#ffffff` / `#252525` | ~5.7:1 / ~2.2:1 (decorative only) |
| `--color-danger` | `#b43628` | `#ff6c60` | `#ffffff` / `#252525` | 6.00:1 / 5.52:1 |

`--color-danger` is used for destructive action text and autosave error indicators.
Light `#b43628` passes at 6.00:1 on `#ffffff` and 5.51:1 on `#f5f5f5`; dark `#ff6c60`
passes at 5.52:1 on `#252525` and 6.01:1 on `#1e1e1e`. `--color-muted` is decorative
secondary text only; its dark value (~2.2:1 on `#252525`) is intentionally below
5.5:1 and is not used for information-critical text.

## Rubric status chips

Status chips in the rubric panel (`src/css/rubric.css`) use fixed opaque
background/foreground pairs independent of the UI theme, legible in both modes.

| Status | Background | Text color | Ratio |
| --- | --- | --- | --- |
| pass | `#d4edda` | `#155724` | >7:1 |
| warn | `#fff3cd` | `#7c5d04` | 5.53:1 |
| fail | `#f8d7da` | `#721c24` | >7:1 |
| hint | `#e9ecef` | `#5d5d5d` | 5.55:1 |

The warn text was darkened from `#856404` (4.96:1) to `#7c5d04` (5.53:1). The hint
chip uses fixed `#5d5d5d` rather than `--color-muted` because the dark-mode muted
value (`#a0a0a0`) yields only 2.21:1 on the `#e9ecef` chip background.

## Edge and verb-label colors

Edge and verb-label constants are defined in `src/concept_edge.tsx`.

| Element | Light value | Dark value | Background (light / dark) | Ratio |
| --- | --- | --- | --- | --- |
| Edge stroke | `#6a6a6a` | `#9a9a9a` | `#ffffff` / `#1e1e1e` | ~4.5:1 / ~4.0:1 |
| Highlight accent | `#1565c0` | `#5aabff` | `#ffffff` / `#1e1e1e` | ~7:1 / ~5.5:1 |
| Verb label | `#2a2a2a` | `#e0e0e0` | white halo / dark halo | >12:1 |

Edge strokes are geometric lines, not text; the 5.5:1 text rule does not apply, but
values were chosen to stay clearly visible. Verb labels render with a halo (light
`#ffffff`, dark `#1e1e1e`) painted behind the glyphs via `paint-order: stroke`, so
the label reads against whatever geometry it crosses.

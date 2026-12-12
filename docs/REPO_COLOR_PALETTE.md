# Concept map colors

Choose **Palette** above the map. Graphite works well for a photocopy. Try Sunset or
Aurora to see the hue change as you follow the arrows. The strip next to the name shows
all six steps, even on a two-level map.

![Six numbered depth samples from each palette](screenshots/bubble_palettes.png)

## How depth works

The lightest bubble marks depth 0. Each step away from an origin gets darker through
depth 5. Further steps keep the last shade. The arrows and their connecting words
still tell you how to read the map. A thicker border marks the origin.

The [palette registry](../src/palettes.ts) supplies the same fills in light and dark
mode and in exports. [Label contrast](../src/label_contrast.ts) chooses black or white
for each fill. All 96 combinations meet the 5.5:1 text target. The
[contrast audit](PALETTE_CONTRAST_AUDIT.md) lists the 84 distinct fills once each.

## Source colors by depth

Earth keeps its original tan to green progression. Fire runs from pale yellow to brick
red. Both use a slightly darker fourth step after the origin for white text.

The other palettes mix the [shared colors](COLOR_PALETTE.md) below with black or white
as needed. The target CIELAB lightness values are approximately 96, 85, 72, 59, 40 and
23. The larger gap between steps 3 and 4 leaves room to switch from black to white
labels. The registry stores the resulting sRGB values so the browser and printed map
agree.

XL means Extra light, L Light, M Medium, D Dark, XD Extra dark and P Pastel.

| Palette | 0 | 1 | 2 | 3 | 4 | 5+ |
| --- | --- | --- | --- | --- | --- | --- |
| Amber | Dark yellow XL | Light orange L | Light orange M | Light orange M | Light orange D | Light orange XD |
| Canyon | Light orange XL | Dark orange XL | Dark orange L | Dark orange M | Dark orange D | Red XD |
| Hibiscus | Pink XL | Pink P | Pink L | Pink M | Pink D | Pink XD |
| Sunset | Light orange XL | Light orange L | Red L | Magenta L | Magenta D | Purple XD |
| Orchid | Purple XL | Purple P | Purple L | Purple M | Purple D | Purple XD |
| Blueberry | Blue XL | Blue P | Blue L | Blue M | Blue D | Blue XD |
| Glacier | Sky blue XL | Sky blue L | Sky blue M | Sky blue M | Sky blue D | Sky blue XD |
| Lagoon | Cyan XL | Cyan L | Cyan M | Cyan D | Cyan D | Cyan XD |
| Fern | Lime green XL | Lime green L | Green L | Green D | Green D | Green XD |
| Peacock | Dark yellow XL | Lime green L | Teal M | Teal D | Cyan D | Navy XD |
| Aurora | Teal XL | Teal L | Sky blue L | Blue L | Purple D | Purple XD |
| Fossil | Light orange XL | Light orange P | Dark orange P | Dark orange P | Dark orange P | Charcoal |
| Dusk | Pink XL | Magenta P | Purple P | Blue P | Navy P | Navy XD |
| Graphite | Extra light gray | Light gray | Gray | Gray | Dark gray | Charcoal |

## UI chrome tokens

Light and dark token values are defined in `src/css/tokens.css`. The `:root` block
holds light-mode defaults and `[data-ui-theme="dark"]` overrides them.

| Token | Light value | Dark value | Surface (light / dark) | Ratio |
| --- | --- | --- | --- | --- |
| `--color-text` | `#222222` | `#e0e0e0` | `#f5f5f5` / `#1e1e1e` | >7:1 |
| `--color-heading` | `#222222` | `#e8e8e8` | `#ffffff` / `#252525` | >7:1 |
| `--color-muted` | `#666666` | `#a0a0a0` | `#ffffff` / `#252525` | 5.74:1 / 5.86:1 |
| `--color-danger` | `#b43628` | `#ff6c60` | `#ffffff` / `#252525` | 6.00:1 / 5.52:1 |

`--color-danger` is used for destructive action text and autosave error indicators.

## Rubric status chips

Status chips in the rubric panel (`src/css/rubric.css`) use fixed opaque
background/foreground pairs independent of the UI theme, legible in both modes.

| Status | Background | Text color | Ratio |
| --- | --- | --- | --- |
| pass | `#d4edda` | `#155724` | 6.99:1 |
| warn | `#fff3cd` | `#7c5d04` | 5.53:1 |
| fail | `#f8d7da` | `#721c24` | >7:1 |
| hint | `#e9ecef` | `#5d5d5d` | 5.55:1 |

The fixed hint text keeps its contrast on a light chip in both appearance modes.

## Edge and verb-label colors

[Arrow styles](../src/arrowheads.ts) use a single palette color for every
connection. Shafts use 78% opacity and heads use full opacity. Verb colors
are defined in `src/concept_edge.tsx`.

| Element | Light value | Dark value | Background (light / dark) | Ratio |
| --- | --- | --- | --- | --- |
| Arrowhead | Sixth palette color | Second palette color | `#ffffff` / `#252525` | >3:1 |
| Highlight accent | `#1565c0` | `#5aabff` | `#ffffff` / `#1e1e1e` | 5.75:1 / 6.91:1 |
| Verb label | `#2a2a2a` | `#e0e0e0` | white halo / dark halo | >12:1 |

The halo behind each phrase keeps the letters readable where an arrow crosses the text.

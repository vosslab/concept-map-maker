// Local constraints shared by every Letter layout. All coordinates are SVG
// units. Only the clearance floor is converted from the final printed size.
import { LABEL_CORRIDOR_PX } from "./letter_labels";
import { label_box, wrap_verb_label } from "./label_wrap";
import { LETTER_CONTENT_PX, LETTER_LAYOUT_PADDING_PX } from "./letter_page";
import { effective_extent } from "./map_bounds";
import type { LayoutNode, LayoutResult } from "./layout_graph";
import { concept_key } from "./types";
import type { Triple } from "./types";

export const MIN_BUBBLE_GAP_PT = 8;
interface Pair {
  a: LayoutNode;
  b: LayoutNode;
  horizontal: number;
  vertical: number;
  connected: boolean;
}

export function points_per_unit(width: number, height: number): number {
  const { short, long } = LETTER_CONTENT_PX;
  const portrait = Math.min(short / width, long / height);
  const landscape = Math.min(long / width, short / height);
  return 0.75 * Math.max(portrait, landscape);
}

function spacing_pairs(layout: LayoutResult, triples: Triple[]): Pair[] {
  const nodes = [...layout.nodes.values()];
  const links = new Map<LayoutNode, Map<LayoutNode, Pair>>();
  const pairs: Pair[] = [];
  for (const [index, a] of nodes.entries()) {
    const neighbors = new Map<LayoutNode, Pair>();
    links.set(a, neighbors);
    for (const b of nodes.slice(index + 1)) {
      const pair = { a, b, horizontal: 0, vertical: 0, connected: false };
      neighbors.set(b, pair);
      pairs.push(pair);
    }
  }
  for (const { from, verb, to } of triples) {
    const a = layout.nodes.get(concept_key(from));
    const b = layout.nodes.get(concept_key(to));
    if (!a || !b || !verb.trim() || a === b) continue;
    const pair = links.get(a)?.get(b) ?? links.get(b)?.get(a);
    if (!pair) continue;
    const box = label_box(wrap_verb_label(verb));
    pair.horizontal = Math.max(pair.horizontal, box.width + LABEL_CORRIDOR_PX);
    pair.vertical = Math.max(pair.vertical, box.height + LABEL_CORRIDOR_PX);
    pair.connected = true;
  }
  return pairs;
}

// The shortest separating translation can be horizontal or vertical. With
// diagonal links the word box can clear the bubbles on either axis.
function separate(pair: Pair, gap: number): number {
  const { a, b } = pair;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const need_x = (a.w + b.w) / 2 + Math.max(gap, pair.horizontal) - Math.abs(dx);
  if (need_x <= 0) return 0;
  const need_y = (a.h + b.h) / 2 + Math.max(gap, pair.vertical) - Math.abs(dy);
  if (need_y <= 0) return 0;
  if (need_x < need_y) {
    const move = (Math.sign(dx || 1) * need_x) / 2;
    a.x -= move;
    b.x += move;
  } else {
    const move = (Math.sign(dy || 1) * need_y) / 2;
    a.y -= move;
    b.y += move;
  }
  return Math.min(need_x, need_y);
}

// Spring attraction shortens outlying branches. Repulsion acts only in
// crowded neighborhoods. Start from a topology-aware seed to preserve clusters.
function spring_step(pairs: Pair[], strength: number): void {
  for (const { a, b, connected, horizontal, vertical } of pairs) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const desired = Math.min(
      ((a.w + b.w) / 2 + horizontal + 32) / Math.max(0.001, Math.abs(dx) / length),
      ((a.h + b.h) / 2 + vertical + 32) / Math.max(0.001, Math.abs(dy) / length),
    );
    if (!connected && length >= desired) continue;
    const force = ((length - desired) * strength) / length;
    a.x += dx * force;
    a.y += dy * force;
    b.x -= dx * force;
    b.y -= dy * force;
  }
}

export function space_layout(
  seed: LayoutResult,
  triples: Triple[],
  spring: boolean,
): LayoutResult | undefined {
  const nodes = new Map([...seed.nodes].map(([key, node]) => [key, { ...node }]));
  const layout = { ...seed, nodes };
  const pairs = spacing_pairs(layout, triples);
  const padding = LETTER_LAYOUT_PADDING_PX;
  let gap = 16;
  // Re-evaluate the physical gap as the diagram grows. The extra half point
  // covers small differences between node bounds and painted export bounds.
  for (let pass = 0; pass < 140; pass++) {
    const cooling = spring && pass < 45;
    if (cooling) spring_step(pairs, 0.1 * (1 - pass / 45));
    let largest = 0;
    for (const pair of pairs) largest = Math.max(largest, separate(pair, gap));
    if (cooling || largest > 0.05) continue;
    const extent = effective_extent(nodes, padding);
    const required = (MIN_BUBBLE_GAP_PT + 0.5) / points_per_unit(extent.width, extent.height);
    if (required > gap + 0.05) {
      gap = required;
      continue;
    }
    for (const node of nodes.values()) {
      node.x -= extent.min_x;
      node.y -= extent.min_y;
    }
    return { nodes, width: extent.width, height: extent.height, export_padding: padding };
  }
  return undefined;
}

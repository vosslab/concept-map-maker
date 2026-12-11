// Pure map-bounds helper: the single source of truth for the rendered extent of
// a concept map. It is consumed by the SVG viewBox, PNG raster sizing, and print
// sizing. Plain TypeScript with zero imports from Solid or the DOM.

import type { ConceptKey } from "./types.ts";
import type { NodeBox } from "./edge_geometry.ts";

// Padding around the map in the live and exported SVG viewBoxes.
export const MAP_PADDING = 48;

// The bounding rectangle that should contain every rendered bubble plus padding.
// min_x / min_y are the top-left corner; width / height are the full size.
export interface MapExtent {
  min_x: number;
  min_y: number;
  width: number;
  height: number;
}

//============================================
// effective_extent
//============================================
// Compute the rendered extent from boxes already positioned by app state.
// Padding on all sides keeps labels and arrowheads clear of the viewBox edge.
//
// An empty node map yields a zero-origin, zero-size extent (only the padding on
// each side), which keeps downstream viewBox math finite.
export function effective_extent(
  nodes: ReadonlyMap<ConceptKey, NodeBox>,
  padding: number,
): MapExtent {
  // running min/max of every node's outer edges in rendered position
  let min_x = Infinity;
  let min_y = Infinity;
  let max_x = -Infinity;
  let max_y = -Infinity;
  for (const box of nodes.values()) {
    // half extents from the node dimensions
    const half_w = box.w / 2;
    const half_h = box.h / 2;
    // expand the running bounds by this node's four outer edges
    min_x = Math.min(min_x, box.x - half_w);
    min_y = Math.min(min_y, box.y - half_h);
    max_x = Math.max(max_x, box.x + half_w);
    max_y = Math.max(max_y, box.y + half_h);
  }
  // no nodes: collapse to an empty padded box at the origin
  if (!Number.isFinite(min_x)) {
    const empty = { min_x: 0, min_y: 0, width: padding * 2, height: padding * 2 };
    return empty;
  }
  // apply uniform padding on all sides
  const extent = {
    min_x: min_x - padding,
    min_y: min_y - padding,
    width: max_x - min_x + padding * 2,
    height: max_y - min_y + padding * 2,
  };
  return extent;
}

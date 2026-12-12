// Reserve both ends of each clipped path, including detours. Labels for other
// connections must also leave the source stem and target marker visible.
import { HEAD_HALF_HEIGHT, HEAD_LENGTH } from "./arrowheads";
import { label_min_clearance } from "./edge_geometry";
import { segment_or_polyline_clears } from "./edge_routing";
import { sample_cubic } from "./letter_routes";
import type { NodeBox, Point } from "./edge_geometry";
import type { LabelEdgeInput } from "./label_layout";
import type { ThemeShape } from "./types";
import { LABEL_CLEAR_MARGIN_PX, label_box, wrap_verb_label } from "./label_wrap";

const SHAFT_SPACE = 9;
const TIP_SPACE = HEAD_LENGTH + 2;
// Both ends need clearance from the label halo, plus a small allowance for
// the along-curve sampling interval.
export const LABEL_CORRIDOR_PX = SHAFT_SPACE + TIP_SPACE + 2 * LABEL_CLEAR_MARGIN_PX + 3;

function reservation(end: Point, toward: Point, length: number, width: number): NodeBox {
  const dx = toward.x - end.x;
  const dy = toward.y - end.y;
  const extent = length / (Math.hypot(dx, dy) || 1);
  return {
    x: end.x + (dx * extent) / 2,
    y: end.y + (dy * extent) / 2,
    w: Math.max(width, Math.abs(dx) * extent),
    h: Math.max(width, Math.abs(dy) * extent),
  };
}

// Bound the rotated triangle, including both rear corners. On a diagonal
// the wings extend beyond the shaft's axis-aligned bounding box.
function tip_reservation(end: Point, toward: Point): NodeBox {
  const dx = toward.x - end.x;
  const dy = toward.y - end.y;
  const length = Math.hypot(dx, dy) || 1;
  const x = (dx / length) * TIP_SPACE;
  const y = (dy / length) * TIP_SPACE;
  const wing_x = Math.abs(dy / length) * HEAD_HALF_HEIGHT;
  const wing_y = Math.abs(dx / length) * HEAD_HALF_HEIGHT;
  const left = Math.min(0, x - wing_x);
  const top = Math.min(0, y - wing_y);
  const w = Math.max(0, x + wing_x) - left;
  const h = Math.max(0, y + wing_y) - top;
  return { x: end.x + left + w / 2, y: end.y + top + h / 2, w, h };
}

export function print_geometry(
  edges: LabelEdgeInput[],
  shape: ThemeShape,
  curvatures: Map<string, number>,
  routes?: ReadonlyMap<string, readonly Point[]>,
): { paths: Map<string, Point[]>; reservations: NodeBox[] } {
  const paths = new Map<string, Point[]>();
  const boxes: NodeBox[] = [];
  for (const edge of edges) {
    const route = routes?.get(edge.id);
    const path = route ? [...route] : sample_cubic(edge, shape, curvatures.get(edge.id) ?? 0);
    paths.set(edge.id, path);
    boxes.push(
      reservation(path[0]!, path[1]!, SHAFT_SPACE, 3),
      tip_reservation(path[path.length - 1]!, path[path.length - 2]!),
    );
  }
  return { paths, reservations: boxes };
}

// If another line crosses the words, slide them along their own path. Keep
// the original position if every alternative would cover a bubble, another
// phrase or an arrow end. Search the closest alternatives first.
export function clarify_labels(
  edges: LabelEdgeInput[],
  positions: Map<string, Point>,
  paths: Map<string, Point[]>,
  obstacles: NodeBox[],
): void {
  const labels = new Map<string, NodeBox>();
  for (const edge of edges) {
    const point = positions.get(edge.id);
    if (!point) continue;
    const size = label_box(wrap_verb_label(edge.verb));
    labels.set(edge.id, { ...point, w: size.width, h: size.height });
  }
  for (const [id, label] of labels) {
    const path = paths.get(id)!;
    const others = [...paths.values()].filter((other) => other !== path);
    const unambiguous = (box: NodeBox): boolean =>
      others.every((other) => segment_or_polyline_clears(other, box, 2));
    if (unambiguous(label) && !segment_or_polyline_clears(path, label, 4)) continue;
    const fixed = obstacles.concat([...labels.values()].filter((box) => box !== label));
    const distance = (p: Point): number => Math.hypot(p.x - label.x, p.y - label.y);
    const samples: Point[] = [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!,
        b = path[i]!;
      const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6);
      for (let j = 0; j < count; j++) {
        samples.push({ x: a.x + ((b.x - a.x) * j) / count, y: a.y + ((b.y - a.y) * j) / count });
      }
    }
    samples.sort((a, b) => distance(a) - distance(b));
    // If a detour cuts across the words, a small shift across their own
    // line can clear it. Keep that line inside the label and prefer a
    // centered label whenever a position along the path is available.
    const fits = (point: Point): boolean =>
      label_min_clearance(point.x, point.y, label.w / 2, label.h / 2, fixed) >=
        LABEL_CLEAR_MARGIN_PX && unambiguous({ ...label, ...point });
    let choice = samples.find(fits);
    if (!choice) {
      const dx = label.w / 2 - LABEL_CLEAR_MARGIN_PX;
      const dy = label.h / 2 - LABEL_CLEAR_MARGIN_PX;
      for (const fraction of [0.5, 1]) {
        for (const { x, y } of samples) {
          choice = [
            { x: x + fraction * dx, y },
            { x: x - fraction * dx, y },
            { x, y: y + fraction * dy },
            { x, y: y - fraction * dy },
          ].find(fits);
          if (choice) break;
        }
        if (choice) break;
      }
    }
    if (choice) {
      Object.assign(label, choice);
      positions.set(id, choice);
    }
  }
}

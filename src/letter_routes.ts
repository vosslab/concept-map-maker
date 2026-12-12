// Printable-map fallback routes for crowded Letter layouts.
//
// The normal canvas uses smooth cubics. A compact print layout can put a long
// relationship behind several unrelated bubbles. This module keeps every clear
// cubic unchanged and supplies a short, obstacle-clearing polyline only for
// those crowded relationships.

import type { NodeBox, Point } from "./edge_geometry";
import {
  approach_tip,
  assign_curvatures,
  clip_boundary,
  cubic_point,
  edge_path,
  self_loop_path,
} from "./edge_geometry";
import type { RouteEdge } from "./edge_routing";
import {
  compute_route_curvatures,
  CURVE_SAMPLES,
  segment_or_polyline_clears,
} from "./edge_routing";
import type { ThemeShape } from "./types";

// The print map has tighter node spacing than the editor. This clearance keeps
// a relationship visibly outside a bubble without expanding the whole layout.
export const LETTER_ROUTE_CLEARANCE_PX = 6;
const CORNER_OFFSET_PX = 8;
const HOP_PENALTY_PX = 12;
const ROUTE_LANE_PX = 5;

interface UsedSegment {
  start: Point;
  end: Point;
}

// The normal of the chord reverses when an arrow reverses. Equal signs
// therefore put reciprocal arrows on opposite physical sides. Give short
// links at least a line of separation on each side of their common chord.
export function letter_curvatures(
  edges: RouteEdge[],
  nodes: Map<string, NodeBox>,
  shape: ThemeShape,
): Map<string, number> {
  const base = assign_curvatures(edges);
  for (const edge of edges) {
    const value = base.get(edge.id);
    if (!value || edge.is_self_loop) continue;
    const { cubic } = edge_path(edge.from_box, edge.to_box, shape, 0, edge.departure);
    const length = Math.hypot(cubic.x3 - cubic.x0, cubic.y3 - cubic.y0);
    // Midpoint displacement is 3/4 of the control point offset.
    base.set(edge.id, Math.abs(value) * Math.max(1, Math.min(3, 100 / length)));
  }
  const routed = compute_route_curvatures(edges, nodes, shape, base);
  // The editor allows a 20px detour to switch sides. Keep a reciprocal
  // arrow in its own lane whenever it clears the tighter print obstacles.
  for (const edge of edges) {
    const preferred = base.get(edge.id);
    if (!preferred || edge.is_self_loop || preferred === routed.get(edge.id)) continue;
    const obstacles = edge_obstacles(edge, nodes);
    for (const fraction of [1, 0.75, 0.5, 1.25, 1.5]) {
      if (!polyline_clears(sample_cubic(edge, shape, preferred * fraction), obstacles)) continue;
      routed.set(edge.id, preferred * fraction);
      break;
    }
  }
  return routed;
}

//============================================
// geometry helpers
//============================================

export function sample_cubic(edge: RouteEdge, shape: ThemeShape, curvature: number): Point[] {
  const cubic = edge.is_self_loop
    ? self_loop_path(edge.from_box, shape).cubic
    : edge_path(edge.from_box, edge.to_box, shape, curvature, edge.departure).cubic;
  const points: Point[] = [];
  for (let index = 0; index <= CURVE_SAMPLES; index += 1) {
    const t = index / CURVE_SAMPLES;
    points.push(
      cubic_point(
        cubic.x0,
        cubic.y0,
        cubic.x1,
        cubic.y1,
        cubic.x2,
        cubic.y2,
        cubic.x3,
        cubic.y3,
        t,
      ),
    );
  }
  return points;
}

function edge_obstacles(edge: RouteEdge, node_boxes: Map<string, NodeBox>): NodeBox[] {
  const obstacles: NodeBox[] = [];
  for (const [key, box] of node_boxes) {
    if (key !== edge.from_key && key !== edge.to_key) {
      obstacles.push(box);
    }
  }
  return obstacles;
}

function polyline_clears(points: Point[], obstacles: NodeBox[]): boolean {
  for (const obstacle of obstacles) {
    if (!segment_or_polyline_clears(points, obstacle, LETTER_ROUTE_CLEARANCE_PX)) {
      return false;
    }
  }
  return true;
}

function distance(a: Point, b: Point): number {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return length;
}

function corner_vertices(obstacles: NodeBox[]): Point[] {
  const vertices: Point[] = [];
  for (const box of obstacles) {
    const half_width = box.w / 2 + LETTER_ROUTE_CLEARANCE_PX + CORNER_OFFSET_PX;
    const half_height = box.h / 2 + LETTER_ROUTE_CLEARANCE_PX + CORNER_OFFSET_PX;
    const corners = [
      { x: box.x - half_width, y: box.y - half_height },
      { x: box.x + half_width, y: box.y - half_height },
      { x: box.x + half_width, y: box.y + half_height },
      { x: box.x - half_width, y: box.y + half_height },
    ];
    for (const corner of corners) {
      vertices.push(corner);
    }
  }
  return vertices;
}

//============================================
// visibility search
//============================================

function visible(a: Point, b: Point, obstacles: NodeBox[]): boolean {
  const segment = [a, b];
  const clears = polyline_clears(segment, obstacles);
  return clears;
}

// Keep close, collinear detours from collapsing into one apparent arrow.
function route_cost(current: Point, next: Point, used_segments: UsedSegment[]): number {
  const length = distance(current, next);
  if (length === 0) {
    return HOP_PENALTY_PX;
  }
  const unit_x = (next.x - current.x) / length;
  const unit_y = (next.y - current.y) / length;
  let shared_length = 0;
  for (const { start, end } of used_segments) {
    const start_x = start.x - current.x;
    const start_y = start.y - current.y;
    const end_x = end.x - current.x;
    const end_y = end.y - current.y;
    if (
      Math.abs(start_x * unit_y - start_y * unit_x) > ROUTE_LANE_PX ||
      Math.abs(end_x * unit_y - end_y * unit_x) > ROUTE_LANE_PX
    ) {
      continue;
    }
    const start_along = start_x * unit_x + start_y * unit_y;
    const end_along = end_x * unit_x + end_y * unit_y;
    const left = Math.max(0, Math.min(start_along, end_along));
    const right = Math.min(length, Math.max(start_along, end_along));
    shared_length += Math.max(0, right - left);
  }
  return length + HOP_PENALTY_PX + Math.min(2 * HOP_PENALTY_PX, shared_length / 2);
}

function shortest_visible_path(
  vertices: Point[],
  obstacles: NodeBox[],
  used_segments: UsedSegment[],
): Point[] | null {
  const start_index = 0;
  const end_index = 1;
  const distances = vertices.map(() => Infinity);
  const previous = vertices.map(() => -1);
  const pending = new Set(vertices.map((_, index) => index));
  distances[start_index] = 0;

  while (pending.size > 0) {
    let current_index = -1;
    let current_distance = Infinity;
    for (const index of pending) {
      const candidate_distance = distances[index];
      if (candidate_distance === undefined) {
        throw new Error("Route distance unexpectedly missing.");
      }
      if (candidate_distance < current_distance) {
        current_index = index;
        current_distance = candidate_distance;
      }
    }
    if (current_index === -1 || current_distance === Infinity) {
      break;
    }
    pending.delete(current_index);
    if (current_index === end_index) {
      break;
    }
    const current = vertices[current_index];
    if (current === undefined) {
      throw new Error("Route vertex unexpectedly missing.");
    }
    for (const next_index of pending) {
      const next = vertices[next_index];
      if (next === undefined || !visible(current, next, obstacles)) {
        continue;
      }
      const candidate_distance = current_distance + route_cost(current, next, used_segments);
      const next_distance = distances[next_index];
      if (next_distance === undefined) {
        throw new Error("Route distance unexpectedly missing.");
      }
      if (candidate_distance < next_distance) {
        distances[next_index] = candidate_distance;
        previous[next_index] = current_index;
      }
    }
  }

  if (previous[end_index] === -1) {
    return null;
  }
  const path: Point[] = [];
  let index = end_index;
  while (index !== -1) {
    const vertex = vertices[index];
    if (vertex === undefined) {
      throw new Error("Route path vertex unexpectedly missing.");
    }
    path.push({ x: vertex.x, y: vertex.y });
    index = previous[index]!;
  }
  path.reverse();
  return path;
}

function clipped_route(edge: RouteEdge, points: Point[], shape: ThemeShape): Point[] {
  const first_waypoint = points[1];
  const penultimate_waypoint = points[points.length - 2];
  if (first_waypoint === undefined || penultimate_waypoint === undefined) {
    return points;
  }
  // A detour can head away from the target. Only use its assigned side
  // when the first leg leaves the source outward.
  const use_side =
    edge.departure &&
    (first_waypoint.x - edge.departure.x) * (edge.departure.x - edge.from_box.x) > 0;
  const start = use_side
    ? edge.departure!
    : clip_boundary(
        edge.from_box,
        first_waypoint.x - edge.from_box.x,
        first_waypoint.y - edge.from_box.y,
        shape,
      );
  const end = clip_boundary(
    edge.to_box,
    penultimate_waypoint.x - edge.to_box.x,
    penultimate_waypoint.y - edge.to_box.y,
    shape,
  );
  const route = points.slice();
  route[0] = start;
  route[route.length - 1] = approach_tip(penultimate_waypoint, end, edge.to_box, shape);
  return route;
}

//============================================
// compute_letter_routes
//============================================

// Return replacement polylines only for print-layout relationships whose normal
// cubic crosses an unrelated bubble. Callers keep their usual curve when this
// map has no entry for an edge.
export function compute_letter_routes(
  edges: RouteEdge[],
  node_boxes: Map<string, NodeBox>,
  shape: ThemeShape,
  curvatures: Map<string, number>,
): Map<string, readonly Point[]> {
  const routes = new Map<string, readonly Point[]>();
  const used_segments: UsedSegment[] = [];
  for (const edge of edges) {
    if (edge.is_self_loop) {
      continue;
    }
    const curvature = curvatures.get(edge.id);
    if (curvature === undefined) {
      throw new Error(`compute_letter_routes: missing curvature for edge ${edge.id}`);
    }
    const obstacles = edge_obstacles(edge, node_boxes);
    const cubic = sample_cubic(edge, shape, curvature);
    if (polyline_clears(cubic, obstacles)) {
      continue;
    }
    const vertices: Point[] = [
      { x: edge.from_box.x, y: edge.from_box.y },
      { x: edge.to_box.x, y: edge.to_box.y },
      ...corner_vertices(obstacles),
    ];
    const path = shortest_visible_path(vertices, obstacles, used_segments);
    if (path === null) {
      continue;
    }
    const route = clipped_route(edge, path, shape);
    if (polyline_clears(route, obstacles)) {
      routes.set(edge.id, route);
      for (let index = 1; index < route.length; index += 1) {
        const start = route[index - 1];
        const end = route[index];
        if (start !== undefined && end !== undefined) {
          used_segments.push({ start, end });
        }
      }
    }
  }
  return routes;
}

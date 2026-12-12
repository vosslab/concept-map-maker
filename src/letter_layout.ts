// Print-oriented candidate selection for concept maps.
//
// Letter export may scale a map into its 0.6in-margin page, but this module
// never packs nodes to fill that box. A candidate first gets enough native room
// for bubbles, relationship labels, and routes; only then do we judge its
// physical print scale and drawing quality.

import { clip_boundary, marker_obscured, type Point } from "./edge_geometry";
import { MAX_CURVATURE, renderable_edges, segment_or_polyline_clears } from "./edge_routing";
import {
  compute_letter_routes,
  letter_curvatures,
  sample_cubic,
  LETTER_ROUTE_CLEARANCE_PX,
} from "./letter_routes";
import { LABEL_CORRIDOR_PX, print_geometry } from "./letter_labels";
import { MIN_BUBBLE_GAP_PT, points_per_unit, space_layout } from "./letter_spacing";
import { centered_layouts } from "./centered_layout";
import { LETTER_CONTENT_PX, LETTER_LAYOUT_PADDING_PX } from "./letter_page";
import { compute_label_positions, route_center } from "./label_layout";
import { compute_layout } from "./layout_graph";
import type { LayoutDirection, LayoutNode, LayoutResult } from "./layout_graph";
import {
  LABEL_FONT_SIZE_PX,
  LABEL_CLEAR_MARGIN_PX,
  LABEL_LINE_H_PX,
  label_box,
  wrap_verb_label,
} from "./label_wrap";
import { concept_key } from "./types";
import type { ConceptKey, ThemeShape, Triple } from "./types";

import {
  CONCEPT_SIZE,
  CONCEPT_LINE_HEIGHT,
  CONCEPT_LINE_WIDTH,
  concept_width,
  concept_family,
} from "./map_text";
const CONCEPT_MIN_WIDTH_PX = 62;
const CONCEPT_PADDING_X_PX = 13;
const CONCEPT_PADDING_Y_PX = 20;
// Native clearances, not page-fit controls.
const SIBLING_GAP_PX = 24;
const EXPORT_PADDING_PX = LETTER_LAYOUT_PADDING_PX;
const CONCEPT_FONT_PT = CONCEPT_SIZE * 0.75;
const VERB_FONT_PT = LABEL_FONT_SIZE_PX * 0.75;
const MIN_CONCEPT_PRINT_PT = 8;
const MIN_VERB_PRINT_PT = 7;
const CROSSING_COST = 75;

interface RecordNode {
  key: ConceptKey;
  label: string;
  lines: readonly string[];
  w: number;
  h: number;
  rank: number;
  order: number;
}

export const ARRANGEMENTS = {
  auto: "Best fit",
  layered: "Layered",
  "center-out": "Center out",
  spring: "Spring",
} as const;
export type Arrangement = keyof typeof ARRANGEMENTS;
type Method = Exclude<Arrangement, "auto"> | "current";

interface Candidate {
  method: Method;
  layout: LayoutResult;
  score: number;
}

interface Finalist extends Candidate {
  conflicts: number;
  verb_pt: number;
  crossings: number;
  spacing: number;
}

interface Rectangle {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function is_complete_row(triple: Triple): boolean {
  return (
    triple.from.trim().length > 0 && triple.verb.trim().length > 0 && triple.to.trim().length > 0
  );
}

function collect_labels(triples: Triple[]): Map<ConceptKey, string> {
  const labels = new Map<ConceptKey, string>();
  for (const triple of triples) {
    if (!is_complete_row(triple)) continue;
    for (const raw of [triple.from, triple.to]) {
      const key = concept_key(raw);
      if (!labels.has(key)) labels.set(key, raw.trim());
    }
  }
  return labels;
}

function wrap_concept_label(label: string, family: string): readonly string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of label.trim().split(/\s+/)) {
    const next = current === "" ? word : `${current} ${word}`;
    if (current !== "" && concept_width(next, family) > CONCEPT_LINE_WIDTH) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current !== "") lines.push(current);
  return lines;
}

function node_size(lines: readonly string[], family: string): { w: number; h: number } {
  const longest = Math.max(...lines.map((line) => concept_width(line, family)));
  return {
    w: Math.max(CONCEPT_MIN_WIDTH_PX, longest + CONCEPT_PADDING_X_PX * 2),
    h: lines.length * CONCEPT_LINE_HEIGHT + CONCEPT_PADDING_Y_PX,
  };
}

function sized_nodes(triples: Triple[]): Map<ConceptKey, LayoutNode> {
  const nodes = new Map<ConceptKey, LayoutNode>();
  for (const [key, label] of collect_labels(triples)) {
    const family = concept_family(label);
    const label_lines = wrap_concept_label(label, family);
    const size = node_size(label_lines, family);
    nodes.set(key, { x: 0, y: 0, ...size, label, label_lines });
  }
  return nodes;
}

function rank_records(triples: Triple[], direction: LayoutDirection): RecordNode[][] {
  const hinted = compute_layout(triples, { rankdir: direction });
  const records: RecordNode[] = [];
  for (const [key, node] of sized_nodes(triples)) {
    const hint = hinted.nodes.get(key);
    if (hint === undefined) throw new Error(`Dagre did not return a node for ${key}`);
    records.push({
      key,
      label: node.label,
      lines: node.label_lines ?? [],
      w: node.w,
      h: node.h,
      rank: Math.round(direction === "TB" ? hint.y : hint.x),
      order: Math.round(direction === "TB" ? hint.x : hint.y),
    });
  }
  records.sort((left, right) => left.rank - right.rank || left.order - right.order);
  const ranks: RecordNode[][] = [];
  let prior: number | undefined;
  for (const record of records) {
    if (prior === undefined || record.rank !== prior) ranks.push([]);
    ranks[ranks.length - 1]?.push(record);
    prior = record.rank;
  }
  return ranks;
}

function hierarchical_layout(triples: Triple[], direction: LayoutDirection): LayoutResult {
  const ranks = rank_records(triples, direction);
  const rank_by_key = new Map(
    ranks.flatMap((rank, index) => rank.map((node) => [node.key, index] as const)),
  );
  const gaps = ranks.map(() => LABEL_CORRIDOR_PX);
  for (const { from, to, verb } of triples) {
    const from_rank = rank_by_key.get(concept_key(from));
    const to_rank = rank_by_key.get(concept_key(to));
    if (from_rank === undefined || to_rank === undefined || from_rank === to_rank) continue;
    const box = label_box(wrap_verb_label(verb));
    const gap_size = direction === "TB" ? box.height : box.width;
    // Reserve this label at one rank boundary. A bypass arrow crosses several
    // boundaries but carries only one label.
    const boundary = Math.floor((from_rank + to_rank) / 2);
    gaps[boundary] = Math.max(gaps[boundary] ?? 0, gap_size + LABEL_CORRIDOR_PX);
  }
  const cross_sizes = ranks.map((rank) =>
    rank.reduce(
      (total, node, index) =>
        total + (direction === "TB" ? node.w : node.h) + (index === 0 ? 0 : SIBLING_GAP_PX),
      0,
    ),
  );
  const broadest = Math.max(...cross_sizes, 0);
  const nodes = new Map<ConceptKey, LayoutNode>();
  let primary_cursor = EXPORT_PADDING_PX;
  for (let rank_index = 0; rank_index < ranks.length; rank_index += 1) {
    const rank = ranks[rank_index] ?? [];
    const used = cross_sizes[rank_index] ?? 0;
    const rank_primary = Math.max(...rank.map((node) => (direction === "TB" ? node.h : node.w)), 0);
    let cross_cursor = EXPORT_PADDING_PX + (broadest - used) / 2;
    for (const record of rank) {
      const cross = direction === "TB" ? record.w : record.h;
      const primary = direction === "TB" ? record.h : record.w;
      nodes.set(record.key, {
        x: direction === "TB" ? cross_cursor + cross / 2 : primary_cursor + primary / 2,
        y: direction === "TB" ? primary_cursor + primary / 2 : cross_cursor + cross / 2,
        w: record.w,
        h: record.h,
        label: record.label,
        label_lines: record.lines,
      });
      cross_cursor += cross + SIBLING_GAP_PX;
    }
    primary_cursor += rank_primary + (rank_index < ranks.length - 1 ? (gaps[rank_index] ?? 0) : 0);
  }
  const primary_extent = Math.max(EXPORT_PADDING_PX * 2, primary_cursor + EXPORT_PADDING_PX);
  return direction === "TB"
    ? {
        nodes,
        width: broadest + EXPORT_PADDING_PX * 2,
        height: primary_extent,
        export_padding: EXPORT_PADDING_PX,
      }
    : {
        nodes,
        width: primary_extent,
        height: broadest + EXPORT_PADDING_PX * 2,
        export_padding: EXPORT_PADDING_PX,
      };
}

function rect(node: Pick<LayoutNode, "x" | "y" | "w" | "h">): Rectangle {
  return {
    left: node.x - node.w / 2,
    right: node.x + node.w / 2,
    top: node.y - node.h / 2,
    bottom: node.y + node.h / 2,
  };
}

function intersects(left: Rectangle, right: Rectangle, padding = 0): boolean {
  return (
    left.left - padding < right.right &&
    left.right + padding > right.left &&
    left.top - padding < right.bottom &&
    left.bottom + padding > right.top
  );
}

function box_gap(left: Rectangle, right: Rectangle): number {
  return Math.hypot(
    Math.max(0, left.left - right.right, right.left - left.right),
    Math.max(0, left.top - right.bottom, right.top - left.bottom),
  );
}

function orientation(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segments_cross(a: Point, b: Point, c: Point, d: Point): boolean {
  const ab_c = orientation(a, b, c);
  const ab_d = orientation(a, b, d);
  const cd_a = orientation(c, d, a);
  const cd_b = orientation(c, d, b);
  return ab_c > 0 !== ab_d > 0 && cd_a > 0 !== cd_b > 0;
}

// A curved arrow can cross a neighbor even if the center-to-center chords
// miss. Count the pair once even when two curves meet more than once.
function paths_cross(first: Point[], second: Point[]): boolean {
  for (let i = 1; i < first.length; i++) {
    const a = first[i - 1]!;
    const b = first[i]!;
    for (let j = 1; j < second.length; j++) {
      const c = second[j - 1]!;
      const d = second[j]!;
      if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.min(a.x, b.x) > Math.max(c.x, d.x))
        continue;
      if (segments_cross(a, b, c, d)) return true;
    }
  }
  return false;
}

function segment_hits_rect(from: LayoutNode, to: LayoutNode, box: Rectangle): boolean {
  const corners: LayoutNode[] = [
    { ...from, x: box.left, y: box.top },
    { ...from, x: box.right, y: box.top },
    { ...from, x: box.right, y: box.bottom },
    { ...from, x: box.left, y: box.bottom },
  ];
  return (
    segments_cross(from, to, corners[0]!, corners[1]!) ||
    segments_cross(from, to, corners[1]!, corners[2]!) ||
    segments_cross(from, to, corners[2]!, corners[3]!) ||
    segments_cross(from, to, corners[3]!, corners[0]!)
  );
}

// A bubble contributes one observation, independent of how many links it
// has. Reward usable room in the crowded quarter and penalize a wide spread
// between the tightest and loosest neighborhoods. Saturate at two text lines.
export function spacing_fitness(layout: LayoutResult): number {
  const boxes = [...layout.nodes.values()].map(rect);
  if (boxes.length < 2) return 0;
  const scale = points_per_unit(layout.width, layout.height);
  const gaps = boxes
    .map((a) => {
      let nearest = Infinity;
      for (const b of boxes) if (a !== b) nearest = Math.min(nearest, box_gap(a, b));
      return nearest * scale;
    })
    .sort((a, b) => a - b);
  if (gaps[0]! < MIN_BUBBLE_GAP_PT) return -Infinity;
  const quantile = (fraction: number): number => gaps[Math.floor(fraction * (gaps.length - 1))]!;
  const spread = (quantile(0.9) - quantile(0.1)) / quantile(0.5);
  return 20 * Math.min(quantile(0.25), 16) - 60 * spread;
}

function evaluate_finalist(
  option: Candidate,
  triples: Triple[],
  shape: ThemeShape,
  curves?: Map<string, number>,
  crowded?: Set<string>,
): Finalist {
  const { layout } = option;
  const nodes = [...layout.nodes.values()];
  const edges = renderable_edges(triples, layout.nodes, shape);
  const curvatures = curves ?? letter_curvatures(edges, layout.nodes, shape);
  const routes = compute_letter_routes(edges, layout.nodes, shape, curvatures);
  const positions = compute_label_positions(edges, nodes, shape, curvatures, routes, true);
  const { paths, reservations } = print_geometry(edges, shape, curvatures, routes);
  // Include routed edges and outlying phrases in the scale used for the
  // spacing floor, just as the SVG exporter includes them in its viewBox.
  let left = 0,
    top = 0,
    right = layout.width,
    bottom = layout.height;
  function include(x: number, y: number): void {
    left = Math.min(left, x - EXPORT_PADDING_PX);
    top = Math.min(top, y - EXPORT_PADDING_PX);
    right = Math.max(right, x + EXPORT_PADDING_PX);
    bottom = Math.max(bottom, y + EXPORT_PADDING_PX);
  }
  for (const path of paths.values()) for (const p of path) include(p.x, p.y);
  const placed: Rectangle[] = [];
  let penalty = 0;
  let conflicts = 0;
  let crossings = 0;
  // Check the routed paths against unrelated bubbles and one another.
  for (const [index, edge] of edges.entries()) {
    if (edge.is_self_loop) continue;
    const first = paths.get(edge.id)!;
    const previous_penalty = penalty;
    const previous_conflicts = conflicts;
    if (marker_obscured(first, edge.to_box, shape)) penalty += 4 * CROSSING_COST;
    for (const node of nodes) {
      if (
        node !== edge.from_box &&
        node !== edge.to_box &&
        !segment_or_polyline_clears(first, node, 0)
      )
        conflicts++;
    }
    // A shaft passing over a neighboring tip or stem can make two
    // distinct arrows look like one, even at a shared bubble. Reuse the
    // same two end reservations per edge that keep labels off the tips.
    for (const [i, end] of reservations.entries()) {
      if (Math.floor(i / 2) === index) continue;
      if (!segment_or_polyline_clears(first, end, 2)) penalty += CROSSING_COST;
    }
    for (const other of edges.slice(index + 1)) {
      if (other.is_self_loop) continue;
      const second = paths.get(other.id)!;
      if (paths_cross(first, second)) {
        crowded?.add(edge.id).add(other.id);
        // The graph crossing count excludes pairs with a common node.
        // Their clipped paths should still never braid outside that node.
        const incident =
          edge.from_key === other.from_key ||
          edge.to_key === other.to_key ||
          edge.from_key === other.to_key ||
          edge.to_key === other.from_key;
        if (incident) penalty += 4 * CROSSING_COST;
        else crossings++;
      }
      if (edge.from_key !== other.to_key || edge.to_key !== other.from_key) continue;
      // A detour can push reciprocal arrows back into the same lane.
      const a = route_center(first);
      const b = route_center(second);
      const separation = Math.hypot(a.x - b.x, a.y - b.y);
      if (separation < LABEL_LINE_H_PX) conflicts++;
      else if (separation < 2 * LABEL_LINE_H_PX) penalty += 800;
    }
    if (penalty !== previous_penalty || conflicts !== previous_conflicts || routes.has(edge.id))
      crowded?.add(edge.id);
  }
  for (const edge of edges) {
    const previous_penalty = penalty;
    const previous_conflicts = conflicts;
    const point = positions.get(edge.id);
    if (point === undefined) continue;
    const { width, height } = label_box(wrap_verb_label(edge.verb));
    const label = {
      left: point.x - width / 2,
      right: point.x + width / 2,
      top: point.y - height / 2,
      bottom: point.y + height / 2,
    };
    include(label.left, label.top);
    include(label.right, label.bottom);
    const box = { ...point, w: width, h: height };
    for (const [id, path] of paths) {
      if (id === edge.id) {
        if (segment_or_polyline_clears(path, box, LABEL_LINE_H_PX)) conflicts++;
        else if (segment_or_polyline_clears(path, box, LABEL_LINE_H_PX / 2)) penalty += 1000;
        else if (segment_or_polyline_clears(path, box, 6)) penalty += 100;
      } else if (!segment_or_polyline_clears(path, box, 1)) {
        // A second line through a phrase obscures which concepts it links.
        conflicts++;
        // Keep a gradient for refinement when every seed has conflicts.
        penalty += 1000;
        crowded?.add(id);
      }
    }
    for (const end of reservations) {
      if (intersects(label, rect(end), 2)) conflicts++;
    }
    for (const node of nodes) {
      const bubble = rect(node);
      if (intersects(label, bubble, LABEL_CLEAR_MARGIN_PX)) conflicts++;
      else if (intersects(label, bubble, 5)) penalty += 280;
    }
    for (const other of placed) {
      if (intersects(label, other, LABEL_CLEAR_MARGIN_PX)) conflicts++;
    }
    if (penalty !== previous_penalty || conflicts !== previous_conflicts) crowded?.add(edge.id);
    placed.push(label);
  }
  // Replace the preliminary gap score with one at the final routed scale.
  const verb_pt = (VERB_FONT_PT * points_per_unit(right - left, bottom - top)) / 0.75;
  const actual = spacing_fitness({ ...layout, width: right - left, height: bottom - top });
  return {
    ...option,
    score: option.score - (penalty + spacing_fitness(layout) - actual) - crossings * CROSSING_COST,
    verb_pt,
    conflicts,
    crossings,
    spacing: actual,
  };
}

function score_candidate(layout: LayoutResult, triples: Triple[]): number {
  const nodes = [...layout.nodes.entries()];
  const edges = triples.filter(is_complete_row).map((triple) => ({
    from: concept_key(triple.from),
    to: concept_key(triple.to),
    verb: triple.verb,
  }));
  const scale = points_per_unit(layout.width, layout.height) / 0.75;
  const spacing = spacing_fitness(layout);
  let crossings = 0;
  let obstacles = 0;
  const label_boxes: Rectangle[] = [];
  for (let index = 0; index < edges.length; index += 1) {
    const edge = edges[index]!;
    const from = layout.nodes.get(edge.from);
    const to = layout.nodes.get(edge.to);
    if (from === undefined || to === undefined || edge.from === edge.to) continue;
    for (const [key, node] of nodes) {
      if (key !== edge.from && key !== edge.to && segment_hits_rect(from, to, rect(node)))
        obstacles += 1;
    }
    const box = label_box(wrap_verb_label(edge.verb));
    const label: Rectangle = {
      left: (from.x + to.x - box.width) / 2,
      right: (from.x + to.x + box.width) / 2,
      top: (from.y + to.y - box.height) / 2,
      bottom: (from.y + to.y + box.height) / 2,
    };
    label_boxes.push(label);
    for (const [key, node] of nodes) {
      if (key !== edge.from && key !== edge.to && intersects(label, rect(node), 6)) obstacles += 1;
    }
    for (let other = 0; other < index; other += 1) {
      const peer = edges[other]!;
      if (
        edge.from === peer.from ||
        edge.from === peer.to ||
        edge.to === peer.from ||
        edge.to === peer.to
      ) {
        continue;
      }
      const peer_from = layout.nodes.get(peer.from);
      const peer_to = layout.nodes.get(peer.to);
      if (
        peer_from !== undefined &&
        peer_to !== undefined &&
        segments_cross(from, to, peer_from, peer_to)
      ) {
        crossings += 1;
      }
    }
  }
  let label_congestion = 0;
  for (let i = 0; i < label_boxes.length; i += 1) {
    for (let j = i + 1; j < label_boxes.length; j += 1) {
      if (intersects(label_boxes[i]!, label_boxes[j]!, 4)) label_congestion += 1;
    }
  }
  // Prefer a useful silhouette among fully spaced candidates. This term
  // will never move nodes or make a collision fit.
  const aspect = Math.max(layout.width, layout.height) / Math.min(layout.width, layout.height);
  const letter_aspect = LETTER_CONTENT_PX.long / LETTER_CONTENT_PX.short;
  const aspect_cost = Math.max(0, Math.abs(Math.log(aspect / letter_aspect)) - 0.14) * 1100;
  const concept_deficit = Math.max(0, MIN_CONCEPT_PRINT_PT - CONCEPT_FONT_PT * scale);
  const verb_deficit = Math.max(0, MIN_VERB_PRINT_PT - VERB_FONT_PT * scale);
  return (
    scale * 900 +
    spacing -
    aspect_cost -
    concept_deficit * 520 -
    verb_deficit * 520 -
    crossings * CROSSING_COST -
    obstacles * 52 -
    label_congestion * 46
  );
}

// Each pass gets a fresh deterministic Park-Miller sequence.
function seeded_random(): () => number {
  let seed = 1;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// Hold the bubbles fixed and anneal just the connecting lines. Try both
// sides of the chord at successively smaller distances. A straight arrow
// wins a tie, so an unobstructed map does not acquire decorative bends.
export function refine_arrows(
  layout: LayoutResult,
  triples: Triple[],
  shape: ThemeShape,
  method: Method = "current",
): Finalist {
  const edges = renderable_edges(triples, layout.nodes, shape);
  const base = letter_curvatures(edges, layout.nodes, shape);
  const initial = new Map(base);
  for (const [id, value] of Object.entries(layout.bends ?? {})) {
    if (base.has(id)) initial.set(id, value);
  }
  const candidate = { method, layout, score: score_candidate(layout, triples) };
  const crowded = new Set<string>();
  const start = evaluate_finalist(candidate, triples, shape, initial, crowded);
  if (!Number.isFinite(start.score)) return start;
  const moves = edges.flatMap((edge) => {
    if (edge.is_self_loop || (!initial.get(edge.id) && !crowded.has(edge.id))) return [];
    // Keep duplicate and reciprocal arrows in their separate lanes.
    if (
      edges.some(
        (other) =>
          other !== edge &&
          ((other.from_key === edge.from_key && other.to_key === edge.to_key) ||
            (other.to_key === edge.from_key && other.from_key === edge.to_key)),
      )
    )
      return [];
    const line = sample_cubic(edge, shape, 0);
    const first = line[0]!,
      last = line[line.length - 1]!;
    const span = Math.hypot(first.x - last.x, first.y - last.y);
    return span > 0 ? [{ edge, span }] : [];
  });
  const random = seeded_random();
  let best = start,
    current = start;
  let best_curves = initial,
    curves = initial;
  let best_cost = 0,
    cost = 0;
  const steps = Math.min(
    moves.length * 8,
    Math.floor(320 * (40 / Math.max(40, edges.length)) ** 2),
  );
  for (let step = 0; step < steps; step++) {
    const index = step % moves.length;
    const round = Math.floor(step / moves.length);
    if (!index) {
      current = best;
      curves = best_curves;
      cost = best_cost;
    }
    const { edge, span } = moves[index]!;
    const bend = curves.get(edge.id)!;
    // A cubic midpoint is displaced by 3/4 of its control point offset.
    // Finish with a cold sweep. Remove bends that only came along
    // for the ride during an earlier move through a worse arrangement.
    const heat = round === 7 ? 0 : 1 - step / steps;
    const sign = round % 2 === 1 ? 1 : -1;
    const displacement = LABEL_LINE_H_PX * (0.35 + 3 * heat * heat);
    const value = round === 0 || !heat ? 0 : bend + (sign * displacement) / (0.75 * span);
    if (value === bend || Math.abs(value) > MAX_CURVATURE) continue;
    const path = sample_cubic(edge, shape, value);
    if (marker_obscured(path, edge.to_box, shape)) continue;
    // A steep bend can leave a side exit pointing back into the source.
    const source = edge.from_box;
    const dx = path[1]!.x - source.x,
      dy = path[1]!.y - source.y;
    const boundary = clip_boundary(source, dx, dy, shape);
    if (Math.hypot(dx, dy) <= Math.hypot(boundary.x - source.x, boundary.y - source.y)) continue;
    if (
      [...layout.nodes.values()].some(
        (box) =>
          box !== edge.from_box &&
          box !== edge.to_box &&
          !segment_or_polyline_clears(path, box, LETTER_ROUTE_CLEARANCE_PX),
      )
    )
      continue;
    const trial = new Map(curves);
    trial.set(edge.id, value);
    const next = evaluate_finalist(candidate, triples, shape, trial);
    if (
      !Number.isFinite(next.score) ||
      next.conflicts > best.conflicts ||
      next.crossings > best.crossings ||
      next.verb_pt < start.verb_pt ||
      next.spacing < start.spacing
    )
      continue;
    const next_cost = cost + (Math.abs(value) - Math.abs(bend)) * 0.75 * span;
    const delta = next.score - current.score - (next_cost - cost);
    if (next.score >= best.score && next.score - next_cost > best.score - best_cost) {
      best = next;
      best_curves = trial;
      best_cost = next_cost;
    }
    if (delta >= 0 || (heat > 0 && random() < Math.exp(delta / (40 * heat)))) {
      current = next;
      curves = trial;
      cost = next_cost;
    }
  }
  const changes = [...best_curves].filter(([id, value]) => value !== base.get(id));
  const result = { ...layout };
  if (changes.length) result.bends = Object.fromEntries(changes);
  else delete result.bends;
  return { ...best, layout: result };
}

// A fixed sequence makes the same map reproducible across exports. Keep the
// walk separate from the best printable result: a downhill step can help a
// neighboring bubble move, but it must never become the saved result.
function refine_layout(start: Finalist, triples: Triple[], shape: ThemeShape): Finalist {
  const keys = [...start.layout.nodes.keys()];
  if (keys.length < 3) return start;
  const random = seeded_random();

  let current = start;
  let best = start;
  // Try four shuffled sweeps on a classroom map. Route checks compare pairs
  // of arrows, so scale down the trial budget for larger inputs. A fixed
  // work budget avoids machine-dependent results from a wall-clock cutoff.
  const size = Math.max(keys.length, triples.length, 40);
  const steps = Math.min(4 * keys.length, Math.floor(128 * (40 / size) ** 2));
  for (let step = 0; step < steps; step++) {
    const heat = 1 - step / steps;
    const index = step % keys.length;
    if (index === 0) current = best;
    const pick = index + Math.floor(random() * (keys.length - index));
    const key = keys[pick]!;
    keys[pick] = keys[index]!;
    keys[index] = key;
    const node = current.layout.nodes.get(key)!;
    const nodes = new Map(current.layout.nodes);
    // Small shifts cannot reverse two crowded branches. Try exchanging
    // positions with a nearby bubble while the map still has crossings.
    if (step < keys.length && heat > 0.5 && current.crossings > 0) {
      const distance = (other: LayoutNode): number =>
        Math.hypot(node.x - other.x, node.y - other.y);
      const peers = [...nodes].filter(([id]) => id !== key);
      peers.sort((a, b) => distance(a[1]) - distance(b[1]));
      const [other_key, other] = peers[Math.floor(random() * 2)]!;
      nodes.set(key, { ...node, x: other.x, y: other.y });
      nodes.set(other_key, { ...other, x: node.x, y: node.y });
    } else {
      const offset = (2 * random() - 1) * LABEL_LINE_H_PX * (0.25 + 3 * heat);
      const horizontal = random() < 0.5;
      nodes.set(key, {
        ...node,
        x: node.x + (horizontal ? offset : 0),
        y: node.y + (horizontal ? 0 : offset),
      });
    }
    // Reapply the same word corridors and physical spacing as the original
    // layout. The move can displace neighbors and change the printed scale.
    const layout = space_layout({ ...current.layout, nodes }, triples, false);
    if (!layout) continue;
    // Routing can only expand the bounds. Skip trials that already shrink
    // the words even before the extra space for arrows and labels.
    const scale = points_per_unit(layout.width, layout.height) / 0.75;
    if (scale * VERB_FONT_PT < start.verb_pt - 1e-9) continue;
    const score = score_candidate(layout, triples);
    if (!Number.isFinite(score)) continue;
    const next = evaluate_finalist({ method: start.method, layout, score }, triples, shape);
    if (!Number.isFinite(next.score) || next.conflicts > best.conflicts) continue;
    if (next.verb_pt < start.verb_pt || next.crossings > best.crossings) continue;
    if (next.spacing >= start.spacing && next.score > best.score) best = next;
    // Start with enough energy to cross a small spacing penalty and cool
    // toward greedy moves as the steps shrink.
    const delta = next.score - current.score;
    if (delta >= 0 || random() < Math.exp(delta / (40 * heat))) current = next;
  }
  return best;
}

// Give every method its own shortlist. Only the finalists incur the cost of
// routing the connectors and placing text against the actual themed shapes.
export function letter_candidates(
  triples: Triple[],
  shape: ThemeShape = "rounded",
  choice: Arrangement = "auto",
): Finalist[] {
  const layered = [hierarchical_layout(triples, "TB"), hierarchical_layout(triples, "LR")];
  const radial = choice === "layered" ? [] : centered_layouts(triples, sized_nodes(triples));
  const finalists: Finalist[] = [];
  const small_type: typeof finalists = [];
  function compare(method: Method, seeds: LayoutResult[]): void {
    if (choice !== "auto" && choice !== method) return;
    const options: Candidate[] = [];
    for (const seed of seeds) {
      const layout = space_layout(seed, triples, method === "spring");
      if (!layout) continue;
      const score = score_candidate(layout, triples);
      if (Number.isFinite(score)) options.push({ method, layout, score });
    }
    options.sort((a, b) => b.score - a.score);
    let count = 0;
    for (const option of options) {
      const finalist = evaluate_finalist(option, triples, shape);
      if (!Number.isFinite(finalist.score)) continue;
      if (finalist.verb_pt < 6) {
        small_type.push(finalist);
        continue;
      }
      finalists.push(finalist);
      if (!finalist.conflicts && ++count === 10) break;
    }
  }
  compare("layered", layered);
  compare("center-out", radial);
  compare("spring", [...layered, ...radial]);
  // Some very large maps cannot fit 6pt relationship text on one sheet.
  // Keep the spacing constraints even when all candidates need smaller type.
  const eligible = finalists.length ? finalists : small_type;
  // A larger font or a better average gap must never buy a covered arrow
  // or a phrase touching a bubble when a conflict-free layout is available.
  const fewest = Math.min(...eligible.map((option) => option.conflicts));
  const ranked = eligible
    .filter((option) => option.conflicts === fewest)
    .sort((a, b) => b.score - a.score);
  // Small shifts rarely change the overall structure. If the leader still
  // has crossings or small type, refine a challenger for each weakness.
  if (!ranked[0]) return ranked;
  const best = refine_layout(ranked[0], triples, shape);
  ranked[0] = best;
  let clearest = 0;
  let largest = 0;
  for (const [index, option] of ranked.entries()) {
    if (option.crossings < ranked[clearest]!.crossings) clearest = index;
    if (
      best.verb_pt < MIN_VERB_PRINT_PT &&
      option.crossings <= best.crossings &&
      option.verb_pt > ranked[largest]!.verb_pt
    )
      largest = index;
  }
  for (const index of new Set([clearest, largest])) {
    if (index) ranked[index] = refine_layout(ranked[index]!, triples, shape);
  }
  // Wider tips can disqualify an otherwise clearer arrangement before
  // refinement has a chance to make space. Give the closest such candidate
  // one pass. It only rejoins the shortlist if it clears the same checks.
  const challenger = eligible
    .filter((option) => option.conflicts > fewest && option.crossings < ranked[clearest]!.crossings)
    .sort((a, b) => a.conflicts - b.conflicts || b.score - a.score)[0];
  if (challenger) {
    const refined = refine_layout(challenger, triples, shape);
    if (refined.conflicts <= fewest) ranked.push(refined);
  }
  ranked.sort((a, b) => a.conflicts - b.conflicts || b.score - a.score);
  const winner = ranked[0]!;
  ranked[0] = refine_arrows(winner.layout, triples, shape, winner.method);
  return ranked;
}

// A student can start from hand-placed centers. Use the same label sizes,
// separation pass and routed score as automatic Letter export.
export function refine_positions(
  triples: Triple[],
  shape: ThemeShape,
  positions: ReadonlyMap<ConceptKey, Point>,
): Finalist | undefined {
  const nodes = sized_nodes(triples);
  for (const [key, node] of nodes) {
    const center = positions.get(key);
    if (!center) return undefined;
    node.x = center.x;
    node.y = center.y;
  }
  const layout = space_layout({ nodes, width: 0, height: 0 }, triples, false);
  if (!layout) return undefined;
  const start = evaluate_finalist(
    { method: "current", layout, score: score_candidate(layout, triples) },
    triples,
    shape,
  );
  if (!Number.isFinite(start.score)) return undefined;
  return refine_arrows(refine_layout(start, triples, shape).layout, triples, shape);
}

// Saved coordinates are ordinary drag overrides. Only remeasure the bubbles
// when editing a saved arrangement, without running the search as users type.
export function wrap_layout(base: LayoutResult, triples: Triple[]): LayoutResult {
  const nodes = sized_nodes(triples);
  for (const [key, node] of nodes) {
    const fallback = base.nodes.get(key);
    if (fallback) {
      node.x = fallback.x;
      node.y = fallback.y;
    }
  }
  return { ...base, nodes, export_padding: EXPORT_PADDING_PX };
}

export function compute_letter_layout(
  triples: Triple[],
  shape: ThemeShape = "rounded",
  choice: Arrangement = "auto",
): LayoutResult {
  if (triples.every((triple) => !is_complete_row(triple))) {
    return { nodes: new Map(), width: 0, height: 0, export_padding: EXPORT_PADDING_PX };
  }
  const best = letter_candidates(triples, shape, choice)[0];
  if (!best) throw new Error("No Letter layout fits the minimum bubble spacing");
  return best.layout;
}

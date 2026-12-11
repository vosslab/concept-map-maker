// Print-oriented candidate selection for concept maps.
//
// Letter export may scale a map into its 0.6in-margin page, but this module
// never packs nodes to fill that box. A candidate first gets enough native room
// for bubbles, relationship labels, and routes; only then do we judge its
// physical print scale and drawing quality.

import { segment_or_polyline_clears } from "./edge_routing";
import { compute_letter_routes, letter_curvatures } from "./letter_routes";
import { LABEL_CORRIDOR_PX, print_geometry } from "./letter_labels";
import { MIN_BUBBLE_GAP_PT, points_per_unit, space_layout } from "./letter_spacing";
import { centered_layouts } from "./centered_layout";
import { LETTER_CONTENT_PX, LETTER_LAYOUT_PADDING_PX } from "./letter_page";
import { compute_label_positions, route_center } from "./label_layout";
import type { LabelEdgeInput } from "./label_layout";
import { compute_layout } from "./layout_graph";
import type { LayoutDirection, LayoutNode, LayoutResult } from "./layout_graph";
import { LABEL_CLEAR_MARGIN_PX, LABEL_LINE_H_PX, label_box, wrap_verb_label } from "./label_wrap";
import { concept_key } from "./types";
import type { ConceptKey, ThemeShape, Triple } from "./types";

const CONCEPT_CHAR_WIDTH_PX = 7.6;
const CONCEPT_MAX_TEXT_WIDTH_PX = 144;
const CONCEPT_MIN_WIDTH_PX = 62;
const CONCEPT_PADDING_X_PX = 13;
const CONCEPT_LINE_HEIGHT_PX = 16;
const CONCEPT_PADDING_Y_PX = 20;
// Native clearances, not page-fit controls.
const SIBLING_GAP_PX = 24;
const EXPORT_PADDING_PX = LETTER_LAYOUT_PADDING_PX;
const CONCEPT_FONT_PT = 10.5;
const VERB_FONT_PT = 9;
const MIN_CONCEPT_PRINT_PT = 8;
const MIN_VERB_PRINT_PT = 7;

interface RecordNode {
  key: ConceptKey;
  label: string;
  lines: readonly string[];
  w: number;
  h: number;
  rank: number;
  order: number;
}

type Method = "layered" | "center-out" | "spring";

interface Candidate {
  method: Method;
  layout: LayoutResult;
  score: number;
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

function wrap_concept_label(label: string): readonly string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of label.trim().split(/\s+/)) {
    const next = current === "" ? word : `${current} ${word}`;
    if (current !== "" && next.length * CONCEPT_CHAR_WIDTH_PX > CONCEPT_MAX_TEXT_WIDTH_PX) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current !== "") lines.push(current);
  return lines;
}

function node_size(lines: readonly string[]): { w: number; h: number } {
  const longest = Math.max(...lines.map((line) => line.length));
  return {
    w: Math.max(CONCEPT_MIN_WIDTH_PX, longest * CONCEPT_CHAR_WIDTH_PX + CONCEPT_PADDING_X_PX * 2),
    h: lines.length * CONCEPT_LINE_HEIGHT_PX + CONCEPT_PADDING_Y_PX,
  };
}

function sized_nodes(triples: Triple[]): Map<ConceptKey, LayoutNode> {
  const nodes = new Map<ConceptKey, LayoutNode>();
  for (const [key, label] of collect_labels(triples)) {
    const label_lines = wrap_concept_label(label);
    const size = node_size(label_lines);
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

function orientation(a: LayoutNode, b: LayoutNode, c: LayoutNode): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segments_cross(a: LayoutNode, b: LayoutNode, c: LayoutNode, d: LayoutNode): boolean {
  const ab_c = orientation(a, b, c);
  const ab_d = orientation(a, b, d);
  const cd_a = orientation(c, d, a);
  const cd_b = orientation(c, d, b);
  return ab_c > 0 !== ab_d > 0 && cd_a > 0 !== cd_b > 0;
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

function assess_print_geometry(
  layout: LayoutResult,
  triples: Triple[],
  shape: ThemeShape,
): { penalty: number; verb_pt: number; conflicts: number } {
  const nodes = [...layout.nodes.values()];
  const edges: LabelEdgeInput[] = [];
  for (const { from, to, verb, id } of triples) {
    const from_key = concept_key(from);
    const to_key = concept_key(to);
    const from_box = layout.nodes.get(from_key);
    const to_box = layout.nodes.get(to_key);
    if (from_box === undefined || to_box === undefined || verb.trim() === "") continue;
    edges.push({ id, from_key, to_key, from_box, to_box, verb, is_self_loop: from_key === to_key });
  }
  const curvatures = letter_curvatures(edges, layout.nodes, shape);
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
  // Obstacle avoidance may push a reciprocal pair back into the same lane.
  // Compare the two routed center sections before accepting that placement.
  for (const [index, edge] of edges.entries()) {
    if (edge.is_self_loop) continue;
    for (const other of edges.slice(index + 1)) {
      if (edge.from_key !== other.to_key || edge.to_key !== other.from_key) continue;
      const first = paths.get(edge.id)!;
      const second = paths.get(other.id)!;
      const a = route_center(first);
      const b = route_center(second);
      const separation = Math.hypot(a.x - b.x, a.y - b.y);
      if (separation < LABEL_LINE_H_PX) conflicts++;
      else if (separation < 2 * LABEL_LINE_H_PX) penalty += 800;
    }
  }
  for (const edge of edges) {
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
      } else if (!segment_or_polyline_clears(path, box, 1)) penalty += 60;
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
    placed.push(label);
  }
  // Replace the preliminary gap score with one at the final routed scale.
  const verb_pt = (VERB_FONT_PT * points_per_unit(right - left, bottom - top)) / 0.75;
  const actual = spacing_fitness({ ...layout, width: right - left, height: bottom - top });
  return { penalty: penalty + spacing_fitness(layout) - actual, verb_pt, conflicts };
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
    crossings * 75 -
    obstacles * 52 -
    label_congestion * 46
  );
}

// Give every method its own shortlist. Only the finalists incur the cost of
// routing the connectors and placing text against the actual themed shapes.
export function letter_candidates(triples: Triple[], shape: ThemeShape = "rounded"): Candidate[] {
  const layered = [hierarchical_layout(triples, "TB"), hierarchical_layout(triples, "LR")];
  const radial = centered_layouts(triples, sized_nodes(triples));
  const finalists: (Candidate & { conflicts: number })[] = [];
  const small_type: typeof finalists = [];
  function compare(method: Method, seeds: LayoutResult[]): void {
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
      const { penalty, verb_pt, conflicts } = assess_print_geometry(option.layout, triples, shape);
      option.score -= penalty;
      if (!Number.isFinite(option.score)) continue;
      if (verb_pt < 6) {
        small_type.push({ ...option, conflicts });
        continue;
      }
      finalists.push({ ...option, conflicts });
      if (!conflicts && ++count === 6) break;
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
  return eligible.filter((option) => option.conflicts === fewest).sort((a, b) => b.score - a.score);
}

export function compute_letter_layout(
  triples: Triple[],
  shape: ThemeShape = "rounded",
): LayoutResult {
  if (triples.every((triple) => !is_complete_row(triple))) {
    return { nodes: new Map(), width: 0, height: 0, export_padding: EXPORT_PADDING_PX };
  }
  const best = letter_candidates(triples, shape)[0];
  if (!best) throw new Error("No Letter layout fits the minimum bubble spacing");
  return best.layout;
}

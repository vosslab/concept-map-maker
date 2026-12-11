// Center-out, branch-aware layouts for printable concept maps.
//
// This is intentionally separate from the editor's directed Dagre layout. A
// printed example should make related ideas legible at a glance: its focal
// concept sits in the middle and each connected idea grows into a visibly
// distinct branch. The original directed triples are never changed here; the
// undirected BFS tree is only a placement scaffold.

import { label_box, wrap_verb_label } from "./label_wrap";
import type { LayoutNode, LayoutResult } from "./layout_graph";
import { concept_key } from "./types";
import { compute_depths } from "./graph_depth";
import type { ConceptKey, Triple } from "./types";

interface PlacementNode {
  key: ConceptKey;
  depth: number;
  children: ConceptKey[];
  leaves: number;
  angle: number;
}

interface Point {
  x: number;
  y: number;
}

interface Bounds {
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
}

const OUTER_PADDING_PX = 8;
const SIBLING_CLEARANCE_PX = 18;
const EDGE_CLEARANCE_PX = 22;
const OVERLAP_CLEARANCE_PX = 12;
const MAX_RELAXATION_PASSES = 16;

// Keep incomplete spreadsheet rows out of the placement topology, just as the
// editor layout does. They remain validation concerns rather than map nodes.
function is_complete_row(triple: Triple): boolean {
  return (
    triple.from.trim().length > 0 && triple.verb.trim().length > 0 && triple.to.trim().length > 0
  );
}

function build_adjacency(
  triples: Triple[],
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
): Map<ConceptKey, ConceptKey[]> {
  const adjacency = new Map<ConceptKey, ConceptKey[]>();
  for (const key of sized_nodes.keys()) {
    adjacency.set(key, []);
  }

  const link = (left: ConceptKey, right: ConceptKey): void => {
    const left_neighbors = adjacency.get(left);
    const right_neighbors = adjacency.get(right);
    if (left_neighbors === undefined || right_neighbors === undefined || left === right) {
      return;
    }
    if (!left_neighbors.includes(right)) {
      left_neighbors.push(right);
    }
    if (!right_neighbors.includes(left)) {
      right_neighbors.push(left);
    }
  };

  for (const triple of triples) {
    if (!is_complete_row(triple)) {
      continue;
    }
    link(concept_key(triple.from), concept_key(triple.to));
  }
  return adjacency;
}

function distances_from(
  start: ConceptKey,
  adjacency: ReadonlyMap<ConceptKey, readonly ConceptKey[]>,
): Map<ConceptKey, number> {
  const distances = new Map<ConceptKey, number>([[start, 0]]);
  const queue: ConceptKey[] = [start];
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    if (current === undefined) {
      continue;
    }
    const current_distance = distances.get(current);
    const neighbors = adjacency.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (distances.has(neighbor) || current_distance === undefined) {
        continue;
      }
      distances.set(neighbor, current_distance + 1);
      queue.push(neighbor);
    }
  }
  return distances;
}

// A graph centre minimizes the total path distance to the other ideas. A
// modest degree preference resolves ties in favour of the focal concept, not
// an arbitrary first row in the CSV. Disconnected ideas are later placed as
// independent branches instead of being silently discarded.
function choose_hub(
  adjacency: ReadonlyMap<ConceptKey, readonly ConceptKey[]>,
): ConceptKey | undefined {
  let selected: ConceptKey | undefined;
  let selected_score = Number.POSITIVE_INFINITY;
  for (const [key, neighbors] of adjacency) {
    const distances = distances_from(key, adjacency);
    let distance_sum = 0;
    for (const distance of distances.values()) {
      distance_sum += distance;
    }
    // Strongly prefer the largest connected component. This only matters for
    // malformed/imported maps with stray, unconnected concepts.
    const unreachable = adjacency.size - distances.size;
    const score = distance_sum + unreachable * adjacency.size * 4 - neighbors.length * 0.35;
    if (score < selected_score) {
      selected = key;
      selected_score = score;
    }
  }
  return selected;
}

function make_bfs_tree(
  hub: ConceptKey,
  adjacency: ReadonlyMap<ConceptKey, readonly ConceptKey[]>,
): Map<ConceptKey, PlacementNode> {
  const tree = new Map<ConceptKey, PlacementNode>();
  tree.set(hub, { key: hub, depth: 0, children: [], leaves: 0, angle: 0 });
  const queue: ConceptKey[] = [hub];

  for (let index = 0; index < queue.length; index += 1) {
    const current_key = queue[index];
    const current = current_key === undefined ? undefined : tree.get(current_key);
    if (current === undefined) {
      continue;
    }
    for (const neighbor of adjacency.get(current.key) ?? []) {
      if (tree.has(neighbor)) {
        continue;
      }
      tree.set(neighbor, {
        key: neighbor,
        depth: current.depth + 1,
        children: [],
        leaves: 0,
        angle: 0,
      });
      current.children.push(neighbor);
      queue.push(neighbor);
    }
  }

  // Retain disconnected concepts as their own, clearly separated branches.
  // No synthetic triple is added; this is solely a visual placement relation.
  const root = tree.get(hub);
  for (const key of adjacency.keys()) {
    if (tree.has(key) || root === undefined) {
      continue;
    }
    tree.set(key, { key, depth: 1, children: [], leaves: 1, angle: 0 });
    root.children.push(key);
  }
  return tree;
}

function count_leaves(key: ConceptKey, tree: Map<ConceptKey, PlacementNode>): number {
  const node = tree.get(key);
  if (node === undefined) {
    return 0;
  }
  if (node.children.length === 0) {
    node.leaves = 1;
    return 1;
  }
  let leaves = 0;
  for (const child of node.children) {
    leaves += count_leaves(child, tree);
  }
  node.leaves = Math.max(1, leaves);
  return node.leaves;
}

function assign_angles(
  key: ConceptKey,
  tree: Map<ConceptKey, PlacementNode>,
  start: number,
  end: number,
): void {
  const node = tree.get(key);
  if (node === undefined) {
    return;
  }
  node.angle = (start + end) / 2;
  const weights = node.children.map((child) => {
    const child_node = tree.get(child);
    if (child_node === undefined) {
      return 1;
    }
    // A focal node with many direct links needs each link to remain visible.
    // Square-root weighting gives a developed branch more room without letting
    // it squeeze every leaf-only spoke into an unreadable sliver.
    return node.depth === 0 ? Math.sqrt(child_node.leaves) : child_node.leaves;
  });
  const total_weight = weights.reduce((total, weight) => total + weight, 0);
  let cursor = start;
  for (const [index, child] of node.children.entries()) {
    const fraction = (weights[index] ?? 0) / total_weight;
    const child_end = cursor + (end - start) * fraction;
    assign_angles(child, tree, cursor, child_end);
    cursor = child_end;
  }
}

// A BFS tree does not know that two branches may share a concept farther
// out. Try exchanging entire sibling subtrees to shorten those extra links
// before any expensive routing. Angles wrap across the start of the circle.
function shorten_cross_links(
  hub: ConceptKey,
  tree: Map<ConceptKey, PlacementNode>,
  adjacency: Map<ConceptKey, ConceptKey[]>,
): boolean {
  const links: [PlacementNode, PlacementNode][] = [];
  for (const [key, targets] of adjacency) {
    const a = tree.get(key)!;
    for (const target of targets) {
      if (key >= target) continue;
      const b = tree.get(target)!;
      if (!a.children.includes(target) && !b.children.includes(key)) links.push([a, b]);
    }
  }
  if (!links.length) return false;
  function cost(): number {
    assign_angles(hub, tree, 0, 2 * Math.PI);
    let total = 0;
    for (const [a, b] of links) {
      // Squared chord length on concentric depth rings, omitting the
      // constant terms because a swap leaves both depths unchanged.
      total += a.depth * b.depth * (1 - Math.cos(a.angle - b.angle));
    }
    return total;
  }
  const initial = cost();
  let best = initial;
  for (let pass = 0; pass < 4; pass++) {
    const before = best;
    for (const { children } of tree.values()) {
      for (let i = 0; i < children.length; i++) {
        for (let j = i + 1; j < children.length; j++) {
          const left = children[i]!,
            right = children[j]!;
          children[i] = right;
          children[j] = left;
          const trial = cost();
          if (trial < best - 1e-8) best = trial;
          else {
            children[i] = left;
            children[j] = right;
          }
        }
      }
    }
    if (best === before) break;
  }
  return best < initial;
}

function edge_label_boxes(triples: Triple[]): Map<string, { width: number; height: number }> {
  const boxes = new Map<string, { width: number; height: number }>();
  for (const triple of triples) {
    if (!is_complete_row(triple)) {
      continue;
    }
    const box = label_box(wrap_verb_label(triple.verb));
    const from = concept_key(triple.from);
    const to = concept_key(triple.to);
    const key = from < to ? `${from}\u0000${to}` : `${to}\u0000${from}`;
    const previous = boxes.get(key);
    boxes.set(key, {
      width: Math.max(previous?.width ?? 0, box.width),
      height: Math.max(previous?.height ?? 0, box.height),
    });
  }
  return boxes;
}

function projected_half_size(node: LayoutNode, angle: number): number {
  return (Math.abs(Math.cos(angle)) * node.w + Math.abs(Math.sin(angle)) * node.h) / 2;
}

function edge_clearance(
  from: LayoutNode,
  to: LayoutNode,
  angle: number,
  label: { width: number; height: number },
): number {
  // A label centered on the arrow clears a bubble if at least one of its
  // box axes clears. The horizontal footprint need not space a vertical edge.
  const dx = Math.abs(Math.cos(angle));
  const dy = Math.abs(Math.sin(angle));
  const room_for = (node: LayoutNode): number =>
    Math.min((node.w + label.width) / (2 * dx), (node.h + label.height) / (2 * dy));
  return 2 * Math.max(room_for(from), room_for(to)) + EDGE_CLEARANCE_PX;
}

function label_box_for(
  parent: ConceptKey,
  child: ConceptKey,
  boxes: ReadonlyMap<string, { width: number; height: number }>,
): { width: number; height: number } {
  const key = parent < child ? `${parent}\u0000${child}` : `${child}\u0000${parent}`;
  return boxes.get(key) ?? { width: 0, height: 0 };
}

function first_ring_radius(
  tree: ReadonlyMap<ConceptKey, PlacementNode>,
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
  label_boxes: ReadonlyMap<string, { width: number; height: number }>,
): number {
  const hub = [...tree.values()].find((node) => node.depth === 0);
  const hub_node = hub === undefined ? undefined : sized_nodes.get(hub.key);
  if (hub === undefined || hub_node === undefined || hub.children.length === 0) {
    return 0;
  }
  let radius = 0;
  for (const child of hub.children) {
    const child_node = sized_nodes.get(child);
    const child_angle = tree.get(child)?.angle ?? 0;
    if (child_node === undefined) {
      continue;
    }
    const label = label_box_for(hub.key, child, label_boxes);
    radius = Math.max(radius, edge_clearance(hub_node, child_node, child_angle, label));
  }
  const ordered = [...hub.children].sort(
    (left, right) => (tree.get(left)?.angle ?? 0) - (tree.get(right)?.angle ?? 0),
  );
  for (let index = 0; index < ordered.length; index += 1) {
    const left = ordered[index];
    const right = ordered[(index + 1) % ordered.length];
    if (left === undefined || right === undefined) {
      continue;
    }
    const left_node = sized_nodes.get(left);
    const right_node = sized_nodes.get(right);
    if (left_node === undefined || right_node === undefined) {
      continue;
    }
    const left_angle = tree.get(left)?.angle ?? 0;
    const right_angle = tree.get(right)?.angle ?? 0;
    const delta = Math.abs(((right_angle - left_angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const tangent = left_angle + delta / 2 + Math.PI / 2;
    const needed =
      projected_half_size(left_node, tangent) +
      projected_half_size(right_node, tangent) +
      SIBLING_CLEARANCE_PX;
    radius = Math.max(radius, needed / Math.max(0.35, 2 * Math.sin(delta / 2)));
  }
  return radius;
}

function positions_for_tree(
  tree: ReadonlyMap<ConceptKey, PlacementNode>,
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
  label_boxes: ReadonlyMap<string, { width: number; height: number }>,
  first_radius: number,
  x_scale: number,
  y_scale: number,
): Map<ConceptKey, Point> {
  const positions = new Map<ConceptKey, Point>();
  const root = [...tree.values()].find((node) => node.depth === 0);
  if (root === undefined) {
    return positions;
  }
  positions.set(root.key, { x: 0, y: 0 });
  const radii = new Map<ConceptKey, number>([[root.key, 0]]);
  const queue: ConceptKey[] = [root.key];
  for (let index = 0; index < queue.length; index += 1) {
    const parent_key = queue[index];
    const parent = parent_key === undefined ? undefined : tree.get(parent_key);
    const parent_node = parent_key === undefined ? undefined : sized_nodes.get(parent_key);
    const parent_radius = parent_key === undefined ? undefined : radii.get(parent_key);
    if (parent === undefined || parent_node === undefined || parent_radius === undefined) {
      continue;
    }
    for (const child_key of parent.children) {
      const child = tree.get(child_key);
      const child_node = sized_nodes.get(child_key);
      if (child === undefined || child_node === undefined) {
        continue;
      }
      const label = label_box_for(parent.key, child.key, label_boxes);
      const distance =
        parent.depth === 0
          ? first_radius
          : parent_radius + edge_clearance(parent_node, child_node, child.angle, label);
      radii.set(child.key, distance);
      positions.set(child.key, {
        x: Math.cos(child.angle) * distance * x_scale,
        y: Math.sin(child.angle) * distance * y_scale,
      });
      queue.push(child.key);
    }
  }
  return positions;
}

function boxes_overlap(
  left: LayoutNode,
  left_point: Point,
  right: LayoutNode,
  right_point: Point,
): { x: number; y: number } | undefined {
  const overlap_x =
    (left.w + right.w) / 2 + OVERLAP_CLEARANCE_PX - Math.abs(left_point.x - right_point.x);
  const overlap_y =
    (left.h + right.h) / 2 + OVERLAP_CLEARANCE_PX - Math.abs(left_point.y - right_point.y);
  return overlap_x > 0 && overlap_y > 0 ? { x: overlap_x, y: overlap_y } : undefined;
}

// Correct local box conflicts with the shortest axis move. Leave the
// shallower bubble in place so the branch stays anchored to the hub.
function relax_overlaps(
  positions: Map<ConceptKey, Point>,
  tree: ReadonlyMap<ConceptKey, PlacementNode>,
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
): void {
  const keys = [...positions.keys()];
  for (let pass = 0; pass < MAX_RELAXATION_PASSES; pass += 1) {
    let moved = false;
    for (let left_index = 0; left_index < keys.length; left_index += 1) {
      for (let right_index = left_index + 1; right_index < keys.length; right_index += 1) {
        const left_key = keys[left_index];
        const right_key = keys[right_index];
        if (left_key === undefined || right_key === undefined) {
          continue;
        }
        const left = sized_nodes.get(left_key);
        const right = sized_nodes.get(right_key);
        const left_point = positions.get(left_key);
        const right_point = positions.get(right_key);
        if (
          left === undefined ||
          right === undefined ||
          left_point === undefined ||
          right_point === undefined
        ) {
          continue;
        }
        const overlap = boxes_overlap(left, left_point, right, right_point);
        if (overlap === undefined) {
          continue;
        }
        const left_depth = tree.get(left_key)?.depth ?? 1;
        const right_depth = tree.get(right_key)?.depth ?? 1;
        const moving_key = left_depth > right_depth ? left_key : right_key;
        const moving_point = positions.get(moving_key);
        if (moving_point === undefined) {
          continue;
        }
        const fixed_point = moving_key === left_key ? right_point : left_point;
        if (overlap.x < overlap.y) {
          moving_point.x += (moving_point.x < fixed_point.x ? -1 : 1) * (overlap.x + 1);
        } else {
          moving_point.y += (moving_point.y < fixed_point.y ? -1 : 1) * (overlap.y + 1);
        }
        moved = true;
      }
    }
    if (!moved) {
      return;
    }
  }
}

function bounds_for(
  positions: ReadonlyMap<ConceptKey, Point>,
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
): Bounds {
  const bounds: Bounds = {
    min_x: Number.POSITIVE_INFINITY,
    min_y: Number.POSITIVE_INFINITY,
    max_x: Number.NEGATIVE_INFINITY,
    max_y: Number.NEGATIVE_INFINITY,
  };
  for (const [key, point] of positions) {
    const node = sized_nodes.get(key);
    if (node === undefined) {
      continue;
    }
    bounds.min_x = Math.min(bounds.min_x, point.x - node.w / 2);
    bounds.max_x = Math.max(bounds.max_x, point.x + node.w / 2);
    bounds.min_y = Math.min(bounds.min_y, point.y - node.h / 2);
    bounds.max_y = Math.max(bounds.max_y, point.y + node.h / 2);
  }
  return bounds;
}

function materialize_layout(
  positions: Map<ConceptKey, Point>,
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
): LayoutResult {
  const bounds = bounds_for(positions, sized_nodes);
  const nodes = new Map<ConceptKey, LayoutNode>();
  for (const [key, point] of positions) {
    const node = sized_nodes.get(key);
    if (node === undefined) {
      continue;
    }
    nodes.set(key, {
      ...node,
      x: point.x - bounds.min_x + OUTER_PADDING_PX,
      y: point.y - bounds.min_y + OUTER_PADDING_PX,
    });
  }
  return {
    nodes,
    width: bounds.max_x - bounds.min_x + OUTER_PADDING_PX * 2,
    height: bounds.max_y - bounds.min_y + OUTER_PADDING_PX * 2,
    export_padding: OUTER_PADDING_PX,
  };
}

// Try a few branch orientations and spacings. Bubble and label boxes
// keep their size in every candidate.
export function centered_layouts(
  triples: Triple[],
  sized_nodes: ReadonlyMap<ConceptKey, LayoutNode>,
): LayoutResult[] {
  if (sized_nodes.size === 0) {
    return [];
  }
  const adjacency = build_adjacency(triples, sized_nodes);
  const hub = choose_hub(adjacency);
  if (hub === undefined) {
    return [];
  }
  const tree = make_bfs_tree(hub, adjacency);
  const leaves = count_leaves(hub, tree);
  // A single-node map has no branch bearing, but still returns a useful layout.
  if (leaves === 0) {
    return [];
  }
  const labels = edge_label_boxes(triples);
  const candidates: readonly { x_scale: number; y_scale: number }[] = [
    { x_scale: 1, y_scale: 1 },
    { x_scale: 0.92, y_scale: 0.92 },
    { x_scale: 0.82, y_scale: 0.82 },
    { x_scale: 0.72, y_scale: 0.72 },
    // These dense refinements are assessed by the selector against the
    // original-size bubbles and routed labels. Sparse maps can safely spend
    // their unused corridors; dense maps remain eligible for roomier variants.
    { x_scale: 0.67, y_scale: 0.67 },
    { x_scale: 0.61, y_scale: 0.61 },
    { x_scale: 0.64, y_scale: 0.78 },
    { x_scale: 1.12, y_scale: 0.82 },
  ];
  const layouts: LayoutResult[] = [];
  function add_orientations(root: ConceptKey, placement: Map<ConceptKey, PlacementNode>): void {
    for (const start of [-Math.PI / 2, -Math.PI / 4, 0]) {
      assign_angles(root, placement, start, start + Math.PI * 2);
      const first_radius = first_ring_radius(placement, sized_nodes, labels);
      for (const { x_scale, y_scale } of candidates) {
        const positions = positions_for_tree(
          placement,
          sized_nodes,
          labels,
          first_radius,
          x_scale,
          y_scale,
        );
        relax_overlaps(positions, placement, sized_nodes);
        layouts.push(materialize_layout(positions, sized_nodes));
      }
    }
  }
  add_orientations(hub, tree);
  if (shorten_cross_links(hub, tree, adjacency)) add_orientations(hub, tree);
  // The concept introducing the paper can differ from the graph centre.
  // A second tree rooted there puts the main branches in different sectors.
  const origins = compute_depths(triples).origin_keys;
  const [origin] = origins;
  if (origins.size === 1 && origin !== undefined && origin !== hub && adjacency.has(origin)) {
    const rooted = make_bfs_tree(origin, adjacency);
    count_leaves(origin, rooted);
    shorten_cross_links(origin, rooted, adjacency);
    add_orientations(origin, rooted);
  }
  return layouts;
}

// Graph depth computation for the Concept Map Maker app.
//
// Computes BFS depth from origin concepts, where origin = in-degree 0 AND
// out-degree > 0. A graph made entirely of cycles has no such origin, so its
// source strongly connected components contribute deterministic depth seeds.
//
// Pure TypeScript, no Solid/DOM imports.

import { concept_key } from "./types.js";
import type { Triple, ConceptKey } from "./types.js";
import { Graph, alg } from "@dagrejs/graphlib";

//============================================
// DepthResult
//============================================
// Return type for compute_depths.
export interface DepthResult {
  // Keys assigned the fallback depth after traversal, for reachability checks.
  unreachable: ConceptKey[];
  // BFS depth from the nearest origin or cycle fallback seed.
  depth_by_key: Map<ConceptKey, number>;
  // Set of origin concept keys (in-degree 0, out-degree > 0).
  origin_keys: Set<ConceptKey>;
}

//============================================
// cycle_depth_seeds
//============================================
// Select one stable seed from every source strongly connected component. This
// gives rootless cyclic maps a useful depth gradient while keeping origin_keys
// reserved for the semantic in-degree-zero definition used by the UI emphasis.
function cycle_depth_seeds(
  out_edges: ReadonlyMap<ConceptKey, ReadonlySet<ConceptKey>>,
): Set<ConceptKey> {
  const graph = new Graph();
  for (const [key, neighbors] of out_edges) {
    graph.setNode(key);
    for (const neighbor of neighbors) {
      graph.setEdge(key, neighbor);
    }
  }

  const components = alg.tarjan(graph) as ConceptKey[][];
  const component_by_key = new Map<ConceptKey, number>();
  for (const [index, component] of components.entries()) {
    for (const key of component) {
      component_by_key.set(key, index);
    }
  }

  const has_incoming_component_edge = new Set<number>();
  for (const [key, neighbors] of out_edges) {
    const source_index = component_by_key.get(key);
    for (const neighbor of neighbors) {
      const target_index = component_by_key.get(neighbor);
      if (
        source_index !== undefined &&
        target_index !== undefined &&
        source_index !== target_index
      ) {
        has_incoming_component_edge.add(target_index);
      }
    }
  }

  const seeds = new Set<ConceptKey>();
  for (const [index] of components.entries()) {
    if (has_incoming_component_edge.has(index)) {
      continue;
    }
    // Iterate the input order, not Tarjan's stack order, so equal candidates
    // get a stable first-seen tie break.
    let seed: ConceptKey | undefined;
    let largest_out_degree = -1;
    for (const key of out_edges.keys()) {
      if (component_by_key.get(key) !== index) {
        continue;
      }
      const out_degree = out_edges.get(key)?.size ?? 0;
      if (out_degree > largest_out_degree) {
        seed = key;
        largest_out_degree = out_degree;
      }
    }
    if (seed !== undefined) {
      seeds.add(seed);
    }
  }
  return seeds;
}

//============================================
// compute_depths
//============================================
// Compute BFS depth from all origin nodes in the directed graph formed by
// the given triples.
//
// Only complete rows are used (from, verb, and to all non-blank after trim).
// Multi-source BFS from all origins simultaneously. A cyclic graph without
// origins starts from deterministic source-component seeds. Nodes unreachable
// from true origins receive a fallback depth of (max reached depth + 1).
export function compute_depths(triples: Triple[]): DepthResult {
  // Filter to complete rows only: from, verb, to all non-blank after trim
  const complete = triples.filter(
    (t) => t.from.trim() !== "" && t.verb.trim() !== "" && t.to.trim() !== "",
  );

  // Build adjacency: out-edges and in-degree per concept key
  const out_edges = new Map<ConceptKey, Set<ConceptKey>>();
  const in_degree = new Map<ConceptKey, number>();

  // Collect all concept keys from complete rows
  for (const t of complete) {
    const from_key = concept_key(t.from);
    const to_key = concept_key(t.to);

    // Ensure both nodes appear in both maps
    if (!out_edges.has(from_key)) out_edges.set(from_key, new Set());
    if (!out_edges.has(to_key)) out_edges.set(to_key, new Set());
    if (!in_degree.has(from_key)) in_degree.set(from_key, 0);
    if (!in_degree.has(to_key)) in_degree.set(to_key, 0);

    // Add the directed edge from_key -> to_key.
    // The ! assertions are safe: both keys were inserted into out_edges and in_degree above.
    out_edges.get(from_key)!.add(to_key);
    // Increment in-degree of the target.
    in_degree.set(to_key, in_degree.get(to_key)! + 1);
  }

  // Identify all concept keys present in the graph
  const all_keys = new Set<ConceptKey>(out_edges.keys());

  // Find origins: in-degree 0 AND out-degree > 0 (excludes isolated nodes)
  const origin_keys = new Set<ConceptKey>();
  for (const key of all_keys) {
    const ind = in_degree.get(key) ?? 0;
    const outd = out_edges.get(key)?.size ?? 0;
    if (ind === 0 && outd > 0) {
      origin_keys.add(key);
    }
  }

  const depth_by_key = new Map<ConceptKey, number>();

  // A rootless map is often a legitimate conceptual cycle. Seed the source
  // components so the palette still expresses graph structure. These seeds are
  // deliberately not added to origin_keys because they are not true origins.
  const depth_seeds = origin_keys.size > 0 ? origin_keys : cycle_depth_seeds(out_edges);

  // Multi-source BFS from true origins or deterministic cycle seeds.
  const queue: Array<{ key: ConceptKey; depth: number }> = [];
  for (const key of depth_seeds) {
    depth_by_key.set(key, 0);
    queue.push({ key, depth: 0 });
  }

  let head = 0;
  // Track the maximum depth reached during BFS
  let max_reached_depth = 0;

  while (head < queue.length) {
    const { key, depth } = queue[head++]!;
    if (depth > max_reached_depth) max_reached_depth = depth;

    for (const neighbor of out_edges.get(key) ?? []) {
      // Only visit each node once (first visit gives minimum BFS distance)
      if (!depth_by_key.has(neighbor)) {
        const neighbor_depth = depth + 1;
        depth_by_key.set(neighbor, neighbor_depth);
        if (neighbor_depth > max_reached_depth) max_reached_depth = neighbor_depth;
        queue.push({ key: neighbor, depth: neighbor_depth });
      }
    }
  }

  // Assign fallback depth to nodes unreachable from the selected BFS seeds.
  const unreachable: ConceptKey[] = [];
  const fallback_depth = max_reached_depth + 1;
  for (const key of all_keys) {
    if (!depth_by_key.has(key)) {
      unreachable.push(key);
      depth_by_key.set(key, fallback_depth);
    }
  }

  return { depth_by_key, origin_keys, unreachable };
}

// Additional rules for batches of worked examples. The editor still allows
// cycles and multiple propositions between the same concepts.
import { compute_depths } from "./graph_depth.js";
import { derive_concepts } from "./derive_concepts.js";
import { concept_key } from "./types.js";
import type { ConceptKey, Triple } from "./types.js";

interface ExampleProfile {
  origin: string;
  concepts: number;
  arrows: number;
  widths: number[];
  single_levels: number;
  triangles: string[];
}

export function worked_example_profile(triples: Triple[]): ExampleProfile {
  const labels = new Map(derive_concepts(triples).map(({ key, label }) => [key, label]));
  const children = new Map<ConceptKey, Map<ConceptKey, number>>();
  for (const key of labels.keys()) children.set(key, new Map());
  for (const [index, triple] of triples.entries()) {
    const a = concept_key(triple.from);
    const b = concept_key(triple.to);
    const number = index + 1;
    if (a === b) throw new Error(`Triple ${number} points back to ${triple.from}`);
    const outgoing = children.get(a)!;
    const previous = outgoing.get(b) ?? children.get(b)!.get(a);
    if (previous !== undefined) {
      const kind = outgoing.has(b) ? "repeated" : "reciprocal";
      throw new Error(
        `Triples ${previous} and ${number}: ${kind} arrows between ${triple.from} and ${triple.to}`,
      );
    }
    outgoing.set(b, number);
  }

  const { depth_by_key, origin_keys, unreachable } = compute_depths(triples);
  if (origin_keys.size !== 1)
    throw new Error(`Expected one main concept, found ${origin_keys.size}`);
  const origin = labels.get([...origin_keys][0]!)!;
  if (unreachable.length)
    throw new Error(`Concepts unreachable from ${origin}: ${unreachable.join(", ")}`);
  const widths: number[] = [];
  for (const depth of depth_by_key.values()) widths[depth] = (widths[depth] ?? 0) + 1;
  let single_levels = 0;
  for (let i = widths.length - 1; i > 0 && widths[i] === 1; i--) single_levels++;

  // Start at the smallest key so rotations count only once.
  const triangles: string[] = [];
  for (const [a, targets] of children) {
    for (const b of targets.keys()) {
      if (a >= b) continue;
      for (const c of children.get(b)!.keys()) {
        if (a < c && children.get(c)!.has(a)) {
          triangles.push([a, b, c, a].map((key) => labels.get(key)).join(" -> "));
        }
      }
    }
  }
  return {
    origin,
    concepts: labels.size,
    arrows: triples.length,
    widths,
    single_levels,
    triangles,
  };
}

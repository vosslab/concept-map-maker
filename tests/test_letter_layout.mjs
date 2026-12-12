// Unit tests for the print-oriented concept-map layout.
// Run: node --import tsx --test tests/test_letter_layout.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { clarify_labels } from "../src/letter_labels.ts";
import { marker_obscured } from "../src/edge_geometry.ts";
import { renderable_edges } from "../src/edge_routing.ts";
import { label_box, wrap_verb_label } from "../src/label_wrap.ts";
import { compute_label_positions } from "../src/label_layout.ts";
import { letter_curvatures, sample_cubic } from "../src/letter_routes.ts";
import { MIN_BUBBLE_GAP_PT, points_per_unit } from "../src/letter_spacing.ts";
import {
  compute_letter_layout,
  spacing_fitness,
  letter_candidates,
  refine_arrows,
} from "../src/letter_layout.ts";

function node_bounds_overlap(left, right) {
  const left_edge = left.x - left.w / 2;
  const right_edge = left.x + left.w / 2;
  const top_edge = left.y - left.h / 2;
  const bottom_edge = left.y + left.h / 2;
  const other_left = right.x - right.w / 2;
  const other_right = right.x + right.w / 2;
  const other_top = right.y - right.h / 2;
  const other_bottom = right.y + right.h / 2;
  return (
    left_edge < other_right &&
    right_edge > other_left &&
    top_edge < other_bottom &&
    bottom_edge > other_top
  );
}

function assert_no_node_overlap(layout) {
  const entries = [...layout.nodes.entries()];
  for (let left_index = 0; left_index < entries.length; left_index += 1) {
    const left = entries[left_index];
    for (let right_index = left_index + 1; right_index < entries.length; right_index += 1) {
      const right = entries[right_index];
      assert.equal(
        node_bounds_overlap(left[1], right[1]),
        false,
        `Letter layout bubbles overlap: ${left[0]} and ${right[0]}`,
      );
    }
  }
}

test("Letter layout reflows a broad rank without dropping or clipping concept labels", () => {
  const triples = [];
  for (let index = 0; index < 18; index += 1) {
    triples.push({
      id: String(index),
      from: "Central experimental condition",
      verb: "supports",
      to: `Detailed downstream outcome number ${index + 1}`,
    });
  }

  const layout = compute_letter_layout(triples);
  assert.equal(layout.nodes.size, 19);
  const source = layout.nodes.get("central experimental condition");
  assert.ok(source);
  assert.ok(source.label_lines.length > 1);
  assert.equal(source.label_lines.join(" "), "Central experimental condition");
  for (let index = 0; index < 18; index += 1) {
    const label = `Detailed downstream outcome number ${index + 1}`;
    const node = layout.nodes.get(label.toLowerCase());
    assert.ok(node, `missing ${label}`);
    assert.equal(node.label_lines.join(" "), label, "wrapping must preserve every word");
  }
  assert_no_node_overlap(layout);
  // A broad graph may be too large for readable one-page print. The layout
  // must keep native corridors instead of shrinking/laning it to a Letter box.
  assert.ok(layout.width > 0);
  assert.ok(layout.height > 0);
});

test("Letter layout keeps all bubbles distinct for a cyclic 32-concept map", () => {
  const triples = [];
  for (let index = 0; index < 32; index += 1) {
    triples.push({
      id: String(index),
      from: `Concept ${index + 1}`,
      verb: "connects to",
      to: `Concept ${((index + 1) % 32) + 1}`,
    });
  }
  const layout = compute_letter_layout(triples);
  assert.equal(layout.nodes.size, 32);
  assert_no_node_overlap(layout);
});

test("Letter layout can put a branching main concept among its topics", () => {
  const triples = [];
  for (let index = 0; index < 6; index += 1) {
    const topic = `Topic ${index}`;
    triples.push(
      { id: `topic-${index}`, from: "Study design", verb: "includes", to: topic },
      { id: `result-${index}`, from: topic, verb: "measures", to: `Result ${index}` },
      { id: `observation-${index}`, from: topic, verb: "reports", to: `Observation ${index}` },
    );
  }

  const layout = compute_letter_layout(triples);
  const root = layout.nodes.get("study design");
  assert.ok(root);
  const topics = [...layout.nodes.values()].filter((node) => node.label.startsWith("Topic "));
  assert.equal(topics.length, 6);
  assert.ok(topics.some((topic) => topic.x < root.x));
  assert.ok(topics.some((topic) => topic.x > root.x));
  assert.ok(topics.some((topic) => topic.y < root.y));
  assert.ok(topics.some((topic) => topic.y > root.y));
  assert_no_node_overlap(layout);
});

test("nearest-neighbor distribution favors regular space at equal page scale and rejects a pinch", () => {
  function score(xs) {
    const nodes = new Map(xs.map((x, i) => [i, { x, y: 40, w: 60, h: 30 }]));
    return spacing_fitness({ nodes, width: 700, height: 500 });
  }
  const regular = score([40, 140, 240, 340, 440, 540, 640]);
  const clustered = score([40, 120, 230, 340, 450, 560, 640]);
  assert.ok(regular > clustered);
  assert.equal(score([40, 105, 240, 340, 440, 540, 640]), -Infinity);
});

test("all three methods compete after reserving room for wrapped phrases and both arrow ends", () => {
  const triples = Array.from({ length: 9 }, (_, i) => ({
    id: String(i),
    from: "Root",
    verb: i % 2 ? "can be explained by" : "includes",
    // Use multiword bubbles so all methods have room for the taller phrases.
    to: "Related topic " + i,
  }));
  const finalists = letter_candidates(triples, "rect");
  assert.deepEqual(
    new Set(finalists.map((option) => option.method)),
    new Set(["layered", "center-out", "spring"]),
  );
  assert.ok(finalists.every((option) => option.score <= finalists[0].score));
  assert.deepEqual(compute_letter_layout(triples, "rect"), finalists[0].layout);
  for (const { layout } of finalists) {
    const nodes = [...layout.nodes.values()];
    const scale = points_per_unit(layout.width, layout.height);
    for (const [index, a] of nodes.entries()) {
      for (const b of nodes.slice(index + 1)) {
        const dx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2);
        const dy = Math.max(0, Math.abs(a.y - b.y) - (a.h + b.h) / 2);
        assert.ok(Math.hypot(dx, dy) * scale >= MIN_BUBBLE_GAP_PT);
      }
    }
    for (const triple of triples) {
      const a = layout.nodes.get("root"),
        b = layout.nodes.get(triple.to.toLowerCase());
      const size = label_box(wrap_verb_label(triple.verb));
      const dx = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
      const dy = Math.abs(a.y - b.y) - (a.h + b.h) / 2;
      assert.ok(
        dx >= size.width + 27 || dy >= size.height + 27,
        "stem and tip need room beyond the words",
      );
    }
  }
});

test("reciprocal print arrows bow apart and leave room for the stem and marker under every label", () => {
  const a = { x: 0, y: 0, w: 100, h: 44 },
    b = { x: 230, y: 0, w: 100, h: 44 };
  const edges = [
    {
      id: "1",
      from_key: "a",
      to_key: "b",
      from_box: a,
      to_box: b,
      verb: "has",
      is_self_loop: false,
    },
    {
      id: "2",
      from_key: "b",
      to_key: "a",
      from_box: b,
      to_box: a,
      verb: "is part of",
      is_self_loop: false,
    },
  ];
  const curves = letter_curvatures(
    edges,
    new Map([
      ["a", a],
      ["b", b],
    ]),
    "rect",
  );
  const positions = compute_label_positions(edges, [a, b], "rect", curves, undefined, true);
  const paths = edges.map((edge) => sample_cubic(edge, "rect", curves.get(edge.id)));
  const mid = Math.floor(paths[0].length / 2);
  assert.ok(paths[0][mid].y * paths[1][mid].y < 0);
  for (const edge of edges) {
    const point = positions.get(edge.id),
      size = label_box(wrap_verb_label(edge.verb));
    for (const path of paths) {
      for (const p of [...path.slice(0, 2), ...path.slice(-3)]) {
        assert.ok(
          Math.abs(point.x - p.x) > size.width / 2 + 2 ||
            Math.abs(point.y - p.y) > size.height / 2 + 2,
        );
      }
    }
  }
});

test("crowded branches fan out on both flanks while downward arrows stay underneath", () => {
  const hub = { x: 0, y: 0, w: 132, h: 52 };
  const boxes = new Map([["hub", hub]]);
  // Scramble the rows to distinguish sorting by angle from CSV order.
  const triples = [-290, 410, -50, -540, 50, 540, -410, 290].map((x) => {
    const to = String(x);
    boxes.set(to, { x, y: 120, w: 60, h: 32 });
    return { id: to, from: "hub", verb: "includes", to };
  });
  const edges = renderable_edges(triples, boxes, "rounded");
  const paths = new Map(edges.map((edge) => [edge.to_box.x, sample_cubic(edge, "rounded", 0)]));
  for (const side of [-1, 1]) {
    const exits = [540, 410, 290].map((x) => paths.get(side * x)[0]);
    for (const point of exits) assert.equal(point.x, (side * hub.w) / 2);
    assert.ok(exits[0].y < 0 && exits[1].y === 0 && exits[2].y > 0);
    assert.equal(paths.get(side * 50)[0].y, hub.h / 2);
  }
});

test("well-separated arrows keep their natural direction on a capsule", () => {
  const hub = { x: 0, y: 0, w: 120, h: 40 };
  const boxes = new Map([
    ["hub", hub],
    ["above", { x: 240, y: -100, w: 60, h: 32 }],
    ["below", { x: 240, y: 100, w: 60, h: 32 }],
  ]);
  const triples = ["above", "below"].map((to) => ({ id: to, from: "hub", verb: "includes", to }));
  for (const edge of renderable_edges(triples, boxes, "capsule")) {
    const [start] = sample_cubic(edge, "capsule", 0);
    assert.ok(Math.abs(start.x * edge.to_box.y - start.y * edge.to_box.x) < 1e-8);
    assert.ok(Math.abs(Math.hypot(start.x - 40, start.y) - 20) < 1e-8);
  }
});

test("curve refinement clears a grazing arrowhead without moving bubbles or bending a clear link", () => {
  const row = { id: "edge", from: "a", verb: "affects", to: "b" };
  const nodes = new Map([
    ["a", { x: 85, y: 60, w: 130, h: 40, label: "a" }],
    ["b", { x: 315, y: 152, w: 130, h: 40, label: "b" }],
  ]);
  const layout = { nodes, width: 400, height: 212 };
  const original = structuredClone(layout);
  const [edge] = renderable_edges([row], nodes, "rect");
  assert.ok(marker_obscured(sample_cubic(edge, "rect", 0), edge.to_box, "rect"));
  const result = refine_arrows(layout, [row], "rect");
  assert.deepEqual(result.layout.nodes, original.nodes);
  assert.deepEqual(layout, original);
  const curve = result.layout.bends.edge;
  assert.ok(!marker_obscured(sample_cubic(edge, "rect", curve), edge.to_box, "rect"));
  assert.deepEqual(refine_arrows(layout, [row], "rect"), result);
  nodes.get("b").y = 60;
  assert.equal(refine_arrows(layout, [row], "rect").layout.bends, undefined);
});

test("a detour beside a parallel arrow leaves the phrase attached to only its own line", () => {
  const edges = [
    { id: "a", verb: "contains" },
    { id: "b", verb: "has" },
  ];
  const paths = new Map([
    [
      "a",
      [
        { x: 0, y: 0 },
        { x: 0, y: 120 },
      ],
    ],
    [
      "b",
      [
        { x: 18, y: 0 },
        { x: 18, y: 120 },
      ],
    ],
  ]);
  const positions = new Map([
    ["a", { x: 0, y: 30 }],
    ["b", { x: 18, y: 90 }],
  ]);
  clarify_labels(edges, positions, paths, []);
  const { width } = label_box(wrap_verb_label("contains"));
  const offset = positions.get("a").x;
  assert.ok(Math.abs(offset) < width / 2);
  assert.ok(offset + width / 2 < 18);
});

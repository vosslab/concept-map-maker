// Unit tests for the print-oriented concept-map layout.
// Run: node --import tsx --test tests/test_letter_layout.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { compute_letter_layout } from "../src/letter_layout.ts";
import { LETTER_LAYOUT_PADDING_PX } from "../src/letter_page.ts";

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
    assert.ok(left, "node entry should exist");
    for (let right_index = left_index + 1; right_index < entries.length; right_index += 1) {
      const right = entries[right_index];
      assert.ok(right, "node entry should exist");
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
  assert.equal(layout.export_padding, LETTER_LAYOUT_PADDING_PX);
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

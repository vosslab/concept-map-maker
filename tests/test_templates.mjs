// Unit tests for template data validity (src/templates.ts).
// Run: node --import tsx --test tests/test_templates.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { parse_document, serialize_document } from "../src/document_codec.ts";
import { TEMPLATES } from "../src/templates.ts";
import { clone_template } from "../src/template_actions.ts";
import { concept_key } from "../src/types.ts";

test("clone_template creates independent editable documents", () => {
  const entry = TEMPLATES[0];
  const first = clone_template(entry);
  const second = clone_template(entry);
  assert.deepEqual(first, second);
  first.triples[0].from = "Changed concept";
  assert.equal(second.triples[0].from, entry.doc.triples[0].from);
  assert.notEqual(first.triples[0].from, entry.doc.triples[0].from);
});

//============================================
// TEMPLATES list integrity
//============================================

test("TEMPLATES is non-empty", () => {
  assert.ok(TEMPLATES.length > 0);
});

test("TEMPLATES entry ids are unique", () => {
  const ids = TEMPLATES.map((entry) => entry.id);
  const unique_ids = new Set(ids);
  assert.equal(unique_ids.size, ids.length);
});

//============================================
// Per-template data validity
//============================================

for (const entry of TEMPLATES) {
  test(`${entry.id}: round-trips through serialize/parse`, () => {
    const restored = parse_document(serialize_document(entry.doc));
    assert.deepEqual(restored, entry.doc);
  });

  test(`${entry.id}: triples is non-empty`, () => {
    assert.ok(entry.doc.triples.length > 0);
  });

  test(`${entry.id}: concept_key dedup yields more than one concept`, () => {
    // collect all concept keys from from/to across all triples
    const concept_keys = new Set();
    for (const t of entry.doc.triples) {
      concept_keys.add(concept_key(t.from));
      concept_keys.add(concept_key(t.to));
    }
    assert.ok(concept_keys.size > 1);
  });
}

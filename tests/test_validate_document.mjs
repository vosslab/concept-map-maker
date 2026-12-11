// Tests for src/validate_document.ts
// Run: node --import tsx --test tests/test_validate_document.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { validate_document } from "../src/validate_document.js";

//============================================
// Helpers
//============================================

/** Build a minimal CmapDocument with sensible defaults. */
function make_doc(overrides = {}) {
  return {
    format: "concept-map-maker",
    version: 1,
    title: "Test map",
    triples: [],
    overrides: {},
    theme: { shape: "rounded", palette: "earth" },
    ...overrides,
  };
}

/** Make a triple with a generated id if not given. */
let _id_counter = 0;
function triple(from, verb, to, id = null) {
  _id_counter++;
  return { id: id ?? `t${_id_counter}`, from, verb, to };
}

/** Find the first ValidationItem with a given rule name from the result list. */
function find_rule(items, rule) {
  return items.find((it) => it.rule === rule);
}

//============================================
// min_30_concepts rule
//============================================

test("the 30-concept minimum counts normalized concepts once", () => {
  const triples = Array.from({ length: 28 }, (_, i) => triple("Root", "includes", `Topic ${i}`));
  triples.push(triple("root", "also includes", " TOPIC  0 "));
  const doc = make_doc({ triples });
  assert.equal(find_rule(validate_document(doc), "min_30_concepts").level, "fail");

  triples.push(triple("Root", "includes", "Topic 28"));
  assert.equal(find_rule(validate_document(doc), "min_30_concepts").level, "pass");
});

//============================================
// verbs_required rule
//============================================

test("verbs_required: pass when all non-blank rows have a verb", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "B")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "verbs_required");
  assert.equal(item.level, "pass");
});

test("verbs_required: fail when a non-blank row has an empty verb", () => {
  const doc = make_doc({
    triples: [triple("A", "", "B")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "verbs_required");
  assert.equal(item.level, "fail");
  assert.ok(item.tripleIds.length > 0);
});

test("verbs_required: blank rows are ignored", () => {
  const doc = make_doc({
    triples: [
      triple("A", "links", "B"),
      // fully blank row
      triple("", "", ""),
    ],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "verbs_required");
  assert.equal(item.level, "pass");
});

//============================================
// long_verb_label warn
//============================================

test("long_verb_label: no warn when all verbs are 3 words or fewer", () => {
  const doc = make_doc({
    triples: [triple("A", "relates to", "B"), triple("B", "is a", "C")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "long_verb_label");
  assert.equal(item, undefined);
});

test("long_verb_label: warn when a verb has more than 3 words", () => {
  const doc = make_doc({
    triples: [triple("A", "is often found within the", "B")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "long_verb_label");
  assert.equal(item.level, "warn");
  assert.ok(item.tripleIds.length > 0);
});

//============================================
// orphan_concept warn
//============================================

test("orphan_concept: no warn when every concept participates in a complete edge", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "B")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "orphan_concept");
  assert.equal(item, undefined);
});

test("orphan_concept: warn for concept that appears only in partial row", () => {
  const doc = make_doc({
    triples: [
      // A complete row — A and B are fine
      triple("A", "links", "B"),
      // Partial row — "Orphan" appears but verb and to are missing
      triple("Orphan", "", ""),
    ],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "orphan_concept");
  assert.equal(item.level, "warn");
  assert.ok(item.conceptKeys.includes("orphan"));
});

//============================================
// partial_row warn
//============================================

test("partial_row: no warn when all rows are complete or blank", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "B"), triple("", "", "")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "partial_row");
  assert.equal(item, undefined);
});

test("partial_row: warn for row with missing to field", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "partial_row");
  assert.equal(item.level, "warn");
});

//============================================
// duplicate_triple warn
//============================================

test("duplicate_triple: no warn when all triples are unique", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "B"), triple("B", "links", "C")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "duplicate_triple");
  assert.equal(item, undefined);
});

test("different verbs on the same ordered pair give a warning without changing the map", () => {
  const doc = make_doc({
    triples: [
      triple("Red cells", "have", "Volume", "first"),
      triple("red  cells", "change", "volume ", "second"),
      triple("Volume", "describes", "Red cells", "reverse"),
      triple("red cells", "CHANGE", "Volume", "duplicate"),
    ],
  });
  const original = structuredClone(doc);
  const items = validate_document(doc);
  const warnings = items.filter((item) => item.rule === "parallel_arrows");
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].level, "warn");
  assert.deepEqual(warnings[0].tripleIds.sort(), ["first", "second"]);
  assert.deepEqual(find_rule(items, "duplicate_triple").tripleIds, ["duplicate"]);
  assert.deepEqual(doc, original);
});

test("duplicate_triple: warn when same from/verb/to triple appears twice", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "B"), triple("A", "links", "B")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "duplicate_triple");
  assert.equal(item.level, "warn");
  assert.equal(find_rule(items, "parallel_arrows"), undefined);
});

test("duplicate_triple: normalization applied — casing difference still counts as duplicate", () => {
  const doc = make_doc({
    triples: [triple("Cell", "is a", "unit"), triple("cell", "is a", "Unit")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "duplicate_triple");
  assert.equal(item.level, "warn");
});

//============================================
// self_loop warn
//============================================

test("self_loop: no warn when from and to are different concepts", () => {
  const doc = make_doc({
    triples: [triple("A", "links", "B")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "self_loop");
  assert.equal(item, undefined);
});

test("self_loop: warn when from and to normalize to the same key", () => {
  const doc = make_doc({
    triples: [triple("Cell", "relates to", "cell")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "self_loop");
  assert.equal(item.level, "warn");
  assert.ok(item.tripleIds.length > 0);
});

//============================================
// near_miss_spelling warn
//============================================

test("near_miss_spelling: no warn when all concept keys differ by more than 1 edit", () => {
  const doc = make_doc({
    triples: [triple("cat", "is a", "animal"), triple("tiger", "is a", "animal")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "near_miss_spelling");
  assert.equal(item, undefined);
});

test("near_miss_spelling: warn when two concept keys differ by exactly 1 substitution", () => {
  // "cat" vs "bat" differ by 1 substitution
  const doc = make_doc({
    triples: [triple("cat", "is a", "animal"), triple("bat", "is a", "animal")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "near_miss_spelling");
  assert.equal(item.level, "warn");
});

test("near_miss_spelling: warn when two keys differ by 1 insertion", () => {
  // "color" vs "colour" — differ by one insertion
  const doc = make_doc({
    triples: [triple("color", "describes", "light"), triple("colour", "describes", "light")],
  });
  const items = validate_document(doc);
  const item = find_rule(items, "near_miss_spelling");
  assert.equal(item.level, "warn");
});

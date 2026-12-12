// Unit tests for the versioned document codec (src/document_codec.ts).
// Run: node --import tsx --test tests/test_document_codec.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { ARROWHEAD_CHOICES } from "../src/arrowheads.ts";
import { PALETTES } from "../src/palettes.ts";
import { empty_document, parse_document, serialize_document } from "../src/document_codec.ts";

//============================================
// empty_document
//============================================

test("empty_document is a valid, content-free document", () => {
  const doc = empty_document();
  assert.equal(doc.format, "concept-map-maker");
  assert.equal(doc.version, 1);
  assert.equal(doc.triples.length, 0);
  assert.deepEqual(Object.keys(doc.overrides), []);
  assert.equal(Object.getPrototypeOf(doc.overrides), null);
});

test("arrowhead choices round-trip and unrecognized shapes are rejected", () => {
  const doc = empty_document();
  for (const arrowhead of ARROWHEAD_CHOICES) {
    doc.theme.arrowhead = arrowhead;
    assert.equal(parse_document(serialize_document(doc)).theme.arrowhead, arrowhead);
  }
  doc.theme.arrowhead = "constructor";
  assert.throws(() => parse_document(JSON.stringify(doc)), /theme.arrowhead/);
});

test("all palette IDs survive saving and reopening a project", () => {
  for (const palette of Object.keys(PALETTES)) {
    const doc = empty_document();
    doc.theme.palette = palette;
    assert.equal(parse_document(serialize_document(doc)).theme.palette, palette);
  }
});

test("inherited property names are not palette IDs", () => {
  for (const palette of ["constructor", "__proto__"]) {
    const doc = empty_document();
    doc.theme.palette = palette;
    assert.throws(() => parse_document(JSON.stringify(doc)), /theme.palette/);
  }
});

//============================================
// loud rejection of garbage
//============================================

test("non-JSON text is rejected with a clear error", () => {
  assert.throws(() => parse_document("this is not json {"), /not valid JSON/);
});

test("a foreign format tag is rejected", () => {
  const foreign = JSON.stringify({ format: "some-other-app", version: 1 });
  assert.throws(() => parse_document(foreign), /not a Concept Map Maker file/);
});

test("a malformed triple is rejected loudly", () => {
  const bad = JSON.stringify({
    format: "concept-map-maker",
    version: 1,
    title: "t",
    triples: [{ id: "t1", from: "A", verb: "v" }],
    overrides: {},
    theme: { shape: "rounded", palette: "earth" },
  });
  assert.throws(() => parse_document(bad), /triples\[0\]\.to must be a string/);
});

test("empty and whitespace-only triple IDs are rejected", () => {
  const doc = empty_document();
  for (const id of ["", " \t\n"]) {
    doc.triples = [{ id, from: "A", verb: "v", to: "B" }];
    assert.throws(() => parse_document(JSON.stringify(doc)), /triples\[0\]\.id must not be blank/);
  }
});

test("duplicate triple IDs are rejected", () => {
  const doc = empty_document();
  doc.triples = [
    { id: "t1", from: "A", verb: "v", to: "B" },
    { id: "t1", from: "C", verb: "v", to: "D" },
  ];
  assert.throws(() => parse_document(JSON.stringify(doc)), /triples\[1\]\.id duplicates/);
});

test("triple IDs keep their exact string identity even when propositions repeat", () => {
  const doc = empty_document();
  doc.triples = [
    { id: "t1", from: "A", verb: "v", to: "B" },
    { id: " t1 ", from: "A", verb: "v", to: "B" },
  ];
  assert.deepEqual(parse_document(serialize_document(doc)).triples, doc.triples);
});

test("an unknown theme shape is rejected", () => {
  const bad = JSON.stringify({
    format: "concept-map-maker",
    version: 1,
    title: "t",
    triples: [],
    overrides: {},
    theme: { shape: "hexagon", palette: "earth" },
  });
  assert.throws(() => parse_document(bad), /not a known shape/);
});

//============================================
// version gate
//============================================

test("an unknown version is rejected with a version message", () => {
  const future = JSON.stringify({
    format: "concept-map-maker",
    version: 2,
    title: "t",
    triples: [],
    overrides: {},
    theme: { shape: "rounded", palette: "earth" },
  });
  assert.throws(() => parse_document(future), /Unsupported document version 2/);
});

//============================================
// override pruning
//============================================

test("position keys matching object properties round-trip as ordinary JSON entries", () => {
  const triples = [{ id: "t1", from: " Constructor ", verb: "v", to: "__PROTO__" }];
  const live_overrides = {
    constructor: { x: 1, y: 2 },
    ["__proto__"]: { x: 3, y: 4 },
  };
  const input = {
    ...empty_document(),
    triples,
    overrides: { ...live_overrides, ghost: { x: 5, y: 6 } },
  };
  const doc = parse_document(JSON.stringify(input));
  assert.equal(Object.getPrototypeOf(doc.overrides), null);
  assert.equal(Reflect.get(doc.overrides, "toString"), undefined);
  assert.deepEqual({ ...doc.overrides }, live_overrides);

  const serialized = serialize_document(doc);
  assert.deepEqual(JSON.parse(serialized).overrides, live_overrides);
  assert.deepEqual(parse_document(serialized), doc);
});

test("serialize prunes overrides whose concept no longer appears", () => {
  const doc = empty_document();
  doc.triples = [{ id: "t1", from: "Castes", verb: "include", to: "Workers" }];
  doc.overrides = { castes: { x: 10, y: 20 }, ghost: { x: 99, y: 99 } };
  const restored = JSON.parse(serialize_document(doc));
  assert.ok("castes" in restored.overrides);
  assert.ok(!("ghost" in restored.overrides));
});

// Unit tests for the versioned document codec (src/document_codec.ts).
// Run: node --import tsx --test tests/test_document_codec.mjs

import test from "node:test";
import assert from "node:assert/strict";

import { PALETTES } from "../src/palettes.ts";
import {
  empty_document,
  parse_document,
  serialize_document,
  prune_overrides,
} from "../src/document_codec.ts";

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

test("empty_document round-trips through serialize/parse", () => {
  const doc = empty_document();
  const restored = parse_document(serialize_document(doc));
  assert.deepEqual(restored, doc);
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

test("a JSON array is rejected (not an object)", () => {
  assert.throws(() => parse_document("[]"), /must be an object/);
});

test("a foreign format tag is rejected", () => {
  const foreign = JSON.stringify({ format: "some-other-app", version: 1 });
  assert.throws(() => parse_document(foreign), /not a Concept Map Maker file/);
});

test("a missing format tag is rejected", () => {
  const noformat = JSON.stringify({ version: 1, title: "x" });
  assert.throws(() => parse_document(noformat), /format must be a string/);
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

test("prune_overrides drops keys absent from the triples", () => {
  const triples = [{ id: "t1", from: "Castes", verb: "include", to: "Workers" }];
  const overrides = {
    castes: { x: 1, y: 2 },
    workers: { x: 3, y: 4 },
    drones: { x: 5, y: 6 },
  };
  const pruned = prune_overrides(overrides, triples);
  // live keys kept, orphaned "drones" dropped
  assert.deepEqual({ ...pruned }, { castes: { x: 1, y: 2 }, workers: { x: 3, y: 4 } });
});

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
  const restored = parse_document(serialize_document(doc));
  assert.ok("castes" in restored.overrides);
  assert.ok(!("ghost" in restored.overrides));
});

test("parse prunes stale overrides from a hand-edited file", () => {
  const handEdited = JSON.stringify({
    format: "concept-map-maker",
    version: 1,
    title: "t",
    triples: [{ id: "t1", from: "A", verb: "v", to: "B" }],
    overrides: { a: { x: 1, y: 1 }, stale: { x: 2, y: 2 } },
    theme: { shape: "oval", palette: "fire" },
  });
  const doc = parse_document(handEdited);
  assert.ok("a" in doc.overrides);
  assert.ok(!("stale" in doc.overrides));
});

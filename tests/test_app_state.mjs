// Behavior tests for the reactive state module (src/app_state.ts).
// Run: node --import tsx --test tests/test_app_state.mjs

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import { compute_layout } from "../src/layout_graph.ts";

// Solid's server export does not run effect callbacks. Load the client build
// for this test file so assertions exercise the same state lifecycle as the app.
const solid_client_hook = registerHooks({
  resolve(specifier, context, next_resolve) {
    if (specifier !== "solid-js" && specifier !== "@solidjs/signals") {
      return next_resolve(specifier, context);
    }
    return next_resolve(specifier, {
      ...context,
      conditions: [...context.conditions, "browser", "development"],
    });
  },
});
const { createRoot, flush } = await import("solid-js");
const {
  create_app_state,
  resolve_node_position,
  compute_highlighted_triples,
  compute_highlighted_concepts,
  compute_cell_classification,
  load_boot_document,
  attempt_storage_write,
} = await import("../src/app_state.ts");
solid_client_hook.deregister();

//============================================
// test helpers
//============================================

// A minimal in-memory localStorage stand-in. set_throw_on_set forces setItem to
// throw so the over-quota / blocked-storage path can be exercised.
function make_fake_storage(initial) {
  const store = new Map();
  const writes = [];
  if (initial !== undefined) {
    for (const [k, v] of Object.entries(initial)) {
      store.set(k, v);
    }
  }
  let throw_on_set = false;
  let throw_on_get = false;
  return {
    writes,
    getItem(key) {
      if (throw_on_get) {
        throw new Error("storage blocked");
      }
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      writes.push(value);
      if (throw_on_set) {
        throw new Error("quota exceeded");
      }
      store.set(key, value);
    },
    set_throw_on_set(flag) {
      throw_on_set = flag;
    },
    set_throw_on_get(flag) {
      throw_on_get = flag;
    },
  };
}

const SLOT_KEY = "concept-map-maker:document";

function valid_stored_json() {
  const doc = {
    format: "concept-map-maker",
    version: 1,
    title: "Stored map",
    triples: [{ id: "t1", from: "Bee", verb: "makes", to: "Honey" }],
    overrides: {},
    theme: { shape: "rounded", palette: "earth" },
  };
  return JSON.stringify(doc);
}

const honeybee_triples = [
  { id: "t1", from: "Bee", verb: "makes", to: "Honey" },
  { id: "t2", from: "Flower", verb: "feeds", to: "Bee" },
];

//============================================
// layout contract: depends ONLY on triples
//============================================

test("hover and drag leave layout and triple derivations unchanged", (context) => {
  let layouts = 0;
  const state = create_app_state(null, (triples) => {
    layouts += 1;
    return compute_layout(triples);
  });
  context.after(state.dispose);

  const row_id = state.add_triple({ from: "__proto__", verb: "makes", to: "Honey" });
  flush();
  const before = state.node_boxes().get("__proto__");
  assert.ok(before);
  const concepts = state.concepts();
  const depths = state.depths();
  const validation = state.validation();
  const layouts_before_drag = layouts;

  state.set_hover({ source: "row", tripleId: row_id, conceptKey: null });
  state.set_override("__proto__", { x: 1000, y: 2000 });
  flush();

  assert.deepEqual([...state.highlighted_triples()], [row_id]);
  assert.deepEqual(state.node_boxes().get("__proto__"), { ...before, x: 1000, y: 2000 });
  assert.deepEqual(state.doc.overrides.__proto__, { x: 1000, y: 2000 });
  assert.equal(layouts, layouts_before_drag);
  assert.equal(state.concepts(), concepts);
  assert.equal(state.depths(), depths);
  assert.equal(state.validation(), validation);

  state.update_triple(row_id, { to: "Wax" });
  flush();
  assert.equal(layouts, layouts_before_drag + 1);
  assert.ok(state.node_boxes().has("wax"));
});

//============================================
// render-position resolution
//============================================

test("resolve_node_position returns the override when present", () => {
  const layout = compute_layout(honeybee_triples);
  const pos = resolve_node_position("bee", { bee: { x: 12, y: 34 } }, layout);
  assert.deepEqual(pos, { x: 12, y: 34 });
});

test("resolve_node_position falls back to the laid-out center", () => {
  const layout = compute_layout(honeybee_triples);
  const pos = resolve_node_position("bee", {}, layout);
  assert.ok(pos !== null);
  const laid = layout.nodes.get("bee");
  assert.deepEqual(pos, { x: laid.x, y: laid.y });
});

test("resolve_node_position returns null for an unknown concept", () => {
  const layout = compute_layout(honeybee_triples);
  assert.equal(resolve_node_position("nonexistent", {}, layout), null);
});

//============================================
// highlight: triples
//============================================

test("row hover highlights exactly that triple", () => {
  const hover = { source: "row", tripleId: "t1", conceptKey: null };
  const result = compute_highlighted_triples(hover, honeybee_triples);
  assert.deepEqual([...result], ["t1"]);
});

test("edge hover highlights exactly that triple", () => {
  const hover = { source: "edge", tripleId: "t2", conceptKey: null };
  const result = compute_highlighted_triples(hover, honeybee_triples);
  assert.deepEqual([...result], ["t2"]);
});

test("node hover highlights every triple touching the concept", () => {
  const hover = { source: "node", tripleId: null, conceptKey: "bee" };
  const result = compute_highlighted_triples(hover, honeybee_triples);
  // bee is the "from" of t1 and the "to" of t2
  assert.deepEqual([...result].sort(), ["t1", "t2"]);
});

test("no hover highlights no triples", () => {
  const hover = { source: null, tripleId: null, conceptKey: null };
  assert.equal(compute_highlighted_triples(hover, honeybee_triples).size, 0);
});

//============================================
// highlight: role-tagged concepts
//============================================

function index_triples(triples) {
  const m = new Map();
  for (const t of triples) {
    m.set(t.id, t);
  }
  return m;
}

test("row hover tags from-concept 'from' and to-concept 'to'", () => {
  const hover = { source: "row", tripleId: "t1", conceptKey: null };
  const result = compute_highlighted_concepts(hover, index_triples(honeybee_triples));
  assert.equal(result.get("bee"), "from");
  assert.equal(result.get("honey"), "to");
});

test("node hover tags the hovered concept 'both'", () => {
  const hover = { source: "node", tripleId: null, conceptKey: "bee" };
  const result = compute_highlighted_concepts(hover, index_triples(honeybee_triples));
  assert.equal(result.get("bee"), "both");
});

test("a self-loop row hover tags its single concept 'both'", () => {
  const loop = [{ id: "s1", from: "Cell", verb: "divides into", to: "cell" }];
  const hover = { source: "row", tripleId: "s1", conceptKey: null };
  const result = compute_highlighted_concepts(hover, index_triples(loop));
  assert.equal(result.get("cell"), "both");
});

test("no hover tags no concepts", () => {
  const hover = { source: null, tripleId: null, conceptKey: null };
  assert.equal(compute_highlighted_concepts(hover, new Map()).size, 0);
});

//============================================
// autosave: boot load
//============================================

test("boot loads a valid stored document and keeps the read path enabled", () => {
  const storage = make_fake_storage({ [SLOT_KEY]: valid_stored_json() });
  const boot = load_boot_document(storage);
  assert.equal(boot.doc.title, "Stored map");
  assert.ok(boot.doc.triples.length > 0);
  assert.equal(boot.doc.triples[0].from, "Bee");
  assert.equal(boot.read_ok, true);
});

test("boot rejects invalid stored JSON and falls back to empty without throwing", () => {
  const storage = make_fake_storage({ [SLOT_KEY]: "{ not valid json" });
  const boot = load_boot_document(storage);
  // empty fallback, not the corrupt content
  assert.equal(boot.doc.triples.length, 0);
  // the read path itself still works, so autosave stays enabled
  assert.equal(boot.read_ok, true);
});

test("boot rejects a foreign-format document and falls back to empty", () => {
  const foreign = JSON.stringify({ format: "some-other-app", version: 1 });
  const storage = make_fake_storage({ [SLOT_KEY]: foreign });
  const boot = load_boot_document(storage);
  assert.equal(boot.doc.triples.length, 0);
  assert.equal(boot.doc.title, "Untitled concept map");
});

test("boot with an empty slot returns an empty document and an enabled read path", () => {
  const storage = make_fake_storage();
  const boot = load_boot_document(storage);
  assert.equal(boot.doc.triples.length, 0);
  assert.equal(boot.read_ok, true);
});

//============================================
// autosave: storage unavailable / throwing
//============================================

test("a null storage boots empty with the read path disabled", () => {
  const boot = load_boot_document(null);
  assert.equal(boot.doc.triples.length, 0);
  assert.equal(boot.read_ok, false);
});

test("a storage whose getItem throws boots empty with the read path disabled", () => {
  const storage = make_fake_storage();
  storage.set_throw_on_get(true);
  const boot = load_boot_document(storage);
  assert.equal(boot.doc.triples.length, 0);
  assert.equal(boot.read_ok, false);
});

//============================================
// autosave: write resilience
//============================================

test("attempt_storage_write persists the payload and reports success", () => {
  const storage = make_fake_storage();
  const ok = attempt_storage_write(storage, valid_stored_json());
  assert.equal(ok, true);
  assert.equal(storage.getItem(SLOT_KEY), valid_stored_json());
});

test("attempt_storage_write reports failure when setItem throws", () => {
  const storage = make_fake_storage();
  storage.set_throw_on_set(true);
  // a throwing write returns false (which flips autosave_enabled off) and never
  // propagates the exception
  const ok = attempt_storage_write(storage, valid_stored_json());
  assert.equal(ok, false);
});

test("attempt_storage_write reports failure for a null storage", () => {
  assert.equal(attempt_storage_write(null, valid_stored_json()), false);
});

//============================================
// reactive wiring smoke
//============================================

test("chaining commits the destination and inserts after its source without replacing rows", (context) => {
  const state = create_app_state(null);
  context.after(state.dispose);
  const next = JSON.parse(valid_stored_json());
  next.triples = [{ ...honeybee_triples[0], id: "t_1" }, honeybee_triples[1]];
  state.replace_document(next);
  flush();
  const first = state.doc.triples[0];
  const second = state.doc.triples[1];

  const inserted = state.chain_triple(first.id, "  Pollen  ");
  const pasted_ids = state.bulk_insert_triples([{ id: first.id, from: "Honey" }, { from: "Wax" }]);
  assert.ok(inserted);
  assert.equal(state.chain_triple(first.id, "  "), null);
  assert.equal(state.chain_triple("missing", "Honey"), null);
  flush();

  assert.equal(state.doc.triples[0], first);
  assert.equal(first.to, "  Pollen  ");
  assert.equal(state.doc.triples[1].id, inserted);
  assert.equal(state.doc.triples[1].from, first.to);
  assert.equal(state.doc.triples[2], second);
  assert.deepEqual(
    state.doc.triples.map((triple) => triple.id),
    [first.id, inserted, second.id, ...pasted_ids],
  );
  assert.equal(new Set(state.doc.triples.map((triple) => triple.id)).size, 5);

  state.remove_triple(first.id);
  flush();
  assert.equal(state.doc.triples[1], second);
});

test("document replacement resets transient state even when a row ID is reused", (context) => {
  const state = create_app_state(null);
  context.after(state.dispose);
  const original_id = state.add_triple({ from: "Bee", verb: "makes", to: "Honey" });
  state.set_hover({ source: "row", tripleId: original_id, conceptKey: null });
  state.set_cell_focus("Bee");
  state.set_cell_hover("Honey");
  flush();
  const previous_row = state.doc.triples[0];
  const previous_generation = state.document_generation();
  assert.equal(state.active_concept(), "bee");
  assert.equal(state.autosave_enabled(), false);

  const next = JSON.parse(valid_stored_json());
  next.triples[0].id = original_id;
  next.triples[0].from = "Wasps";
  state.replace_document(next);
  next.triples[0].from = "Ants";
  flush();

  assert.notEqual(state.doc.triples[0], previous_row);
  assert.equal(state.doc.triples[0].id, original_id);
  assert.equal(state.doc.triples[0].from, "Wasps");
  assert.equal(state.document_generation(), previous_generation + 1);
  assert.equal(state.hover().source, null);
  assert.equal(state.active_concept(), null);
});

test("autosave debounces edits and cancels the pending write on parent disposal", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const storage = make_fake_storage({ [SLOT_KEY]: valid_stored_json() });
  const app = createRoot((dispose) => ({ state: create_app_state(storage), dispose }));
  context.after(app.dispose);
  const { state } = app;
  flush();
  assert.equal(state.doc.title, "Stored map");
  assert.equal(state.autosave_enabled(), true);
  state.set_hover({ source: "node", tripleId: null, conceptKey: "bee" });
  flush();
  context.mock.timers.tick(500);
  assert.deepEqual(storage.writes, []);

  state.set_title("Edited map");
  state.set_override("bee", { x: 42, y: -10 });
  flush();
  context.mock.timers.tick(300);
  state.update_triple("t1", { verb: "produces" });
  flush();
  context.mock.timers.tick(499);
  assert.deepEqual(storage.writes, []);
  context.mock.timers.tick(1);
  assert.equal(storage.writes.length, 1);
  const saved = JSON.parse(storage.writes[0]);
  assert.equal(saved.title, "Edited map");
  assert.equal(saved.triples[0].verb, "produces");
  assert.deepEqual(saved.overrides.bee, { x: 42, y: -10 });

  state.set_title("Disposed before the debounce ends");
  flush();
  app.dispose();
  context.mock.timers.tick(500);
  assert.equal(storage.writes.length, 1);
});

test("a storage write failure disables subsequent autosaves", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const storage = make_fake_storage();
  storage.set_throw_on_set(true);
  const state = create_app_state(storage);
  context.after(state.dispose);
  flush();
  state.set_title("First edit");
  flush();
  context.mock.timers.tick(500);
  flush();
  assert.equal(storage.writes.length, 1);
  assert.equal(state.autosave_enabled(), false);

  storage.set_throw_on_set(false);
  state.set_title("Second edit");
  flush();
  context.mock.timers.tick(500);
  assert.equal(storage.writes.length, 1);
});

//============================================
// compute_cell_classification
//============================================

test("compute_cell_classification: honeybees->castes, castes->workers gives correct roles for active castes", () => {
  // Worked example: active concept is "castes".
  // Row 1: honeybees -> have -> castes  (honeybees points INTO castes -> cell-from)
  // Row 2: castes -> include -> workers (castes points OUT to workers -> cell-to)
  // "castes" itself -> cell-same
  const triples = [
    { id: "t1", from: "Honeybees", verb: "have", to: "Castes" },
    { id: "t2", from: "Castes", verb: "include", to: "Workers" },
  ];
  const map = compute_cell_classification("castes", triples);
  assert.equal(map.get("castes"), "same");
  assert.equal(map.get("honeybees"), "from");
  assert.equal(map.get("workers"), "to");
});

test("compute_cell_classification: self-loop concept gets same (same > from > to precedence)", () => {
  // A self-loop triple: "castes" -> "includes" -> "castes".
  // The active concept also appears as both from and to partner of the same triple.
  // Precedence rule: same always wins; written last it overrides any from/to assignment.
  const triples = [{ id: "t1", from: "Castes", verb: "includes", to: "Castes" }];
  const map = compute_cell_classification("castes", triples);
  // castes is the active concept, so it must be "same" regardless of from/to roles
  assert.equal(map.get("castes"), "same");
});

test("compute_cell_classification: null active concept yields empty map", () => {
  const triples = [{ id: "t1", from: "Bee", verb: "makes", to: "Honey" }];
  const map_null = compute_cell_classification(null, triples);
  assert.equal(map_null.size, 0);
  // blank string active concept also yields empty map
  const map_blank = compute_cell_classification("", triples);
  assert.equal(map_blank.size, 0);
});

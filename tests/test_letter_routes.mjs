// Tests for the Letter-print obstacle route fallback.

import test from "node:test";
import assert from "node:assert/strict";

import { compute_letter_routes, LETTER_ROUTE_CLEARANCE_PX } from "../src/letter_routes.ts";
import { segment_or_polyline_clears } from "../src/edge_routing.ts";

function boxes_of(entries) {
  return new Map(entries);
}

function edge_from(a, c) {
  return {
    id: "a-to-c",
    from_key: "a",
    to_key: "c",
    from_box: a,
    to_box: c,
    is_self_loop: false,
  };
}

test("Letter route replaces a blocked cubic with a clear polyline", () => {
  const a = { x: 0, y: 0, w: 80, h: 40 };
  const b = { x: 0, y: 120, w: 100, h: 50 };
  const c = { x: 0, y: 240, w: 80, h: 40 };
  const blocked = edge_from(a, c);
  const routes = compute_letter_routes(
    [blocked],
    boxes_of([
      ["a", a],
      ["b", b],
      ["c", c],
    ]),
    "rect",
    new Map([[blocked.id, 0]]),
  );
  const route = routes.get(blocked.id);
  assert.notEqual(route, undefined);
  assert.ok(route.length >= 3, "fallback uses a corner waypoint");
  assert.ok(
    segment_or_polyline_clears(route, b, LETTER_ROUTE_CLEARANCE_PX),
    "print fallback keeps the relationship outside its intervening bubble",
  );
});

test("Letter route preserves an already clear cubic", () => {
  const a = { x: 0, y: 0, w: 80, h: 40 };
  const c = { x: 0, y: 240, w: 80, h: 40 };
  const d = { x: 400, y: 120, w: 80, h: 40 };
  const clear = edge_from(a, c);
  const routes = compute_letter_routes(
    [clear],
    boxes_of([
      ["a", a],
      ["c", c],
      ["d", d],
    ]),
    "rounded",
    new Map([[clear.id, 0]]),
  );
  assert.equal(routes.has(clear.id), false);
});

test("Letter routing separates repeated detours when there are two clear corridors", () => {
  const a = { x: 0, y: 0, w: 80, h: 40 };
  const b = { x: 0, y: 120, w: 100, h: 50 };
  const c = { x: 0, y: 240, w: 80, h: 40 };
  const first = edge_from(a, c);
  const second = { ...first, id: "another-a-to-c" };
  const routes = compute_letter_routes(
    [first, second],
    new Map([
      ["a", a],
      ["b", b],
      ["c", c],
    ]),
    "rect",
    new Map([
      [first.id, 0],
      [second.id, 0],
    ]),
  );
  const first_route = routes.get(first.id);
  const second_route = routes.get(second.id);
  assert.ok(first_route && second_route);
  assert.ok(first_route[1].x * second_route[1].x < 0);
  assert.ok(segment_or_polyline_clears(first_route, b, LETTER_ROUTE_CLEARANCE_PX));
  assert.ok(segment_or_polyline_clears(second_route, b, LETTER_ROUTE_CLEARANCE_PX));
});

test("Letter route excludes self-loops from the polyline fallback", () => {
  const a = { x: 0, y: 0, w: 80, h: 40 };
  const loop = { ...edge_from(a, a), from_key: "a", to_key: "a", is_self_loop: true };
  const routes = compute_letter_routes(
    [loop],
    boxes_of([["a", a]]),
    "oval",
    new Map([[loop.id, 0]]),
  );
  assert.equal(routes.size, 0);
});

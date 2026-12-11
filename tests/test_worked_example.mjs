// The batch checks are deliberately stricter than the editor rubric.
import test from "node:test";
import assert from "node:assert/strict";
import { worked_example_profile } from "../src/worked_example.ts";
import { parse_triples_csv, serialize_triples_csv } from "../src/csv_codec.ts";

function profile(...rows) {
  return worked_example_profile(
    rows.map(([from, to], index) => ({ from, to, verb: "leads to", id: String(index) })),
  );
}

test("worked CSVs require the exported columns and complete propositions", () => {
  const header = serialize_triples_csv([]);
  assert.throws(() => parse_triples_csv("source,verb,target\nA,to,B", true), /header/);
  for (const row of ["A,,B", "A,to,B,extra"]) {
    assert.throws(() => parse_triples_csv(header + row, true), /Row 2/);
  }
  assert.equal(parse_triples_csv(header + '"A, B",to,C', true).rows[0].from, "A, B");
});

test("worked examples reject self loops and second arrows regardless of direction or verb", () => {
  assert.throws(() => profile(["A", "a"]), /points back/);
  const first = { id: "1", from: "Red cells", verb: "have", to: "volume" };
  for (const [from, to, kind] of [
    ["red   cells", "VOLUME", "repeated"],
    ["Volume", "red cells", "reciprocal"],
  ]) {
    assert.throws(
      () => worked_example_profile([first, { id: "2", from, verb: "describe", to }]),
      new RegExp("1 and 2: " + kind),
    );
  }
});

test("worked examples count shortest paths and list each triangle once", () => {
  const report = profile(
    ["Start", "A"],
    ["A", "B"],
    ["B", "C"],
    ["C", "A"],
    ["Start", "C"],
    ["C", "End"],
  );
  assert.deepEqual(report.widths, [1, 2, 2]);
  assert.deepEqual(report.triangles, ["A -> B -> C -> A"]);
  assert.equal(report.single_levels, 0);
  const fork = profile(["A", "B"], ["B", "C"], ["B", "D"], ["D", "E"], ["E", "F"]);
  assert.equal(fork.single_levels, 2);
});

test("a second root or an unreachable cycle cannot disappear into a fallback depth", () => {
  assert.throws(() => profile(["A", "B"], ["C", "B"]), /one main concept/);
  assert.throws(() => profile(["Root", "Leaf"], ["A", "B"], ["B", "C"], ["C", "A"]), /unreachable/);
});

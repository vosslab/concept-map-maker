// Bubble palette contrast and depth colors
// Run with: node --import tsx --test tests/test_themes.mjs

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { label_color_for_fill, relative_luminance, contrast_ratio } from "../src/label_contrast.js";
import { arrow_ink } from "../src/arrowheads.js";
import { PALETTES, depth_fill } from "../src/palettes.js";

//============================================
// PALETTES
//============================================
describe("PALETTES", () => {
  for (const [name, ramp] of Object.entries(PALETTES)) {
    it(name + " darkens with depth and keeps labels readable", () => {
      assert.equal(ramp.length, 6);
      for (const [dark, background] of [
        [true, "#252525"],
        [false, "#ffffff"],
      ]) {
        const ink = arrow_ink(name, dark);
        assert.ok(
          contrast_ratio(relative_luminance(ink), relative_luminance(background)) >= 3,
          ink + " arrowhead on " + background,
        );
      }
      let previous = Infinity;
      for (const fill of ramp) {
        assert.match(fill, /^#[0-9a-fA-F]{6}$/);
        const luminance = relative_luminance(fill);
        assert.ok(luminance < previous, fill + " must darken");
        const ink = label_color_for_fill(fill);
        assert.ok(contrast_ratio(luminance, relative_luminance(ink)) >= 5.5, ink + " on " + fill);
        previous = luminance;
      }
    });
  }
});

//============================================
// depth_fill
//============================================
describe("depth_fill", () => {
  it("depth > last index clamps to last entry, not cycling", () => {
    // depth beyond the last index should always return the same darkest color
    const last_earth = PALETTES.earth[PALETTES.earth.length - 1];
    assert.equal(depth_fill("earth", PALETTES.earth.length), last_earth);
    assert.equal(depth_fill("earth", 100), last_earth);
  });

  it("depth 0 and depth 1 return different colors (ordered ramp)", () => {
    assert.notEqual(depth_fill("earth", 0), depth_fill("earth", 1));
    assert.notEqual(depth_fill("fire", 0), depth_fill("fire", 1));
  });
});

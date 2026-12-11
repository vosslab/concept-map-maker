import { test, expect } from "@playwright/test";
import { enter_triple } from "./helpers";

const TRIPLES = [
  { from: "Sun", verb: "gives", to: "Energy" },
  { from: "Energy", verb: "powers", to: "Plants" },
  { from: "Plants", verb: "feed", to: "Animals" },
];

test("three linked rows draw four concepts and three arrows", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  for (const [index, row] of TRIPLES.entries()) {
    await enter_triple(page, index + 1, row.from, row.verb, row.to);
  }
  await expect(page.locator("g.concept-node")).toHaveCount(4);
  await expect(page.locator("g[data-edge-id]")).toHaveCount(3);
});

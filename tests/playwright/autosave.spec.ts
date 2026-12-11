// autosave.spec.ts - localStorage autosave and reload persistence.
//
// Verifies that triples entered by the user are autosaved to localStorage and
// survive a full page reload. The autosave is a 500ms-debounced write to the
// "concept-map-maker:document" localStorage key. After reload, create_app_state
// reads from that slot and restores the document.
//
// Steps:
//   1. Enter two triples and choose a palette.
//   2. Wait for the autosave debounce (>500ms) to flush.
//   3. Edit the title and reload immediately.
//   4. Assert the new title and the map were restored.

import { test, expect } from "@playwright/test";
import { PALETTES } from "../../src/palettes";
import { enter_triple } from "./helpers";

// Match the AUTOSAVE_KEY from app_state.ts so the test can assert on the slot.
const AUTOSAVE_KEY = "concept-map-maker:document";

test("autosave restores the map and a committed edit made just before reload", async ({ page }) => {
  await page.goto("/");

  // Enter two triples.
  await page.getByRole("button", { name: "+ Add row" }).click();

  await enter_triple(page, 1, "Bees", "pollinate", "Flowers");
  await enter_triple(page, 2, "Flowers", "produce", "Honey");

  const palette = page.getByLabel("Color palette", { exact: true });
  await palette.selectOption("aurora");

  // Wait for the SVG to render (confirms the state is live).
  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });

  // Wait for the autosave debounce to flush by polling the localStorage key.
  await page.waitForFunction(
    (key: string) => window.localStorage.getItem(key) !== null,
    AUTOSAVE_KEY,
    { timeout: 3000 },
  );

  // Verify the autosave slot was written.
  const saved = await page.evaluate((key: string) => {
    return window.localStorage.getItem(key);
  }, AUTOSAVE_KEY);
  expect(saved).not.toBeNull();

  // Confirm the saved JSON contains our concepts.
  const doc = JSON.parse(saved as string) as { triples: Array<{ from: string; to: string }> };
  const froms = doc.triples.map((t) => t.from.toLowerCase());
  expect(froms.some((f) => f.includes("bee"))).toBe(true);

  const title = page.getByRole("textbox", { name: "Document title" });
  await title.fill("Pollinators and plants");
  await page.reload();
  await expect(title).toHaveValue("Pollinators and plants");
  await expect(palette).toHaveValue("aurora");
  const origin = nodes.filter({ hasText: /bees/i }).locator("rect").first();
  await expect(origin).toHaveAttribute("fill", PALETTES.aurora[0]);
  await expect(page.locator(".palette-preview span").first()).toHaveCSS(
    "background-color",
    await origin.evaluate((bubble) => getComputedStyle(bubble).fill),
  );

  // After reload, the app should restore the autosaved triples.
  // The SVG nodes should reappear without any user action.
  const nodes_after = page.locator("g.concept-node");
  await expect(nodes_after.first()).toBeVisible({ timeout: 5000 });

  // The concept count should be >= 3 (Bees, Flowers, Honey).
  const count_after = await nodes_after.count();
  expect(count_after).toBeGreaterThanOrEqual(3);
});

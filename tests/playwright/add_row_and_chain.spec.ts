// Selector contracts: src/triples_table.tsx (+ Add row) and
// src/triple_row.tsx (accessible row labels and chain buttons).

import { test, expect } from "@playwright/test";
import { enter_triple } from "./helpers";

test("Add row commits the destination draft and focuses the new row", async ({ page }) => {
  await page.goto("/");
  const add = page.getByRole("button", { name: "+ Add row" });
  await add.click();
  await expect(page.getByLabel("Row 1 from concept")).toBeFocused();

  const to = page.getByLabel("Row 1 to concept");
  await to.fill("Nucleus");
  await expect(to).toHaveAttribute("title", "");

  await add.click();
  await expect(page.getByLabel("Row 2 from concept")).toBeFocused();
  await expect(to).toHaveValue("Nucleus");
  await expect(to).toHaveAttribute("title", "Nucleus");
  await expect(page.locator(".triple-row")).toHaveCount(2);
});

test("Chain saves the canonical destination, inserts directly below, and focuses its verb", async ({
  page,
}) => {
  await page.goto("/");
  const add = page.getByRole("button", { name: "+ Add row" });
  await add.click();
  await enter_triple(page, 1, "Mitochondria", "produce", "ATP");

  await add.click();
  await page.getByLabel("Row 3 from concept").fill("Chloroplast");
  await page.getByLabel("Row 3 from concept").press("Tab");

  const chain = page.getByRole("button", { name: "Chain new row from row 2", exact: true });
  const to = page.getByLabel("Row 2 to concept");
  await expect(chain).toBeDisabled();

  await to.fill("mitochondria");
  await expect(chain).toBeEnabled();
  await expect(to).toHaveAttribute("title", "");

  await chain.click();
  await expect(to).toHaveAttribute("title", "Mitochondria");
  await expect(page.getByLabel("Row 3 from concept")).toHaveValue("Mitochondria");
  await expect(page.getByLabel("Row 3 verb phrase")).toBeFocused();
  await expect(page.getByLabel("Row 4 from concept")).toHaveValue("Chloroplast");
  await expect(page.locator(".triple-row")).toHaveCount(4);

  await to.fill("");
  await expect(chain).toBeDisabled();
});

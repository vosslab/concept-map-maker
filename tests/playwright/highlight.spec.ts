import { test, expect } from "@playwright/test";
import { enter_triple } from "./helpers";

test("hovering a row highlights its arrow and a shared concept highlights both rows", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Sun", "gives", "Energy");
  await enter_triple(page, 2, "Sun", "warms", "Earth");

  const arrow = page.locator("g[data-edge-id] path").first();
  await page.mouse.move(0, 0);
  const normal = await arrow.evaluate((el) => getComputedStyle(el).stroke);
  await page.locator(".triple-row").first().hover();
  await expect(arrow).not.toHaveCSS("stroke", normal);

  const highlighted = page.locator(".triple-row.highlighted");
  // Clear the row hover before testing the reverse direction.
  await page.mouse.move(0, 0);
  await expect(arrow).toHaveCSS("stroke", normal);
  await page.locator("g.concept-node[data-concept-key='sun']").hover();
  await expect(highlighted).toHaveCount(2);
  await page.mouse.move(0, 0);
  await expect(highlighted).toHaveCount(0);
});

// The toolbar's print action (src/toolbar.tsx) invokes window.print.
// The map's SVG arrow (src/concept_edge.tsx and src/map_canvas.tsx) reflects
// the print theme synchronously around the browser's print events.

import { test, expect } from "@playwright/test";

const ARROW_PATH_SELECTOR = "#cmap-arrow path";

test("Print uses the light map colors and restores the screen theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript((arrow_selector) => {
    let call_count = 0;
    window.print = (): void => {
      const { dataset } = document.documentElement;
      dataset.printCallCount = String(++call_count);
      window.dispatchEvent(new Event("beforeprint"));
      dataset.printFill = document.querySelector(arrow_selector)?.getAttribute("fill") ?? "";
      window.dispatchEvent(new Event("afterprint"));
      dataset.restoredFill = document.querySelector(arrow_selector)?.getAttribute("fill") ?? "";
    };
  }, ARROW_PATH_SELECTOR);

  await page.goto("/");
  const html = page.locator("html");
  const arrow_path = page.locator(ARROW_PATH_SELECTOR);
  await expect(arrow_path).toHaveAttribute("fill", /.+/);
  const light_fill = (await arrow_path.getAttribute("fill")) ?? "";

  await page.getByRole("button", { name: /Appearance: light/ }).click();
  await expect(arrow_path).not.toHaveAttribute("fill", light_fill);
  const dark_fill = (await arrow_path.getAttribute("fill")) ?? "";

  await page.getByRole("button", { name: "Print concept map" }).click();
  await expect(html).toHaveAttribute("data-print-call-count", "1");
  await expect(html).toHaveAttribute("data-print-fill", light_fill);
  await expect(html).toHaveAttribute("data-restored-fill", dark_fill);
  await expect(arrow_path).toHaveAttribute("fill", dark_fill);
});

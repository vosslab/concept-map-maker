import { test, expect } from "@playwright/test";

test("the appearance switch changes the toolbar and survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: /Appearance/ });
  const toolbar = page.locator(".toolbar");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-ui-theme", "light");
  const light = await toolbar.evaluate((el) => getComputedStyle(el).backgroundColor);

  await toggle.click();
  await expect(root).toHaveAttribute("data-ui-theme", "dark");
  await expect(toolbar).not.toHaveCSS("background-color", light);
  await page.reload();
  await expect(root).toHaveAttribute("data-ui-theme", "dark");

  await toggle.click();
  await expect(root).toHaveAttribute("data-ui-theme", "light");
  await expect(toolbar).toHaveCSS("background-color", light);
});

test("the first visit adopts the OS preference only once", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-ui-theme", "dark");

  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(root).toHaveAttribute("data-ui-theme", "dark");
});

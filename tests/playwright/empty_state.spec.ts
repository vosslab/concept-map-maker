// Empty-state panel, document replacement, and focus restoration user flows.

import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Autosave slot: clear this before each test for a deterministic empty start.
const AUTOSAVE_KEY = "concept-map-maker:document";

async function open_empty_map(page: Page): Promise<void> {
  await page.addInitScript((key: string) => {
    window.localStorage.removeItem(key);
  }, AUTOSAVE_KEY);
  await page.goto("/");
}

test("empty-state panel is visible on start and canvas has no nodes", async ({ page }) => {
  await open_empty_map(page);

  // The empty-state panel should be present and visible.
  const panel = page.locator(".empty-state-panel");
  await expect(panel).toBeVisible({ timeout: 5000 });

  // No concept nodes should be rendered on the canvas.
  const nodes = page.locator("g.concept-node");
  expect(await nodes.count()).toBe(0);
});

test("clicking an empty-state template button loads the map and hides the panel", async ({
  page,
}) => {
  await open_empty_map(page);

  // Confirm the panel is visible before loading.
  const panel = page.locator(".empty-state-panel");
  await expect(panel).toBeVisible({ timeout: 5000 });

  // Click the first template button (Honeybees -- first entry in TEMPLATES).
  const honeybees = panel.getByRole("button", { name: /^Honeybees/ });
  await honeybees.press("Enter");

  // The panel should be hidden now that the map has triples.
  await expect(panel).not.toBeVisible();

  // At least one concept node should be visible on the canvas.
  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });
  expect(await nodes.count()).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole("combobox", { name: "Row 1 from concept" })).toBeFocused();
});

test("toolbar Clear returns to the empty state after a template is loaded", async ({ page }) => {
  await open_empty_map(page);

  // Load a template from the empty-state panel.
  const panel = page.locator(".empty-state-panel");
  await expect(panel).toBeVisible({ timeout: 5000 });

  const first_template_btn = page.locator(".empty-state-template-btn").first();
  await first_template_btn.click();

  // Confirm the map is non-empty and the panel is gone.
  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });
  await expect(panel).not.toBeVisible();

  const clear = page.getByRole("button", { name: "Clear document" });
  await clear.click();
  const dialog = page.getByRole("dialog", { name: "Clear the current concept map?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Clear map" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(clear).toBeFocused();

  // The empty-state panel should reappear.
  await expect(panel).toBeVisible({ timeout: 5000 });

  // No concept nodes should remain.
  expect(await nodes.count()).toBe(0);
});

test("toolbar Examples cancel preserves the current map unchanged", async ({ page }) => {
  await open_empty_map(page);

  // Start with the Honeybees template loaded from the empty-state panel.
  const panel = page.locator(".empty-state-panel");
  await expect(panel).toBeVisible({ timeout: 5000 });

  const first_template_btn = page.locator(".empty-state-template-btn").first();
  await first_template_btn.click();

  // Record the node count for the first template (Honeybees).
  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });
  const count_before = await nodes.count();
  expect(count_before).toBeGreaterThanOrEqual(1);

  // Record the document title to verify the map is unchanged after cancel.
  const title_before = await page.locator(".toolbar-title-input").inputValue();

  const example = page.getByRole("button", { name: "Load example: Water cycle" });
  await example.click();
  const dialog = page.getByRole("dialog", { name: "Replace the current concept map?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(dialog).not.toBeVisible();
  await expect(example).toBeFocused();

  await expect(page.getByRole("textbox", { name: "Document title" })).toHaveValue(title_before);
  await expect(nodes).toHaveCount(count_before);

  // The panel must still be hidden (the map is non-empty).
  await expect(panel).not.toBeVisible();
});

test("toolbar Examples accept replaces the current map", async ({ page }) => {
  await open_empty_map(page);

  // Load the Honeybees template from the empty-state panel.
  const panel = page.locator(".empty-state-panel");
  await expect(panel).toBeVisible({ timeout: 5000 });

  const first_template_btn = page.locator(".empty-state-template-btn").first();
  await first_template_btn.click();

  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });

  // Confirm the first template title (Honeybees).
  const title_before = await page.locator(".toolbar-title-input").inputValue();
  expect(title_before.toLowerCase()).toContain("honeybee");

  await page.getByRole("button", { name: "Load example: Water cycle" }).click();
  const dialog = page.getByRole("dialog", { name: "Replace the current concept map?" });
  await dialog.getByRole("button", { name: "Load example" }).click();

  // Wait deterministically for the title to become the Water cycle template
  // rather than sleeping a fixed time.
  const title_input = page.locator(".toolbar-title-input");
  await expect(title_input).toHaveValue(/water cycle/i);

  // The canvas should still show nodes (Water cycle has triples).
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });
  expect(await nodes.count()).toBeGreaterThanOrEqual(1);

  // The panel must be hidden (the new map is non-empty).
  await expect(panel).not.toBeVisible();
});

test("valid JSON replaces only after confirmation and invalid JSON remains recoverable", async ({
  page,
}) => {
  await open_empty_map(page);
  const title = page.getByRole("textbox", { name: "Document title" });
  const open = page.getByRole("button", { name: "Open project JSON" });
  const dialog = page.getByRole("dialog", { name: "Replace the current concept map?" });
  const project = {
    format: "concept-map-maker",
    version: 1,
    title: "Imported map",
    triples: [{ id: "a", from: "Ice", verb: "melts into", to: "Water" }],
    overrides: {},
    theme: { shape: "rounded", palette: "earth" },
  };
  const json_file = (buffer: string): { name: string; mimeType: string; buffer: Buffer } => ({
    name: "project.json",
    mimeType: "application/json",
    buffer: Buffer.from(buffer),
  });
  async function select_project(file: ReturnType<typeof json_file>): Promise<void> {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), open.click()]);
    await chooser.setFiles(file);
  }

  await select_project(json_file(JSON.stringify(project)));
  await expect(title).toHaveValue(project.title);
  await expect(dialog).not.toBeVisible();

  await select_project(json_file("{"));
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(dialog).not.toBeVisible();
  await expect(title).toHaveValue(project.title);

  const next_title = "Replacement map";
  const valid_file = json_file(JSON.stringify({ ...project, title: next_title }));
  await select_project(valid_file);
  await expect(alert).not.toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
  await expect(title).toHaveValue(project.title);

  await select_project(valid_file);
  await dialog.getByRole("button", { name: "Open project" }).click();
  await expect(title).toHaveValue(next_title);
  await expect(open).toBeFocused();
});

test("at 320px Start blank, editing, and saving stay reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open_empty_map(page);

  const panel = page.locator(".empty-state-panel");
  await expect(panel).toBeVisible({ timeout: 5000 });

  // Click the secondary "Start blank" button.
  await page.getByRole("button", { name: "Start blank" }).click();

  // The panel hides once the first (empty) row is added.
  await expect(panel).not.toBeVisible();

  // Focus must land on the first triples-table input (the from-cell) so the user
  // has an obvious next action. toBeFocused auto-retries until the rAF focus lands.
  const first_input = page.getByRole("combobox", { name: "Row 1 from concept" });
  await expect(first_input).toBeFocused();
  await first_input.fill("Bees");
  await first_input.press("Tab");
  await expect(first_input).toHaveAttribute("title", "Bees");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project as JSON" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

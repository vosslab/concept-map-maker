// The concept picker and buttons are labeled in src/map_move_controls.tsx:45.
// The SVG node key and text coordinates come from src/concept_node.tsx:355.
// The persisted position uses the shared autosave slot in src/app_state.ts.

import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { platform } from "node:process";

import { empty_document, parse_document } from "../../src/document_codec";
import type { CmapDocument, Position } from "../../src/types";
import { enter_triple } from "./helpers";

const AUTOSAVE_KEY = "concept-map-maker:document";

async function map_position(label: Locator): Promise<Position> {
  return label.evaluate((node) => {
    if (!(node instanceof SVGTextElement)) {
      throw new Error("Expected the SVG concept label");
    }
    const x = node.getAttribute("x");
    const y = node.getAttribute("y");
    if (x === null || y === null) {
      throw new Error("Expected map-space coordinates for the concept label");
    }
    return { x: Number(x), y: Number(y) };
  });
}

test("concept movement supports keyboard and clicks and survives reload", async ({
  browserName,
  page,
}) => {
  await page.goto("/");

  const picker = page.getByRole("combobox", { name: "Move concept" });
  const move_left = page.getByRole("button", { name: "Move left" });
  const move_down = page.getByRole("button", { name: "Move down" });
  await expect(picker).toBeHidden();

  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Rain", "fills", "Rivers");
  const rain = page.locator('[data-concept-key="rain"] text');
  const rivers = page.locator('[data-concept-key="rivers"] text');
  const rain_start = await map_position(rain);
  const rivers_start = await map_position(rivers);
  await expect(move_left).toBeDisabled();
  await picker.selectOption({ label: "Rivers" });

  // macOS WebKit uses Option+Tab to include buttons in sequential focus.
  const next_control = browserName === "webkit" && platform === "darwin" ? "Alt+Tab" : "Tab";
  await picker.press(next_control);
  await expect(move_left).toBeFocused();
  await page.keyboard.press("Enter");
  const after_left = await map_position(rivers);
  expect(after_left.x).toBeLessThan(rivers_start.x);
  expect(after_left.y).toBe(rivers_start.y);
  const movement = page.getByRole("group", { name: "Concept movement" });
  await expect(movement.getByRole("status")).toContainText("Rivers moved left");

  await move_down.click();
  const after_down = await map_position(rivers);
  expect(after_down.x).toBe(after_left.x);
  expect(after_down.y).toBeGreaterThan(after_left.y);
  expect(await map_position(rain)).toEqual(rain_start);

  await expect
    .poll(async () => {
      const saved = await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY);
      return saved === null ? undefined : parse_document(saved).overrides.rivers;
    })
    .toEqual(after_down);
  await page.reload();
  expect(await map_position(rivers)).toEqual(after_down);
});

test("arrange and refine preserve connections, undo manual starting positions and reload", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .locator(".empty-state-panel")
    .getByRole("button", { name: /^Honeybees/ })
    .click();
  const tools = page.getByRole("group", { name: "Map layout" });
  const undo = tools.getByRole("button", { name: "Undo layout" });
  const labels = page.locator("g.concept-node text");
  const positions = (): Promise<string[]> =>
    labels.evaluateAll((nodes) =>
      nodes.map((node) => [node.getAttribute("x"), node.getAttribute("y")].join(",")),
    );
  const picker = page.getByRole("combobox", { name: "Move concept" });
  await picker.selectOption({ index: 1 });
  await page.getByRole("button", { name: "Move left" }).click();
  const initial = await positions();
  const saved = (): Promise<string | null> =>
    page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY);
  await expect.poll(saved).not.toBeNull();
  const before = parse_document((await saved())!);
  await tools.getByRole("button", { name: "Center out" }).click();
  await expect(undo).toBeEnabled();
  await expect.poll(positions).not.toEqual(initial);
  await undo.click();
  await expect.poll(positions).toEqual(initial);
  await expect(undo).toBeDisabled();
  await tools.getByRole("button", { name: "Refine" }).click();
  await expect(undo).toBeEnabled();
  await expect.poll(async () => parse_document((await saved())!).wrapped).toBe(true);
  const after = parse_document((await saved())!);
  expect(after.triples).toEqual(before.triples);
  const refined = await positions();
  await page.reload();
  await expect.poll(positions).toEqual(refined);
  await expect(undo).toBeDisabled();
  await tools.getByRole("button", { name: "Reset layout" }).click();
  await expect(labels.locator("tspan")).toHaveCount(0);
  await undo.click();
  await expect.poll(positions).toEqual(refined);
  await expect(labels.locator("tspan").first()).toBeVisible();
});

test("Arrows changes a grazing path, leaves positions alone and survives undo and reload", async ({
  page,
}) => {
  const doc = empty_document();
  doc.theme.shape = "rect";
  doc.triples = [{ id: "edge", from: "first idea", verb: "affects", to: "other idea" }];
  doc.overrides = { "first idea": { x: 85, y: 60 }, "other idea": { x: 315, y: 152 } };
  await page.goto("/");
  await page.evaluate(
    ([key, text]) => localStorage.setItem(key!, text!),
    [AUTOSAVE_KEY, JSON.stringify(doc)],
  );
  await page.reload();
  const tools = page.getByRole("group", { name: "Map layout" });
  const arrow = page.locator('path[marker-end="url(#cmap-arrow)"]');
  const original = await arrow.getAttribute("d");
  const adjust = tools.getByRole("button", { name: "Arrows", exact: true });
  await adjust.click();
  await expect(arrow).not.toHaveAttribute("d", original!);
  const improved = await arrow.getAttribute("d");
  await tools.getByRole("button", { name: "Undo layout" }).click();
  await expect(arrow).toHaveAttribute("d", original!);
  await adjust.click();
  const saved = async (): Promise<CmapDocument> =>
    parse_document((await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY))!);
  await expect.poll(async () => (await saved()).bends?.edge).toBeDefined();
  await page.getByRole("radio", { name: "Chevron" }).check();
  await expect.poll(async () => (await saved()).theme.arrowhead).toBe("chevron");
  expect((await saved()).overrides).toEqual(doc.overrides);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Chevron" })).toBeChecked();
  await expect(arrow).toHaveAttribute("d", improved!);
  await page.getByRole("combobox", { name: "Move concept" }).selectOption({ index: 1 });
  await page.getByRole("button", { name: "Move left" }).click();
  await expect.poll(async () => (await saved()).bends).toBeUndefined();
});

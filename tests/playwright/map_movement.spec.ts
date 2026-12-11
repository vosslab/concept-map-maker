// The concept picker and buttons are labeled in src/map_move_controls.tsx:45.
// The SVG node key and text coordinates come from src/concept_node.tsx:355.
// The persisted position uses the shared autosave slot in src/app_state.ts.

import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { platform } from "node:process";

import { parse_document } from "../../src/document_codec";
import type { Position } from "../../src/types";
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

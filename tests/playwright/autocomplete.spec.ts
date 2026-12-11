// Selector contracts: src/concept_autocomplete.tsx (combobox, listbox, options)
// and src/triple_row.tsx (accessible row labels, verb input).

import { test, expect } from "@playwright/test";
import { enter_triple } from "./helpers";

test("ArrowDown and Enter select the canonical label and commit it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Mitochondria", "produce", "ATP");

  const from = page.getByRole("combobox", { name: "Row 2 from concept" });
  await from.fill("mito");
  const suggestion = page.getByRole("listbox").getByRole("option", { name: "Mitochondria" });
  await expect(suggestion).toBeVisible();
  await from.press("ArrowDown");
  await expect(suggestion).toHaveAttribute("aria-selected", "true");

  await from.press("Enter");
  await expect(from).toHaveValue("Mitochondria");
  await expect(from).toHaveAttribute("title", "Mitochondria");
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("Escape dismisses suggestions and Tab commits typed text despite a highlight", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Chloroplast", "absorbs", "Light");

  const from = page.getByRole("combobox", { name: "Row 2 from concept" });
  await from.fill("Chlor");
  await expect(page.getByRole("listbox")).toBeVisible();
  await from.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(from).toHaveValue("Chlor");
  await expect(from).toHaveAttribute("title", "");

  await from.press("ArrowUp");
  await expect(
    page.getByRole("listbox").getByRole("option", { name: "Chloroplast" }),
  ).toHaveAttribute("aria-selected", "true");
  await from.press("Tab");
  await expect(page.getByLabel("Row 2 verb phrase")).toBeFocused();
  await expect(from).toHaveAttribute("title", "Chlor");
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("IME Enter keeps the autocomplete draft and does not add a row from the verb field", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Mitochondria", "produce", "ATP");

  const from = page.getByRole("combobox", { name: "Row 2 from concept" });
  const verb = page.getByLabel("Row 2 verb phrase");
  const suggestion = page.getByRole("listbox").getByRole("option", { name: "Mitochondria" });
  await from.fill("mito");
  await from.press("ArrowDown");
  await expect(suggestion).toHaveAttribute("aria-selected", "true");

  for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
    await from.dispatchEvent("keydown", { key: "Enter", ...composition });
    await expect(suggestion).toHaveAttribute("aria-selected", "true");
    await expect(from).toHaveValue("mito");
    await expect(from).toHaveAttribute("title", "");
  }

  await verb.focus();
  for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
    await verb.dispatchEvent("keydown", { key: "Enter", ...composition });
    await expect(verb).toBeFocused();
    await expect(page.getByRole("combobox", { name: "Row 3 from concept" })).toHaveCount(0);
  }
});

test("clicking a suggestion commits its label while the input keeps focus", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Chloroplast", "absorbs", "Light");

  const from = page.getByRole("combobox", { name: "Row 2 from concept" });
  await from.fill("Chlor");
  await page.getByRole("listbox").getByRole("option", { name: "Chloroplast" }).click();
  await expect(from).toHaveAttribute("title", "Chloroplast");
  await expect(from).toBeFocused();
  await expect(page.getByRole("listbox")).toBeHidden();
});

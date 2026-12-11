import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { concept_key } from "../../src/types";

//============================================
// enter_triple
//============================================
// Fill an existing row. Enter in its verb field advances to the next row and
// adds a blank row if needed. Tab commits each concept as it leaves the field.
export async function enter_triple(
  page: Page,
  row_num: number,
  from_text: string,
  verb_text: string,
  to_text: string,
): Promise<void> {
  const from_input = page.getByLabel(`Row ${row_num} from concept`);
  const verb_input = page.getByLabel(`Row ${row_num} verb phrase`);
  const to_input = page.getByLabel(`Row ${row_num} to concept`);
  const next_row = page.getByLabel(`Row ${row_num + 1} from concept`);

  await from_input.fill(from_text);
  await from_input.press("Tab");
  await expect(verb_input).toBeFocused();

  await verb_input.fill(verb_text);
  await verb_input.press("Enter");
  await expect(next_row).toBeFocused();

  await to_input.fill(to_text);
  await to_input.press("Tab");
  await expect
    .poll(async () => concept_key((await to_input.getAttribute("title")) ?? ""))
    .toBe(concept_key(to_text));
}

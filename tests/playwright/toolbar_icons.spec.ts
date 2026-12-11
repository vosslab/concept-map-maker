import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// Decode a PNG screenshot in-page and report the fraction of "ink" pixels in
// its central region. PNG decoding runs in the browser because Node has no
// built-in decoder. "Ink" = not transparent and not near-white.
//
// The central region is the discriminator. A real Font Awesome glyph (a filled
// shape like a floppy disk or folder) inks the center of its box. The browser's
// notdef "tofu" fallback is a hollow rectangle: it inks the perimeter but the
// center stays empty. The caller enlarges the icon to 64px first so the hollow
// center is unambiguous at the pixel level (at the toolbar's native ~14px the
// box edges bleed into the center and blur the signal). Measured at 64px: a
// working glyph inks ~0.52 of its center; a tofu box inks 0.0.
// TOFU_INK_THRESHOLD is the minimum center-ink ratio for a real glyph; it sits
// well below the expected working value (~0.52) and well above the tofu value (0.0).
const TOFU_INK_THRESHOLD = 0.05;

async function center_ink_ratio(page: Page, png: Buffer): Promise<number> {
  const ratio = await page.evaluate(async (png_bytes: number[]) => {
    const blob = new Blob([new Uint8Array(png_bytes)], { type: "image/png" });
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (ctx === null || canvas.width === 0 || canvas.height === 0) {
      return 0;
    }
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    // Central 30% box (0.35 .. 0.65 on each axis) avoids the tofu perimeter.
    const x0 = Math.floor(canvas.width * 0.35);
    const x1 = Math.ceil(canvas.width * 0.65);
    const y0 = Math.floor(canvas.height * 0.35);
    const y1 = Math.ceil(canvas.height * 0.65);
    let inked = 0;
    let total = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * canvas.width + x) * 4;
        // Indices are within bounds by loop construction; ?? 0 satisfies
        // noUncheckedIndexedAccess without changing pixel math.
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        const a = data[i + 3] ?? 0;
        total += 1;
        const is_white = r > 240 && g > 240 && b > 240;
        if (a > 32 && !is_white) {
          inked += 1;
        }
      }
    }
    return total === 0 ? 0 : inked / total;
  }, Array.from(png));
  return ratio;
}

test("FA icon paints a filled glyph, not a hollow tofu box", async ({ page }) => {
  await page.goto("/");

  const icon = page.locator(".fa-solid.fa-floppy-disk").first();
  await expect(icon).toBeVisible({ timeout: 10_000 });
  // Wait for the FA face to settle so the glyph (not a transient fallback) paints.
  await page.evaluate(() => document.fonts.ready);

  // Enlarge the icon so the hollow-center signal is unambiguous at the pixel
  // level. The toolbar renders icons near 14px, where box edges blur the center.
  await icon.evaluate((el: Element) => {
    const style = (el as HTMLElement).style;
    style.setProperty("font-size", "64px", "important");
    style.setProperty("width", "auto", "important");
    style.setProperty("line-height", "1", "important");
  });
  await page.evaluate(() => document.fonts.ready);

  const icon_png = await icon.screenshot();
  const center_ink = await center_ink_ratio(page, icon_png);

  // A filled glyph inks well above TOFU_INK_THRESHOLD (~0.52 expected); a hollow tofu box inks 0.0.
  expect(
    center_ink,
    "icon center is empty -- Font Awesome glyph did not paint (tofu box)",
  ).toBeGreaterThan(TOFU_INK_THRESHOLD);
});

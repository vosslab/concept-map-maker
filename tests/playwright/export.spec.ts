/// <reference types="node" />
// export.spec.ts - export button behavior for SVG and PNG.
//
// Checks the downloaded formats and the SVG's authored light edge colors.

import { test, expect } from "@playwright/test";
import { enter_triple } from "./helpers";

test("Export SVG downloads a light, neutral map from a highlighted dark canvas", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  // Enter one triple to populate the map so the SVG has content.
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Water", "cycles through", "Clouds");

  // Wait for a bubble to render, which means the SVG ref is ready and the
  // export buttons are enabled.
  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });
  const edge = page.locator("[data-edge-id] > path");
  // The row helper leaves the pointer over its last input. Move to the toolbar
  // so the initial assertion observes the unhighlighted dark edge.
  await page.getByRole("button", { name: "Export map as SVG" }).hover();
  await expect(edge).toHaveAttribute("stroke", "#9a9a9a");
  await nodes.first().hover();
  await expect(edge).toHaveAttribute("stroke", "#5aabff");

  // Activate the export with the keyboard so the pointer keeps hovering the node.
  const download_promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export map as SVG" }).press("Enter");
  const download = await download_promise;

  // Read the downloaded content as text.
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  const content = Buffer.concat(chunks).toString("utf8");

  const exported = await page.evaluate((source) => {
    const svg = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    return {
      namespace: svg.namespaceURI,
      edge_stroke: svg.querySelector('path[marker-end="url(#cmap-arrow)"]')?.getAttribute("stroke"),
      marker_fill: svg.querySelector("#cmap-arrow path")?.getAttribute("fill"),
    };
  }, content);
  expect(exported).toEqual({
    namespace: "http://www.w3.org/2000/svg",
    edge_stroke: "#6a6a6a",
    marker_fill: "#6a6a6a",
  });
  await expect(edge).toHaveAttribute("stroke", "#5aabff");
});

test("Export PNG button downloads non-empty PNG", async ({ page }) => {
  await page.goto("/");

  // Enter one triple to populate the map.
  await page.getByRole("button", { name: "+ Add row" }).click();
  await page.waitForTimeout(100);
  await enter_triple(page, 1, "Light", "energizes", "Plants");

  const nodes = page.locator("g.concept-node");
  await expect(nodes.first()).toBeVisible({ timeout: 5000 });

  // Click the PNG export button and wait for the download event.
  const download_promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export map as PNG" }).click();
  const download = await download_promise;

  // Collect the binary stream and verify it has a plausible size.
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  const buffer = Buffer.concat(chunks);

  // A minimal PNG with one 2x2 pixel would be ~67 bytes; any real export is
  // orders of magnitude larger. We assert it is at least 100 bytes.
  expect(buffer.length).toBeGreaterThan(100);

  // The PNG magic bytes are \x89PNG at offset 0.
  expect(buffer[0]).toBe(0x89);
  expect(buffer[1]).toBe(0x50); // 'P'
  expect(buffer[2]).toBe(0x4e); // 'N'
  expect(buffer[3]).toBe(0x47); // 'G'
});

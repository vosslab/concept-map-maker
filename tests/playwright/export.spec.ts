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
  await page.getByRole("button", { name: "Export SVG" }).hover();
  await expect(edge).toHaveAttribute("stroke", "#9a9a9a");
  await nodes.first().hover();
  await expect(edge).toHaveAttribute("stroke", "#5aabff");

  // Activate the export with the keyboard so the pointer keeps hovering the node.
  const download_promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export SVG" }).press("Enter");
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

test("Export SVG expands its viewBox to include an edge label outside the node bounds", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ Add row" }).click();
  await enter_triple(page, 1, "Source", "points toward", "Target");

  const label = page.locator("[data-edge-id] text");
  await expect(label).toBeVisible({ timeout: 5000 });

  // The map extent is normally based on bubble positions. Move the rendered
  // arrow label beyond that envelope to model a clearance label at the map's
  // upper edge. Export must preserve every rendered label, including this one.
  await label.evaluate((element) => {
    element.setAttribute("y", "-200");
    for (const line of element.querySelectorAll("tspan")) {
      line.setAttribute("y", "-200");
    }
  });

  const download_promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export SVG" }).click();
  const download = await download_promise;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  const content = Buffer.concat(chunks).toString("utf8");

  const export_bounds = await page.evaluate((source) => {
    const document_root = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    document_root.setAttribute("style", "position: fixed; left: -10000px; top: 0");
    document.body.append(document_root);
    try {
      const label = Array.from(document_root.querySelectorAll("text")).find((text) =>
        text.textContent?.includes("points"),
      );
      if (!(label instanceof SVGTextElement)) {
        throw new Error("Expected an exported edge label.");
      }
      const view_box = (document_root.getAttribute("viewBox") ?? "").split(/\s+/).map(Number);
      const [left, top, width, height] = view_box;
      if (
        left === undefined ||
        top === undefined ||
        width === undefined ||
        height === undefined ||
        ![left, top, width, height].every(Number.isFinite)
      ) {
        throw new Error("Expected a numeric exported viewBox.");
      }
      const label_bounds = label.getBBox();
      return {
        left,
        top,
        right: left + width,
        bottom: top + height,
        label_left: label_bounds.x,
        label_top: label_bounds.y,
        label_right: label_bounds.x + label_bounds.width,
        label_bottom: label_bounds.y + label_bounds.height,
      };
    } finally {
      document_root.remove();
    }
  }, content);

  expect(export_bounds.label_top).toBeLessThan(-190);
  expect(export_bounds.label_left).toBeGreaterThanOrEqual(export_bounds.left);
  expect(export_bounds.label_top).toBeGreaterThanOrEqual(export_bounds.top);
  expect(export_bounds.label_right).toBeLessThanOrEqual(export_bounds.right);
  expect(export_bounds.label_bottom).toBeLessThanOrEqual(export_bounds.bottom);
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
  await page.getByRole("button", { name: "Export PNG" }).click();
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

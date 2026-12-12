// Render a triples CSV through the locally served Concept Map Maker editor.
//
// Usage:
//   node --import tsx devel/render_concept_map.mjs <local-http-url> <svg|pdf> [letter]
//
// The CSV is read from stdin.  A successful run writes only the requested
// artifact bytes to stdout, which lets the local HTTP service stream them
// directly to its client.

import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { parse_triples_csv } from "../src/csv_codec.ts";
import { LETTER_CONTENT_PX, LETTER_MARGIN_IN, LETTER_PORTRAIT_IN } from "../src/letter_page.ts";
import { ARROWHEAD_CHOICES, ARROWHEADS } from "../src/arrowheads.ts";
import { PALETTES } from "../src/palettes.ts";
import { SHAPE_REGISTRY } from "../src/themes.ts";

const INPUT_ERROR_EXIT_CODE = 2;
const BACKEND_ERROR_EXIT_CODE = 1;
const BROWSER_TIMEOUT_MS = 30_000;

function fail_input(message) {
  throw new InputError(message);
}

class InputError extends Error {}

async function read_stdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export function parse_local_url(argument) {
  let url;
  try {
    url = new URL(argument);
  } catch {
    fail_input("Renderer URL must be a local HTTP URL.");
  }

  const local_hostnames = new Set(["127.0.0.1", "localhost", "[::1]"]);
  if (
    url.protocol !== "http:" ||
    !local_hostnames.has(url.hostname) ||
    url.username !== "" ||
    url.password !== ""
  ) {
    fail_input("Renderer URL must be a local HTTP URL.");
  }
  return url;
}

export function validate_csv(csv_bytes, strict_columns = false) {
  if (csv_bytes.length === 0) {
    fail_input("CSV input is empty.");
  }

  let csv_text;
  try {
    csv_text = new TextDecoder("utf-8", { fatal: true }).decode(csv_bytes);
  } catch {
    fail_input("CSV input must be UTF-8 text.");
  }

  let rows;
  try {
    ({ rows } = parse_triples_csv(csv_text, strict_columns));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "invalid CSV";
    fail_input(`CSV input is invalid: ${detail}`);
  }

  if (rows.length === 0) {
    fail_input("CSV input has no triples.");
  }

  for (const [index, row] of rows.entries()) {
    if (row.from === "" || row.verb === "" || row.to === "") {
      fail_input(`CSV triple ${index + 1} needs a concept, verb phrase, and destination.`);
    }
  }

  return rows;
}

async function read_download(download) {
  const stream = await download.createReadStream();
  if (stream === null) {
    throw new Error("The editor did not provide its SVG export.");
  }

  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function svg_page_size(svg_text) {
  const opening_tag = svg_text.match(/<svg\b[^>]*>/i)?.[0];
  const width = opening_tag?.match(/\bwidth="([0-9]+(?:\.[0-9]+)?)"/i)?.[1];
  const height = opening_tag?.match(/\bheight="([0-9]+(?:\.[0-9]+)?)"/i)?.[1];
  const width_px = Number(width);
  const height_px = Number(height);

  if (
    !Number.isFinite(width_px) ||
    width_px <= 0 ||
    !Number.isFinite(height_px) ||
    height_px <= 0
  ) {
    throw new Error("The editor exported an SVG without usable dimensions.");
  }
  return { width_px, height_px };
}

function letter_sheet(width_px, height_px) {
  const { short, long } = LETTER_CONTENT_PX;
  const portrait_scale = Math.min(short / width_px, long / height_px);
  const landscape_scale = Math.min(long / width_px, short / height_px);
  const landscape = landscape_scale > portrait_scale;
  const scale = landscape ? landscape_scale : portrait_scale;
  const { width, height } = LETTER_PORTRAIT_IN;
  return {
    width: `${landscape ? height : width}in`,
    height: `${landscape ? width : height}in`,
    margin: `${LETTER_MARGIN_IN}in`,
    drawing_width: width_px * scale,
    drawing_height: height_px * scale,
  };
}

async function svg_to_pdf(context, svg_bytes, is_letter) {
  const svg_text = svg_bytes.toString("utf8");
  const { width_px, height_px } = svg_page_size(svg_text);
  const svg_markup = svg_text.replace(/^\s*<\?xml[^>]*>\s*/i, "");
  const page = await context.newPage();
  const sheet = is_letter
    ? letter_sheet(width_px, height_px)
    : {
        width: `${width_px}px`,
        height: `${height_px}px`,
        margin: "0",
        drawing_width: width_px,
        drawing_height: height_px,
      };

  // This page contains only the exact SVG downloaded from the editor.  Inline
  // SVG keeps the lines, labels, and markers vector in Chromium's PDF output.
  await page.setContent(
    `<!doctype html><html><head><style>
      @page { size: ${sheet.width} ${sheet.height}; margin: 0; }
      html, body { width: ${sheet.width}; height: ${sheet.height}; margin: 0; }
      html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      main { position: absolute; inset: ${sheet.margin}; display: grid; place-items: center; }
      svg { display: block; width: ${sheet.drawing_width}px; height: ${sheet.drawing_height}px; }
    </style></head><body><main>${svg_markup}</main></body></html>`,
    { waitUntil: "load" },
  );

  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  return page.pdf({
    width: sheet.width,
    height: sheet.height,
    margin: { top: "0", right: "0", bottom: "0", left: "0" },
    pageRanges: is_letter ? "" : "1",
    preferCSSPageSize: true,
    printBackground: true,
  });
}

async function select_print_theme(page, csv_bytes) {
  // A pseudorandom choice per map keeps repeat exports visually consistent.
  const seed = createHash("sha256").update(csv_bytes).digest();
  const shapes = Object.keys(SHAPE_REGISTRY);
  const palettes = Object.keys(PALETTES);
  await page
    .getByLabel("Bubble shape", { exact: true })
    .selectOption(shapes[seed[0] % shapes.length]);
  await page
    .getByLabel("Color palette", { exact: true })
    .selectOption(palettes[seed[1] % palettes.length]);
  const head = ARROWHEAD_CHOICES[seed[2] % ARROWHEAD_CHOICES.length];
  await page.getByRole("radio", { name: ARROWHEADS[head].name, exact: true }).check();
}

// Each CSV gets an isolated editor. A batch can reuse Chromium and save the
// same SVG that is embedded in the PDF without redoing the layout.
export async function render_artifact(
  browser,
  url,
  format,
  csv_bytes,
  expected_triple_count,
  is_letter,
) {
  let context;
  try {
    context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    await page.goto(url.href, { waitUntil: "networkidle", timeout: BROWSER_TIMEOUT_MS });

    // The fresh context holds no saved map.  The app and all of its local
    // assets have now loaded, so rendering does not need any outside network.
    await context.setOffline(true);
    if (is_letter) {
      await select_print_theme(page, csv_bytes);
    }

    const csv_input = page.locator('input[type="file"][accept^=".csv"]');
    if ((await csv_input.count()) !== 1) {
      throw new Error("The locally served editor does not expose its CSV import control.");
    }
    await csv_input.setInputFiles({
      name: "concept-map.csv",
      mimeType: "text/csv",
      buffer: csv_bytes,
    });

    await page.waitForFunction(
      (count) => document.querySelectorAll('path[marker-end="url(#cmap-arrow)"]').length === count,
      expected_triple_count,
      { timeout: BROWSER_TIMEOUT_MS },
    );

    const export_button = page.getByRole("button", { name: "Export SVG", exact: true });
    await export_button.waitFor({ state: "visible", timeout: BROWSER_TIMEOUT_MS });
    if (await export_button.isDisabled()) {
      throw new Error("The editor did not finish preparing its SVG export.");
    }

    const download_promise = page.waitForEvent("download");
    await export_button.click();
    const svg_bytes = await read_download(await download_promise);
    const svg_text = svg_bytes.toString("utf8");
    if (!svg_text.includes("<svg") || !svg_text.includes('marker-end="url(#cmap-arrow)"')) {
      throw new Error("The editor produced an invalid SVG export.");
    }

    const pdf = format === "svg" ? undefined : await svg_to_pdf(context, svg_bytes, is_letter);
    return { svg: svg_bytes, pdf };
  } finally {
    await context?.close();
  }
}

async function main() {
  const [url_argument, format, page_size, extra_argument] = process.argv.slice(2);
  if (url_argument === undefined || format === undefined || extra_argument !== undefined) {
    fail_input("Usage: render_concept_map.mjs <local-http-url> <svg|pdf> [letter]");
  }
  if (format !== "svg" && format !== "pdf") {
    fail_input("Output format must be svg or pdf.");
  }
  if (page_size !== undefined && (page_size !== "letter" || format !== "pdf")) {
    fail_input("The letter page size requires PDF output.");
  }

  const url = parse_local_url(url_argument);
  const is_letter = page_size === "letter";
  if (is_letter) {
    url.searchParams.set("layout", "letter");
  }
  const csv_bytes = await read_stdin();
  const rows = validate_csv(csv_bytes);
  const browser = await chromium.launch({ headless: true });
  try {
    const artifact = await render_artifact(browser, url, format, csv_bytes, rows.length, is_letter);
    process.stdout.write(artifact[format]);
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    const is_input_error = error instanceof InputError;
    const message = error instanceof Error ? error.message : "Concept-map rendering failed.";
    process.stderr.write(`${message}\n`);
    process.exitCode = is_input_error ? INPUT_ERROR_EXIT_CODE : BACKEND_ERROR_EXIT_CODE;
  }
}

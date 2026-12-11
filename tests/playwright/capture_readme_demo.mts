// capture_readme_demo.mts - reproducible source captures for the README visuals.
//
// Run `bash build_github_pages.sh` first, then:
// ./node_modules/.bin/tsx tests/playwright/capture_readme_demo.mts
//
// The command prints a temporary directory containing the video and PNG source
// captures. See docs/DEVELOPMENT.md for the animated and still WebP conversion.

import { chromium, type Browser, type Page } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFile } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";

const VIEWPORT = { width: 1280, height: 800 };

function repo_root(): string {
  return execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
}

function content_type(file_path: string): string {
  const types: Record<string, string> = {
    ".css": "text/css",
    ".html": "text/html",
    ".js": "application/javascript",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
  };
  return types[extname(file_path)] ?? "application/octet-stream";
}

function start_server(dist_dir: string): Promise<Server> {
  const server = createServer((request, response) => {
    const request_path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const relative_path = request_path === "/" ? "index.html" : request_path.slice(1);
    const file_path = resolve(dist_dir, relative_path);

    if (!file_path.startsWith(`${dist_dir}${sep}`)) {
      response.writeHead(400);
      response.end("Invalid path");
      return;
    }

    readFile(file_path, (error, body) => {
      if (error !== null) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }
      response.writeHead(200, { "Content-Type": content_type(file_path) });
      response.end(body);
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function server_url(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The README capture server did not expose a TCP port.");
  }
  return `http://127.0.0.1:${address.port}`;
}

function close_server(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error === undefined ? resolve() : reject(error)));
  });
}

async function enter_first_relationship(
  page: Page,
  from: string,
  verb: string,
  to: string,
): Promise<void> {
  await page.getByLabel("Row 1 from concept").pressSequentially(from, { delay: 35 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await page.getByLabel("Row 1 verb phrase").pressSequentially(verb, { delay: 35 });
  await page.keyboard.press("Tab");
  await page.getByLabel("Row 1 to concept").pressSequentially(to, { delay: 35 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
}

async function enter_chained_relationship(
  page: Page,
  row: number,
  verb: string,
  to: string,
): Promise<void> {
  await page.getByLabel(`Chain new row from row ${row - 1}`).click();
  await page.getByLabel(`Row ${row} verb phrase`).pressSequentially(verb, { delay: 35 });
  await page.keyboard.press("Tab");
  await page.getByLabel(`Row ${row} to concept`).pressSequentially(to, { delay: 35 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
}

async function capture_static_views(
  browser: Browser,
  url: string,
  output_dir: string,
): Promise<void> {
  const context = await browser.newContext({ viewport: VIEWPORT });
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle" });
    await page.getByLabel("Appearance: light, click for dark").click();
    await page.screenshot({ path: join(output_dir, "dark_empty_state.png") });

    await page.getByRole("button", { name: "Load example: Honeybees" }).click();
    await page.locator("g.concept-node").first().waitFor();
    await page.screenshot({ path: join(output_dir, "dark_concept_map.png") });
  } finally {
    await context.close();
  }
}

async function capture(): Promise<void> {
  const dist_dir = join(repo_root(), "dist");
  if (!existsSync(join(dist_dir, "index.html"))) {
    throw new Error("dist/index.html is missing. Run 'bash build_github_pages.sh' first.");
  }

  const output_dir = mkdtempSync(join(tmpdir(), "concept-map-readme-"));
  const server = await start_server(dist_dir);
  let browser: Browser | null = null;

  try {
    browser = await chromium.launch({ headless: true });
    const url = server_url(server);
    await capture_static_views(browser, url, output_dir);

    const context = await browser.newContext({
      viewport: VIEWPORT,
      recordVideo: { dir: output_dir, size: VIEWPORT },
    });
    const page = await context.newPage();
    const video = page.video();

    await page.goto(url, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Start blank" }).click();
    await enter_first_relationship(page, "Bees", "pollinate", "Flowers");
    await enter_chained_relationship(page, 2, "grow on", "Plants");
    await enter_chained_relationship(page, 3, "need", "Sunlight");
    const visible_nodes = await page.locator("g.concept-node").count();
    const visible_edges = await page.locator("g[data-edge-id]").count();
    if (visible_nodes !== 4 || visible_edges !== 3) {
      throw new Error(
        `Expected four concept nodes and three relationships, got ${visible_nodes} and ${visible_edges}.`,
      );
    }
    await page.mouse.move(VIEWPORT.width - 10, VIEWPORT.height - 10);
    await page.waitForTimeout(1_200);

    await context.close();
    if (video === null) {
      throw new Error("Playwright did not create the README demonstration video.");
    }
    await video.saveAs(join(output_dir, "concept_map_build.webm"));
  } finally {
    if (browser !== null) {
      await browser.close();
    }
    await close_server(server);
  }

  process.stdout.write(`README capture sources: ${output_dir}\n`);
}

capture().catch((error: unknown) => {
  process.stderr.write(`README capture failed: ${String(error)}\n`);
  process.exitCode = 1;
});

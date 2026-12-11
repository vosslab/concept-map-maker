// Batch adapter for render_concept_maps.py. Keep stdout for the depth report.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { MINIMUM_CONCEPTS } from "../src/validate_document.ts";
import { worked_example_profile } from "../src/worked_example.ts";
import { parse_local_url, render_artifact, validate_csv } from "./render_concept_map.mjs";

function prepare(path, worked) {
  const csv = readFileSync(path);
  const rows = validate_csv(csv, worked);
  if (!worked) return { csv, count: rows.length };
  const triples = rows.map((row, index) => ({ ...row, id: "t_" + (index + 1) }));
  const profile = worked_example_profile(triples);
  if (profile.concepts < MINIMUM_CONCEPTS) {
    throw new Error(`Expected at least ${MINIMUM_CONCEPTS} concepts, found ${profile.concepts}`);
  }
  for (const triangle of profile.triangles)
    process.stderr.write(`${path}: review three-arrow loop ${triangle}\n`);
  return { csv, count: rows.length, profile };
}

async function run() {
  const [address, stage, format, mode] = process.argv.slice(2);
  const url = parse_local_url(address);
  url.searchParams.set("layout", "letter");
  const files = JSON.parse(readFileSync(0, "utf8"));
  // Keep the checked bytes, even if an author edits the source during a build.
  const jobs = files.map(({ path, stem }) => {
    try {
      return { stem, ...prepare(path, mode === "worked") };
    } catch (error) {
      throw new Error(`${path}: ${error.message}`);
    }
  });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [i, job] of jobs.entries()) {
      const { csv, count, stem, profile } = job;
      const levels = profile ? "  levels: " + profile.widths.join(" ") : "";
      process.stderr.write(`[${i + 1}/${jobs.length}] ${stem}${levels}\n`);
      try {
        const result = await render_artifact(browser, url, format, csv, count, true);
        if (format !== "pdf") writeFileSync(join(stage, stem + ".svg"), result.svg);
        if (format !== "svg") writeFileSync(join(stage, stem + ".pdf"), result.pdf);
      } catch (error) {
        throw new Error(`${stem}.csv: ${error.message}`);
      }
    }
  } finally {
    await browser.close();
  }
  if (mode === "worked") process.stdout.write(JSON.stringify(jobs.map((job) => job.profile)));
}

try {
  await run();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}

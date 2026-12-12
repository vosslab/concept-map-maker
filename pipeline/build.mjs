// pipeline/build.mjs - esbuild JS API bundler for the Concept Map Maker app.
//
// Uses the Solid compiler to transform the application's TSX for the DOM.
// The esbuild CLI does not support plugins, so the JS API is required.
//
// Usage:
//   node pipeline/build.mjs [entry]   # one-shot production build (minified)
//   node pipeline/build.mjs --watch   # watch + serve mode (no minify)
//
// Outputs: dist/main.js, dist/main.js.map, dist/index.html, dist/style.css,
//          dist/.nojekyll

import { Buffer } from "node:buffer";
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformAsync } from "@solidjs/compiler";
import { build, context } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");

const watch = process.argv.includes("--watch");
const entry = watch ? "src/main.tsx" : (process.argv[2] ?? "src/main.tsx");

/** @type {import("esbuild").Plugin} */
const solid = {
  name: "solid",
  setup(build_context) {
    build_context.onLoad({ filter: /\.tsx$/, namespace: "file" }, async function load_tsx(args) {
      const relative = path.relative(SRC, args.path);
      if (relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        return undefined;
      }

      const source = await readFile(args.path, "utf8");
      const { code, map } = await transformAsync(source, {
        filename: args.path,
        generate: "dom",
        sourceMap: true,
      });
      if (!map) {
        throw new Error(`Missing Solid compiler source map for ${args.path}`);
      }

      // esbuild composes the compiler's inline map into the final bundle map.
      const inline_map = Buffer.from(map).toString("base64");
      return {
        contents: `${code}\n//# sourceMappingURL=data:application/json;base64,${inline_map}`,
        loader: "ts",
        resolveDir: path.dirname(args.path),
        watchFiles: [args.path],
      };
    });
  },
};

// Recursively copy a source directory into a destination directory.
function copy_dir(src_dir, dest_dir) {
  fs.mkdirSync(dest_dir, { recursive: true });
  for (const entry of fs.readdirSync(src_dir, { withFileTypes: true })) {
    const src_path = path.join(src_dir, entry.name);
    const dest_path = path.join(dest_dir, entry.name);
    if (entry.isDirectory()) {
      copy_dir(src_path, dest_path);
    } else {
      fs.copyFileSync(src_path, dest_path);
    }
  }
}

// Copy static assets into dist/ and write .nojekyll.
function copy_assets() {
  fs.mkdirSync(path.join(ROOT, "dist"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "src", "index.html"), path.join(ROOT, "dist", "index.html"));
  fs.copyFileSync(path.join(ROOT, "src", "style.css"), path.join(ROOT, "dist", "style.css"));
  // Copy the CSS submodule directory so @import refs in style.css resolve.
  // src/css/ is a required input; if it is missing the build fails loudly.
  const css_src = path.join(ROOT, "src", "css");
  if (!fs.existsSync(css_src)) {
    throw new Error(`Required directory missing: ${css_src}. Add src/css/ before building.`);
  }
  copy_dir(css_src, path.join(ROOT, "dist", "css"));
  // Copy vendored Font Awesome so toolbar icons resolve on every build path.
  // vendor/fontawesome/ is the source of truth (repo root); if missing the
  // build fails loudly rather than producing a dist/ with broken icons.
  const vendor_src = path.join(ROOT, "vendor", "fontawesome");
  if (!fs.existsSync(vendor_src)) {
    throw new Error(
      `Required directory missing: ${vendor_src}. Add vendor/fontawesome/ before building.`,
    );
  }
  copy_dir(vendor_src, path.join(ROOT, "dist", "vendor", "fontawesome"));
  // .nojekyll ensures GitHub Pages serves files whose names start with _.
  fs.writeFileSync(path.join(ROOT, "dist", ".nojekyll"), "");
}

/** @type {import("esbuild").BuildOptions} */
const shared_options = {
  entryPoints: [path.resolve(ROOT, entry)],
  bundle: true,
  loader: { ".woff2": "base64", ".ttf": "base64", ".txt": "text" },
  format: "esm",
  target: "es2020",
  platform: "browser",
  outfile: path.join(ROOT, "dist", "main.js"),
  sourcemap: true,
  plugins: [solid],
};

if (watch) {
  // Watch + serve mode: no minification, live rebuild on file changes.
  const ctx = await context({
    ...shared_options,
    minify: false,
  });
  await ctx.watch();
  const { hosts, port } = await ctx.serve({ servedir: path.join(ROOT, "dist") });
  copy_assets();
  process.stdout.write(`Serving http://${hosts[0]}:${port}/\n`);
} else {
  // One-shot production build.
  await build({
    ...shared_options,
    minify: true,
  });
  copy_assets();
}

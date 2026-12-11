# Related projects

Sibling repos, shared libraries, and integration touchpoints for Concept Map Maker.

## Runtime dependencies

- **solid-js** (>=2.0.5) - reactive UI framework. https://www.solidjs.com/
- **@dagrejs/dagre** (>=3.0.0) - directed graph auto-layout used for the
  concept map SVG. https://github.com/dagrejs/dagre
- **Font Awesome Free 6.7.2** - vendored into `vendor/fontawesome/` (no CDN).
  https://fontawesome.com/

## Toolchain

- **esbuild** - JavaScript bundler used in `pipeline/build.mjs`.
- **@solidjs/compiler** - maintained JSX compiler used by the esbuild ESM build process.
- **TypeScript 7** - type checking via `npx tsc --noEmit`.
- **Oxlint** - typed linting via `oxlint` and `oxlint-tsgolint`.
- **Prettier** - formatting via `npx prettier`.
- **Playwright** - browser-driven tests via `run_playwright_tests.sh`.

## Deployment

- **GitHub Pages** - static site host at https://vosslab.github.io/concept-map-maker/
  Deploy workflow: `.github/workflows/deploy_pages.yml`.

## Known gaps

- No sibling repos or shared internal libraries have been identified yet.
  Task: update this file if a shared utility library or companion repo is created.

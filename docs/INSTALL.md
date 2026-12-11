# Install

Installed means the npm dev dependencies are present in `node_modules/` so the app can be
built into `dist/` and served locally. The app itself is browser-only; end users need no
install, only a browser pointed at the built page.

## Requirements

- Node.js 26 LTS with `npm` (for example `brew install node`).
- Python 3.12 for the local web server and developer hygiene tests.
- Python dev tools for the pytest suite are listed in
  [../pip_requirements-dev.txt](../pip_requirements-dev.txt) (bandit, packaging,
  pyflakes, pytest, rich).

## Install steps

```bash
bash devel/setup_typescript.sh
```

This installs dependencies from [../package.json](../package.json), including Solid 2, the
maintained `@solidjs/compiler`, esbuild, TypeScript 7, Oxlint with typed checks, Prettier, tsx,
and Playwright.

For a clean reproducible install (GitHub Pages CI uses Node 26, `actions/setup-node@v7`,
`npm ci --no-audit`, and the production build):

```bash
npm ci
```

Install Chromium for browser tests and the local CSV render API.

```bash
bash devel/setup_playwright.sh
```

For [directory exports](USAGE.md#render-a-directory-of-csvs), install pypdf in the
Python environment that runs the command. It checks page size and selectable text.

```bash
source source_me.sh && python3 -m pip install -r pip_requirements.txt
```

## Build

```bash
bash build_github_pages.sh
```

Produces the production bundle in `dist/`. The build uses esbuild with the maintained `@solidjs/compiler` through the existing ESM
`dist/` build process; it does not use Vite or Babel. Run once after install before serving.

## Serve locally

```bash
bash run_web_server.sh
```

Serves `dist/` and opens the editor when launched interactively.
See [local CSV export](USAGE.md#render-csv-over-http) for the HTTP workflow.

## Verify install

```bash
bash check_codebase.sh
```

Exits 0 with a PASS summary (typecheck, Oxlint, format check, node unit tests).

Browser tests (requires Playwright install step above):

```bash
bash run_playwright_tests.sh
```

## Python hygiene tools

The optional Python hygiene suite uses Python 3.12. Its packages are listed in
[../pip_requirements-dev.txt](../pip_requirements-dev.txt).

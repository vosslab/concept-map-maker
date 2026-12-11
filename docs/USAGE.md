# USAGE.md

How to run the tools in this repository.

## reset_repo.py

`reset_repo.py` is the bootstrap entry point for a new consumer repo cloned from this
template. It runs an interactive interview (project type, code license, docs license,
PyPI intent, stage, commit), writes the `REPO_TYPE` marker, installs license files,
seeds `pyproject.toml` when PyPI is requested, runs propagation, and removes
template-meta paths.

### Normal use (interactive)

```bash
source source_me.sh && python3 reset_repo.py
```

The script interviews you in your terminal. No flags are required for normal use.

### CLI flags

| Flag | Description |
| --- | --- |
| `--config <file>` | Supply interview answers from a JSON file (testing/reproducibility mode) |
| `--dry-run` | Log planned actions without writing any files |
| `-h` | Show help and exit |

### Config mode (testing/reproducibility interface)

`--config` is intended for automated testing and reproducible resets, not for
routine human use. Pass a JSON file with the interview answers:

```bash
source source_me.sh && python3 reset_repo.py --config my_config.json
```

Config mode is non-interactive: the script reads answers from the file and proceeds
without prompting. This replaces the interactive interview for the run.

#### JSON schema

| Key | Required | Values | Notes |
| --- | --- | --- | --- |
| `project_type` | YES | `python` / `p`, `typescript` / `t`, `rust` / `r`, `other` / `o` | Short alias or full token |
| `code_license` | YES | SPDX identifier or alias (e.g. `MIT`, `m`, `GPL-3.0`, `g`) | Resolved via `resolve_license` |
| `docs_license` | no | SPDX identifier or alias | Default: `CC-BY-4.0` |
| `pypi` | no | `true` / `false` | Default: `false`; Python-only |
| `stage` | no | `true` / `false` | Default: `true` |
| `commit` | no | `true` / `false` | Default: `false` |

#### Minimal example

```json
{
  "project_type": "python",
  "code_license": "GPL-3.0"
}
```

#### Full example

```json
{
  "project_type": "typescript",
  "code_license": "MIT",
  "docs_license": "CC-BY-4.0",
  "stage": false,
  "commit": false
}
```

### Folder-name guard

The script refuses to run when the repo root directory is named exactly
`starter-repo-template`. This protects the template development checkout from
accidental destruction.

If you see this error, clone or rename the repo to your project name first:

```
This repo is named starter-repo-template. Clone or rename it to the consumer project name before running reset.
```

The guard checks the folder name only; it does not inspect remotes or origin URLs.

### Outside a git repo

Running `reset_repo.py` outside a git repository exits with a clear message
instead of a raw subprocess traceback.

## E2E test harness

For the clone-based reset E2E harness (LOCAL and REMOTE modes), see
[E2E_TESTS.md](E2E_TESTS.md) and the inline documentation in
`tests/meta/e2e/e2e_reset_routing.py`. The harness is template-meta:
it lives under `tests/meta/e2e/` and is removed by reset.

Run all offline E2E tests:

```bash
bash tests/meta/e2e/run_all.sh
```

Run a single E2E test:

```bash
source source_me.sh && python3 tests/meta/e2e/e2e_reset_routing.py
```

## Concept map app

Run `./run_web_server.sh` to build and serve the app locally. The production build is written
to `dist/`.

Enter concepts and verb phrases in the triples table; the map and rubric update as the rows
change. Drag bubbles to adjust map geometry. **Move concept** uses labeled direction controls
to make the selected movement explicit. Focus in the table highlights the committed concept;
cell drafts remain editable until committed. The document, including geometry overrides,
autosaves in the browser.

Use **Palette** above the map to choose one of [16 bubble palettes](REPO_COLOR_PALETTE.md).
The strip shows all six depth colors from the origin to the deepest concepts.
Saving a project preserves your choice. Switching the editor between light and dark
keeps the bubble colors the same.

### Render CSV over HTTP

Start the render API and the standard local preview from the Concept Map Maker repository.
The preview starts without opening a browser window. The API uses the Chromium installed by
the [Playwright setup](INSTALL.md#install-steps) to run the app's SVG exporter.

```bash
source source_me.sh && python3 devel/serve_concept_maps.py \
  --start-preview --app-port 18275 --port 18276
```

If a preview is already running, omit `--start-preview` and give its port with `--app-port`.

When the API prints its address, send the CSV as the HTTP request body.

```bash
curl --fail-with-body -H 'Content-Type: text/csv' --data-binary @map.csv \
  'http://127.0.0.1:18276/render?format=pdf&page=letter' -o map.pdf
```

`page=letter` lays out the map for a single US Letter page with 0.6-inch margins. The CSV
determines a repeatable selection of a built-in bubble shape and one of the 16 palettes.
Adding palettes can change that selection when you render an older CSV again.

Concept Map Maker compares three ways to arrange the same connections. A layered map follows
the arrows across or down the page. A center-out map groups branches around a central concept.
A spring layout draws related concepts together and pushes crowded neighbors apart.

Each arrangement reserves at least 8 points between bubble boxes at print scale. Connected
bubbles also need space for the wrapped phrase, a visible line at its start and the arrowhead.
The score uses each bubble's distance to its nearest neighbor. It rewards clearance in the
most crowded quarter and penalizes wide variation across the page. It also weighs type size,
crossings and page fit. The finalists get a second check with the chosen shape and routed arrows.
If any finalist can print the connecting words at 6 points or larger, smaller type is excluded.
Very large maps may still need a larger sheet. Omit `page=letter` for the native drawing size.

To export at the standard diagram size, use `format=pdf` or `format=svg` without `page=letter`.
The local endpoint returns a JSON error with a non-success status when a request fails.

### Examples picker

The toolbar includes an **Examples** group with three prefilled concept maps (Honeybees, Water
cycle, Photosynthesis). Click any button to load that map; if the current map has triples you will
be asked to confirm before the existing content is replaced. Opening a project JSON file also
requires native confirmation before replacing a nonempty map. The same three buttons appear in
the empty-state panel shown when the map has no triples.

For the guided browser walkthrough, run
Run `bash devel/run_walkthrough_demo.sh` for the guided browser walkthrough. See
[run_walkthrough_demo.sh](../devel/run_walkthrough_demo.sh).

# Code architecture

## Overview

Concept Map Maker is a browser-only SolidJS + TypeScript app. Students enter
subject-verb-object triples in a spreadsheet-style table; the app derives concepts,
auto-lays them out with dagre, renders an SVG map, validates the assignment rubric live,
and autosaves to localStorage. GitHub Pages serves the static `dist/` folder.
The optional [CSV render API](USAGE.md#render-csv-over-http) runs locally on the
computer that generates the diagrams.

## Major components

### UI shell and panels (SolidJS components)

- [src/main.tsx](../src/main.tsx) - entry point; mounts the app into `#app`.
- [src/app.tsx](../src/app.tsx) - top-level layout: toolbar, editor pane, map pane,
  rubric panel; captures the live SVG element ref for exports. Owns the
  `<div class="pane-resizer">` divider: pointer-capture drag updates `--editor-ratio`
  on `.main-area` (clamped 25%-65%); double-click resets to 40%; ArrowLeft/ArrowRight
  nudge by 2%; ratio persists to `localStorage["concept-map-maker:editor-ratio"]`. Also
  calls `setup_map_theme()` on mount to wire the MutationObserver that keeps the map
  light/dark signal in sync with the `data-ui-theme` attribute.
- [src/toolbar.tsx](../src/toolbar.tsx) - ribbon toolbar with four labeled groups (File,
  CSV, Image & Print, Examples) plus a standalone appearance toggle (sun/moon icon with "Light"/"Dark"
  text label). Each button carries a Font Awesome solid glyph
  (`aria-hidden="true"`) plus a text label. Icons are served from the vendored
  `vendor/fontawesome/` assets (fa-solid.min.css + fa-solid-900.woff2); no CDN
  dependency. `build_github_pages.sh` copies `vendor/fontawesome/` into `dist/` and
  asserts `dist/vendor/fontawesome/fa-solid-900.woff2` exists before reporting success.
- [src/triples_table.tsx](../src/triples_table.tsx) and
  [src/triple_row.tsx](../src/triple_row.tsx) - spreadsheet UI for triples, including
  paste-from-Excel handling. Rows own uncommitted cell drafts and report focus changes;
  [src/app_state.ts](../src/app_state.ts) owns committed document state and focus/hover
  highlighting.
- [src/rubric_panel.tsx](../src/rubric_panel.tsx) - live rubric checklist; clicking a row
  flashes the first offending element.
- [src/concept_autocomplete.tsx](../src/concept_autocomplete.tsx) - concept-label
  autocomplete for from/to inputs.
- [src/theme_picker.tsx](../src/theme_picker.tsx) - bubble shape and palette selector.
- [src/empty_state.tsx](../src/empty_state.tsx) - inviting overlay panel shown in the map
  pane when the document has no triples; offers one-click template buttons plus a secondary
  "Start blank". Non-modal; hidden once the first triple exists.
- [src/template_actions.ts](../src/template_actions.ts) - `clone_template` copies an example through the
  project codec so editing a copy leaves the original intact. The toolbar uses a native
  dialog to confirm replacement of a nonempty map.
- [src/ui_theme_toggle.tsx](../src/ui_theme_toggle.tsx) - toolbar button that cycles the
  UI appearance between Light and Dark; persists the choice to localStorage.

### UI theme

- [src/ui_theme.ts](../src/ui_theme.ts) - two-state (light / dark) appearance model.
  Exports the `UiTheme` type, load/save/apply/next helpers, and the `map_is_dark()`
  accessor. On first-ever load the initial theme is read
  once from the OS dark-mode preference and stored as a concrete `"light"` or `"dark"`;
  OS preference is not tracked live afterward. The `set_exporting_light()` flag is
  honored by `map_is_dark()` so SVG/PNG export always snapshots light colors regardless
  of the on-screen theme. `setup_map_theme()` registers a MutationObserver on the
  `<html>` `data-ui-theme` attribute and disconnects it when the effect ends.
- [src/index.html](../src/index.html) - contains an inline `<script>` that reads
  `localStorage["concept-map-maker:ui-theme"]` and sets `data-ui-theme` on `<html>`
  before any CSS or JS loads, preventing a flash of the wrong theme.

### Map rendering (SVG)

All map rendering uses inline SVG attributes (never CSS classes) so the export DOM
is self-contained. `map_is_dark()` is called at render time to resolve light/dark
color values for edges, arrowheads, and node borders/labels.

- [src/map_canvas.tsx](../src/map_canvas.tsx) - SVG root with pan/zoom viewport; renders
  edges and nodes.
- [src/concept_node.tsx](../src/concept_node.tsx) - draggable themed bubble; drag end
  stores a position override.
- [src/arrowheads.ts](../src/arrowheads.ts) - common silhouettes, marker dimensions and
  palette colors for the picker, map and print renderer.
- [src/concept_edge.tsx](../src/concept_edge.tsx) - curved edge with arrowhead and hover
  highlight.

### State

- [src/app_state.ts](../src/app_state.ts) - central reactive store. Holds the
  `CmapDocument` store (title, triples, drag overrides, theme), an ephemeral
  focus/hover state, derivation memos, mutation actions, and a debounced autosave
  effect that writes to localStorage. The editor lays out committed triples. Letter export
  also uses the bubble shape when checking arrow placement. Drag overrides take priority
  over positions from the layout. Also exposes the per-cell active-concept
  highlighting API: `active_concept` (focus wins over hover), `cell_classification`
  (one `Map<ConceptKey, CellRole>` per active-concept change), `set_cell_focus` /
  `set_cell_hover`, `focused_concept`, and the `CellRole` type ("same" / "from" / "to").
- [src/types.ts](../src/types.ts) - shared type contracts (`Triple`, `CmapDocument`,
  `ConceptKey` normalizer, `ValidationItem`, themes). This module has no runtime imports.

### Pure derivation modules (no Solid imports, node-testable)

- [src/derive_concepts.ts](../src/derive_concepts.ts) - triples to unique concepts with
  adjacency lists.
- [src/layout_graph.ts](../src/layout_graph.ts) - dagre layout (top-down, cycle-tolerant
  via greedy feedback-arc removal).
- [src/graph_depth.ts](../src/graph_depth.ts) - BFS depth from origin concepts (drives
  bubble coloring).
- [src/validate_document.ts](../src/validate_document.ts) - rubric checks and advisory warnings.
  Parallel arrows with different verbs remain editable and exportable.
- [src/edge_geometry.ts](../src/edge_geometry.ts) - curved edge paths and arrowhead geometry.
- [src/map_bounds.ts](../src/map_bounds.ts) - bounding box for viewBox and export sizing.
- [src/themes.ts](../src/themes.ts) - shape registry (`SHAPE_REGISTRY`, `ShapeSpec`,
  `ORIGIN_EMPHASIS`).
- [src/palettes.ts](../src/palettes.ts) - six fills per palette, depth lookup,
  palette IDs and validation for saved maps.
- [src/label_contrast.ts](../src/label_contrast.ts) - selects black or white text
  for each fill using relative luminance.
- [src/templates.ts](../src/templates.ts) - prefilled example concept maps (`TemplateEntry`,
  `TEMPLATES`) as inline `CmapDocument` objects. Pure data module; no Solid or DOM imports.
- [src/map_fonts.ts](../src/map_fonts.ts) loads the [bundled faces](../src/fonts/README.md)
  before the first layout. SVG snapshots include the map faces in use and their
  licenses. The PDF renderer waits for the new page's fonts before printing.
- [src/map_text.ts](../src/map_text.ts) measures concepts and phrases with the
  shared canvas. A concept wider than 144 SVG units uses IBM Plex Sans Condensed
  if that brings it within the limit or saves at least 5% of the line width.
  Browser layout and drawing use the same family decision. Headless Node unit
  tests without a DOM use estimated widths.
- [src/measure_text.ts](../src/measure_text.ts) - pixel-accurate text width measurement
  via a shared offscreen canvas context. Used by the triples table to autosize each column
  to the widest committed value at commit time (not per keystroke).
- [src/label_wrap.ts](../src/label_wrap.ts) - shared verb/edge label-size source of truth.
  Exports font constants, `wrap_verb_label` (word-wraps a verb phrase to fit within
  `LABEL_MAX_LINE_PX`, capping at `LABEL_MAX_LINES`), and `label_box` (returns
  `{width, height}` for a wrapped-line array). No DOM or Solid imports; imported by
  `layout_graph.ts` (dagre edge sizing) and `concept_edge.tsx` (multi-line rendering).

### Codecs and export

- [src/document_codec.ts](../src/document_codec.ts) - versioned JSON
  serialize/parse for the whole document; prunes stale overrides on load.
- [src/csv_codec.ts](../src/csv_codec.ts) - RFC 4180 CSV/TSV parse and serialize for
  triples (Excel paste, CSV import/export).
- [src/export_svg.ts](../src/export_svg.ts) - SVG text export and SVG/PNG download from
  the live SVG element. Sets `set_exporting_light(true)` before flushing Solid updates so
  both download paths snapshot authored-light colors regardless of on-screen theme.

### Local CSV rendering

[src/layout_controls.tsx](../src/layout_controls.tsx) and the Letter renderer use the
same selection and refinement functions in [src/letter_layout.ts](../src/letter_layout.ts).
The editor stores the chosen centers as position overrides. The optional `wrapped`
project field preserves label measurement and arrow routing on reload. Undo history
stays in the editor session.

[devel/render_concept_maps.py](../devel/render_concept_maps.py) owns the preview,
staging, PDF checks and depth report for a directory of CSVs.
[devel/render_batch.mjs](../devel/render_batch.mjs) shares one Chromium process across
isolated editor contexts. Each PDF uses the SVG from the same render. Optional
[worked-example checks](../src/worked_example.ts) use the editor's concept identities
and depth traversal. The batch invokes the renderer directly, so it needs only the
preview port.

[devel/serve_concept_maps.py](../devel/serve_concept_maps.py) accepts CSV on the loopback
interface. It can start the regular preview or use a running one. For each request,
[devel/render_concept_map.mjs](../devel/render_concept_map.mjs) drives the editor in
headless Chromium and returns SVG or PDF bytes. Letter mode disables document storage.
[src/letter_layout.ts](../src/letter_layout.ts) compares arrangements and checks routed
arrows and labels. The canvas and the scorer share the same edge geometry.
[src/edge_routing.ts](../src/edge_routing.ts) orders crowded side exits by bearing.
The score penalizes routes through another arrow's reserved stem or tip, including
arrows that share a bubble.

[src/centered_layout.ts](../src/centered_layout.ts) keeps the original breadth-first
tree and tries swapping sibling branches to shorten connections between them. It also
tries a tree rooted at the sole origin when that differs from the graph center.
Both center-out and spring layouts use these seeds. Each method stops after finding
ten conflict-free candidates with readable type. This bounds the work on clear maps, but a later candidate could score higher.

Simulated annealing starts with the highest-scoring layout. If crossings remain,
a finalist with fewer crossings can also enter. Below the 7 pt target, the largest
type available without more crossings gets a trial too. A seeded shuffle visits
bubbles in turn. Early moves can swap neighbors to untangle branches. As the temperature falls, shifts
get smaller and the search becomes less likely to accept a lower score. Each sweep
restarts from the best printable layout. The trial budget falls for large graphs
because routing checks compare pairs of arrows.

The search reapplies spacing and checks the routed paths at print scale. It counts each
crossing pair once, excluding arrows with a shared endpoint. Within a run, a trial replaces
the best layout only if it scores higher, preserves type size and spacing fitness, and adds no
crossing pairs or conflicts to the totals.

The winning layout and the **Arrows** button share a second annealing pass.
It changes the signed curvature of crowded or bent links, keeps positions fixed
and rechecks the routed map after each proposal. A final cold sweep tests straight
segments again. Self-loops, duplicates and reciprocal pairs keep their own routing.
The canvas uses the same curvature overrides as the scorer. The optional `bends`
field in project JSON stores only changed values by triple ID. Undo restores those
values with the positions. Geometry edits clear them before the next render.

See the [export guide](USAGE.md#render-csv-over-http)
for page sizing, spacing limits and recovery.

### Styles

- [src/style.css](../src/style.css) - barrel file of `@import` statements; the browser loads
  the CSS modules in cascade order.
- [src/css/tokens.css](../src/css/tokens.css) - `:root` design tokens plus the
  `[data-ui-theme="dark"]` override block (UI light/dark theming via CSS custom properties).
- [src/css/base.css](../src/css/base.css) - global resets and body layout.
- [src/css/toolbar.css](../src/css/toolbar.css) - ribbon toolbar styles.
- [src/css/editor.css](../src/css/editor.css) - triples table and editor pane styles.
- [src/css/map.css](../src/css/map.css) - SVG map pane styles.
- [src/css/rubric.css](../src/css/rubric.css) - rubric panel styles.
- [src/css/print.css](../src/css/print.css) - print media query overrides.

## Data flow

1. User edits the triples table; mutation actions in
   [src/app_state.ts](../src/app_state.ts) update the `CmapDocument` store.
2. Memos derive concepts, depths, validation items, and the dagre layout. Derivations
   read only `triples`, never drag overrides or hover state, so dragging never re-runs
   layout.
3. [src/map_canvas.tsx](../src/map_canvas.tsx) renders each concept at
   `override ?? layout` position and each triple as a curved edge. Light/dark colors are
   resolved inline from `map_is_dark()` at render time.
4. Hover (table row, bubble, or edge) sets the ephemeral hover signal, which drives
   cross-highlight memos in both directions.
5. A debounced effect serializes the document via
   [src/document_codec.ts](../src/document_codec.ts) into
   `localStorage["concept-map-maker:document"]`; boot reads the same slot.
6. SVG/PNG export calls `set_exporting_light(true)`, clones the DOM, then resets the
   flag so the exported file always uses light-mode colors.

## Build pipeline

- [build_github_pages.sh](../build_github_pages.sh) - canonical production build: wipes
  `dist/`, type-checks, runs [pipeline/build.mjs](../pipeline/build.mjs), copies
  `src/index.html` and `src/style.css` into `dist/`, writes `dist/.nojekyll`.
- [pipeline/build.mjs](../pipeline/build.mjs) - esbuild bundler (entry `src/main.tsx`,
  ESM, minified, sourcemap) using the maintained `@solidjs/compiler` for JSX; also provides
  a watch/serve mode.
- [run_web_server.sh](../run_web_server.sh) - builds, then serves `dist/` with
  `python3 -m http.server` on a random port.

## Testing and verification

- [check_codebase.sh](../check_codebase.sh) - the gate: TypeScript 7 typecheck, Oxlint typed
  checks, Prettier check, and node unit tests (`node --import tsx --test tests/test_*.mjs`).
- `tests/test_*.mjs` - node unit tests for the pure modules (codecs, layout, depth,
  validation, bounds, themes) and reactive state (editing, drag overrides and autosave).
- `tests/playwright/*.spec.ts` - browser E2E run via
  [run_playwright_tests.sh](../run_playwright_tests.sh), which auto-builds `dist/` and
  serves it during the run.
- `tests/test_*.py` - Python hygiene pytest suite (whitespace, ASCII, markdown links,
  shebangs, bandit); run with `pytest tests/`.

## Extension points

- New derived view of the map: add a pure module in `src/` plus a memo in
  [src/app_state.ts](../src/app_state.ts), with a node test in `tests/`.
- New rubric rule: extend [src/validate_document.ts](../src/validate_document.ts) and its
  test.
- New export format: follow the pattern in [src/export_svg.ts](../src/export_svg.ts) and
  wire a button in [src/toolbar.tsx](../src/toolbar.tsx).
- New bubble palette: add to [src/palettes.ts](../src/palettes.ts) with six light-to-dark fills.
  The picker, document codec, `ThemePalette` type and Letter renderer use the registry.
  Refresh the [palette guide](REPO_COLOR_PALETTE.md) and contrast audit.
- New bubble shape: add to [src/themes.ts](../src/themes.ts) (`SHAPE_REGISTRY`) and extend
  the `ThemeShape` union in [src/types.ts](../src/types.ts).
- New CSS section: add a file under `src/css/` and add its `@import` to
  [src/style.css](../src/style.css).

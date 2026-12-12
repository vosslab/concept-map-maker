# Using Concept Map Maker

## Concept map app

Run `./run_web_server.sh` to build and serve the app locally. The production build is written
to `dist/`.

Enter the two concepts and the verb phrase that connects them in each row. The map and
rubric update when you commit the edit. Select a concept in the table to highlight it on
the map. Drag a bubble or use **Move concept** to adjust its position. The browser saves
your changes automatically.

If two arrows connect the same concepts in the same direction with different verbs,
the rubric asks whether you need both. You can keep, save and export both arrows.

Use **Palette** above the map to choose one of [16 bubble palettes](REPO_COLOR_PALETTE.md).
The strip shows all six depth colors from the origin to the deepest concepts.
Saving a project preserves your choice. Switching the editor between light and dark
keeps the bubble colors the same.

Choose **Triangle**, **Dart**, **Chevron** or **Leaf** under **Arrow** to change
every arrowhead on the map. Use the arrow keys to cycle through the previews.
Changing the style keeps your bubble positions and bends. Arrows take their
color from the palette. The project saves your choice. Older projects open
with Triangle selected.

The map uses Atkinson Hyperlegible Next for connecting words and most bubbles.
A wide label switches to IBM Plex Sans Condensed at the same size when that
saves space. Both faces ship with the app. SVG exports include the fonts they
use, so you can open a map offline in a browser without installing fonts.

### Try a layout

Once two concepts are connected, use **Layout** above the drawing. Drag a bubble
where you think it belongs and try **Refine**. Can you follow the arrows more easily?
Use **Undo** to compare with your starting point.

| Button | What it does |
| --- | --- |
| Best fit | Compares the three arrangements below and refines up to three finalists. |
| Layered | Lines up concepts in rows or columns. |
| Center out | Groups branches around a central concept. |
| Spring | Pulls connected bubbles together and spreads out crowded ones. |
| Refine | Starts from the current positions and tries small moves and nearby swaps. |
| Arrows | Tries different curves while keeping every bubble in place. |
| Reset | Clears manual positions and restores the default editor layout. |
| Undo | Steps back one layout change, including a reset. |

The readout counts crossing arrow pairs that have no shared endpoint and estimates
the size of the connecting words on Letter paper. A low crossing count helps, but
you still need to read each connection as a sentence.

Use **Arrows** when two lines are hard to tell apart or an arrowhead grazes a bubble.
Try **Undo** to compare the routes. If the bubbles are too close, make room with
**Refine** or move a bubble first.

Save the project as JSON to keep the positions, wrapped labels and adjusted curves.
CSV stores the connections only. Moving a bubble, editing a connection or changing
the bubble shape clears the saved curves so the app can route the new map.
Those changes and reopening the project also start a new layout history.

### Render a directory of CSVs

After [installing the local renderer](INSTALL.md#install-steps), run this command
from the repository root. Replace `maps` with the directory containing your CSVs.

```bash
source source_me.sh && python3 devel/render_concept_maps.py maps -o output/maps --format both
```

The default format is `pdf`. Choose `svg` or `both` to save the SVG used for printing.
Files go in the `pdf/` and `svg/` subdirectories. The command starts one preview,
opens a clean editor for each CSV and closes the preview when done. It checks the
batch before replacing previous exports. Use `--layout layered`, `--layout center-out`
or `--layout spring` to refine a particular arrangement. The default `auto` uses Best fit.

Add `--worked-examples` for the stricter assignment checks. Each CSV needs the exported
three-column header, complete rows, at least 30 concepts and one starting concept from
which every other bubble is reachable. Self-loops, repeated arrows and reciprocal pairs
stop the batch. Three-arrow loops produce a warning. These restrictions apply only
when you request them.

This option also writes `depth_report.csv`. Each bubble counts at its shortest distance
from the origin. The last columns flag long chains of single bubbles and three-arrow loops.

### Render CSV over HTTP

Start the render API and the standard local preview from the Concept Map Maker repository.
The preview starts without opening a browser window. The API uses the Chromium installed by
the [Playwright setup](INSTALL.md#install-steps) to run the app's SVG exporter.

```bash
source source_me.sh && python3 devel/serve_concept_maps.py \
  --start-preview --app-port 18275 --port 18276
```

If a preview is already running, omit `--start-preview` and give its port with `--app-port`.

When the API prints its address, send the UTF-8 CSV as the HTTP request body.
Press Ctrl+C to stop the API and any preview it started. An existing preview stays open.

```bash
curl --fail-with-body -H 'Content-Type: text/csv' --data-binary @map.csv \
  'http://127.0.0.1:18276/render?format=pdf&page=letter' -o map.pdf
```

`page=letter` lays out the map for a single US Letter page with 0.6-inch margins. The CSV
determines a repeatable combination of bubble shape, palette and arrowhead.
Adding choices to a category can change that selection for an older CSV.

Concept Map Maker compares three ways to arrange the same connections. A layered map follows
the arrows across or down the page. A center-out map groups branches around a central concept.
When branches share connections, the app also tries moving those branches closer together.
If there is one starting concept, it gets a turn in the center. A spring layout draws
related concepts together and pushes crowded neighbors apart.

Each arrangement reserves at least 8 points between bubble boxes at print scale. Connected
bubbles also need space for the wrapped phrase, a visible line at its start and the arrowhead.
The score uses each bubble's distance to its nearest neighbor. It rewards clearance in the
most crowded quarter and penalizes wide variation across the page. It also weighs type size,
crossings and page fit. The finalists get a second check with the chosen shape and routed arrows.
If any finalist can print the connecting words at 6 points or larger, smaller type is excluded.
If all finalists need smaller type, the PDF uses smaller type. If no layout can maintain
the minimum bubble spacing, rendering fails and the API returns a JSON error.

Arrows aimed toward the same side of a bubble can crowd together. The app spreads
their starting points along that side when there is room. It also checks whether a
line runs over the start or arrowhead of another connection.

Letter export tries small shifts and nearby swaps in the leading layout. If arrows
still cross, it also tries the finalist with the fewest crossings. If the connecting
words are small, it tries a larger-print alternative with no extra crossings. Within
each layout it keeps a change only if the score improves without shrinking the type,
lowering the spacing score or increasing the number of conflicts or crossing arrow pairs.
The last pass holds every bubble still and tries different curves. It checks the
connecting words, arrowheads and neighboring lines again. It prefers a straighter
line when a bend adds nothing. The same CSV and theme produce the same sequence
of moves. Letter export leaves the editor layout alone.

For a crowded map, omit `page=letter` to export a native-size PDF or SVG. Print on larger
paper or simplify the map before retrying Letter export.

### Examples picker

Choose **Honeybees**, **Water cycle** or **Photosynthesis** from the toolbar or the empty
map panel. If your map already has rows, the editor asks before replacing it with an
example or a saved project.

Run `bash devel/run_walkthrough_demo.sh` for the
[guided browser walkthrough](../devel/run_walkthrough_demo.sh).

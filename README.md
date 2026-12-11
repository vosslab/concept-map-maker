# Concept Map Maker

Students build concept maps by entering concepts and relationships in a spreadsheet-style table. The browser editor turns each row into a labeled arrow and checks the assignment rubric as the map grows.

[Open Concept Map Maker](https://vosslab.github.io/concept-map-maker/)

## See the map take shape

The demo builds a chain one row at a time. Bees pollinate flowers, flowers grow on plants, and
plants need sunlight.

<!-- screenshots:begin (managed by screenshot-docs) -->

![Three rows build a concept map connecting bees, flowers, plants, and sunlight](docs/screenshots/concept_map_build_demo.webp)

The demo holds the finished map for 30 seconds before replaying.

<details>
<summary>See the start screen and the Honeybees example</summary>

![Start screen with three example maps and the Start blank button](docs/screenshots/dark_empty_state.webp)

![The Honeybees example with its triples table, concept map, and rubric](docs/screenshots/dark_concept_map.webp)

</details>
<!-- screenshots:end -->

## Quick start

Open the editor and choose **Start blank**. Enter `Bees`, `pollinate`, and `Flowers` in the first
row. Tab out of the last cell to see two bubbles connected by an arrow labeled **pollinate**.
Choose **Honeybees** in the Examples group to explore a larger map.

## Build a larger map

- Add rows by hand, paste three columns from a spreadsheet, or import a CSV. Use the same concept
  label in another row to connect an arrow to the same bubble.
- Arrange the automatically laid-out map by dragging bubbles or using the **Move concept** controls.
- Use the rubric panel to check for at least 30 distinct concepts and a verb phrase on each arrow.

## Save and share your work

- Use **Save project** to download a JSON file you can reopen and edit later. Autosave lets you
  resume in the same browser.
- Export the map as PNG or SVG to share or submit it, or use **Print** for a paper copy. Image
  exports use the light palette in either editor theme.
- Export the triples as CSV if you want to work with the rows in a spreadsheet.

See [docs/USAGE.md](docs/USAGE.md#concept-map-app) for the editor guide and
[docs/FILE_FORMATS.md](docs/FILE_FORMATS.md) for saving, pasting, and exporting.

## License

[MIT](LICENSE.MIT) covers the source code. [CC BY 4.0](LICENSE.CC-BY-4.0) covers the text and figures.

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for local setup and contributing.

// main.tsx - app entry point; mounts the App component into #app.

import { render } from "@solidjs/web";
import { App } from "./app";

import { load_editor_fonts } from "./map_fonts";

const root = document.getElementById("app");
if (root === null) {
  throw new Error("Root element #app not found in index.html.");
}
void load_editor_fonts().then(() => render(() => <App />, root));

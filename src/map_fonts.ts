// The editor and the standalone SVG share the exact same offline web fonts.
import next from "./fonts/AtkinsonHyperlegibleNext-Regular.ttf";
import bold from "./fonts/AtkinsonHyperlegibleNext-Bold.ttf";
import mono from "./fonts/AtkinsonHyperlegibleMono-Variable.woff2";
import plex from "./fonts/IBMPlexSansCondensed-Regular.woff2";
import next_license from "./fonts/AtkinsonHyperlegibleNext-OFL.txt";
import mono_license from "./fonts/AtkinsonHyperlegibleMono-OFL.txt";
import plex_license from "./fonts/IBMPlexSansCondensed-OFL.txt";
import { PRIMARY_FACE, CONDENSED_FACE } from "./map_text";

function face(family: string, data: string, weight: string, format: "ttf" | "woff2"): string {
  return `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url("data:font/${format};base64,${data}")}`;
}

const primary = face(PRIMARY_FACE, next, "400", "ttf");
const condensed = face(CONDENSED_FACE, plex, "400", "woff2");

export async function load_editor_fonts(): Promise<void> {
  const style = document.createElement("style");
  const heading = face(PRIMARY_FACE, bold, "700", "ttf");
  const code = face("Atkinson Hyperlegible Mono", mono, "200 800", "woff2");
  style.textContent = primary + condensed + heading + code;
  document.head.append(style);
  document.head.append(
    document.createComment([next_license, plex_license, mono_license].join("\n")),
  );
  // Layout must measure the final faces. A failed decode leaves the fallback stack usable.
  await Promise.allSettled(
    [PRIMARY_FACE, CONDENSED_FACE].map((name) => document.fonts.load(`16px "${name}"`)),
  );
}

export function embed_map_fonts(svg: SVGSVGElement): void {
  const uses_plex = svg.querySelector(`text[font-family*="${CONDENSED_FACE}"]`) !== null;
  const style = document.createElementNS(svg.namespaceURI, "style");
  style.textContent = uses_plex ? primary + condensed : primary;
  const licenses = document.createElementNS(svg.namespaceURI, "metadata");
  licenses.textContent = uses_plex ? next_license + "\n" + plex_license : next_license;
  svg.prepend(style, licenses);
}

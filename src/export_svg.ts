// export_svg.ts - SVG and PNG export for the concept map canvas.
//
// Browser-only module. All three exported functions operate on a live
// SVGSVGElement (the ref exposed by MapCanvas via props.svg_ref) and an
// AppState. Flush the live map's reactive SVG attributes before capturing it.
//
// Exported for the toolbar SVG/PNG download buttons:
//   export_svg_text(svg, state): Promise<string>
//   download_svg(svg, state, filename): Promise<void>
//   download_png(svg, state, filename, scale?): Promise<void>

import { embed_map_fonts } from "./map_fonts";
import { flush } from "solid-js";

import type { AppState } from "./app_state";
import { effective_extent, MAP_PADDING } from "./map_bounds";
import type { MapExtent } from "./map_bounds";
import { set_exporting_light } from "./ui_theme";

// Maximum pixel dimension for PNG raster output on either axis. Images larger
// than this are scaled down to stay within the cap on both dimensions.
const PNG_MAX_DIM = 8000;

//============================================
// strip_interactive_attrs
//============================================
// Walk the cloned SVG tree and remove all attributes that are irrelevant or
// harmful in a static exported file: data-* attributes, class, cursor, and
// pointer-events. This is a pure DOM mutation on the clone, never on the live
// canvas tree.
function strip_interactive_attrs(root: Element): void {
  // collect attributes to remove first to avoid mutating while iterating
  const attrs_to_remove: string[] = [];
  for (let i = 0; i < root.attributes.length; i++) {
    const attr = root.attributes[i];
    if (attr === undefined) {
      continue;
    }
    const name = attr.name;
    // remove data-* attributes, class, cursor, pointer-events, style
    if (
      name.startsWith("data-") ||
      name === "class" ||
      name === "cursor" ||
      name === "pointer-events" ||
      name === "style"
    ) {
      attrs_to_remove.push(name);
    }
  }
  for (const name of attrs_to_remove) {
    root.removeAttribute(name);
  }
  // recurse into children
  for (let i = 0; i < root.children.length; i++) {
    const child = root.children[i];
    if (child !== undefined) {
      strip_interactive_attrs(child);
    }
  }
}

//============================================
// get_export_extent
//============================================
// Include the drawn edges and their labels, which can extend past the node boxes.
function get_export_extent(svg: SVGSVGElement, state: AppState): MapExtent {
  const padding = state.layout().export_padding ?? MAP_PADDING;
  const node_extent = effective_extent(state.node_boxes(), padding);
  const viewport = svg.querySelector("g[data-viewport]");
  if (!(viewport instanceof SVGGElement) || viewport.childElementCount === 0) {
    return node_extent;
  }

  // getBBox measures in map coordinates, outside the group's pan and zoom transform.
  const box = viewport.getBBox();
  const min_x = Math.min(node_extent.min_x, box.x - padding);
  const min_y = Math.min(node_extent.min_y, box.y - padding);
  const max_x = Math.max(node_extent.min_x + node_extent.width, box.x + box.width + padding);
  const max_y = Math.max(node_extent.min_y + node_extent.height, box.y + box.height + padding);
  return { min_x, min_y, width: max_x - min_x, height: max_y - min_y };
}

//============================================
// build_svg_snapshot
//============================================
// Capture light, neutral styling and bounds from the same committed canvas.
function build_svg_snapshot(
  svg: SVGSVGElement,
  state: AppState,
): { svg_text: string; extent: MapExtent } {
  // Commit any pending interaction before saving the live presentation state.
  flush();
  const previous_hover = state.hover();
  const previous_light_override = set_exporting_light(true);
  let clone: SVGSVGElement;
  let extent: MapExtent;
  try {
    state.set_hover({ source: null, tripleId: null, conceptKey: null });
    flush();
    clone = svg.cloneNode(true) as SVGSVGElement;
    extent = get_export_extent(svg, state);
  } finally {
    set_exporting_light(previous_light_override);
    state.set_hover(previous_hover);
    flush();
  }

  // find the single <g data-viewport> in the clone and strip its transform
  // so the exported SVG uses untransformed (map-space) coordinates
  const viewport_group = clone.querySelector("[data-viewport]");
  if (viewport_group !== null) {
    viewport_group.removeAttribute("transform");
    if (state.layout().export_padding !== undefined) {
      // Paint the label halos above every route so later paths do not strike through the words.
      const first_bubble = viewport_group.querySelector("[data-concept-key]");
      if (first_bubble !== null) {
        first_bubble.before(...viewport_group.querySelectorAll("[data-edge-id] > text"));
      }
    }
  }

  // remove all interactive / presentation-mode attributes from every element
  strip_interactive_attrs(clone);
  embed_map_fonts(clone);

  // set viewBox, width, and height on the clone root so it opens standalone
  const view_box = `${extent.min_x} ${extent.min_y} ${extent.width} ${extent.height}`;
  clone.setAttribute("viewBox", view_box);
  clone.setAttribute("width", String(extent.width));
  clone.setAttribute("height", String(extent.height));

  // Declare XML namespaces in their own namespace to avoid duplicate xmlns
  // attributes when XMLSerializer supplies the SVG element's namespace.
  const xmlns = "http://www.w3.org/2000/xmlns/";
  clone.setAttributeNS(xmlns, "xmlns", "http://www.w3.org/2000/svg");
  clone.setAttributeNS(xmlns, "xmlns:xlink", "http://www.w3.org/1999/xlink");

  // serialize to a string and prepend the XML declaration
  const serializer = new XMLSerializer();
  const svg_body = serializer.serializeToString(clone);
  const xml_decl = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const svg_text = xml_decl + svg_body;
  return { svg_text, extent };
}

// Return a standalone SVG string for download or reuse by another caller.
export async function export_svg_text(svg: SVGSVGElement, state: AppState): Promise<string> {
  return build_svg_snapshot(svg, state).svg_text;
}

//============================================
// trigger_download
//============================================
// Create a temporary <a> element, assign a blob URL, and programmatically
// click it to trigger the browser's Save-As dialog. Revokes the blob URL
// after a short delay to release memory.
function trigger_download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // revoke after the browser has had time to initiate the download
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

//============================================
// download_svg
//============================================
// Export the map as an SVG file and trigger a browser download.
export async function download_svg(
  svg: SVGSVGElement,
  state: AppState,
  filename: string,
): Promise<void> {
  const svg_text = await export_svg_text(svg, state);
  const blob = new Blob([svg_text], { type: "image/svg+xml;charset=utf-8" });
  trigger_download(blob, filename);
}

//============================================
// download_png
//============================================
// Export the map as a PNG raster and trigger a browser download.
//
// The SVG is rendered onto an HTML <canvas> at `scale` x the map's natural
// pixel size (default 2 for a crisp 2x render). The maximum dimension on
// either axis is capped at PNG_MAX_DIM (8000px) before the canvas is created
// so we stay within browser canvas limits.
//
// Explicit width/height attributes on the SVG element are required for Safari
// to render the image correctly; build_svg_snapshot sets them.
export async function download_png(
  svg: SVGSVGElement,
  state: AppState,
  filename: string,
  scale: number = 2,
): Promise<void> {
  const { svg_text, extent } = build_svg_snapshot(svg, state);

  // apply scale and cap to the maximum raster dimension on either axis
  const raw_w = extent.width * scale;
  const raw_h = extent.height * scale;
  const cap_ratio = Math.min(1, PNG_MAX_DIM / Math.max(raw_w, raw_h, 1));
  const canvas_w = Math.round(raw_w * cap_ratio);
  const canvas_h = Math.round(raw_h * cap_ratio);

  // create a Blob URL for the SVG so Image can load it cross-origin-safely
  const svg_blob = new Blob([svg_text], { type: "image/svg+xml;charset=utf-8" });
  const svg_url = URL.createObjectURL(svg_blob);

  return new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.width = canvas_w;
    img.height = canvas_h;

    img.onload = (): void => {
      URL.revokeObjectURL(svg_url);

      const canvas = document.createElement("canvas");
      canvas.width = canvas_w;
      canvas.height = canvas_h;

      const ctx = canvas.getContext("2d");
      if (ctx === null) {
        reject(new Error("Could not acquire 2d canvas context"));
        return;
      }

      // draw the SVG image onto the canvas at full canvas dimensions
      ctx.drawImage(img, 0, 0, canvas_w, canvas_h);

      canvas.toBlob((png_blob) => {
        if (png_blob === null) {
          reject(new Error("canvas.toBlob produced null"));
          return;
        }
        trigger_download(png_blob, filename);
        resolve();
      }, "image/png");
    };

    img.onerror = (): void => {
      URL.revokeObjectURL(svg_url);
      reject(new Error("Failed to load SVG into Image element"));
    };

    img.src = svg_url;
  });
}

// SVG coordinate conversion shared by canvas and node pointer interactions.
//
// SVG transforms use SVG user units while pointer events use CSS pixels. The
// element's screen CTM is the single source of truth for converting between
// them, including the root viewBox and any ancestor transforms.

// Convert a client-space pointer position to an element's local SVG user space.
// Returns null when the element is not connected to a rendered SVG yet.
export function client_to_svg_point(
  element: SVGGraphicsElement,
  client_x: number,
  client_y: number,
): DOMPoint | null {
  const ctm = element.getScreenCTM();
  if (ctm === null) {
    return null;
  }
  const client_point = new DOMPoint(client_x, client_y);
  return client_point.matrixTransform(ctm.inverse());
}

// Media and printable dimensions shared by page layout and PDF rendering.
export const LETTER_MARGIN_IN = 0.6;
export const LETTER_PORTRAIT_IN = { width: 8.5, height: 11 };

const CSS_PIXELS_PER_INCH = 96;
export const LETTER_CONTENT_PX = {
  short: (LETTER_PORTRAIT_IN.width - 2 * LETTER_MARGIN_IN) * CSS_PIXELS_PER_INCH,
  long: (LETTER_PORTRAIT_IN.height - 2 * LETTER_MARGIN_IN) * CSS_PIXELS_PER_INCH,
};

// Leave room for arrowheads and label strokes outside the SVG geometry bounds.
export const LETTER_LAYOUT_PADDING_PX = 8;

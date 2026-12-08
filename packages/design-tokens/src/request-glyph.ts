export type RequestGlyph = "arrow_in" | "arrows" | "arrow_out" | "minus";

/**
 * The request symbols, drawn in a 24-unit box: an arrow in for a shift
 * someone gained, two arrows for a swap, an arrow out for one handed on and
 * a minus for a call-off (owner, 2026-12-07, "Notes on their own shift"
 * canvas). Stroke them with round caps and joins.
 */
export const REQUEST_GLYPH_PATHS: Record<RequestGlyph, readonly string[]> = {
  arrow_in: ["M16 8l-8 8", "M8 10.5V16h5.5"],
  arrows: ["M7 9h9.5", "M14 6.5L16.5 9 14 11.5", "M17 15H7.5", "M10 12.5L7.5 15 10 17.5"],
  arrow_out: ["M8 16l8-8", "M10.5 8H16v5.5"],
  minus: ["M7.5 12h9"],
};

/** The part of the box the symbols fill, for drawing one bare, outside its circle. */
export const REQUEST_GLYPH_BARE_VIEWBOX = "4 4 16 16";

/** The symbol for a kind of request, before anyone answers it. */
export function requestTypeGlyph(type: "pickup" | "swap" | "calloff"): RequestGlyph {
  if (type === "pickup") return "arrow_in";
  if (type === "swap") return "arrows";
  return "minus";
}

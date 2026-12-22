export type RequestGlyph = "arrow_in" | "arrows" | "arrow_out" | "arrow_down";

/**
 * The request symbols, drawn in a 24-unit box: an arrow in for a shift
 * someone gained, two arrows for a swap, an arrow out for one handed on and
 * an arrow down for a call-off (owner, 2026-12-07, "Notes on their own
 * shift" canvas; the arrow down replaced a minus that read as a stop sign,
 * owner, 2026-12-22). Stroke them with round caps and joins.
 */
export const REQUEST_GLYPH_PATHS: Record<RequestGlyph, readonly string[]> = {
  arrow_in: ["M16 8l-8 8", "M8 10.5V16h5.5"],
  arrows: ["M7 9h9.5", "M14 6.5L16.5 9 14 11.5", "M17 15H7.5", "M10 12.5L7.5 15 10 17.5"],
  arrow_out: ["M8 16l8-8", "M10.5 8H16v5.5"],
  arrow_down: ["M12 6.5v11", "M7.5 13l4.5 4.5 4.5-4.5"],
};

/** The part of the box the symbols fill, for drawing one bare, outside its circle. */
export const REQUEST_GLYPH_BARE_VIEWBOX = "4 4 16 16";

/** The symbol for a kind of request, before anyone answers it. */
export function requestTypeGlyph(type: "pickup" | "swap" | "calloff"): RequestGlyph {
  if (type === "pickup") return "arrow_in";
  if (type === "swap") return "arrows";
  return "arrow_down";
}

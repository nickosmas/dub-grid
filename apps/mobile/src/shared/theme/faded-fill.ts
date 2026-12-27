/** How much of a filled button's color is left while it can't be pressed. */
export const FADED_FILL = 0.72;

/** A `#rrggbb` color, see-through by `alpha`. */
export const inked = (hex: string, alpha: number) =>
  `rgba(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")}, ${alpha})`;

export const fadedFill = (hex: string) => inked(hex, FADED_FILL);

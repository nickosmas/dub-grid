/**
 * Base sizes, in CSS px, for the printed schedule. Every printed line is sized
 * in em from this base, so each step reads as a clearly different size on
 * paper: 7.5, 9 and 11.25 points.
 */
export const PRINT_FONT_SIZES = [
  { key: "small", label: "Small", value: 10 },
  { key: "medium", label: "Medium", value: 12 },
  { key: "large", label: "Large", value: 15 },
] as const;

/** The smallest type that prints, 7 points: below it a label is hard to read on paper. */
export const PRINT_MIN_TEXT_PX = 9.4;

/** A size in em of its surroundings that never prints below the smallest type. */
export function printType(em: number | string): string {
  return `max(${typeof em === "number" ? `${em}em` : em}, ${PRINT_MIN_TEXT_PX}px)`;
}

export type PrintFontSizeKey = (typeof PRINT_FONT_SIZES)[number]["key"];

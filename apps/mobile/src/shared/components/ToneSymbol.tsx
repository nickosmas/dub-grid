import type { ToneSymbolProps } from "./ToneSymbol.types";
import { AppIcon } from "./AppIcon";

export type { ToneSymbolProps } from "./ToneSymbol.types";

/**
 * A tone's own icon, solid: a circle with a check, a triangle with !, a circle
 * with i, an octagon with !. Its mark is a hole in the shape, so it shows
 * whatever is behind.
 */
export function ToneSymbol({ tone, offline = false, size, color }: ToneSymbolProps) {
  return <AppIcon color={color} filled name={offline ? "offline" : tone} size={size} />;
}

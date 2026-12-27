import { createContext } from "react";

/**
 * The page's own color `above` points over a preview's foot, which the preview
 * fades into; the theme's ground without one. One flat color showed as a box
 * where the page behind it was still changing (owner, 2026-12-26).
 */
export type PreviewGround = (above: number) => string;
export const PreviewGroundContext = createContext<PreviewGround | null>(null);

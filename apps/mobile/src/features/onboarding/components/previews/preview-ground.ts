import { createContext } from "react";

/** The page's color at a preview's foot, which it fades into; the theme's ground without one. */
export const PreviewGroundContext = createContext<string | null>(null);

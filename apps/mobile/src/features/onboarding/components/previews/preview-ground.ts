import { createContext } from "react";

/** The page's color at a preview's foot, which it fades into; the theme's ground without one. */
export const PreviewGroundContext = createContext<string | null>(null);

/** The width a slide's live screen is laid out at, where it isn't the window's: a card opened out on an iPhone Duo. */
export const PreviewWidthContext = createContext<number | null>(null);

/** Whether a preview's own words stand straight on the day's color: the first run opened out on an iPhone Duo. */
export const PreviewOnColorContext = createContext(false);

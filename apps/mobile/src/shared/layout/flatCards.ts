import { createContext, useContext } from "react";

/** Whether the subtree's cards are drawn by their fill alone, over a tinted page. */
export const FlatCardsContext = createContext(false);

export function useHasFlatCards(): boolean {
  return useContext(FlatCardsContext);
}
